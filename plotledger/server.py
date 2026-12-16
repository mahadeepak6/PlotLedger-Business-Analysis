import json
import os
import sqlite3
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from . import __version__
from .errors import DomainError
from .reports import build_csv_report
from .seed import DEFAULT_DATABASE, seed_demo
from .service import PlotLedgerService


STATIC_DIR = Path(__file__).resolve().parent / "static"
MAX_REQUEST_BYTES = 1_000_000


def server_configuration(environ=None):
    environ = os.environ if environ is None else environ
    host = environ.get("HOST", "127.0.0.1").strip()
    if not host:
        raise ValueError("HOST must not be empty.")
    try:
        port = int(environ.get("PORT", "8000"))
    except ValueError:
        raise ValueError("PORT must be an integer between 1 and 65535.")
    if not 1 <= port <= 65535:
        raise ValueError("PORT must be an integer between 1 and 65535.")

    database_value = environ.get("PLOTLEDGER_DATABASE", str(DEFAULT_DATABASE)).strip()
    if not database_value:
        raise ValueError("PLOTLEDGER_DATABASE must not be empty.")

    read_only_value = environ.get("PLOTLEDGER_READ_ONLY", "false").strip().lower()
    if read_only_value not in {"1", "true", "yes", "on", "0", "false", "no", "off"}:
        raise ValueError("PLOTLEDGER_READ_ONLY must be a boolean value.")
    read_only = read_only_value in {"1", "true", "yes", "on"}
    return host, port, Path(database_value), read_only


