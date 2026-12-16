import re
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from .errors import DomainError
from .money import format_minor_units


def _validate_period(start_date, end_date):
    for label, value in (("from", start_date), ("to", end_date)):
        if value is not None:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(value)):
                raise DomainError("INVALID_DATE", f"{label} must use YYYY-MM-DD format.")
            try:
                date.fromisoformat(str(value))
            except ValueError:
                raise DomainError("INVALID_DATE", f"{label} must use YYYY-MM-DD format.")
    if start_date and end_date and start_date > end_date:
        raise DomainError("INVALID_DATE_RANGE", "from must be on or before to.")


def _period_filter(column, start_date, end_date):
    clauses = []
    values = []
    if start_date:
        clauses.append(f"substr({column}, 1, 10) >= ?")
        values.append(start_date)
    if end_date:
        clauses.append(f"substr({column}, 1, 10) <= ?")
        values.append(end_date)
    return (" AND ".join(clauses), values)


def _where(base, period, params):
    return base + ((" AND " + period) if period else ""), params


def _conversion(numerator, denominator):
    rate = None
    if denominator:
        rate = format(
            (Decimal(numerator) * Decimal("100") / Decimal(denominator)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            ),
            "f",
        )
    return {
        "numerator": int(numerator),
        "denominator": int(denominator),
        "rate_percent": rate,
        "display": f"{rate}%" if rate is not None else "N/A (no eligible records)",
    }


def _commission_rows(connection):
    return connection.execute(
        """SELECT c.id, c.booking_id, c.agent_id, c.net_booking_value_minor,
                  c.commission_amount_minor, c.approval_status, b.status AS booking_status,
                  b.confirmed_at,
                  COALESCE(SUM(CASE WHEN ce.event_type = 'PAYOUT'
                                    THEN ce.amount_minor ELSE 0 END), 0) AS paid_minor,
                  COALESCE(SUM(CASE WHEN ce.event_type = 'UNPAID_REVERSAL'
                                    THEN ce.amount_minor ELSE 0 END), 0) AS reversed_minor,
                  COALESCE(SUM(CASE WHEN ce.event_type = 'OFFSET'
                                    THEN ce.amount_minor ELSE 0 END), 0) AS offset_minor
           FROM commissions c
           JOIN bookings b ON b.id = c.booking_id
           LEFT JOIN commission_events ce ON ce.commission_id = c.id
           GROUP BY c.id"""
    ).fetchall()


