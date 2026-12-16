import json
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from .database import connect
from .errors import DomainError
from .money import (
    calculate_plot_base_price_minor,
    commission_amount_minor,
    discounted_price_minor,
    format_decimal,
    format_minor_units,
    parse_decimal,
    percentage_amount_minor,
    price_per_sqft_to_minor,
    to_minor_units,
)


LEAD_STAGES = {
    "NEW",
    "CONTACTED",
    "QUALIFIED",
    "VISIT_SCHEDULED",
    "QUOTED",
    "BOOKED",
    "LOST",
}
VISIT_STATUSES = {"SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"}
FOLLOW_UP_STATUSES = {"OPEN", "DONE", "CANCELLED"}
SETTING_PERCENTAGES = {
    "commission_default_rate",
    "discount_manager_threshold",
    "discount_owner_threshold",
    "discount_maximum",
    "minimum_advance_percent",
}
SETTING_KEYS = SETTING_PERCENTAGES | {"currency"}


def _new_id():
    return uuid.uuid4().hex


def _now():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _text(value, field, *, required=True, maximum=250):
    result = "" if value is None else str(value).strip()
    if required and not result:
        raise DomainError("REQUIRED_FIELD", f"{field} is required.")
    if len(result) > maximum:
        raise DomainError("INVALID_FIELD", f"{field} must be {maximum} characters or fewer.")
    return result


def _timestamp(value, field):
    if value in (None, ""):
        return _now()
    text = _text(value, field)
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        raise DomainError("INVALID_FIELD", f"{field} must be an ISO 8601 date or timestamp.")
    if parsed.tzinfo is None:
        parsed = parsed.astimezone()
    return parsed.isoformat(timespec="seconds")


def _normalized_phone(value):
    if value is None or not str(value).strip():
        return None
    digits = re.sub(r"\D", "", str(value))
    return digits or None


def _normalized_email(value):
    if value is None or not str(value).strip():
        return None
    email = str(value).strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise DomainError("INVALID_FIELD", "email must be a valid email address.")
    return email


def _actor(value):
    return _text(value or "local-demo-operator", "actor_label", maximum=100)


def _positive_integer(value, field):
    if isinstance(value, bool):
        raise DomainError("INVALID_FIELD", f"{field} must be a positive whole number.")
    try:
        result = int(value)
    except (TypeError, ValueError):
        raise DomainError("INVALID_FIELD", f"{field} must be a positive whole number.")
    if result < 1 or str(result) != str(value).strip():
        raise DomainError("INVALID_FIELD", f"{field} must be a positive whole number.")
    return result