def make_handler(service, read_only=False):
    class PlotLedgerHandler(BaseHTTPRequestHandler):
        server_version = "PlotLedger/0.1"

        def do_GET(self):
            self._handle(self._get)

        def do_POST(self):
            self._handle(self._post)

        def do_PUT(self):
            self._handle(self._put)

        def do_PATCH(self):
            self._handle(self._method_not_allowed)

        def do_DELETE(self):
            self._handle(self._method_not_allowed)

        def _handle(self, handler):
            if read_only and self.command in {"POST", "PUT", "PATCH", "DELETE"}:
                self._json(
                    403,
                    {
                        "error": {
                            "code": "READ_ONLY_DEMO",
                            "message": "This public demo is read-only.",
                            "details": {},
                        }
                    },
                )
                return
            try:
                status, content_type, body, headers = handler()
                self._send(status, content_type, body, headers or {})
            except DomainError as error:
                self._json(
                    error.status,
                    {
                        "error": {
                            "code": error.code,
                            "message": error.message,
                            "details": error.details,
                        }
                    },
                )
            except sqlite3.IntegrityError as error:
                self.log_error("Database constraint rejected request: %s", error)
                self._json(
                    409,
                    {
                        "error": {
                            "code": "DATABASE_CONSTRAINT",
                            "message": "The request conflicts with an existing record or database rule.",
                            "details": {},
                        }
                    },
                )
            except sqlite3.Error as error:
                self.log_error("SQLite error: %s", error)
                self._json(
                    500,
                    {
                        "error": {
                            "code": "DATABASE_ERROR",
                            "message": "The local database could not complete the request.",
                            "details": {},
                        }
                    },
                )
            except Exception:
                traceback.print_exc(file=sys.stderr)
                self._json(
                    500,
                    {
                        "error": {
                            "code": "INTERNAL_ERROR",
                            "message": "The request failed unexpectedly. Check the server console.",
                            "details": {},
                        }
                    },
                )

        def _method_not_allowed(self):
            raise DomainError("METHOD_NOT_ALLOWED", "HTTP method is not supported.", 405)

        def _send(self, status, content_type, body, extra_headers=None):
            payload = body if isinstance(body, bytes) else body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            for name, value in (extra_headers or {}).items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(payload)

        def _json(self, status, result):
            self._send(
                status,
                "application/json; charset=utf-8",
                json.dumps(result, ensure_ascii=True, separators=(",", ":")),
            )

        def _read_json(self):
            raw_length = self.headers.get("Content-Length", "0")
            try:
                length = int(raw_length)
            except ValueError:
                raise DomainError("INVALID_REQUEST", "Content-Length must be an integer.")
            if length < 0 or length > MAX_REQUEST_BYTES:
                raise DomainError("REQUEST_TOO_LARGE", "Request body must be no larger than 1 MB.", 413)
            if length == 0:
                return {}
            try:
                value = json.loads(self.rfile.read(length).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                raise DomainError("INVALID_JSON", "Request body must be valid UTF-8 JSON.")
            if not isinstance(value, dict):
                raise DomainError("INVALID_JSON", "Request body must be a JSON object.")
            return value

        def _path_and_query(self):
            parsed = urlsplit(self.path)
            path = unquote(parsed.path)
            query = parse_qs(parsed.query, keep_blank_values=False)
            return path.rstrip("/") or "/", query

        @staticmethod
        def _one(query, name):
            values = query.get(name)
            return values[0] if values else None

        def _static(self, filename, content_type):
            path = STATIC_DIR / filename
            if not path.is_file():
                raise DomainError("NOT_FOUND", "Page was not found.", 404)
            content = path.read_bytes()
            if filename == "index.html" and read_only:
                content = content.replace(
                    b'data-demo-mode="local"',
                    b'data-demo-mode="read-only"',
                    1,
                )
            return 200, content_type, content, {}

        def _get(self):
            path, query = self._path_and_query()
            if path == "/":
                return self._static("index.html", "text/html; charset=utf-8")
            if path == "/static/app.css":
                return self._static("app.css", "text/css; charset=utf-8")
            if path == "/static/app.js":
                return self._static("app.js", "text/javascript; charset=utf-8")
            if path == "/health":
                return 200, "application/json; charset=utf-8", json.dumps(
                    {
                        "status": "ok",
                        "application": "PlotLedger",
                        "version": __version__,
                        "database": str(service.database_path),
                    }
                ), {}
            if path == "/api/dashboard":
                return self._json_response(
                    200,
                    service.get_dashboard(
                        self._one(query, "from"), self._one(query, "to")
                    ),
                )
            if path == "/api/agents/performance":
                return self._json_response(
                    200,
                    service.get_agent_performance(
                        self._one(query, "from"), self._one(query, "to")
                    ),
                )
            if path == "/api/projects":
                return self._json_response(200, {"projects": service.list_projects()})
            if path == "/api/plots":
                return self._json_response(
                    200,
                    {"plots": service.list_plots(self._one(query, "project_id"))},
                )
            if path == "/api/customers":
                return self._json_response(200, {"customers": service.list_customers()})
            if path == "/api/agents":
                return self._json_response(200, {"agents": service.list_agents()})
            if path == "/api/leads":
                return self._json_response(200, {"leads": service.list_leads()})
            if path == "/api/bookings":
                return self._json_response(200, {"bookings": service.list_bookings()})
            if path == "/api/quotes":
                return self._json_response(200, {"quotations": service.list_quotes()})
            if path == "/api/commissions":
                return self._json_response(200, {"commissions": service.list_commissions()})
            if path == "/api/settings":
                return self._json_response(200, {"settings": service.get_settings()})
            if path == "/api/audit":
                return self._json_response(
                    200, {"events": service.get_audit_events(self._one(query, "limit") or 200)}
                )
            parts = [part for part in path.split("/") if part]
            if len(parts) == 4 and parts[:2] == ["api", "leads"] and parts[3] == "activity":
                return self._json_response(200, service.get_lead_activity(parts[2]))
            if len(parts) == 3 and parts[:2] == ["api", "bookings"]:
                return self._json_response(200, service.get_booking(parts[2]))
            if len(parts) == 3 and parts[:2] == ["api", "commissions"]:
                return self._json_response(200, service.get_commission(parts[2]))
            if len(parts) == 3 and parts[:2] == ["api", "quotes"]:
                version = self._one(query, "version")
                return self._json_response(
                    200, service.get_quote(parts[2], version)
                )
            if len(parts) == 3 and parts[:2] == ["api", "reports"] and parts[2].endswith(".csv"):
                report_name = parts[2][:-4]
                csv_body = build_csv_report(
                    service, report_name,
                    self._one(query, "from"), self._one(query, "to"),
                )
                return (
                    200,
                    "text/csv; charset=utf-8",
                    csv_body,
                    {"Content-Disposition": f'attachment; filename="{report_name}.csv"'},
                )
            raise DomainError("NOT_FOUND", "API route was not found.", 404)

        def _json_response(self, status, result):
            return (
                status,
                "application/json; charset=utf-8",
                json.dumps(result, ensure_ascii=True, separators=(",", ":")),
                {},
            )

        def _post(self):
            path, _ = self._path_and_query()
            body = self._read_json()
            actor = body.get("actor_label", "local-demo-operator")
            if path == "/api/projects":
                result = service.create_project(body.get("name"), body.get("location"), actor)
                return self._json_response(201, result)
            if path == "/api/plots":
                result = service.create_plot(
                    body.get("project_id"), body.get("plot_number"), body.get("location"),
                    body.get("facing"), body.get("length_ft"), body.get("width_ft"),
                    body.get("area_sqft"), body.get("property_type"),
                    body.get("price_per_sqft"), actor,
                )
                return self._json_response(201, result)
            if path == "/api/customers":
                result = service.create_customer(
                    body.get("full_name"), body.get("phone"), body.get("email"), actor
                )
                return self._json_response(201, result)
            if path == "/api/leads":
                result = service.create_lead(
                    body.get("customer_id"), body.get("source"), body.get("owner_label"),
                    body.get("agent_id"), actor,
                )
                return self._json_response(201, result)
            if path == "/api/agents":
                result = service.create_agent(
                    body.get("name"), body.get("commission_rate"), actor
                )
                return self._json_response(201, result)
            if path == "/api/quotes":
                result = service.create_quote(
                    body.get("lead_id"), body.get("customer_id"), body.get("plot_id"),
                    body.get("discount_percent"), actor,
                    body.get("tax_amount", "0"), body.get("statutory_fee_amount", "0"),
                )
                return self._json_response(201, result)
            if path == "/api/bookings":
                result = service.create_booking(
                    body.get("quote_id"), body.get("quote_version"),
                    body.get("owner_label"), body.get("lead_id"),
                    body.get("agent_id"), actor,
                )
                return self._json_response(201, result)
            if path == "/api/settings":
                updates = body.get("settings")
                return self._json_response(200, {"settings": service.update_settings(updates, actor)})

            parts = [part for part in path.split("/") if part]
            if len(parts) == 4 and parts[:2] == ["api", "leads"] and parts[3] == "follow-ups":
                result = service.create_follow_up(
                    parts[2], body.get("due_at"), body.get("owner_label"),
                    body.get("status", "OPEN"), body.get("outcome", ""),
                    body.get("notes", ""), actor,
                )
                return self._json_response(201, result)
            if len(parts) == 4 and parts[:2] == ["api", "leads"] and parts[3] == "site-visits":
                result = service.create_site_visit(
                    parts[2], body.get("scheduled_at"), body.get("owner_label"),
                    body.get("status", "SCHEDULED"), body.get("outcome", ""),
                    body.get("notes", ""), actor,
                )
                return self._json_response(201, result)
            if len(parts) == 4 and parts[:2] == ["api", "quotes"] and parts[3] == "versions":
                result = service.create_quote_version(
                    parts[2], body.get("discount_percent"), actor,
                    body.get("tax_amount"), body.get("statutory_fee_amount"),
                )
                return self._json_response(201, result)
            if len(parts) == 4 and parts[:2] == ["api", "quotes"] and parts[3] == "approval":
                result = service.decide_quote_approval(
                    parts[2], body.get("version"), body.get("role"),
                    body.get("decision"), actor, body.get("reason", ""),
                )
                return self._json_response(200, result)
            if len(parts) == 4 and parts[:2] == ["api", "quotes"] and parts[3] == "accept":
                result = service.accept_quote(parts[2], body.get("version"), actor)
                return self._json_response(200, result)
            if len(parts) == 4 and parts[:2] == ["api", "bookings"] and parts[3] == "advances":
                result = service.record_advance(
                    parts[2], body.get("amount"), body.get("method"),
                    body.get("reference", ""), body.get("received_at"), actor,
                )
                return self._json_response(201, result)
            if len(parts) == 4 and parts[:2] == ["api", "bookings"] and parts[3] == "confirm":
                return self._json_response(200, service.confirm_booking(parts[2], actor))
            if len(parts) == 4 and parts[:2] == ["api", "bookings"] and parts[3] == "cancel":
                return self._json_response(
                    200,
                    service.cancel_booking(parts[2], body.get("reason"), actor),
                )
            if len(parts) == 4 and parts[:2] == ["api", "commissions"] and parts[3] == "approval":
                return self._json_response(
                    200,
                    service.approve_commission(
                        parts[2], actor, body.get("decision", "APPROVED"), body.get("reason", "")
                    ),
                )
            if len(parts) == 4 and parts[:2] == ["api", "commissions"] and parts[3] == "payouts":
                return self._json_response(
                    200,
                    service.pay_commission(
                        parts[2], body.get("amount"), actor, body.get("reason", "")
                    ),
                )
            if len(parts) == 4 and parts[:2] == ["api", "commissions"] and parts[3] == "recoveries":
                return self._json_response(
                    200,
                    service.repay_recovery(
                        parts[2], body.get("amount"), actor, body.get("reason", "")
                    ),
                )
            if len(parts) == 4 and parts[:2] == ["api", "commissions"] and parts[3] == "offsets":
                return self._json_response(
                    200,
                    service.offset_recovery(
                        parts[2], body.get("future_commission_id"),
                        body.get("amount"), actor, body.get("reason", ""),
                    ),
                )
            raise DomainError("NOT_FOUND", "API route was not found.", 404)

        def _put(self):
            path, _ = self._path_and_query()
            body = self._read_json()
            actor = body.get("actor_label", "local-demo-operator")
            parts = [part for part in path.split("/") if part]
            if len(parts) == 3 and parts[:2] == ["api", "plots"]:
                updates = {
                    key: value for key, value in body.items()
                    if key != "actor_label"
                }
                return self._json_response(
                    200, service.update_plot(parts[2], actor, **updates)
                )
            if len(parts) == 3 and parts[:2] == ["api", "leads"]:
                updates = {
                    key: value for key, value in body.items()
                    if key != "actor_label"
                }
                return self._json_response(
                    200, service.update_lead(parts[2], actor, **updates)
                )
            if len(parts) == 3 and parts[:2] == ["api", "site-visits"]:
                updates = {
                    key: value for key, value in body.items()
                    if key != "actor_label"
                }
                return self._json_response(
                    200, service.update_site_visit(parts[2], actor, **updates)
                )
            if len(parts) == 3 and parts[:2] == ["api", "follow-ups"]:
                updates = {
                    key: value for key, value in body.items()
                    if key != "actor_label"
                }
                return self._json_response(
                    200, service.update_follow_up(parts[2], actor, **updates)
                )
            if len(parts) == 4 and parts[:2] == ["api", "agents"] and parts[3] == "rate":
                return self._json_response(
                    200,
                    service.update_agent_rate(parts[2], body.get("commission_rate"), actor),
                )
            if path == "/api/settings":
                return self._json_response(
                    200, {"settings": service.update_settings(body.get("settings"), actor)}
                )
            raise DomainError("NOT_FOUND", "API route was not found.", 404)

        def log_message(self, format_string, *args):
            sys.stderr.write(
                "%s - %s\n" % (self.address_string(), format_string % args)
            )

    return PlotLedgerHandler


def main():
    host, port, database_path, read_only = server_configuration()
    seed_demo(database_path)
    service = PlotLedgerService(database_path)
    server = ThreadingHTTPServer(
        (host, port), make_handler(service, read_only=read_only)
    )
    mode = "public read-only demo" if read_only else "local mode"
    print(f"PlotLedger listening at http://{host}:{server.server_port} ({mode})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping PlotLedger.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
