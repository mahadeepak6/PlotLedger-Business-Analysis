import tempfile
import unittest
from pathlib import Path
from decimal import Decimal

from plotledger.seed import seed_demo
from plotledger.service import PlotLedgerService


class PlotLedgerSeedTests(unittest.TestCase):
    def test_seed_creates_requested_synthetic_scenario_and_consistent_metrics(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1]) as folder:
            database_path = Path(folder) / "demo.sqlite3"
            result = seed_demo(database_path)
            self.assertEqual(result["counts"]["projects"], 3)
            self.assertEqual(result["counts"]["plots"], 40)
            self.assertEqual(result["counts"]["leads"], 60)
            self.assertEqual(result["counts"]["agents"], 5)
            self.assertEqual(result["counts"]["bookings"], 12)
            self.assertEqual(result["active_confirmed_bookings"], 10)
            self.assertEqual(result["cancelled_bookings"], 2)

            service = PlotLedgerService(database_path)
            dashboard = service.get_dashboard()["metrics"]
            self.assertEqual(dashboard["active_confirmed_bookings"], 10)
            self.assertEqual(dashboard["distinct_confirmed_customers"], 10)
            self.assertEqual(dashboard["available_plots"], 30)
            self.assertEqual(dashboard["booked_plots"], 10)
            self.assertGreater(Decimal(dashboard["commission_recovery_due"]), Decimal("0"))
            agents = service.get_agent_performance()["agents"]
            self.assertEqual(len(agents), 5)
            self.assertEqual(sum(row["lead_count"] for row in agents), 60)
            self.assertEqual(sum(row["confirmed_bookings"] for row in agents), 10)
            self.assertEqual(sum(row["confirmed_customers"] for row in agents), 10)


if __name__ == "__main__":
    unittest.main()
