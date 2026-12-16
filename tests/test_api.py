import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from plotledger.database import initialize_database
from plotledger.seed import DEFAULT_DATABASE
from plotledger.server import make_handler, server_configuration
from plotledger.service import PlotLedgerService


class PlotLedgerApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1])
        cls.database_path = Path(cls.temp_dir.name) / "api.sqlite3"
        initialize_database(cls.database_path)
        cls.service = PlotLedgerService(cls.database_path)
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), make_handler(cls.service)
        )
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=3)
        cls.temp_dir.cleanup()

    def request_json(self, path, method="GET", body=None):
        data = None if body is None else json.dumps(body).encode("utf-8")
        request = Request(
            self.base_url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        return urlopen(request, timeout=3)

    def json_call(self, path, method="GET", body=None):
        with self.request_json(path, method, body) as response:
            return response.status, json.loads(response.read())

    def test_health_page_and_dashboard_endpoint(self):
        with self.request_json("/health") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read())["status"], "ok")
        with self.request_json("/") as response:
            self.assertEqual(response.status, 200)
            self.assertIn(b"PlotLedger", response.read())
        with self.request_json("/api/dashboard") as response:
            result = json.loads(response.read())
            self.assertIn("metrics", result)
            self.assertIn("as_of", result)

    def test_dashboard_frontend_and_local_assets_are_served(self):
        with self.request_json("/") as response:
            page = response.read().decode("utf-8")
            self.assertIn("Local demo mode", page)
            self.assertIn('id="main-content"', page)
            self.assertIn('data-view="projects"', page)
            self.assertIn('data-view="activities"', page)
            self.assertIn('data-view="quotations"', page)
            self.assertIn('data-view="bookings"', page)
            self.assertIn('data-view="agents"', page)
            self.assertIn('data-view="commissions"', page)
        with self.request_json("/static/app.css") as response:
            stylesheet = response.read().decode("utf-8")
            self.assertIn("--navy:", stylesheet)
            self.assertIn("@media (max-width: 760px)", stylesheet)
            self.assertIn(".activity-entry", stylesheet)
        with self.request_json("/static/app.js") as response:
            script = response.read().decode("utf-8")
            self.assertIn("async function apiRequest", script)
            self.assertIn('"/api/dashboard"', script)
            self.assertIn('"/api/agents/performance"', script)
            self.assertIn("DUPLICATE_CUSTOMER", script)
            self.assertIn("submitActivityCreate", script)
            self.assertIn("loadQuotationsPage", script)
            self.assertIn("loadBookingDetail", script)
            self.assertIn("loadAgentsPage", script)
            self.assertIn("loadAgentDetail", script)
            self.assertIn("loadCommissionsPage", script)
            self.assertIn("loadCommissionDetail", script)
            self.assertIn("finishCommissionMutation", script)
            self.assertIn('"/api/quotes"', script)
            self.assertIn('"/api/bookings"', script)

    def test_server_configuration_supports_local_defaults_and_render_environment(self):
        self.assertEqual(
            server_configuration({}),
            ("127.0.0.1", 8000, DEFAULT_DATABASE, False),
        )
        self.assertEqual(
            server_configuration(
                {
                    "HOST": "0.0.0.0",
                    "PORT": "10000",
                    "PLOTLEDGER_DATABASE": "/tmp/plotledger.sqlite3",
                    "PLOTLEDGER_READ_ONLY": "true",
                }
            ),
            ("0.0.0.0", 10000, Path("/tmp/plotledger.sqlite3"), True),
        )
        with self.assertRaisesRegex(ValueError, "PORT"):
            server_configuration({"PORT": "not-a-port"})
        with self.assertRaisesRegex(ValueError, "PLOTLEDGER_READ_ONLY"):
            server_configuration({"PLOTLEDGER_READ_ONLY": "sometimes"})

    def test_read_only_mode_blocks_all_write_methods_and_keeps_reads_available(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1]) as folder:
            database_path = Path(folder) / "readonly.sqlite3"
            initialize_database(database_path)
            service = PlotLedgerService(database_path)
            server = ThreadingHTTPServer(
                ("127.0.0.1", 0), make_handler(service, read_only=True)
            )
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base_url = f"http://127.0.0.1:{server.server_port}"
            try:
                with urlopen(base_url + "/", timeout=3) as response:
                    self.assertIn(b'data-demo-mode="read-only"', response.read())
                with urlopen(base_url + "/health", timeout=3) as response:
                    self.assertEqual(json.loads(response.read())["status"], "ok")
                with urlopen(base_url + "/static/app.js", timeout=3) as response:
                    self.assertIn(b"read-only-notice", response.read())
                with urlopen(base_url + "/api/dashboard", timeout=3) as response:
                    self.assertEqual(response.status, 200)

                writes = (
                    ("POST", "/api/projects", {"name": "Blocked", "location": "Synthetic"}),
                    ("POST", "/api/bookings", {}),
                    ("POST", "/api/commissions/demo/payouts", {"amount": "1"}),
                    ("PUT", "/api/settings", {"settings": {"currency": "USD"}}),
                    ("PATCH", "/api/leads/demo", {}),
                    ("DELETE", "/api/agents/demo", None),
                )
                for method, path, body in writes:
                    with self.subTest(method=method, path=path):
                        data = None if body is None else json.dumps(body).encode("utf-8")
                        request = Request(
                            base_url + path,
                            data=data,
                            method=method,
                            headers={"Content-Type": "application/json"},
                        )
                        with self.assertRaises(HTTPError) as raised:
                            urlopen(request, timeout=3)
                        self.assertEqual(raised.exception.code, 403)
                        result = json.loads(raised.exception.read())
                        self.assertEqual(result["error"]["code"], "READ_ONLY_DEMO")

                with service.connection() as connection:
                    self.assertEqual(
                        connection.execute("SELECT COUNT(*) FROM projects").fetchone()[0],
                        0,
                    )
                    self.assertEqual(
                        connection.execute(
                            "SELECT value FROM business_settings WHERE setting_key = 'currency'"
                        ).fetchone()[0],
                        "INR",
                    )
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)

    def test_phase3b_project_inventory_customer_lead_and_activity_routes(self):
        _, project = self.json_call(
            "/api/projects",
            "POST",
            {"name": "Phase 3B Meadow", "location": "Fictional District"},
        )
        projects = self.json_call("/api/projects")[1]["projects"]
        self.assertIn(project["id"], {item["id"] for item in projects})

        plot_payload = {
            "project_id": project["id"],
            "plot_number": "P3B-001",
            "location": "North Block",
            "facing": "East",
            "length_ft": "40",
            "width_ft": "30",
            "area_sqft": "1200",
            "property_type": "Residential Plot",
            "price_per_sqft": "125",
        }
        _, plot = self.json_call("/api/plots", "POST", plot_payload)
        self.assertEqual(plot["base_price"], "150000.00")
        self.assertEqual(
            self.json_call(f"/api/plots?project_id={project['id']}")[1]["plots"][0]["id"],
            plot["id"],
        )
        _, updated_plot = self.json_call(
            f"/api/plots/{plot['id']}",
            "PUT",
            {"area_sqft": "1400", "price_per_sqft": "130", "facing": "North"},
        )
        self.assertEqual(updated_plot["base_price"], "182000.00")
        self.assertEqual(updated_plot["availability"], "AVAILABLE")

        for field, value in (("area_sqft", "0"), ("price_per_sqft", "0")):
            with self.subTest(invalid_plot_field=field):
                invalid_plot = dict(plot_payload)
                invalid_plot["plot_number"] = f"P3B-INVALID-{field}"
                invalid_plot[field] = value
                try:
                    self.request_json("/api/plots", "POST", invalid_plot)
                except HTTPError as error:
                    self.assertEqual(error.code, 400)
                    result = json.loads(error.read())
                    self.assertEqual(result["error"]["code"], "INVALID_FIELD")
                else:
                    self.fail(f"Invalid {field} should be rejected")

        _, customer = self.json_call(
            "/api/customers",
            "POST",
            {
                "full_name": "Phase 3B Buyer",
                "phone": "+1 (202) 555-0111",
                "email": "Buyer@Example.test",
            },
        )
        self.assertEqual(
            customer["id"],
            next(
                item["id"]
                for item in self.json_call("/api/customers")[1]["customers"]
                if item["full_name"] == "Phase 3B Buyer"
            ),
        )
        for duplicate in (
            {
                "full_name": "Duplicate Phone Buyer",
                "phone": "1-202-555-0111",
                "email": "different@example.test",
            },
            {
                "full_name": "Duplicate Email Buyer",
                "phone": "2025550199",
                "email": " buyer@EXAMPLE.test ",
            },
        ):
            try:
                self.request_json("/api/customers", "POST", duplicate)
            except HTTPError as error:
                self.assertEqual(error.code, 409)
                result = json.loads(error.read())
                self.assertEqual(result["error"]["code"], "DUPLICATE_CUSTOMER")
                self.assertEqual(result["error"]["details"]["matches"][0]["id"], customer["id"])
            else:
                self.fail("A normalized customer duplicate should be rejected")

        _, agent = self.json_call(
            "/api/agents", "POST", {"name": "Phase 3B Agent"}
        )
        _, lead = self.json_call(
            "/api/leads",
            "POST",
            {
                "customer_id": customer["id"],
                "source": "Broker referral",
                "owner_label": "Demo Executive",
                "agent_id": agent["id"],
            },
        )
        self.assertEqual(lead["stage"], "NEW")
        self.assertEqual(lead["agent_id"], agent["id"])
        listed_lead = next(
            item
            for item in self.json_call("/api/leads")[1]["leads"]
            if item["id"] == lead["id"]
        )
        self.assertEqual(listed_lead["customer_name"], customer["full_name"])
        _, updated_lead = self.json_call(
            f"/api/leads/{lead['id']}",
            "PUT",
            {
                "stage": "QUALIFIED",
                "owner_label": "Updated Demo Executive",
                "agent_id": None,
            },
        )
        self.assertEqual(updated_lead["stage"], "QUALIFIED")
        self.assertIsNone(updated_lead["agent_id"])

        _, follow_up = self.json_call(
            f"/api/leads/{lead['id']}/follow-ups",
            "POST",
            {
                "due_at": "2026-12-17T10:00",
                "owner_label": "Updated Demo Executive",
                "status": "OPEN",
                "notes": "Synthetic follow-up",
            },
        )
        _, completed_follow_up = self.json_call(
            f"/api/follow-ups/{follow_up['id']}",
            "PUT",
            {"status": "DONE", "outcome": "Call completed"},
        )
        self.assertEqual(completed_follow_up["status"], "DONE")

        _, site_visit = self.json_call(
            f"/api/leads/{lead['id']}/site-visits",
            "POST",
            {
                "scheduled_at": "2026-12-18T14:00",
                "owner_label": "Updated Demo Executive",
                "status": "SCHEDULED",
                "notes": "Synthetic site visit",
            },
        )
        _, completed_visit = self.json_call(
            f"/api/site-visits/{site_visit['id']}",
            "PUT",
            {"status": "COMPLETED", "outcome": "Visit completed"},
        )
        self.assertEqual(completed_visit["status"], "COMPLETED")
        activity = self.json_call(f"/api/leads/{lead['id']}/activity")[1]
        self.assertEqual(activity["follow_ups"][0]["status"], "DONE")
        self.assertEqual(activity["site_visits"][0]["status"], "COMPLETED")

    def test_invalid_quote_version_returns_a_client_error(self):
        try:
            self.request_json("/api/quotes/not-a-real-id?version=not-a-number")
        except HTTPError as error:
            self.assertEqual(error.code, 400)
            result = json.loads(error.read())
            self.assertEqual(result["error"]["code"], "INVALID_FIELD")
        else:
            self.fail("Invalid version must return a JSON 400 response")

    def test_phase3c_quote_approval_revision_and_booking_contracts(self):
        _, project = self.json_call(
            "/api/projects", "POST",
            {"name": "Phase 3C Test Meadow", "location": "Synthetic District"},
        )
        _, plot = self.json_call(
            "/api/plots", "POST",
            {
                "project_id": project["id"],
                "plot_number": "P3C-001",
                "location": "North Block",
                "facing": "East",
                "length_ft": "100",
                "width_ft": "100",
                "area_sqft": "10000",
                "property_type": "Residential Plot",
                "price_per_sqft": "100",
            },
        )
        _, customer = self.json_call(
            "/api/customers", "POST",
            {"full_name": "Phase 3C Synthetic Buyer", "email": "phase3c@example.test"},
        )
        _, lead = self.json_call(
            "/api/leads", "POST",
            {
                "customer_id": customer["id"],
                "source": "Phase 3C API test",
                "owner_label": "Demo Executive",
            },
        )
        _, first = self.json_call(
            "/api/quotes", "POST",
            {
                "lead_id": lead["id"],
                "customer_id": customer["id"],
                "plot_id": plot["id"],
                "discount_percent": "6",
            },
        )
        self.assertEqual(first["required_approval_role"], "MANAGER")
        self.assertEqual(self.json_call("/api/settings")[1]["settings"]["minimum_advance_percent"], "10")
        self.assertEqual(
            next(item for item in self.json_call("/api/quotes")[1]["quotations"] if item["id"] == first["id"])["version"],
            1,
        )
        self.json_call(
            f"/api/quotes/{first['id']}/approval", "POST",
            {"version": 1, "role": "MANAGER", "decision": "APPROVED", "actor_label": "Demo Manager"},
        )
        _, second = self.json_call(
            f"/api/quotes/{first['id']}/versions", "POST",
            {"discount_percent": "11", "tax_amount": "1200", "statutory_fee_amount": "800"},
        )
        self.assertEqual(second["version"], 2)
        self.assertEqual(second["required_approval_role"], "OWNER")
        self.assertIsNone(second["approval"])
        self.assertEqual(
            self.json_call(f"/api/quotes/{first['id']}?version=1")[1]["approval"]["decision"],
            "APPROVED",
        )
        self.json_call(
            f"/api/quotes/{first['id']}/approval", "POST",
            {"version": 2, "role": "OWNER", "decision": "APPROVED", "actor_label": "Demo Owner"},
        )
        self.json_call(f"/api/quotes/{first['id']}/accept", "POST", {"version": 2})
        _, booking = self.json_call(
            "/api/bookings", "POST",
            {
                "quote_id": first["id"],
                "quote_version": 2,
                "owner_label": "Demo Executive",
                "lead_id": lead["id"],
            },
        )
        plot_state = next(
            item for item in self.json_call(f"/api/plots?project_id={project['id']}")[1]["plots"]
            if item["id"] == plot["id"]
        )
        self.assertEqual(booking["status"], "DRAFT")
        self.assertEqual(plot_state["availability"], "AVAILABLE")
        self.assertNotIn("advance_receipts", self.json_call(f"/api/bookings/{booking['id']}")[1])

    def test_customer_endpoint_reports_duplicate_with_conflict_status(self):
        payload = {
            "full_name": "API Example",
            "phone": "+1 (202) 555-0198",
            "email": "api@example.test",
        }
        with self.request_json("/api/customers", "POST", payload) as response:
            self.assertEqual(response.status, 201)
        try:
            self.request_json(
                "/api/customers",
                "POST",
                {**payload, "phone": "1-202-555-0198", "email": "other@example.test"},
            )
        except HTTPError as error:
            self.assertEqual(error.code, 409)
            result = json.loads(error.read())
            self.assertEqual(result["error"]["code"], "DUPLICATE_CUSTOMER")
        else:
            self.fail("Duplicate customer should return HTTP 409")

    def test_http_lead_to_booking_and_commission_workflow(self):
        _, project = self.json_call(
            "/api/projects", "POST",
            {"name": "API Demo Project", "location": "Fictional District"},
        )
        _, plot = self.json_call(
            "/api/plots", "POST",
            {
                "project_id": project["id"],
                "plot_number": "API-001",
                "location": "East Block",
                "facing": "East",
                "length_ft": "40",
                "width_ft": "25",
                "area_sqft": "1000",
                "property_type": "Residential Plot",
                "price_per_sqft": "100",
            },
        )
        _, customer = self.json_call(
            "/api/customers", "POST",
            {"full_name": "API Workflow Buyer", "email": "workflow@example.test"},
        )
        _, agent = self.json_call(
            "/api/agents", "POST", {"name": "API Workflow Agent"}
        )
        _, lead = self.json_call(
            "/api/leads", "POST",
            {
                "customer_id": customer["id"],
                "source": "API test",
                "owner_label": "Demo Executive",
                "agent_id": agent["id"],
            },
        )
        _, quote = self.json_call(
            "/api/quotes", "POST",
            {
                "lead_id": lead["id"],
                "customer_id": customer["id"],
                "plot_id": plot["id"],
                "discount_percent": "0",
                "tax_amount": "1000",
                "statutory_fee_amount": "500",
            },
        )
        self.assertEqual(quote["list_base_price"], "100000.00")
        self.assertEqual(quote["tax_amount"], "1000.00")
        self.json_call(
            f"/api/quotes/{quote['id']}/accept",
            "POST",
            {"version": quote["version"]},
        )
        _, booking = self.json_call(
            "/api/bookings", "POST",
            {
                "quote_id": quote["id"],
                "quote_version": quote["version"],
                "owner_label": "Demo Executive",
            },
        )
        self.json_call(
            f"/api/bookings/{booking['id']}/advances",
            "POST",
            {"amount": "10000", "method": "BANK_TRANSFER", "reference": "API-ADV"},
        )
        _, confirmed = self.json_call(
            f"/api/bookings/{booking['id']}/confirm", "POST", {}
        )
        self.assertEqual(confirmed["status"], "CONFIRMED")

        commissions_response = self.json_call("/api/commissions")[1]["commissions"]
        commission = next(
            item for item in commissions_response if item["booking_id"] == booking["id"]
        )
        self.json_call(
            f"/api/commissions/{commission['id']}/approval",
            "POST",
            {"decision": "APPROVED"},
        )
        _, paid = self.json_call(
            f"/api/commissions/{commission['id']}/payouts",
            "POST",
            {"amount": "1000", "reason": "API test payout"},
        )
        self.assertEqual(paid["paid_total"], "1000.00")
        self.assertEqual(paid["approved_payable"], "1000.00")
        self.assertEqual(
            self.json_call("/api/dashboard")[1]["metrics"]["active_confirmed_bookings"], 1
        )
        with self.request_json("/api/reports/dashboard.csv") as response:
            self.assertEqual(response.status, 200)
            self.assertIn(b"report_generated_at", response.read())


if __name__ == "__main__":
    unittest.main()