class PlotLedgerService:
    """Application services for PlotLedger's local SQLite workflow."""

    def __init__(self, database_path):
        self.database_path = Path(database_path)

    @contextmanager
    def connection(self):
        connection = connect(self.database_path)
        try:
            yield connection
        finally:
            connection.close()

    @contextmanager
    def transaction(self):
        with self.connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                yield connection
                connection.commit()
            except Exception:
                connection.rollback()
                raise

    def _audit(
        self,
        connection,
        actor,
        entity_type,
        entity_id,
        action,
        *,
        before=None,
        after=None,
        reason="",
    ):
        connection.execute(
            """INSERT INTO audit_events
               (id, occurred_at, actor_label, entity_type, entity_id, action,
                before_value, after_value, reason)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                _new_id(),
                _now(),
                _actor(actor),
                entity_type,
                str(entity_id),
                action,
                json.dumps(before, sort_keys=True) if before is not None else None,
                json.dumps(after, sort_keys=True) if after is not None else None,
                str(reason or ""),
            ),
        )

    def _settings(self, connection):
        return {
            row["setting_key"]: row["value"]
            for row in connection.execute(
                "SELECT setting_key, value FROM business_settings"
            ).fetchall()
        }

    def get_settings(self):
        with self.connection() as connection:
            return self._settings(connection)

    def update_settings(self, updates, actor="local-demo-operator"):
        if not isinstance(updates, dict) or not updates:
            raise DomainError("INVALID_SETTINGS", "Provide at least one setting to update.")
        unknown = set(updates) - SETTING_KEYS
        if unknown:
            raise DomainError(
                "UNKNOWN_SETTING", "One or more settings are not editable.",
                details={"unknown": sorted(unknown)},
            )
        with self.transaction() as connection:
            current = self._settings(connection)
            new_values = dict(current)
            for key, raw_value in updates.items():
                if key in SETTING_PERCENTAGES:
                    value = parse_decimal(raw_value, key, minimum="0", maximum="100")
                    new_values[key] = format_decimal(value)
                elif key == "currency":
                    currency = _text(raw_value, key, maximum=3).upper()
                    if not re.fullmatch(r"[A-Z]{3}", currency):
                        raise DomainError("INVALID_SETTING", "currency must be a 3-letter code.")
                    new_values[key] = currency
            manager = Decimal(new_values["discount_manager_threshold"])
            owner = Decimal(new_values["discount_owner_threshold"])
            maximum = Decimal(new_values["discount_maximum"])
            if not (Decimal("0") <= manager <= owner <= maximum < Decimal("100")):
                raise DomainError(
                    "INVALID_DISCOUNT_THRESHOLDS",
                    "Discount thresholds must satisfy 0 ≤ manager ≤ owner ≤ maximum < 100.",
                )
            now = _now()
            for key in updates:
                value = new_values[key]
                if value == current.get(key):
                    continue
                connection.execute(
                    """INSERT INTO business_settings
                       (setting_key, value, effective_at, changed_by)
                       VALUES (?, ?, ?, ?)
                       ON CONFLICT(setting_key) DO UPDATE SET
                           value = excluded.value,
                           effective_at = excluded.effective_at,
                           changed_by = excluded.changed_by""",
                    (key, value, now, _actor(actor)),
                )
                self._audit(
                    connection,
                    actor,
                    "BusinessSetting",
                    key,
                    "UPDATED",
                    before=current.get(key),
                    after=value,
                )
        return self.get_settings()

    def create_project(self, name, location, actor="local-demo-operator"):
        name = _text(name, "name")
        location = _text(location, "location")
        project_id = _new_id()
        with self.transaction() as connection:
            try:
                connection.execute(
                    "INSERT INTO projects (id, name, location, created_at) VALUES (?, ?, ?, ?)",
                    (project_id, name, location, _now()),
                )
            except sqlite3.IntegrityError as error:
                if "projects.name" in str(error):
                    raise DomainError("DUPLICATE_PROJECT", "A project with this name exists.", 409)
                raise
            self._audit(
                connection, actor, "Project", project_id, "CREATED",
                after={"name": name, "location": location},
            )
        return {"id": project_id, "name": name, "location": location, "active": True}

    def list_projects(self):
        with self.connection() as connection:
            rows = connection.execute(
                "SELECT id, name, location, active, created_at FROM projects ORDER BY name"
            ).fetchall()
            return [dict(row) for row in rows]

    def _plot_values(self, values):
        plot_number = _text(values.get("plot_number"), "plot_number", maximum=80)
        location = _text(values.get("location"), "location")
        facing = _text(values.get("facing"), "facing", maximum=80)
        length = parse_decimal(values.get("length_ft"), "length_ft", minimum="0", allow_zero=False)
        width = parse_decimal(values.get("width_ft"), "width_ft", minimum="0", allow_zero=False)
        area = parse_decimal(values.get("area_sqft"), "area_sqft", minimum="0", allow_zero=False)
        property_type = _text(values.get("property_type"), "property_type", maximum=80)
        price_per_sqft_minor = price_per_sqft_to_minor(values.get("price_per_sqft"))
        base_price_minor = calculate_plot_base_price_minor(area, price_per_sqft_minor)
        return {
            "plot_number": plot_number,
            "location": location,
            "facing": facing,
            "length_ft": format_decimal(length),
            "width_ft": format_decimal(width),
            "area_sqft": format_decimal(area),
            "property_type": property_type,
            "price_per_sqft_minor": price_per_sqft_minor,
            "base_price_minor": base_price_minor,
        }

    def _plot_response(self, row):
        return {
            "id": row["id"],
            "project_id": row["project_id"],
            "plot_number": row["plot_number"],
            "location": row["location"],
            "facing": row["facing"],
            "length_ft": row["length_ft"],
            "width_ft": row["width_ft"],
            "area_sqft": row["area_sqft"],
            "property_type": row["property_type"],
            "price_per_sqft": format_minor_units(row["price_per_sqft_minor"]),
            "base_price": format_minor_units(row["base_price_minor"]),
            "active": bool(row["active"]),
            "availability": row["availability"],
        }

    def create_plot(
        self, project_id, plot_number, location, facing, length_ft, width_ft,
        area_sqft, property_type, price_per_sqft, actor="local-demo-operator"
    ):
        project_id = _text(project_id, "project_id", maximum=100)
        values = self._plot_values(
            {
                "plot_number": plot_number,
                "location": location,
                "facing": facing,
                "length_ft": length_ft,
                "width_ft": width_ft,
                "area_sqft": area_sqft,
                "property_type": property_type,
                "price_per_sqft": price_per_sqft,
            }
        )
        plot_id = _new_id()
        with self.transaction() as connection:
            if not connection.execute(
                "SELECT 1 FROM projects WHERE id = ? AND active = 1", (project_id,)
            ).fetchone():
                raise DomainError("PROJECT_NOT_FOUND", "Active project was not found.", 404)
            try:
                connection.execute(
                    """INSERT INTO plots
                       (id, project_id, plot_number, location, facing, length_ft,
                        width_ft, area_sqft, property_type, price_per_sqft_minor,
                        base_price_minor, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        plot_id, project_id, values["plot_number"], values["location"],
                        values["facing"], values["length_ft"], values["width_ft"],
                        values["area_sqft"], values["property_type"],
                        values["price_per_sqft_minor"], values["base_price_minor"], _now(),
                    ),
                )
            except sqlite3.IntegrityError as error:
                if "plots.project_id, plots.plot_number" in str(error):
                    raise DomainError("DUPLICATE_PLOT", "Plot number already exists in this project.", 409)
                raise
            self._audit(connection, actor, "Plot", plot_id, "CREATED", after=values)
        return self.get_plot(plot_id)

    def update_plot(self, plot_id, actor="local-demo-operator", **updates):
        allowed = {
            "plot_number", "location", "facing", "length_ft", "width_ft",
            "area_sqft", "property_type", "price_per_sqft", "active",
        }
        if not updates or set(updates) - allowed:
            raise DomainError("INVALID_FIELD", "Provide valid plot fields to update.")
        with self.transaction() as connection:
            old_row = connection.execute("SELECT * FROM plots WHERE id = ?", (plot_id,)).fetchone()
            if not old_row:
                raise DomainError("PLOT_NOT_FOUND", "Plot was not found.", 404)
            old = self._plot_response(old_row)
            if "active" in updates:
                active_value = updates.pop("active")
                if not isinstance(active_value, bool):
                    raise DomainError("INVALID_FIELD", "active must be true or false.")
                if not active_value and old_row["availability"] == "BOOKED":
                    raise DomainError("PLOT_BOOKED", "A booked plot cannot be deactivated.", 409)
                availability = old_row["availability"]
                if not active_value:
                    availability = "INACTIVE"
                elif availability == "INACTIVE":
                    availability = "AVAILABLE"
                connection.execute(
                    "UPDATE plots SET active = ?, availability = ? WHERE id = ?",
                    (int(active_value), availability, plot_id),
                )
            if updates:
                values = {
                    "plot_number": old_row["plot_number"],
                    "location": old_row["location"],
                    "facing": old_row["facing"],
                    "length_ft": old_row["length_ft"],
                    "width_ft": old_row["width_ft"],
                    "area_sqft": old_row["area_sqft"],
                    "property_type": old_row["property_type"],
                    "price_per_sqft": format_minor_units(old_row["price_per_sqft_minor"]),
                }
                values.update(updates)
                normalized = self._plot_values(values)
                try:
                    connection.execute(
                        """UPDATE plots SET plot_number = ?, location = ?, facing = ?,
                           length_ft = ?, width_ft = ?, area_sqft = ?, property_type = ?,
                           price_per_sqft_minor = ?, base_price_minor = ? WHERE id = ?""",
                        (
                            normalized["plot_number"], normalized["location"],
                            normalized["facing"], normalized["length_ft"],
                            normalized["width_ft"], normalized["area_sqft"],
                            normalized["property_type"], normalized["price_per_sqft_minor"],
                            normalized["base_price_minor"], plot_id,
                        ),
                    )
                except sqlite3.IntegrityError as error:
                    if "plots.project_id, plots.plot_number" in str(error):
                        raise DomainError(
                            "DUPLICATE_PLOT", "Plot number already exists in this project.", 409
                        )
                    raise
            new_row = connection.execute("SELECT * FROM plots WHERE id = ?", (plot_id,)).fetchone()
            self._audit(
                connection, actor, "Plot", plot_id, "UPDATED",
                before=old, after=self._plot_response(new_row),
            )
        return self.get_plot(plot_id)

    def get_plot(self, plot_id):
        with self.connection() as connection:
            row = connection.execute("SELECT * FROM plots WHERE id = ?", (plot_id,)).fetchone()
            if not row:
                raise DomainError("PLOT_NOT_FOUND", "Plot was not found.", 404)
            return self._plot_response(row)

    def list_plots(self, project_id=None):
        with self.connection() as connection:
            if project_id:
                rows = connection.execute(
                    "SELECT * FROM plots WHERE project_id = ? ORDER BY plot_number",
                    (project_id,),
                ).fetchall()
            else:
                rows = connection.execute(
                    "SELECT * FROM plots ORDER BY project_id, plot_number"
                ).fetchall()
            return [self._plot_response(row) for row in rows]

    def create_agent(self, name, commission_rate=None, actor="local-demo-operator"):
        name = _text(name, "name")
        rate = None
        if commission_rate not in (None, ""):
            rate = format_decimal(
                parse_decimal(commission_rate, "commission_rate", minimum="0", maximum="100")
            )
        agent_id = _new_id()
        with self.transaction() as connection:
            connection.execute(
                "INSERT INTO agents (id, name, commission_rate, created_at) VALUES (?, ?, ?, ?)",
                (agent_id, name, rate, _now()),
            )
            self._audit(
                connection, actor, "Agent", agent_id, "CREATED",
                after={"name": name, "commission_rate": rate},
            )
        return {"id": agent_id, "name": name, "commission_rate": rate, "active": True}

    def update_agent_rate(self, agent_id, commission_rate, actor="local-demo-operator"):
        rate = None
        if commission_rate not in (None, ""):
            rate = format_decimal(
                parse_decimal(commission_rate, "commission_rate", minimum="0", maximum="100")
            )
        with self.transaction() as connection:
            row = connection.execute(
                "SELECT name, commission_rate FROM agents WHERE id = ?", (agent_id,)
            ).fetchone()
            if not row:
                raise DomainError("AGENT_NOT_FOUND", "Agent was not found.", 404)
            connection.execute(
                "UPDATE agents SET commission_rate = ? WHERE id = ?", (rate, agent_id)
            )
            self._audit(
                connection, actor, "Agent", agent_id, "RATE_UPDATED",
                before={"commission_rate": row["commission_rate"]},
                after={"commission_rate": rate},
            )
        return {"id": agent_id, "name": row["name"], "commission_rate": rate}

    def list_agents(self):
        with self.connection() as connection:
            return [
                dict(row)
                for row in connection.execute(
                    "SELECT id, name, commission_rate, active FROM agents ORDER BY name"
                ).fetchall()
            ]

    def create_customer(
        self, full_name, phone=None, email=None, actor="local-demo-operator"
    ):
        full_name = _text(full_name, "full_name")
        phone_value = _text(phone, "phone", required=False, maximum=80) or None
        email_value = _text(email, "email", required=False, maximum=254) or None
        normalized_phone = _normalized_phone(phone_value)
        normalized_email = _normalized_email(email_value)
        if not normalized_phone and not normalized_email:
            raise DomainError(
                "REQUIRED_CONTACT", "Provide a phone number or email address."
            )
        customer_id = _new_id()
        with self.transaction() as connection:
            matches = self._customer_matches(connection, normalized_phone, normalized_email)
            if matches:
                raise DomainError(
                    "DUPLICATE_CUSTOMER",
                    "A customer with this normalized phone or email already exists.",
                    409,
                    {"matches": matches},
                )
            connection.execute(
                """INSERT INTO customers
                   (id, full_name, phone, normalized_phone, email, normalized_email, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    customer_id, full_name, phone_value, normalized_phone,
                    email_value, normalized_email, _now(),
                ),
            )
            self._audit(
                connection, actor, "Customer", customer_id, "CREATED",
                after={
                    "full_name": full_name,
                    "phone": phone_value,
                    "email": email_value,
                },
            )
        return self.get_customer(customer_id)

    def _customer_matches(self, connection, phone, email):
        conditions = []
        values = []
        if phone:
            conditions.append("normalized_phone = ?")
            values.append(phone)
        if email:
            conditions.append("normalized_email = ?")
            values.append(email)
        if not conditions:
            return []
        rows = connection.execute(
            "SELECT id, full_name, phone, email FROM customers WHERE "
            + " OR ".join(conditions)
            + " ORDER BY full_name",
            values,
        ).fetchall()
        return [dict(row) for row in rows]

    def get_customer(self, customer_id):
        with self.connection() as connection:
            row = connection.execute(
                "SELECT id, full_name, phone, email, created_at FROM customers WHERE id = ?",
                (customer_id,),
            ).fetchone()
            if not row:
                raise DomainError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404)
            return dict(row)

    def list_customers(self):
        with self.connection() as connection:
            return [
                dict(row)
                for row in connection.execute(
                    "SELECT id, full_name, phone, email, created_at "
                    "FROM customers ORDER BY full_name"
                ).fetchall()
            ]

    def create_lead(
        self, customer_id, source, owner_label, agent_id=None,
        actor="local-demo-operator"
    ):
        customer_id = _text(customer_id, "customer_id", maximum=100)
        source = _text(source, "source")
        owner_label = _text(owner_label, "owner_label", maximum=100)
        lead_id = _new_id()
        with self.transaction() as connection:
            if not connection.execute(
                "SELECT 1 FROM customers WHERE id = ?", (customer_id,)
            ).fetchone():
                raise DomainError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404)
            if agent_id and not connection.execute(
                "SELECT 1 FROM agents WHERE id = ? AND active = 1", (agent_id,)
            ).fetchone():
                raise DomainError("AGENT_NOT_FOUND", "Active agent was not found.", 404)
            connection.execute(
                """INSERT INTO leads
                   (id, customer_id, source, owner_label, agent_id, created_at)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (lead_id, customer_id, source, owner_label, agent_id, _now()),
            )
            self._audit(
                connection, actor, "Lead", lead_id, "CREATED",
                after={
                    "customer_id": customer_id, "source": source,
                    "owner_label": owner_label, "agent_id": agent_id,
                },
            )
        return self.get_lead(lead_id)

    def update_lead(self, lead_id, actor="local-demo-operator", **updates):
        allowed = {"stage", "owner_label", "agent_id"}
        if not updates or set(updates) - allowed:
            raise DomainError("INVALID_FIELD", "Provide valid lead fields to update.")
        with self.transaction() as connection:
            row = connection.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
            if not row:
                raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
            before = dict(row)
            values = {}
            if "stage" in updates:
                stage = _text(updates["stage"], "stage").upper()
                if stage not in LEAD_STAGES:
                    raise DomainError("INVALID_STAGE", "Lead stage is not supported.")
                values["stage"] = stage
            if "owner_label" in updates:
                values["owner_label"] = _text(updates["owner_label"], "owner_label", maximum=100)
            if "agent_id" in updates:
                agent_id = updates["agent_id"] or None
                if agent_id and not connection.execute(
                    "SELECT 1 FROM agents WHERE id = ? AND active = 1", (agent_id,)
                ).fetchone():
                    raise DomainError("AGENT_NOT_FOUND", "Active agent was not found.", 404)
                values["agent_id"] = agent_id
            assignments = ", ".join(f"{key} = ?" for key in values)
            connection.execute(
                f"UPDATE leads SET {assignments} WHERE id = ?",
                list(values.values()) + [lead_id],
            )
            self._audit(
                connection, actor, "Lead", lead_id, "UPDATED",
                before=before, after=values,
            )
        return self.get_lead(lead_id)

    def get_lead(self, lead_id):
        with self.connection() as connection:
            row = connection.execute(
                """SELECT l.*, c.full_name AS customer_name, a.name AS agent_name
                   FROM leads l JOIN customers c ON c.id = l.customer_id
                   LEFT JOIN agents a ON a.id = l.agent_id WHERE l.id = ?""",
                (lead_id,),
            ).fetchone()
            if not row:
                raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
            return dict(row)

    def list_leads(self):
        with self.connection() as connection:
            rows = connection.execute(
                """SELECT l.*, c.full_name AS customer_name, a.name AS agent_name
                   FROM leads l JOIN customers c ON c.id = l.customer_id
                   LEFT JOIN agents a ON a.id = l.agent_id
                   ORDER BY l.created_at DESC"""
            ).fetchall()
            return [dict(row) for row in rows]

    def create_follow_up(
        self, lead_id, due_at, owner_label, status="OPEN", outcome="", notes="",
        actor="local-demo-operator"
    ):
        status = _text(status, "status").upper()
        if status not in FOLLOW_UP_STATUSES:
            raise DomainError("INVALID_STATUS", "Follow-up status is not supported.")
        if not due_at:
            raise DomainError("REQUIRED_FIELD", "due_at is required.")
        due_at = _timestamp(due_at, "due_at")
        owner_label = _text(owner_label, "owner_label", maximum=100)
        follow_up_id = _new_id()
        with self.transaction() as connection:
            if not connection.execute("SELECT 1 FROM leads WHERE id = ?", (lead_id,)).fetchone():
                raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
            connection.execute(
                """INSERT INTO follow_ups
                   (id, lead_id, due_at, owner_label, status, outcome, notes, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    follow_up_id, lead_id, due_at, owner_label, status,
                    _text(outcome, "outcome", required=False),
                    _text(notes, "notes", required=False, maximum=2000), _now(),
                ),
            )
            self._audit(connection, actor, "FollowUp", follow_up_id, "CREATED")
        return self.get_follow_up(follow_up_id)

    def get_follow_up(self, follow_up_id):
        with self.connection() as connection:
            row = connection.execute(
                "SELECT * FROM follow_ups WHERE id = ?", (follow_up_id,)
            ).fetchone()
            if not row:
                raise DomainError("FOLLOW_UP_NOT_FOUND", "Follow-up was not found.", 404)
            return dict(row)

    def update_follow_up(self, follow_up_id, actor="local-demo-operator", **updates):
        allowed = {"due_at", "owner_label", "status", "outcome", "notes"}
        if not updates or set(updates) - allowed:
            raise DomainError("INVALID_FIELD", "Provide valid follow-up fields to update.")
        with self.transaction() as connection:
            row = connection.execute(
                "SELECT * FROM follow_ups WHERE id = ?", (follow_up_id,)
            ).fetchone()
            if not row:
                raise DomainError("FOLLOW_UP_NOT_FOUND", "Follow-up was not found.", 404)
            before = dict(row)
            values = {}
            for key, value in updates.items():
                if key == "due_at":
                    if not value:
                        raise DomainError("REQUIRED_FIELD", "due_at is required.")
                    values[key] = _timestamp(value, key)
                elif key == "owner_label":
                    values[key] = _text(value, key, maximum=100)
                elif key == "status":
                    status = _text(value, key).upper()
                    if status not in FOLLOW_UP_STATUSES:
                        raise DomainError("INVALID_STATUS", "Follow-up status is not supported.")
                    values[key] = status
                else:
                    values[key] = _text(value, key, required=False, maximum=2000)
            assignments = ", ".join(f"{key} = ?" for key in values)
            connection.execute(
                f"UPDATE follow_ups SET {assignments} WHERE id = ?",
                list(values.values()) + [follow_up_id],
            )
            self._audit(
                connection, actor, "FollowUp", follow_up_id, "UPDATED",
                before=before, after=values,
            )
        return self.get_follow_up(follow_up_id)

    def create_site_visit(
        self, lead_id, scheduled_at, owner_label, status="SCHEDULED",
        outcome="", notes="", actor="local-demo-operator"
    ):
        status = _text(status, "status").upper()
        if status not in VISIT_STATUSES:
            raise DomainError("INVALID_STATUS", "Site-visit status is not supported.")
        if not scheduled_at:
            raise DomainError("REQUIRED_FIELD", "scheduled_at is required.")
        visit_id = _new_id()
        with self.transaction() as connection:
            if not connection.execute("SELECT 1 FROM leads WHERE id = ?", (lead_id,)).fetchone():
                raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
            connection.execute(
                """INSERT INTO site_visits
                   (id, lead_id, scheduled_at, owner_label, status, outcome, notes, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    visit_id, lead_id, _timestamp(scheduled_at, "scheduled_at"),
                    _text(owner_label, "owner_label", maximum=100), status,
                    _text(outcome, "outcome", required=False),
                    _text(notes, "notes", required=False, maximum=2000), _now(),
                ),
            )
            self._audit(connection, actor, "SiteVisit", visit_id, "CREATED")
        return self.get_site_visit(visit_id)

    def update_site_visit(
        self, visit_id, actor="local-demo-operator", **updates
    ):
        allowed = {"scheduled_at", "owner_label", "status", "outcome", "notes"}
        if not updates or set(updates) - allowed:
            raise DomainError("INVALID_FIELD", "Provide valid site-visit fields to update.")
        with self.transaction() as connection:
            row = connection.execute(
                "SELECT * FROM site_visits WHERE id = ?", (visit_id,)
            ).fetchone()
            if not row:
                raise DomainError("SITE_VISIT_NOT_FOUND", "Site visit was not found.", 404)
            before = dict(row)
            values = {}
            for key, value in updates.items():
                if key == "scheduled_at":
                    values[key] = _timestamp(value, key)
                elif key == "owner_label":
                    values[key] = _text(value, key, maximum=100)
                elif key == "status":
                    status = _text(value, key).upper()
                    if status not in VISIT_STATUSES:
                        raise DomainError("INVALID_STATUS", "Site-visit status is not supported.")
                    values[key] = status
                else:
                    values[key] = _text(value, key, required=False, maximum=2000)
            assignments = ", ".join(f"{key} = ?" for key in values)
            connection.execute(
                f"UPDATE site_visits SET {assignments} WHERE id = ?",
                list(values.values()) + [visit_id],
            )
            self._audit(
                connection, actor, "SiteVisit", visit_id, "UPDATED",
                before=before, after=values,
            )
        return self.get_site_visit(visit_id)

    def get_site_visit(self, visit_id):
        with self.connection() as connection:
            row = connection.execute(
                "SELECT * FROM site_visits WHERE id = ?", (visit_id,)
            ).fetchone()
            if not row:
                raise DomainError("SITE_VISIT_NOT_FOUND", "Site visit was not found.", 404)
            return dict(row)

    def get_lead_activity(self, lead_id):
        with self.connection() as connection:
            if not connection.execute("SELECT 1 FROM leads WHERE id = ?", (lead_id,)).fetchone():
                raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
            follow_ups = connection.execute(
                "SELECT * FROM follow_ups WHERE lead_id = ? ORDER BY due_at", (lead_id,)
            ).fetchall()
            visits = connection.execute(
                "SELECT * FROM site_visits WHERE lead_id = ? ORDER BY scheduled_at", (lead_id,)
            ).fetchall()
            return {
                "lead_id": lead_id,
                "follow_ups": [dict(row) for row in follow_ups],
                "site_visits": [dict(row) for row in visits],
            }

    def _required_approval_role(self, discount, manager, owner, maximum):
        discount = Decimal(str(discount))
        manager = Decimal(str(manager))
        owner = Decimal(str(owner))
        maximum = Decimal(str(maximum))
        if discount <= manager:
            return None
        if discount <= owner:
            return "MANAGER"
        if discount <= maximum:
            return "OWNER"
        return None

    def _quote_event_status(self, connection, quote_id, version):
        row = connection.execute(
            """SELECT event_type FROM quote_version_events
               WHERE quote_id = ? AND version = ? ORDER BY rowid DESC LIMIT 1""",
            (quote_id, version),
        ).fetchone()
        return row["event_type"] if row else None

    def _quote_response(self, connection, quote_id, version):
        row = connection.execute(
            """SELECT q.lead_id, q.customer_id, q.plot_id, qv.*
               FROM quotations q JOIN quotation_versions qv ON qv.quote_id = q.id
               WHERE q.id = ? AND qv.version = ?""",
            (quote_id, version),
        ).fetchone()
        if not row:
            raise DomainError("QUOTE_NOT_FOUND", "Quotation version was not found.", 404)
        role = self._required_approval_role(
            row["discount_percent"],
            row["manager_threshold_snapshot"],
            row["owner_threshold_snapshot"],
            row["maximum_discount_snapshot"],
        )
        status = self._quote_event_status(connection, quote_id, version)
        if status == "REJECTED_LIMIT":
            status = "REJECTED"
        approval = connection.execute(
            """SELECT decision, actor_label, reason, decided_at FROM approvals
               WHERE quote_id = ? AND version = ? ORDER BY rowid DESC LIMIT 1""",
            (quote_id, version),
        ).fetchone()
        return {
            "id": quote_id,
            "version": version,
            "lead_id": row["lead_id"],
            "customer_id": row["customer_id"],
            "plot_id": row["plot_id"],
            "plot_number": row["plot_number_snapshot"],
            "location": row["location_snapshot"],
            "facing": row["facing_snapshot"],
            "length_ft": row["length_ft_snapshot"],
            "width_ft": row["width_ft_snapshot"],
            "area_sqft": row["area_sqft_snapshot"],
            "property_type": row["property_type_snapshot"],
            "price_per_sqft": format_minor_units(row["price_per_sqft_minor"]),
            "list_base_price": format_minor_units(row["list_price_minor"]),
            "agreed_base_price": format_minor_units(row["agreed_price_minor"]),
            "discount_percent": format_decimal(Decimal(row["discount_percent"])),
            "tax_amount": format_minor_units(row["tax_minor"]),
            "statutory_fee_amount": format_minor_units(row["statutory_fee_minor"]),
            "required_approval_role": role,
            "status": status,
            "approval": dict(approval) if approval else None,
            "created_at": row["created_at"],
        }

    def _insert_quote_version(
        self, connection, quote_id, version, lead_id, customer_id, plot_id,
        discount, actor, tax_minor=0, statutory_fee_minor=0
    ):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        lead_id = _text(lead_id, "lead_id", maximum=100)
        customer_id = _text(customer_id, "customer_id", maximum=100)
        plot_id = _text(plot_id, "plot_id", maximum=100)
        plot = connection.execute(
            "SELECT * FROM plots WHERE id = ?", (plot_id,)
        ).fetchone()
        if not plot or not plot["active"] or plot["availability"] == "INACTIVE":
            raise DomainError("PLOT_NOT_AVAILABLE", "An active plot is required for a quote.", 409)
        if not connection.execute("SELECT 1 FROM leads WHERE id = ?", (lead_id,)).fetchone():
            raise DomainError("LEAD_NOT_FOUND", "Lead was not found.", 404)
        lead = connection.execute(
            "SELECT customer_id FROM leads WHERE id = ?", (lead_id,)
        ).fetchone()
        if lead["customer_id"] != customer_id:
            raise DomainError(
                "CUSTOMER_LEAD_MISMATCH", "Quotation customer must match the selected lead."
            )
        settings = self._settings(connection)
        discount_value = parse_decimal(
            discount, "discount_percent", minimum="0", maximum="100"
        )
        if discount_value >= Decimal("100"):
            raise DomainError("INVALID_DISCOUNT", "Discount must be less than 100%.")
        discount_text = format_decimal(discount_value)
        agreed_minor = discounted_price_minor(plot["base_price_minor"], discount_value)
        if agreed_minor <= 0:
            raise DomainError("INVALID_PRICE", "Agreed quotation price must be greater than zero.")
        required_role = self._required_approval_role(
            discount_text,
            settings["discount_manager_threshold"],
            settings["discount_owner_threshold"],
            settings["discount_maximum"],
        )
        rejected = discount_value > Decimal(settings["discount_maximum"])
        connection.execute(
            """INSERT INTO quotation_versions
               (quote_id, version, plot_number_snapshot, location_snapshot,
                facing_snapshot, length_ft_snapshot, width_ft_snapshot,
                area_sqft_snapshot, property_type_snapshot, price_per_sqft_minor,
                list_price_minor, agreed_price_minor, discount_percent,
                manager_threshold_snapshot, owner_threshold_snapshot,
                maximum_discount_snapshot, tax_minor, statutory_fee_minor, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                quote_id, version, plot["plot_number"], plot["location"], plot["facing"],
                plot["length_ft"], plot["width_ft"], plot["area_sqft"],
                plot["property_type"], plot["price_per_sqft_minor"],
                plot["base_price_minor"], agreed_minor, discount_text,
                settings["discount_manager_threshold"], settings["discount_owner_threshold"],
                settings["discount_maximum"], tax_minor, statutory_fee_minor, _now(),
            ),
        )
        connection.execute(
            """INSERT INTO quote_version_events
               (id, quote_id, version, event_type, actor_label, occurred_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                _new_id(), quote_id, version,
                "REJECTED_LIMIT" if rejected else "ISSUED",
                _actor(actor), _now(),
            ),
        )
        self._audit(
            connection, actor, "QuotationVersion", f"{quote_id}:{version}",
            "REJECTED" if rejected else "ISSUED",
            after={
                "discount_percent": discount_text,
                "tax_minor": tax_minor,
                "statutory_fee_minor": statutory_fee_minor,
                "required_approval_role": required_role,
                "list_price_minor": plot["base_price_minor"],
                "agreed_price_minor": agreed_minor,
            },
            reason="Discount exceeds configured maximum." if rejected else "",
        )
        return self._quote_response(connection, quote_id, version)

    def create_quote(
        self, lead_id, customer_id, plot_id, discount_percent,
        actor="local-demo-operator", tax_amount="0", statutory_fee_amount="0"
    ):
        lead_id = _text(lead_id, "lead_id", maximum=100)
        customer_id = _text(customer_id, "customer_id", maximum=100)
        plot_id = _text(plot_id, "plot_id", maximum=100)
        quote_id = _new_id()
        tax_value = parse_decimal(tax_amount, "tax_amount", minimum="0")
        fee_value = parse_decimal(statutory_fee_amount, "statutory_fee_amount", minimum="0")
        tax_minor = to_minor_units(tax_value)
        statutory_fee_minor = to_minor_units(fee_value)
        with self.transaction() as connection:
            connection.execute(
                """INSERT INTO quotations (id, lead_id, customer_id, plot_id, created_at)
                   VALUES (?, ?, ?, ?, ?)""",
                (quote_id, lead_id, customer_id, plot_id, _now()),
            )
            result = self._insert_quote_version(
                connection, quote_id, 1, lead_id, customer_id, plot_id,
                discount_percent, actor, tax_minor, statutory_fee_minor,
            )
            self._audit(
                connection, actor, "Quotation", quote_id, "CREATED",
                after={"lead_id": lead_id, "customer_id": customer_id, "plot_id": plot_id},
            )
        return result

    def create_quote_version(
        self, quote_id, discount_percent, actor="local-demo-operator",
        tax_amount=None, statutory_fee_amount=None
    ):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        with self.transaction() as connection:
            quote = connection.execute(
                "SELECT * FROM quotations WHERE id = ?", (quote_id,)
            ).fetchone()
            if not quote:
                raise DomainError("QUOTE_NOT_FOUND", "Quotation was not found.", 404)
            old = connection.execute(
                """SELECT version, tax_minor, statutory_fee_minor
                   FROM quotation_versions WHERE quote_id = ?
                   ORDER BY version DESC LIMIT 1""",
                (quote_id,),
            ).fetchone()
            version = int(old["version"]) + 1 if old else 1
            tax_minor = (
                old["tax_minor"] if tax_amount is None
                else to_minor_units(parse_decimal(tax_amount, "tax_amount", minimum="0"))
            ) if old else to_minor_units(parse_decimal(tax_amount or "0", "tax_amount", minimum="0"))
            statutory_fee_minor = (
                old["statutory_fee_minor"] if statutory_fee_amount is None
                else to_minor_units(
                    parse_decimal(
                        statutory_fee_amount, "statutory_fee_amount", minimum="0"
                    )
                )
            ) if old else to_minor_units(
                parse_decimal(
                    statutory_fee_amount or "0", "statutory_fee_amount", minimum="0"
                )
            )
            if old:
                old_status = self._quote_event_status(connection, quote_id, old["version"])
                if old_status in {"ISSUED", "ACCEPTED"}:
                    connection.execute(
                        """INSERT INTO quote_version_events
                           (id, quote_id, version, event_type, actor_label, occurred_at)
                           VALUES (?, ?, ?, 'SUPERSEDED', ?, ?)""",
                        (_new_id(), quote_id, old["version"], _actor(actor), _now()),
                    )
            result = self._insert_quote_version(
                connection, quote_id, version, quote["lead_id"],
                quote["customer_id"], quote["plot_id"], discount_percent, actor,
                tax_minor, statutory_fee_minor,
            )
        return result

    def get_quote(self, quote_id, version=None):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        if version is not None:
            version = _positive_integer(version, "version")
        with self.connection() as connection:
            if version is None:
                row = connection.execute(
                    """SELECT version FROM quotation_versions WHERE quote_id = ?
                       ORDER BY version DESC LIMIT 1""",
                    (quote_id,),
                ).fetchone()
                if not row:
                    raise DomainError("QUOTE_NOT_FOUND", "Quotation was not found.", 404)
                version = row["version"]
            return self._quote_response(connection, quote_id, version)

    def list_quotes(self):
        with self.connection() as connection:
            quote_rows = connection.execute(
                "SELECT id FROM quotations ORDER BY created_at DESC"
            ).fetchall()
            return [
                self._quote_response(
                    connection,
                    row["id"],
                    connection.execute(
                        "SELECT MAX(version) AS version FROM quotation_versions WHERE quote_id = ?",
                        (row["id"],),
                    ).fetchone()["version"],
                )
                for row in quote_rows
            ]

    def decide_quote_approval(
        self, quote_id, version, role, decision, actor="local-demo-operator", reason=""
    ):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        version = _positive_integer(version, "version")
        role = _text(role, "role").upper()
        decision = _text(decision, "decision").upper()
        actor = _actor(actor)
        if decision not in {"APPROVED", "REJECTED"}:
            raise DomainError("INVALID_DECISION", "Decision must be APPROVED or REJECTED.")
        with self.transaction() as connection:
            quote = self._quote_response(connection, quote_id, version)
            if quote["status"] != "ISSUED":
                raise DomainError("QUOTE_NOT_PENDING", "Only an issued quotation can be approved.", 409)
            required_role = quote["required_approval_role"]
            if not required_role:
                raise DomainError("APPROVAL_NOT_REQUIRED", "This quotation does not require approval.")
            if role != required_role:
                raise DomainError(
                    "WRONG_APPROVER_ROLE",
                    f"This quotation requires {required_role.lower()} approval.",
                    403,
                )
            try:
                approval_id = _new_id()
                connection.execute(
                    """INSERT INTO approvals
                       (id, quote_id, version, required_role, decision, actor_label, reason, decided_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        approval_id, quote_id, version, role, decision, actor,
                        _text(reason, "reason", required=False, maximum=1000), _now(),
                    ),
                )
            except sqlite3.IntegrityError as error:
                if "approvals.quote_id, approvals.version, approvals.required_role" in str(error):
                    raise DomainError("APPROVAL_ALREADY_RECORDED", "Approval is already recorded.", 409)
                raise
            self._audit(
                connection, actor, "QuotationVersion", f"{quote_id}:{version}",
                "APPROVAL_" + decision,
                after={"role": role, "decision": decision},
                reason=reason,
            )
            return self._quote_response(connection, quote_id, version)

    def accept_quote(self, quote_id, version, actor="local-demo-operator"):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        version = _positive_integer(version, "version")
        with self.transaction() as connection:
            quote = self._quote_response(connection, quote_id, version)
            if quote["status"] != "ISSUED":
                raise DomainError("QUOTE_NOT_ISSUED", "Only an issued quotation can be accepted.", 409)
            role = quote["required_approval_role"]
            if role:
                approval = connection.execute(
                    """SELECT decision FROM approvals
                       WHERE quote_id = ? AND version = ? AND required_role = ?""",
                    (quote_id, version, role),
                ).fetchone()
                if not approval or approval["decision"] != "APPROVED":
                    raise DomainError(
                        "APPROVAL_REQUIRED", "Required discount approval must be granted first.", 409
                    )
            connection.execute(
                """INSERT INTO quote_version_events
                   (id, quote_id, version, event_type, actor_label, occurred_at)
                   VALUES (?, ?, ?, 'ACCEPTED', ?, ?)""",
                (_new_id(), quote_id, version, _actor(actor), _now()),
            )
            self._audit(
                connection, actor, "QuotationVersion", f"{quote_id}:{version}", "ACCEPTED"
            )
            return self._quote_response(connection, quote_id, version)

    def create_booking(
        self, quote_id, quote_version, owner_label, lead_id=None,
        agent_id=None, actor="local-demo-operator"
    ):
        quote_id = _text(quote_id, "quote_id", maximum=100)
        quote_version = _positive_integer(quote_version, "quote_version")
        owner_label = _text(owner_label, "owner_label", maximum=100)
        booking_id = _new_id()
        with self.transaction() as connection:
            quote = self._quote_response(connection, quote_id, quote_version)
            if quote["status"] != "ACCEPTED":
                raise DomainError("QUOTE_NOT_ACCEPTED", "Booking requires an accepted quotation.", 409)
            if quote["required_approval_role"]:
                approval = connection.execute(
                    """SELECT decision FROM approvals
                       WHERE quote_id = ? AND version = ? AND required_role = ?""",
                    (quote_id, quote_version, quote["required_approval_role"]),
                ).fetchone()
                if not approval or approval["decision"] != "APPROVED":
                    raise DomainError("APPROVAL_REQUIRED", "Discount approval is required.", 409)
            selected_lead = lead_id or quote["lead_id"]
            if selected_lead != quote["lead_id"]:
                raise DomainError("LEAD_QUOTE_MISMATCH", "Booking lead must match the quotation.")
            lead = connection.execute(
                "SELECT customer_id, agent_id FROM leads WHERE id = ?", (selected_lead,)
            ).fetchone()
            if not lead or lead["customer_id"] != quote["customer_id"]:
                raise DomainError("LEAD_NOT_FOUND", "Quotation lead was not found.", 404)
            agent_id = agent_id or lead["agent_id"]
            if agent_id and not connection.execute(
                "SELECT 1 FROM agents WHERE id = ? AND active = 1", (agent_id,)
            ).fetchone():
                raise DomainError("AGENT_NOT_FOUND", "Active agent was not found.", 404)
            connection.execute(
                """INSERT INTO bookings
                   (id, customer_id, plot_id, quote_id, quote_version, lead_id, agent_id,
                    owner_label, status, net_booking_value_minor, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)""",
                (
                    booking_id, quote["customer_id"], quote["plot_id"], quote_id,
                    quote_version, selected_lead, agent_id, owner_label,
                    int(Decimal(quote["agreed_base_price"]) * 100), _now(),
                ),
            )
            self._audit(
                connection, actor, "Booking", booking_id, "REQUEST_CREATED",
                after={
                    "customer_id": quote["customer_id"], "plot_id": quote["plot_id"],
                    "quote_id": quote_id, "quote_version": int(quote_version),
                    "agent_id": agent_id,
                },
            )
        return self.get_booking(booking_id)

    def get_booking(self, booking_id):
        with self.connection() as connection:
            row = connection.execute(
                """SELECT b.*, c.full_name AS customer_name, p.plot_number,
                          a.name AS agent_name
                   FROM bookings b JOIN customers c ON c.id = b.customer_id
                   JOIN plots p ON p.id = b.plot_id
                   LEFT JOIN agents a ON a.id = b.agent_id
                   WHERE b.id = ?""",
                (booking_id,),
            ).fetchone()
            if not row:
                raise DomainError("BOOKING_NOT_FOUND", "Booking was not found.", 404)
            result = dict(row)
            result["net_booking_value"] = format_minor_units(result.pop("net_booking_value_minor"))
            receipts = connection.execute(
                """SELECT COALESCE(SUM(amount_minor), 0) AS total FROM advance_receipts
                   WHERE booking_id = ? AND status = 'RECEIVED'""",
                (booking_id,),
            ).fetchone()["total"]
            result["advances_received"] = format_minor_units(receipts)
            return result

    def list_bookings(self):
        with self.connection() as connection:
            ids = connection.execute(
                "SELECT id FROM bookings ORDER BY created_at DESC"
            ).fetchall()
        return [self.get_booking(row["id"]) for row in ids]

    def required_advance_minor(self, booking_id):
        booking_id = _text(booking_id, "booking_id", maximum=100)
        with self.connection() as connection:
            booking = connection.execute(
                "SELECT net_booking_value_minor FROM bookings WHERE id = ?", (booking_id,)
            ).fetchone()
            if not booking:
                raise DomainError("BOOKING_NOT_FOUND", "Booking was not found.", 404)
            settings = self._settings(connection)
            return percentage_amount_minor(
                booking["net_booking_value_minor"], settings["minimum_advance_percent"]
            )

    def record_advance(
        self, booking_id, amount, method, reference="", received_at=None,
        actor="local-demo-operator"
    ):
        booking_id = _text(booking_id, "booking_id", maximum=100)
        amount_value = parse_decimal(amount, "amount", minimum="0", allow_zero=False)
        amount_minor = to_minor_units(amount_value)
        method = _text(method, "method", maximum=80)
        reference = _text(reference, "reference", required=False, maximum=120)
        receipt_id = _new_id()
        with self.transaction() as connection:
            booking = connection.execute(
                "SELECT status FROM bookings WHERE id = ?", (booking_id,)
            ).fetchone()
            if not booking:
                raise DomainError("BOOKING_NOT_FOUND", "Booking was not found.", 404)
            if booking["status"] == "CANCELLED":
                raise DomainError("BOOKING_CANCELLED", "Cannot record an advance on a cancelled booking.", 409)
            connection.execute(
                """INSERT INTO advance_receipts
                   (id, booking_id, amount_minor, received_at, method, reference, actor_label)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    receipt_id, booking_id, amount_minor,
                    _timestamp(received_at, "received_at"), method, reference, _actor(actor),
                ),
            )
            self._audit(
                connection, actor, "AdvanceReceipt", receipt_id, "RECEIVED",
                after={"booking_id": booking_id, "amount": format_minor_units(amount_minor)},
            )
        return {"id": receipt_id, "booking_id": booking_id, "amount": format_minor_units(amount_minor)}

    def confirm_booking(self, booking_id, actor="local-demo-operator"):
        booking_id = _text(booking_id, "booking_id", maximum=100)
        actor = _actor(actor)
        try:
            with self.transaction() as connection:
                booking = connection.execute(
                    "SELECT * FROM bookings WHERE id = ?", (booking_id,)
                ).fetchone()
                if not booking:
                    raise DomainError("BOOKING_NOT_FOUND", "Booking was not found.", 404)
                if booking["status"] != "DRAFT":
                    raise DomainError("BOOKING_NOT_DRAFT", "Only a draft booking can be confirmed.", 409)
                plot = connection.execute(
                    "SELECT active, availability FROM plots WHERE id = ?", (booking["plot_id"],)
                ).fetchone()
                if not plot or not plot["active"] or plot["availability"] != "AVAILABLE":
                    raise DomainError("PLOT_UNAVAILABLE", "Plot is not currently available.", 409)
                quote = self._quote_response(
                    connection, booking["quote_id"], booking["quote_version"]
                )
                if quote["status"] != "ACCEPTED":
                    raise DomainError("QUOTE_NOT_ACCEPTED", "Booking quotation is not accepted.", 409)
                role = quote["required_approval_role"]
                if role:
                    approval = connection.execute(
                        """SELECT decision FROM approvals
                           WHERE quote_id = ? AND version = ? AND required_role = ?""",
                        (booking["quote_id"], booking["quote_version"], role),
                    ).fetchone()
                    if not approval or approval["decision"] != "APPROVED":
                        raise DomainError("APPROVAL_REQUIRED", "Required discount approval is missing.", 409)
                received = connection.execute(
                    """SELECT COALESCE(SUM(amount_minor), 0) AS total FROM advance_receipts
                       WHERE booking_id = ? AND status = 'RECEIVED'""",
                    (booking_id,),
                ).fetchone()["total"]
                settings = self._settings(connection)
                minimum = percentage_amount_minor(
                    booking["net_booking_value_minor"], settings["minimum_advance_percent"]
                )
                if received < minimum:
                    raise DomainError(
                        "INSUFFICIENT_ADVANCE",
                        "Received advance is below the configured minimum.",
                        409,
                        {
                            "required": format_minor_units(minimum),
                            "received": format_minor_units(received),
                        },
                    )
                confirmed_at = _now()
                connection.execute(
                    """UPDATE bookings SET status = 'CONFIRMED', confirmed_at = ?
                       WHERE id = ? AND status = 'DRAFT'""",
                    (confirmed_at, booking_id),
                )
                connection.execute(
                    "UPDATE plots SET availability = 'BOOKED' WHERE id = ?",
                    (booking["plot_id"],),
                )
                if booking["agent_id"]:
                    agent = connection.execute(
                        "SELECT commission_rate FROM agents WHERE id = ?",
                        (booking["agent_id"],),
                    ).fetchone()
                    rate = agent["commission_rate"] or settings["commission_default_rate"]
                    commission_id = _new_id()
                    commission_minor = commission_amount_minor(
                        booking["net_booking_value_minor"], rate
                    )
                    connection.execute(
                        """INSERT INTO commissions
                           (id, booking_id, agent_id, net_booking_value_minor,
                            rate_snapshot, commission_amount_minor, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?)""",
                        (
                            commission_id, booking_id, booking["agent_id"],
                            booking["net_booking_value_minor"], format_decimal(Decimal(rate)),
                            commission_minor, confirmed_at,
                        ),
                    )
                    connection.execute(
                        """INSERT INTO commission_events
                           (id, commission_id, event_type, amount_minor, actor_label,
                            reason, occurred_at)
                           VALUES (?, ?, 'ACCRUAL', ?, ?, '', ?)""",
                        (_new_id(), commission_id, commission_minor, actor, confirmed_at),
                    )
                    self._audit(
                        connection, actor, "Commission", commission_id, "ACCRUED",
                        after={
                            "net_booking_value": format_minor_units(
                                booking["net_booking_value_minor"]
                            ),
                            "rate_snapshot": format_decimal(Decimal(rate)),
                            "commission_amount": format_minor_units(commission_minor),
                        },
                    )
                if booking["lead_id"]:
                    connection.execute(
                        "UPDATE leads SET stage = 'BOOKED' WHERE id = ?",
                        (booking["lead_id"],),
                    )
                self._audit(
                    connection, actor, "Booking", booking_id, "CONFIRMED",
                    after={
                        "confirmed_at": confirmed_at,
                        "net_booking_value": format_minor_units(
                            booking["net_booking_value_minor"]
                        ),
                    },
                )
        except sqlite3.IntegrityError as error:
            if "ux_bookings_one_active_per_plot" in str(error) or "bookings.plot_id" in str(error):
                raise DomainError(
                    "PLOT_UNAVAILABLE", "Another booking has already confirmed this plot.", 409
                )
            raise
        return self.get_booking(booking_id)

    def get_commission_for_booking(self, booking_id):
        booking_id = _text(booking_id, "booking_id", maximum=100)
        with self.connection() as connection:
            row = connection.execute(
                "SELECT id FROM commissions WHERE booking_id = ?", (booking_id,)
            ).fetchone()
            return self._commission_summary(connection, row["id"]) if row else None

    def get_commission(self, commission_id):
        commission_id = _text(commission_id, "commission_id", maximum=100)
        with self.connection() as connection:
            return self._commission_summary(connection, commission_id)

    def _commission_summary(self, connection, commission_id):
        row = connection.execute(
            """SELECT c.*, b.status AS booking_status, a.name AS agent_name
               FROM commissions c JOIN bookings b ON b.id = c.booking_id
               JOIN agents a ON a.id = c.agent_id WHERE c.id = ?""",
            (commission_id,),
        ).fetchone()
        if not row:
            raise DomainError("COMMISSION_NOT_FOUND", "Commission was not found.", 404)
        sums = connection.execute(
            """SELECT
                 COALESCE(SUM(CASE WHEN event_type = 'PAYOUT' THEN amount_minor ELSE 0 END), 0) AS paid,
                 COALESCE(SUM(CASE WHEN event_type = 'UNPAID_REVERSAL' THEN amount_minor ELSE 0 END), 0) AS reversed,
                 COALESCE(SUM(CASE WHEN event_type = 'OFFSET' THEN amount_minor ELSE 0 END), 0) AS offsets
               FROM commission_events WHERE commission_id = ?""",
            (commission_id,),
        ).fetchone()
        recovery = connection.execute(
            """SELECT
                 COALESCE(SUM(CASE WHEN event_type = 'DUE' THEN amount_minor ELSE 0 END), 0) AS due,
                 COALESCE(SUM(CASE WHEN event_type IN ('REPAYMENT', 'OFFSET')
                                   THEN amount_minor ELSE 0 END), 0) AS settled
               FROM recovery_events WHERE commission_id = ?""",
            (commission_id,),
        ).fetchone()
        paid = int(sums["paid"])
        reversed = int(sums["reversed"])
        offsets = int(sums["offsets"])
        accrued = int(row["commission_amount_minor"])
        payable = 0
        if row["approval_status"] == "APPROVED" and row["booking_status"] == "CONFIRMED":
            payable = max(0, accrued - paid - reversed - offsets)
        due = int(recovery["due"])
        settled = int(recovery["settled"])
        return {
            "id": row["id"],
            "booking_id": row["booking_id"],
            "agent_id": row["agent_id"],
            "agent_name": row["agent_name"],
            "net_booking_value": format_minor_units(row["net_booking_value_minor"]),
            "rate_snapshot": format_decimal(Decimal(row["rate_snapshot"])),
            "commission_amount": format_minor_units(accrued),
            "approval_status": row["approval_status"],
            "booking_status": row["booking_status"],
            "paid_total": format_minor_units(paid),
            "unpaid_reversal_total": format_minor_units(reversed),
            "offset_total": format_minor_units(offsets),
            "approved_payable": format_minor_units(payable),
            "recovery_due": format_minor_units(due),
            "recovery_settled": format_minor_units(settled),
            "recovery_outstanding": format_minor_units(max(0, due - settled)),
            "created_at": row["created_at"],
        }

    def list_commissions(self):
        with self.connection() as connection:
            ids = connection.execute(
                "SELECT id FROM commissions ORDER BY created_at DESC"
            ).fetchall()
            return [self._commission_summary(connection, row["id"]) for row in ids]

    def approve_commission(
        self, commission_id, actor="local-demo-operator", decision="APPROVED", reason=""
    ):
        commission_id = _text(commission_id, "commission_id", maximum=100)
        decision = _text(decision, "decision").upper()
        if decision not in {"APPROVED", "REJECTED"}:
            raise DomainError("INVALID_DECISION", "Decision must be APPROVED or REJECTED.")
        with self.transaction() as connection:
            summary = self._commission_summary(connection, commission_id)
            if summary["booking_status"] != "CONFIRMED":
                raise DomainError("BOOKING_NOT_ACTIVE", "Only an active booking commission can be decided.", 409)
            if summary["approval_status"] != "PENDING":
                raise DomainError("COMMISSION_ALREADY_DECIDED", "Commission has already been decided.", 409)
            status = decision
            connection.execute(
                "UPDATE commissions SET approval_status = ? WHERE id = ?",
                (status, commission_id),
            )
            connection.execute(
                """INSERT INTO commission_events
                   (id, commission_id, event_type, amount_minor, actor_label, reason, occurred_at)
                   VALUES (?, ?, ?, 0, ?, ?, ?)""",
                (
                    _new_id(), commission_id,
                    "APPROVAL" if decision == "APPROVED" else "REJECTION",
                    _actor(actor), _text(reason, "reason", required=False, maximum=1000), _now(),
                ),
            )
            self._audit(
                connection, actor, "Commission", commission_id, decision,
                before={"approval_status": "PENDING"}, after={"approval_status": decision},
                reason=reason,
            )
        return self.get_commission(commission_id)

    def pay_commission(
        self, commission_id, amount, actor="local-demo-operator", reason=""
    ):
        commission_id = _text(commission_id, "commission_id", maximum=100)
        amount_value = parse_decimal(amount, "amount", minimum="0", allow_zero=False)
        amount_minor = to_minor_units(amount_value)
        with self.transaction() as connection:
            summary = self._commission_summary(connection, commission_id)
            if summary["booking_status"] != "CONFIRMED":
                raise DomainError("BOOKING_NOT_ACTIVE", "Commission booking is not active.", 409)
            if summary["approval_status"] != "APPROVED":
                raise DomainError("COMMISSION_NOT_APPROVED", "Commission must be approved before payout.", 409)
            payable_minor = int(Decimal(summary["approved_payable"]) * 100)
            if amount_minor > payable_minor:
                raise DomainError(
                    "PAYOUT_EXCEEDS_BALANCE",
                    "Payout exceeds the approved commission balance.",
                    409,
                    {"payable": summary["approved_payable"]},
                )
            event_id = _new_id()
            connection.execute(
                """INSERT INTO commission_events
                   (id, commission_id, event_type, amount_minor, actor_label, reason, occurred_at)
                   VALUES (?, ?, 'PAYOUT', ?, ?, ?, ?)""",
                (
                    event_id, commission_id, amount_minor, _actor(actor),
                    _text(reason, "reason", required=False, maximum=1000), _now(),
                ),
            )
            self._audit(
                connection, actor, "Commission", commission_id, "PAYOUT",
                after={"amount": format_minor_units(amount_minor)},
                reason=reason,
            )
        return self.get_commission(commission_id)

    def cancel_booking(self, booking_id, reason, actor="local-demo-operator"):
        booking_id = _text(booking_id, "booking_id", maximum=100)
        reason = _text(reason, "reason", maximum=1000)
        with self.transaction() as connection:
            booking = connection.execute(
                "SELECT * FROM bookings WHERE id = ?", (booking_id,)
            ).fetchone()
            if not booking:
                raise DomainError("BOOKING_NOT_FOUND", "Booking was not found.", 404)
            if booking["status"] != "CONFIRMED":
                raise DomainError("BOOKING_NOT_CONFIRMED", "Only an active confirmed booking can be cancelled.", 409)
            cancelled_at = _now()
            connection.execute(
                """UPDATE bookings SET status = 'CANCELLED', cancelled_at = ?,
                   cancellation_reason = ? WHERE id = ?""",
                (cancelled_at, reason, booking_id),
            )
            plot = connection.execute(
                "SELECT active FROM plots WHERE id = ?", (booking["plot_id"],)
            ).fetchone()
            connection.execute(
                "UPDATE plots SET availability = ? WHERE id = ?",
                ("AVAILABLE" if plot["active"] else "INACTIVE", booking["plot_id"]),
            )
            commission = connection.execute(
                "SELECT * FROM commissions WHERE booking_id = ?", (booking_id,)
            ).fetchone()
            if commission:
                summary = self._commission_summary(connection, commission["id"])
                paid_minor = int(Decimal(summary["paid_total"]) * 100)
                offsets_minor = int(Decimal(summary["offset_total"]) * 100)
                remaining = max(
                    0, commission["commission_amount_minor"] - paid_minor - offsets_minor
                )
                if remaining:
                    connection.execute(
                        """INSERT INTO commission_events
                           (id, commission_id, event_type, amount_minor, actor_label,
                            reason, occurred_at)
                           VALUES (?, ?, 'UNPAID_REVERSAL', ?, ?, ?, ?)""",
                        (
                            _new_id(), commission["id"], remaining, _actor(actor),
                            reason, cancelled_at,
                        ),
                    )
                if paid_minor:
                    connection.execute(
                        """INSERT INTO recovery_events
                           (id, commission_id, event_type, amount_minor, actor_label,
                            reason, occurred_at)
                           VALUES (?, ?, 'DUE', ?, ?, ?, ?)""",
                        (
                            _new_id(), commission["id"], paid_minor, _actor(actor),
                            reason, cancelled_at,
                        ),
                    )
            self._audit(
                connection, actor, "Booking", booking_id, "CANCELLED",
                before={"status": "CONFIRMED"},
                after={"status": "CANCELLED", "cancelled_at": cancelled_at},
                reason=reason,
            )
        return self.get_booking(booking_id)

    def repay_recovery(
        self, commission_id, amount, actor="local-demo-operator", reason=""
    ):
        commission_id = _text(commission_id, "commission_id", maximum=100)
        amount_value = parse_decimal(amount, "amount", minimum="0", allow_zero=False)
        amount_minor = to_minor_units(amount_value)
        with self.transaction() as connection:
            summary = self._commission_summary(connection, commission_id)
            if summary["booking_status"] != "CANCELLED":
                raise DomainError("RECOVERY_NOT_DUE", "Recovery is only due for a cancelled booking.", 409)
            due_minor = int(Decimal(summary["recovery_outstanding"]) * 100)
            if amount_minor > due_minor:
                raise DomainError(
                    "RECOVERY_EXCEEDS_BALANCE",
                    "Recovery amount exceeds the outstanding balance.",
                    409,
                    {"outstanding": summary["recovery_outstanding"]},
                )
            connection.execute(
                """INSERT INTO recovery_events
                   (id, commission_id, event_type, amount_minor, actor_label, reason, occurred_at)
                   VALUES (?, ?, 'REPAYMENT', ?, ?, ?, ?)""",
                (
                    _new_id(), commission_id, amount_minor, _actor(actor),
                    _text(reason, "reason", required=False, maximum=1000), _now(),
                ),
            )
            self._audit(
                connection, actor, "CommissionRecovery", commission_id, "REPAYMENT",
                after={"amount": format_minor_units(amount_minor)},
                reason=reason,
            )
        return self.get_commission(commission_id)

    def offset_recovery(
        self, recovery_commission_id, future_commission_id, amount,
        actor="local-demo-operator", reason=""
    ):
        recovery_commission_id = _text(
            recovery_commission_id, "recovery_commission_id", maximum=100
        )
        future_commission_id = _text(
            future_commission_id, "future_commission_id", maximum=100
        )
        amount_value = parse_decimal(amount, "amount", minimum="0", allow_zero=False)
        amount_minor = to_minor_units(amount_value)
        reason = _text(reason, "reason", required=False, maximum=1000)
        actor = _actor(actor)
        with self.transaction() as connection:
            recovery_case = self._commission_summary(connection, recovery_commission_id)
            future_case = self._commission_summary(connection, future_commission_id)
            if recovery_case["booking_status"] != "CANCELLED":
                raise DomainError(
                    "RECOVERY_NOT_DUE", "Recovery offsets require a cancelled booking.", 409
                )
            if future_case["booking_status"] != "CONFIRMED":
                raise DomainError(
                    "OFFSET_TARGET_NOT_ACTIVE", "Offset target must be an active confirmed booking.", 409
                )
            if future_case["approval_status"] != "APPROVED":
                raise DomainError(
                    "OFFSET_TARGET_NOT_APPROVED", "Offset target commission must be approved.", 409
                )
            if recovery_case["agent_id"] != future_case["agent_id"]:
                raise DomainError(
                    "OFFSET_AGENT_MISMATCH",
                    "Recovery can only be offset against the same agent's commission.",
                    409,
                )
            recovery_balance = to_minor_units(recovery_case["recovery_outstanding"])
            payable_balance = to_minor_units(future_case["approved_payable"])
            if amount_minor > recovery_balance:
                raise DomainError(
                    "RECOVERY_EXCEEDS_BALANCE",
                    "Offset exceeds the outstanding recovery balance.",
                    409,
                    {"outstanding": recovery_case["recovery_outstanding"]},
                )
            if amount_minor > payable_balance:
                raise DomainError(
                    "OFFSET_EXCEEDS_PAYABLE",
                    "Offset exceeds the future commission payable.",
                    409,
                    {"payable": future_case["approved_payable"]},
                )

            offset_event_id = _new_id()
            connection.execute(
                """INSERT INTO commission_events
                   (id, commission_id, event_type, amount_minor, actor_label,
                    reason, occurred_at)
                   VALUES (?, ?, 'OFFSET', ?, ?, ?, ?)""",
                (
                    offset_event_id, future_commission_id, amount_minor, actor,
                    reason or "Recovery offset", _now(),
                ),
            )
            connection.execute(
                """INSERT INTO recovery_events
                   (id, commission_id, event_type, amount_minor, actor_label,
                    reason, future_commission_id, future_commission_event_id, occurred_at)
                   VALUES (?, ?, 'OFFSET', ?, ?, ?, ?, ?, ?)""",
                (
                    _new_id(), recovery_commission_id, amount_minor, actor,
                    reason, future_commission_id, offset_event_id, _now(),
                ),
            )
            self._audit(
                connection, actor, "CommissionRecovery", recovery_commission_id,
                "OFFSET",
                after={
                    "amount": format_minor_units(amount_minor),
                    "future_commission_id": future_commission_id,
                },
                reason=reason,
            )
        return {
            "recovery_commission": self.get_commission(recovery_commission_id),
            "future_commission": self.get_commission(future_commission_id),
        }

    def get_audit_events(self, limit=200):
        try:
            limit_value = int(limit)
        except (TypeError, ValueError):
            raise DomainError("INVALID_FIELD", "limit must be an integer.")
        if not 1 <= limit_value <= 1000:
            raise DomainError("INVALID_FIELD", "limit must be between 1 and 1000.")
        with self.connection() as connection:
            rows = connection.execute(
                "SELECT * FROM audit_events ORDER BY occurred_at DESC, rowid DESC LIMIT ?",
                (limit_value,),
            ).fetchall()
            return [dict(row) for row in rows]

    def get_dashboard(self, start_date=None, end_date=None):
        from .analytics import dashboard_metrics

        with self.connection() as connection:
            return dashboard_metrics(connection, start_date, end_date)

    def get_agent_performance(self, start_date=None, end_date=None):
        from .analytics import agent_performance

        with self.connection() as connection:
            return agent_performance(connection, start_date, end_date)
