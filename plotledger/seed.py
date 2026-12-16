import argparse
from datetime import datetime
from pathlib import Path

from .database import initialize_database
from .errors import DomainError
from .money import format_minor_units, to_minor_units
from .service import PlotLedgerService


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATABASE = ROOT / "data" / "plotledger.sqlite3"


def _when(day, hour=10):
    return datetime(2026, 12, day, hour, 0).astimezone().isoformat(timespec="seconds")


def seed_demo(database_path=DEFAULT_DATABASE):
    initialize_database(database_path)
    service = PlotLedgerService(database_path)
    with service.connection() as connection:
        seeded = connection.execute(
            "SELECT value FROM business_settings WHERE setting_key = 'demo_seed_version'"
        ).fetchone()
        if seeded:
            return _summary(service, already_seeded=True)
        existing = connection.execute(
            "SELECT (SELECT COUNT(*) FROM projects) + (SELECT COUNT(*) FROM customers)"
        ).fetchone()[0]
        if existing:
            raise DomainError(
                "DATABASE_NOT_EMPTY",
                "Refusing to add demo records to a database that already contains business data.",
                409,
            )

    projects = [
        service.create_project("Cedar Vale Plots", "Fictional North District"),
        service.create_project("Silver Brook Enclave", "Fictional Lake District"),
        service.create_project("Meadowlight Residences", "Fictional West District"),
    ]
    agents = [
        service.create_agent("Aarav Demo Agent"),
        service.create_agent("Mira Sample Broker", "2.5"),
        service.create_agent("Dev Synthetic Realty", "1.75"),
        service.create_agent("Kavya Practice Sales"),
        service.create_agent("Rohan Fictional Estates", "3"),
    ]

    plots = []
    for index in range(40):
        project_index = index % len(projects)
        local_number = index // len(projects) + 1
        length = 30 + (local_number % 4) * 5
        width = 30 + (local_number % 3) * 5
        area = length * width
        plots.append(
            service.create_plot(
                project_id=projects[project_index]["id"],
                plot_number=f"{'ABC'[project_index]}-{local_number:03d}",
                location=f"Fictional {('North', 'Lake', 'West')[project_index]} Block",
                facing=("North", "East", "South", "West")[index % 4],
                length_ft=str(length),
                width_ft=str(width),
                area_sqft=str(area),
                property_type="Residential Plot",
                price_per_sqft=str(125 + (index % 6) * 10),
            )
        )

    leads = []
    for index in range(60):
        customer_number = index + 1
        customer = service.create_customer(
            f"Demo Buyer {customer_number:03d}",
            f"+1 (202) 555-{100 + customer_number:04d}",
            f"buyer{customer_number:03d}@example.test",
        )
        lead = service.create_lead(
            customer["id"],
            ("Walk-in", "Broker referral", "Local advertisement")[index % 3],
            f"Sales Executive {(index % 4) + 1}",
            agents[index % len(agents)]["id"],
        )
        leads.append(lead)
        service.create_follow_up(
            lead["id"],
            _when((index % 15) + 1, 11),
            lead["owner_label"],
            status="DONE" if index % 3 else "OPEN",
            outcome="Synthetic follow-up recorded" if index % 3 else "",
        )
        if index % 3 == 0:
            visit_status = "COMPLETED" if index % 2 == 0 else "NO_SHOW"
            service.create_site_visit(
                lead["id"],
                _when((index % 15) + 1, 14),
                lead["owner_label"],
                status=visit_status,
                outcome="Demo visit" if visit_status == "COMPLETED" else "Demo no-show",
            )

    discounts = ["0", "5", "6", "10", "12", "15", "4", "8", "11", "3", "14", "9"]
    bookings = []
    for index, discount in enumerate(discounts):
        lead = leads[index]
        plot = plots[index]
        quote = service.create_quote(
            lead["id"], lead["customer_id"], plot["id"], discount
        )
        if index == 0:
            quote = service.create_quote_version(quote["id"], "0")
        role = quote["required_approval_role"]
        if role:
            service.decide_quote_approval(
                quote["id"], quote["version"], role, "APPROVED",
                f"{role.title()} Demo Approver", "Synthetic demo approval",
            )
        service.accept_quote(quote["id"], quote["version"], "Demo Buyer")
        booking = service.create_booking(
            quote["id"], quote["version"], lead["owner_label"],
            lead["id"], lead["agent_id"],
        )
        required = service.required_advance_minor(booking["id"])
        if index == 3:
            half = required // 2
            service.record_advance(
                booking["id"], format_minor_units(half), "BANK_TRANSFER", "DEMO-ADV-1"
            )
            service.record_advance(
                booking["id"], format_minor_units(required - half), "CASH", "DEMO-ADV-2"
            )
        else:
            service.record_advance(
                booking["id"], format_minor_units(required), "BANK_TRANSFER",
                f"DEMO-ADV-{index + 1:02d}",
            )
        service.confirm_booking(booking["id"])
        commission = service.get_commission_for_booking(booking["id"])
        if index in {0, 1, 3, 4, 5, 6, 7, 8, 9, 11}:
            service.approve_commission(commission["id"], "Demo Finance")
        if index == 0:
            service.pay_commission(
                commission["id"], commission["commission_amount"], "Demo Finance",
                "Synthetic full payout",
            )
        elif index == 1:
            service.pay_commission(
                commission["id"],
                format_minor_units(to_minor_units(commission["commission_amount"]) // 2),
                "Demo Finance",
                "Synthetic partial payout",
            )
        elif index == 4:
            service.pay_commission(
                commission["id"],
                format_minor_units(to_minor_units(commission["commission_amount"]) // 3),
                "Demo Finance",
                "Synthetic partial payout",
            )
        elif index == 11:
            service.pay_commission(
                commission["id"], commission["commission_amount"], "Demo Finance",
                "Synthetic payout before cancellation",
            )
        if index == 10:
            service.cancel_booking(
                booking["id"], "Synthetic cancellation before payout", "Demo Manager"
            )
        elif index == 11:
            service.cancel_booking(
                booking["id"], "Synthetic cancellation after payout", "Demo Manager"
            )
        bookings.append(booking)

    rejected_quote = service.create_quote(
        leads[12]["id"], leads[12]["customer_id"], plots[12]["id"], "16"
    )
    if rejected_quote["status"] != "REJECTED":
        raise RuntimeError("Demo quote above the discount maximum was not rejected.")

    with service.transaction() as connection:
        connection.execute(
            """INSERT INTO business_settings
               (setting_key, value, effective_at, changed_by)
               VALUES ('demo_seed_version', '1', ?, 'demo-seed')""",
            (datetime.now().astimezone().isoformat(timespec="seconds"),),
        )
    return _summary(service)


def _summary(service, already_seeded=False):
    with service.connection() as connection:
        counts = {}
        for table in (
            "projects", "plots", "customers", "leads", "agents", "quotations",
            "quotation_versions", "approvals", "bookings", "advance_receipts",
            "commissions", "commission_events", "recovery_events",
        ):
            counts[table] = connection.execute(
                f"SELECT COUNT(*) FROM {table}"
            ).fetchone()[0]
        active_bookings = connection.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'CONFIRMED'"
        ).fetchone()[0]
        cancelled_bookings = connection.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'CANCELLED'"
        ).fetchone()[0]
    return {
        "already_seeded": already_seeded,
        "counts": counts,
        "active_confirmed_bookings": active_bookings,
        "cancelled_bookings": cancelled_bookings,
    }


def main():
    parser = argparse.ArgumentParser(description="Initialize and seed PlotLedger demo data.")
    parser.add_argument("--db", default=str(DEFAULT_DATABASE), help="SQLite database path")
    args = parser.parse_args()
    result = seed_demo(Path(args.db))
    print("PlotLedger demo data ready.")
    print(f"Database: {Path(args.db).resolve()}")
    print(f"Counts: {result['counts']}")
    print(f"Active confirmed bookings: {result['active_confirmed_bookings']}")
    print(f"Cancelled bookings: {result['cancelled_bookings']}")


if __name__ == "__main__":
    main()