def dashboard_metrics(connection, start_date=None, end_date=None):
    _validate_period(start_date, end_date)
    now = datetime.now().astimezone().isoformat(timespec="seconds")

    lead_period, lead_params = _period_filter("l.created_at", start_date, end_date)
    lead_base, lead_values = _where("l.is_duplicate = 0", lead_period, lead_params)
    leads_total = connection.execute(
        f"SELECT COUNT(DISTINCT l.id) FROM leads l WHERE {lead_base}", lead_values
    ).fetchone()[0]
    customer_period, customer_params = _period_filter("created_at", start_date, end_date)
    customer_filter, customer_values = _where("1 = 1", customer_period, customer_params)
    unique_customers = connection.execute(
        f"SELECT COUNT(DISTINCT id) FROM customers WHERE {customer_filter}",
        customer_values,
    ).fetchone()[0]
    converted_leads = connection.execute(
        f"""SELECT COUNT(DISTINCT l.id) FROM leads l
            WHERE {lead_base}
              AND EXISTS (
                  SELECT 1 FROM bookings b
                  WHERE b.lead_id = l.id AND b.status = 'CONFIRMED'
              )""",
        lead_values,
    ).fetchone()[0]

    booking_period, booking_params = _period_filter("confirmed_at", start_date, end_date)
    booking_filter, booking_values = _where("status = 'CONFIRMED'", booking_period, booking_params)
    booking_counts = connection.execute(
        f"""SELECT COUNT(DISTINCT id) AS count,
                   COUNT(DISTINCT customer_id) AS customers,
                   COALESCE(SUM(net_booking_value_minor), 0) AS sales
            FROM bookings WHERE {booking_filter}""",
        booking_values,
    ).fetchone()

    visit_period, visit_params = _period_filter("scheduled_at", start_date, end_date)
    visit_filter, visit_values = _where("status = 'COMPLETED'", visit_period, visit_params)
    completed_visits = connection.execute(
        f"SELECT COUNT(DISTINCT id) FROM site_visits WHERE {visit_filter}",
        visit_values,
    ).fetchone()[0]

    available_plots = connection.execute(
        "SELECT COUNT(DISTINCT id) FROM plots WHERE active = 1 AND availability = 'AVAILABLE'"
    ).fetchone()[0]
    booked_plots = connection.execute(
        "SELECT COUNT(DISTINCT id) FROM plots WHERE active = 1 AND availability = 'BOOKED'"
    ).fetchone()[0]

    advance_period, advance_params = _period_filter("received_at", start_date, end_date)
    advance_filter, advance_values = _where("status = 'RECEIVED'", advance_period, advance_params)
    advances = connection.execute(
        f"SELECT COALESCE(SUM(amount_minor), 0) FROM advance_receipts WHERE {advance_filter}",
        advance_values,
    ).fetchone()[0]

    commission_rows = _commission_rows(connection)
    pending_approval = 0
    approved_payable = 0
    outstanding_commission = 0
    for row in commission_rows:
        if row["booking_status"] != "CONFIRMED":
            continue
        if start_date and (row["confirmed_at"] or "")[:10] < start_date:
            continue
        if end_date and (row["confirmed_at"] or "")[:10] > end_date:
            continue
        amount = int(row["commission_amount_minor"])
        paid = int(row["paid_minor"])
        reversed_amount = int(row["reversed_minor"])
        offset = int(row["offset_minor"])
        remaining = max(0, amount - paid - reversed_amount - offset)
        outstanding_commission += remaining
        if row["approval_status"] == "PENDING":
            pending_approval += amount
        elif row["approval_status"] == "APPROVED":
            approved_payable += remaining

    payout_period, payout_params = _period_filter("occurred_at", start_date, end_date)
    payout_filter, payout_values = _where("event_type = 'PAYOUT'", payout_period, payout_params)
    commission_paid = connection.execute(
        f"""SELECT COALESCE(SUM(amount_minor), 0) FROM commission_events
            WHERE {payout_filter}""",
        payout_values,
    ).fetchone()[0]
    recovery_filter = "event_type = 'DUE'"
    recovery_due = connection.execute(
        f"""SELECT COALESCE(SUM(amount_minor), 0) FROM recovery_events
            WHERE {recovery_filter}"""
    ).fetchone()[0]
    recovery_settled = connection.execute(
        f"""SELECT COALESCE(SUM(amount_minor), 0) FROM recovery_events
            WHERE event_type IN ('REPAYMENT', 'OFFSET')"""
    ).fetchone()[0]

    return {
        "as_of": now,
        "period": {"from": start_date, "to": end_date},
        "metrics": {
            "total_leads": int(leads_total),
            "unique_customers": int(unique_customers),
            "completed_site_visits": int(completed_visits),
            "active_confirmed_bookings": int(booking_counts["count"]),
            "distinct_confirmed_customers": int(booking_counts["customers"]),
            "available_plots": int(available_plots),
            "booked_plots": int(booked_plots),
            "lead_conversion": _conversion(converted_leads, leads_total),
            "total_confirmed_booking_value": format_minor_units(booking_counts["sales"]),
            "total_advances_received": format_minor_units(advances),
            "pending_commission_approval": format_minor_units(pending_approval),
            "approved_commission_payable": format_minor_units(approved_payable),
            "commission_paid": format_minor_units(commission_paid),
            "outstanding_commission": format_minor_units(outstanding_commission),
            "commission_recovery_due": format_minor_units(
                max(0, int(recovery_due) - int(recovery_settled))
            ),
        },
        "definitions": {
            "total_leads": "Distinct non-duplicate leads created in the selected cohort.",
            "unique_customers": "Distinct customer records created in the selected period.",
            "completed_site_visits": "Distinct completed visits scheduled in the selected period; cancelled and no-show visits are excluded.",
            "active_confirmed_bookings": "Distinct bookings confirmed in the selected period and still active.",
            "distinct_confirmed_customers": "Distinct customers with at least one active confirmed booking in the selected period.",
            "available_plots": "Current count of active plots marked available; not a historical snapshot.",
            "booked_plots": "Current count of active plots marked booked.",
            "lead_conversion": "Distinct eligible leads in the cohort with an active confirmed booking divided by distinct eligible leads created in the cohort.",
            "total_confirmed_booking_value": "Net booking value for active confirmed bookings confirmed in the selected period; taxes and statutory fees are excluded.",
            "total_advances_received": "Gross received advance receipts dated in the selected period; refunds are outside MVP scope.",
            "pending_commission_approval": "Commission snapshot amounts pending approval for active bookings confirmed in the selected period.",
            "approved_commission_payable": "Approved balances for active bookings confirmed in the selected period, net of payouts, offsets, and reversals.",
            "commission_paid": "Sum of payout events recorded during the selected period; historical payouts are counted once.",
            "outstanding_commission": "Active commission accrual less payouts, offsets, and unpaid reversals; includes pending approval.",
            "commission_recovery_due": "Current recovery due less all recorded repayments and offsets as of report time; independent of selected period.",
        },
    }


