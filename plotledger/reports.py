import csv
import io
from datetime import datetime

from .errors import DomainError


def _safe_cell(value):
    if value is None:
        return ""
    text = str(value)
    if text.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + text
    return text


def _check_dates(start_date, end_date):
    from datetime import date

    for label, value in (("from", start_date), ("to", end_date)):
        if value:
            try:
                date.fromisoformat(value)
            except ValueError:
                raise DomainError("INVALID_DATE", f"{label} must use YYYY-MM-DD format.")
    if start_date and end_date and start_date > end_date:
        raise DomainError("INVALID_DATE_RANGE", "from must be on or before to.")


def _in_period(value, start_date, end_date):
    day = (value or "")[:10]
    return (not start_date or day >= start_date) and (not end_date or day <= end_date)


def _render(headers, rows, start_date, end_date):
    as_of = datetime.now().astimezone().isoformat(timespec="seconds")
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    complete_headers = ["report_generated_at", "period_from", "period_to"] + headers
    writer.writerow(complete_headers)
    for row in rows:
        writer.writerow(
            [_safe_cell(as_of), _safe_cell(start_date or ""), _safe_cell(end_date or "")]
            + [_safe_cell(row.get(header)) for header in headers]
        )
    return output.getvalue()


def build_csv_report(service, report_name, start_date=None, end_date=None):
    _check_dates(start_date, end_date)
    report_name = report_name.lower()
    if report_name == "inventory":
        rows = service.list_plots()
        headers = [
            "project_id", "plot_number", "location", "facing", "length_ft",
            "width_ft", "area_sqft", "property_type", "price_per_sqft",
            "base_price", "active", "availability",
        ]
    elif report_name == "leads":
        rows = [
            row for row in service.list_leads()
            if _in_period(row["created_at"], start_date, end_date)
        ]
        headers = [
            "id", "customer_id", "customer_name", "source", "owner_label",
            "agent_id", "stage", "created_at",
        ]
    elif report_name == "bookings":
        rows = [
            row for row in service.list_bookings()
            if _in_period(row.get("confirmed_at") or row["created_at"], start_date, end_date)
        ]
        headers = [
            "id", "customer_id", "customer_name", "plot_id", "plot_number",
            "lead_id", "agent_id", "owner_label", "status",
            "net_booking_value", "advances_received", "confirmed_at",
            "cancelled_at", "cancellation_reason",
        ]
    elif report_name == "advances":
        with service.connection() as connection:
            rows = [
                dict(row) for row in connection.execute(
                    """SELECT ar.id, ar.booking_id, b.customer_id, c.full_name AS customer_name,
                              ar.amount_minor, ar.received_at, ar.method, ar.reference, ar.status
                       FROM advance_receipts ar
                       JOIN bookings b ON b.id = ar.booking_id
                       JOIN customers c ON c.id = b.customer_id
                       ORDER BY ar.received_at"""
                ).fetchall()
            ]
        from .money import format_minor_units

        filtered_rows = []
        for row in rows:
            if not _in_period(row["received_at"], start_date, end_date):
                continue
            row["amount"] = format_minor_units(row.pop("amount_minor"))
            filtered_rows.append(row)
        rows = filtered_rows
        headers = [
            "id", "booking_id", "customer_id", "customer_name", "amount",
            "received_at", "method", "reference", "status",
        ]
    elif report_name == "commissions":
        rows = [
            row for row in service.list_commissions()
            if _in_period(row["created_at"], start_date, end_date)
        ]
        headers = [
            "id", "booking_id", "agent_id", "agent_name", "net_booking_value",
            "rate_snapshot", "commission_amount", "approval_status",
            "paid_total", "unpaid_reversal_total", "offset_total",
            "approved_payable", "recovery_due", "recovery_settled",
            "recovery_outstanding", "booking_status",
        ]
    elif report_name == "dashboard":
        dashboard = service.get_dashboard(start_date, end_date)
        metrics = dashboard["metrics"]
        conversion = metrics.get("lead_conversion") or {}
        row = {}
        headers = []
        for key, value in metrics.items():
            if key == "lead_conversion":
                row["lead_conversion"] = conversion.get(
                    "display", "N/A (no eligible records)"
                )
                row["lead_conversion_numerator"] = conversion.get("numerator", 0)
                row["lead_conversion_denominator"] = conversion.get("denominator", 0)
                row["lead_conversion_rate_percent"] = conversion.get("rate_percent") or ""
                headers.extend(
                    [
                        "lead_conversion",
                        "lead_conversion_numerator",
                        "lead_conversion_denominator",
                        "lead_conversion_rate_percent",
                    ]
                )
            else:
                row[key] = value
                headers.append(key)
        rows = [row]
    else:
        raise DomainError(
            "REPORT_NOT_FOUND",
            "Report must be inventory, leads, bookings, advances, commissions, or dashboard.",
            404,
        )
    return _render(headers, rows, start_date, end_date)
