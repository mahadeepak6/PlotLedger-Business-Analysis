from concurrent.futures import ThreadPoolExecutor
import csv
from decimal import Decimal
import io
import sqlite3
import tempfile
import unittest
from pathlib import Path

from plotledger.database import initialize_database
from plotledger.errors import DomainError
from plotledger.money import format_minor_units, to_minor_units
from plotledger.reports import build_csv_report
from plotledger.service import PlotLedgerService


class PlotLedgerCoreTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1])
        self.database_path = Path(self.temp_dir.name) / "plotledger.sqlite3"
        initialize_database(self.database_path)
        self.service = PlotLedgerService(self.database_path)
        self.project = self.service.create_project("Sample Meadows", "Fictional District")
        self.agent = self.service.create_agent("Demo Agent", "2")
        self.customer = self.service.create_customer(
            "Asha Example", "+1 (202) 555-0101", "asha@example.test"
        )
        self.lead = self.service.create_lead(
            self.customer["id"], "Walk-in", "Sales Demo", self.agent["id"]
        )
        self.plot = self.create_plot("P-001")

    def tearDown(self):
        self.temp_dir.cleanup()

    def create_plot(self, plot_number, area="1200", price_per_sqft="100"):
        return self.service.create_plot(
            project_id=self.project["id"],
            plot_number=plot_number,
            location="North Block",
            facing="East",
            length_ft="40",
            width_ft="30",
            area_sqft=area,
            property_type="Residential Plot",
            price_per_sqft=price_per_sqft,
        )

    def accepted_quote(self, discount="0", plot=None, lead=None, customer=None):
        quote = self.service.create_quote(
            lead_id=(lead or self.lead)["id"],
            customer_id=(customer or self.customer)["id"],
            plot_id=(plot or self.plot)["id"],
            discount_percent=discount,
        )
        if quote["status"] == "REJECTED":
            return quote
        role = quote["required_approval_role"]
        if role:
            self.service.decide_quote_approval(
                quote["id"], quote["version"], role, "APPROVED", "Approver"
            )
        self.service.accept_quote(quote["id"], quote["version"], "Buyer")
        return quote

    def prepare_booking(self, discount="0", plot=None, lead=None, customer=None):
        quote = self.accepted_quote(discount, plot, lead, customer)
        booking = self.service.create_booking(
            quote_id=quote["id"],
            quote_version=quote["version"],
            owner_label="Sales Demo",
            lead_id=(lead or self.lead)["id"],
            agent_id=self.agent["id"],
        )
        required = self.service.required_advance_minor(booking["id"])
        self.service.record_advance(
            booking["id"], format_minor_units(required), "BANK_TRANSFER", "DEMO-REF"
        )
        return booking, quote

    def test_plot_base_price_uses_area_times_unit_price(self):
        self.assertEqual(self.plot["base_price"], "120000.00")
        with self.assertRaises(DomainError):
            self.create_plot("P-BAD", area="0")

    def test_customer_duplicate_detection_normalizes_phone_and_email(self):
        with self.assertRaises(DomainError) as duplicate_phone:
            self.service.create_customer(
                "Asha Another", "1 202 555 0101", "different@example.test"
            )
        self.assertEqual(duplicate_phone.exception.code, "DUPLICATE_CUSTOMER")

        with self.assertRaises(DomainError) as duplicate_email:
            self.service.create_customer(
                "Asha Another", "2025550199", "  ASHA@EXAMPLE.TEST "
            )
        self.assertEqual(duplicate_email.exception.code, "DUPLICATE_CUSTOMER")

    def test_customer_requires_at_least_one_contact_method(self):
        with self.assertRaises(DomainError) as failure:
            self.service.create_customer("No Contact", "", "")
        self.assertEqual(failure.exception.code, "REQUIRED_CONTACT")

    def test_discount_boundaries_and_over_limit_rejection(self):
        expected = {
            "5": (None, "ISSUED"),
            "5.01": ("MANAGER", "ISSUED"),
            "10": ("MANAGER", "ISSUED"),
            "10.01": ("OWNER", "ISSUED"),
            "15": ("OWNER", "ISSUED"),
            "15.01": (None, "REJECTED"),
        }
        for discount, (approval_role, status) in expected.items():
            with self.subTest(discount=discount):
                quote = self.service.create_quote(
                    self.lead["id"], self.customer["id"], self.plot["id"], discount
                )
                self.assertEqual(quote["required_approval_role"], approval_role)
                self.assertEqual(quote["status"], status)

    def test_setting_threshold_validation_and_prospective_effect(self):
        with self.assertRaises(DomainError):
            self.service.update_settings(
                {"discount_manager_threshold": "12", "discount_owner_threshold": "10"}
            )
        self.service.update_settings(
            {
                "discount_manager_threshold": "4",
                "discount_owner_threshold": "9",
                "discount_maximum": "14",
                "minimum_advance_percent": "12",
            }
        )
        quote = self.service.create_quote(
            self.lead["id"], self.customer["id"], self.plot["id"], "4.01"
        )
        self.assertEqual(quote["required_approval_role"], "MANAGER")

    def test_discount_approval_requires_the_exact_role_before_acceptance(self):
        quote = self.service.create_quote(
            self.lead["id"], self.customer["id"], self.plot["id"], "12"
        )
        with self.assertRaises(DomainError) as missing:
            self.service.accept_quote(quote["id"], quote["version"])
        self.assertEqual(missing.exception.code, "APPROVAL_REQUIRED")
        with self.assertRaises(DomainError) as wrong_role:
            self.service.decide_quote_approval(
                quote["id"], quote["version"], "MANAGER", "APPROVED"
            )
        self.assertEqual(wrong_role.exception.code, "WRONG_APPROVER_ROLE")
        self.service.decide_quote_approval(
            quote["id"], quote["version"], "OWNER", "APPROVED"
        )
        accepted = self.service.accept_quote(quote["id"], quote["version"])
        self.assertEqual(accepted["status"], "ACCEPTED")

    def test_discount_over_maximum_is_rejected_and_cannot_be_accepted(self):
        quote = self.service.create_quote(
            self.lead["id"], self.customer["id"], self.plot["id"], "15.01"
        )
        self.assertEqual(quote["status"], "REJECTED")
        with self.assertRaises(DomainError):
            self.service.accept_quote(quote["id"], quote["version"])
        with self.assertRaises(DomainError):
            self.service.decide_quote_approval(
                quote["id"], quote["version"], "OWNER", "APPROVED"
            )

    def test_quote_versions_are_immutable_and_reprice_from_plot(self):
        old_quote = self.accepted_quote()
        self.service.update_plot(self.plot["id"], price_per_sqft="110")
        new_quote = self.service.create_quote_version(old_quote["id"], "0")
        self.assertEqual(old_quote["list_base_price"], "120000.00")
        self.assertEqual(new_quote["list_base_price"], "132000.00")
        with self.service.connection() as connection:
            with self.assertRaises(sqlite3.IntegrityError):
                connection.execute(
                    "UPDATE quotation_versions SET agreed_price_minor = 1 "
                    "WHERE quote_id = ? AND version = ?",
                    (old_quote["id"], old_quote["version"]),
                )

    def test_confirm_requires_received_advance_and_is_atomic(self):
        booking, _ = self.prepare_booking()
        with self.service.connection() as connection:
            connection.execute(
                "DELETE FROM advance_receipts WHERE booking_id = ?", (booking["id"],)
            )
        with self.assertRaises(DomainError) as failure:
            self.service.confirm_booking(booking["id"])
        self.assertEqual(failure.exception.code, "INSUFFICIENT_ADVANCE")
        self.assertEqual(self.service.get_booking(booking["id"])["status"], "DRAFT")
        self.assertEqual(self.service.get_plot(self.plot["id"])["availability"], "AVAILABLE")
        self.assertIsNone(self.service.get_commission_for_booking(booking["id"]))

    def test_duplicate_active_booking_is_prevented(self):
        first, _ = self.prepare_booking()
        second, _ = self.prepare_booking()
        self.service.confirm_booking(first["id"])
        with self.assertRaises(DomainError) as failure:
            self.service.confirm_booking(second["id"])
        self.assertEqual(failure.exception.code, "PLOT_UNAVAILABLE")
        self.assertEqual(self.service.get_booking(second["id"])["status"], "DRAFT")
        self.assertIsNone(self.service.get_commission_for_booking(second["id"]))

    def test_competing_confirmations_allow_only_one_booking(self):
        first, _ = self.prepare_booking()
        second, _ = self.prepare_booking()

        def attempt(booking_id):
            try:
                self.service.confirm_booking(booking_id)
                return "CONFIRMED"
            except DomainError as error:
                return error.code

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(attempt, (first["id"], second["id"])))
        self.assertEqual(results.count("CONFIRMED"), 1)
        self.assertEqual(results.count("PLOT_UNAVAILABLE"), 1)
        statuses = {
            self.service.get_booking(first["id"])["status"],
            self.service.get_booking(second["id"])["status"],
        }
        self.assertEqual(statuses, {"CONFIRMED", "DRAFT"})
        with self.service.connection() as connection:
            count = connection.execute(
                "SELECT COUNT(*) FROM commissions"
            ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_commission_snapshot_uses_net_value_and_survives_rate_change(self):
        booking, quote = self.prepare_booking("5")
        self.service.confirm_booking(booking["id"])
        commission = self.service.get_commission_for_booking(booking["id"])
        self.assertEqual(commission["net_booking_value"], quote["agreed_base_price"])
        self.assertEqual(commission["rate_snapshot"], "2")
        expected = to_minor_units(quote["agreed_base_price"]) * 2 // 100
        self.assertEqual(commission["commission_amount"], format_minor_units(expected))

        self.service.update_agent_rate(self.agent["id"], "3.5")
        self.assertEqual(
            self.service.get_commission_for_booking(booking["id"])["rate_snapshot"], "2"
        )
        with self.service.connection() as connection:
            with self.assertRaises(sqlite3.IntegrityError):
                connection.execute(
                    "UPDATE commissions SET commission_amount_minor = 1 WHERE id = ?",
                    (commission["id"],),
                )

    def test_partial_payout_cancellation_reverses_unpaid_and_tracks_recovery(self):
        booking, _ = self.prepare_booking()
        self.service.confirm_booking(booking["id"])
        commission = self.service.get_commission_for_booking(booking["id"])
        self.service.approve_commission(commission["id"], "Finance Demo")
        payout = format_minor_units(to_minor_units(commission["commission_amount"]) // 2)
        self.service.pay_commission(commission["id"], payout, "Finance Demo")
        self.service.cancel_booking(booking["id"], "Synthetic cancellation", "Manager")

        result = self.service.get_commission_for_booking(booking["id"])
        self.assertEqual(result["paid_total"], payout)
        self.assertGreater(Decimal(result["unpaid_reversal_total"]), Decimal("0"))
        self.assertEqual(result["recovery_outstanding"], payout)
        self.assertEqual(self.service.get_plot(self.plot["id"])["availability"], "AVAILABLE")
        with self.assertRaises(DomainError):
            self.service.pay_commission(commission["id"], "1.00", "Finance Demo")

        self.service.repay_recovery(commission["id"], payout, "Finance Demo")
        self.assertEqual(
            self.service.get_commission_for_booking(booking["id"])["recovery_outstanding"],
            "0.00",
        )

    def test_cancel_without_payout_reverses_full_accrual(self):
        booking, _ = self.prepare_booking()
        self.service.confirm_booking(booking["id"])
        commission = self.service.get_commission_for_booking(booking["id"])
        self.service.cancel_booking(booking["id"], "Synthetic cancellation", "Manager")
        result = self.service.get_commission_for_booking(booking["id"])
        self.assertEqual(result["unpaid_reversal_total"], commission["commission_amount"])
        self.assertEqual(result["recovery_outstanding"], "0.00")

    def test_future_commission_offset_reduces_recovery_and_payable_once(self):
        source_booking, _ = self.prepare_booking()
        self.service.confirm_booking(source_booking["id"])
        source_commission = self.service.get_commission_for_booking(source_booking["id"])
        self.service.approve_commission(source_commission["id"], "Finance Demo")
        self.service.pay_commission(
            source_commission["id"], source_commission["commission_amount"], "Finance Demo"
        )
        self.service.cancel_booking(source_booking["id"], "Demo recovery", "Manager")

        future_plot = self.create_plot("P-FUTURE")
        future_booking, _ = self.prepare_booking(plot=future_plot)
        self.service.confirm_booking(future_booking["id"])
        future_commission = self.service.get_commission_for_booking(future_booking["id"])
        self.service.approve_commission(future_commission["id"], "Finance Demo")
        offset_minor = to_minor_units(future_commission["commission_amount"]) // 2
        result = self.service.offset_recovery(
            source_commission["id"],
            future_commission["id"],
            format_minor_units(offset_minor),
            "Finance Demo",
            "Synthetic offset",
        )
        self.assertEqual(
            to_minor_units(result["recovery_commission"]["recovery_settled"]),
            offset_minor,
        )
        self.assertEqual(
            to_minor_units(result["future_commission"]["offset_total"]),
            offset_minor,
        )
        self.assertEqual(
            to_minor_units(result["future_commission"]["approved_payable"]),
            to_minor_units(future_commission["commission_amount"]) - offset_minor,
        )

    def test_distinct_dashboard_counts_and_conversion(self):
        second_plot = self.create_plot("P-002")
        first_booking, _ = self.prepare_booking(plot=self.plot)
        self.service.confirm_booking(first_booking["id"])

        second_quote = self.accepted_quote(plot=second_plot)
        second_booking = self.service.create_booking(
            quote_id=second_quote["id"],
            quote_version=second_quote["version"],
            owner_label="Sales Demo",
            lead_id=self.lead["id"],
            agent_id=self.agent["id"],
        )
        required = self.service.required_advance_minor(second_booking["id"])
        self.service.record_advance(
            second_booking["id"], f"{required / 100:.2f}", "CASH", "DEMO-2"
        )
        self.service.confirm_booking(second_booking["id"])

        dashboard = self.service.get_dashboard()
        self.assertEqual(dashboard["metrics"]["active_confirmed_bookings"], 2)
        self.assertEqual(dashboard["metrics"]["distinct_confirmed_customers"], 1)
        self.assertEqual(dashboard["metrics"]["lead_conversion"]["numerator"], 1)
        self.assertEqual(dashboard["metrics"]["lead_conversion"]["denominator"], 1)

    def test_taxes_and_statutory_fees_do_not_change_commission_base(self):
        quote = self.service.create_quote(
            self.lead["id"], self.customer["id"], self.plot["id"], "0",
            tax_amount="5000", statutory_fee_amount="2500",
        )
        self.service.accept_quote(quote["id"], quote["version"])
        booking = self.service.create_booking(
            quote["id"], quote["version"], "Sales Demo", self.lead["id"], self.agent["id"]
        )
        required = self.service.required_advance_minor(booking["id"])
        self.service.record_advance(
            booking["id"], format_minor_units(required), "CASH", "FEE-DEMO"
        )
        self.service.confirm_booking(booking["id"])
        commission = self.service.get_commission_for_booking(booking["id"])
        self.assertEqual(commission["net_booking_value"], quote["agreed_base_price"])
        self.assertEqual(
            to_minor_units(commission["commission_amount"]),
            to_minor_units(quote["agreed_base_price"]) * 2 // 100,
        )

    def test_direct_booking_without_attributed_agent_has_no_commission(self):
        customer = self.service.create_customer(
            "Direct Demo Buyer", None, "direct@example.test"
        )
        lead = self.service.create_lead(customer["id"], "Direct", "Sales Demo")
        plot = self.create_plot("P-DIRECT")
        quote = self.service.create_quote(
            lead["id"], customer["id"], plot["id"], "0"
        )
        self.service.accept_quote(quote["id"], quote["version"])
        booking = self.service.create_booking(
            quote["id"], quote["version"], "Sales Demo", lead["id"], None
        )
        required = self.service.required_advance_minor(booking["id"])
        self.service.record_advance(
            booking["id"], format_minor_units(required), "CASH", "DIRECT-DEMO"
        )
        self.service.confirm_booking(booking["id"])
        self.assertIsNone(self.service.get_commission_for_booking(booking["id"]))

    def test_csv_report_neutralizes_formula_like_customer_text(self):
        customer = self.service.create_customer(
            "=SUM(1,1)", None, "formula@example.test"
        )
        self.service.create_lead(customer["id"], "Demo", "Sales Demo")
        csv_text = build_csv_report(self.service, "leads")
        self.assertIn("'=SUM(1,1)", csv_text)

    def test_dashboard_csv_flattens_conversion_kpi_consistently(self):
        csv_text = build_csv_report(self.service, "dashboard")
        row = next(csv.DictReader(io.StringIO(csv_text)))
        conversion = self.service.get_dashboard()["metrics"]["lead_conversion"]
        self.assertEqual(row["lead_conversion"], conversion["display"])
        self.assertEqual(
            row["lead_conversion_numerator"], str(conversion["numerator"])
        )
        self.assertEqual(
            row["lead_conversion_denominator"], str(conversion["denominator"])
        )
        self.assertEqual(
            row["lead_conversion_rate_percent"], conversion["rate_percent"]
        )


if __name__ == "__main__":
    unittest.main()