def agent_performance(connection, start_date=None, end_date=None):
    _validate_period(start_date, end_date)
    lead_period, lead_params = _period_filter("l.created_at", start_date, end_date)
    lead_filter = "l.is_duplicate = 0 AND l.agent_id = ?"
    if lead_period:
        lead_filter += " AND " + lead_period
    booking_period, booking_params = _period_filter("b.confirmed_at", start_date, end_date)
    result = []
    agents = connection.execute(
        "SELECT id, name FROM agents WHERE active = 1 ORDER BY name"
    ).fetchall()
    for agent in agents:
        lead_params_all = [agent["id"]] + lead_params
        lead_count = connection.execute(
            f"SELECT COUNT(DISTINCT l.id) FROM leads l WHERE {lead_filter}",
            lead_params_all,
        ).fetchone()[0]
        converted = connection.execute(
            f"""SELECT COUNT(DISTINCT l.id) FROM leads l
                WHERE {lead_filter} AND EXISTS (
                    SELECT 1 FROM bookings b
                    WHERE b.lead_id = l.id AND b.status = 'CONFIRMED'
                )""",
            lead_params_all,
        ).fetchone()[0]
        booking_filter = "b.agent_id = ? AND b.status = 'CONFIRMED'"
        if booking_period:
            booking_filter += " AND " + booking_period
        booking_stats = connection.execute(
            f"""SELECT COUNT(DISTINCT b.id) AS bookings,
                       COUNT(DISTINCT b.customer_id) AS customers,
                       COALESCE(SUM(b.net_booking_value_minor), 0) AS sales
                FROM bookings b WHERE {booking_filter}""",
            [agent["id"]] + booking_params,
        ).fetchone()
        commission_total = sum(
            int(row["commission_amount_minor"])
            for row in _commission_rows(connection)
            if row["agent_id"] == agent["id"]
            and row["booking_status"] == "CONFIRMED"
            and (not start_date or (row["confirmed_at"] or "")[:10] >= start_date)
            and (not end_date or (row["confirmed_at"] or "")[:10] <= end_date)
        )
        result.append(
            {
                "agent_id": agent["id"],
                "agent_name": agent["name"],
                "lead_count": int(lead_count),
                "confirmed_customers": int(booking_stats["customers"]),
                "confirmed_bookings": int(booking_stats["bookings"]),
                "conversion": _conversion(converted, lead_count),
                "sales_value": format_minor_units(booking_stats["sales"]),
                "commission_accrued": format_minor_units(commission_total),
            }
        )
    return {
        "as_of": datetime.now().astimezone().isoformat(timespec="seconds"),
        "period": {"from": start_date, "to": end_date},
        "agents": result,
    }
