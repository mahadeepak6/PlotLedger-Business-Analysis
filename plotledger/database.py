import sqlite3
from datetime import datetime
from pathlib import Path


SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    location TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plots (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    plot_number TEXT NOT NULL,
    location TEXT NOT NULL,
    facing TEXT NOT NULL,
    length_ft TEXT NOT NULL,
    width_ft TEXT NOT NULL,
    area_sqft TEXT NOT NULL,
    property_type TEXT NOT NULL,
    price_per_sqft_minor INTEGER NOT NULL CHECK (price_per_sqft_minor > 0),
    base_price_minor INTEGER NOT NULL CHECK (base_price_minor > 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    availability TEXT NOT NULL DEFAULT 'AVAILABLE'
        CHECK (availability IN ('AVAILABLE', 'BOOKED', 'INACTIVE')),
    created_at TEXT NOT NULL,
    UNIQUE (project_id, plot_number),
    CHECK (CAST(length_ft AS REAL) > 0),
    CHECK (CAST(width_ft AS REAL) > 0),
    CHECK (CAST(area_sqft AS REAL) > 0)
);

CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    phone TEXT,
    normalized_phone TEXT,
    email TEXT,
    normalized_email TEXT,
    created_at TEXT NOT NULL,
    CHECK (length(trim(full_name)) > 0),
    CHECK (normalized_phone IS NOT NULL OR normalized_email IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_customers_normalized_phone
    ON customers(normalized_phone) WHERE normalized_phone IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_customers_normalized_email
    ON customers(normalized_email) WHERE normalized_email IS NOT NULL;

CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    commission_rate TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    CHECK (commission_rate IS NULL OR
           (CAST(commission_rate AS REAL) >= 0 AND CAST(commission_rate AS REAL) <= 100))
);

CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    source TEXT NOT NULL,
    owner_label TEXT NOT NULL,
    agent_id TEXT REFERENCES agents(id),
    stage TEXT NOT NULL DEFAULT 'NEW'
        CHECK (stage IN ('NEW', 'CONTACTED', 'QUALIFIED', 'VISIT_SCHEDULED', 'QUOTED', 'BOOKED', 'LOST')),
    is_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (is_duplicate IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS follow_ups (
    id TEXT PRIMARY KEY,
    lead_id TEXT NOT NULL REFERENCES leads(id),
    due_at TEXT NOT NULL,
    owner_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DONE', 'CANCELLED')),
    outcome TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS site_visits (
    id TEXT PRIMARY KEY,
    lead_id TEXT NOT NULL REFERENCES leads(id),
    scheduled_at TEXT NOT NULL,
    owner_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')),
    outcome TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotations (
    id TEXT PRIMARY KEY,
    lead_id TEXT NOT NULL REFERENCES leads(id),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    plot_id TEXT NOT NULL REFERENCES plots(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotation_versions (
    quote_id TEXT NOT NULL REFERENCES quotations(id),
    version INTEGER NOT NULL CHECK (version > 0),
    plot_number_snapshot TEXT NOT NULL,
    location_snapshot TEXT NOT NULL,
    facing_snapshot TEXT NOT NULL,
    length_ft_snapshot TEXT NOT NULL,
    width_ft_snapshot TEXT NOT NULL,
    area_sqft_snapshot TEXT NOT NULL,
    property_type_snapshot TEXT NOT NULL,
    price_per_sqft_minor INTEGER NOT NULL CHECK (price_per_sqft_minor > 0),
    list_price_minor INTEGER NOT NULL CHECK (list_price_minor > 0),
    agreed_price_minor INTEGER NOT NULL CHECK (agreed_price_minor > 0),
    discount_percent TEXT NOT NULL,
    manager_threshold_snapshot TEXT NOT NULL,
    owner_threshold_snapshot TEXT NOT NULL,
    maximum_discount_snapshot TEXT NOT NULL,
    tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
    statutory_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (statutory_fee_minor >= 0),
    created_at TEXT NOT NULL,
    CHECK (CAST(area_sqft_snapshot AS REAL) > 0),
    CHECK (CAST(discount_percent AS REAL) >= 0 AND CAST(discount_percent AS REAL) < 100),
    CHECK (
        CAST(manager_threshold_snapshot AS REAL) >= 0
        AND CAST(manager_threshold_snapshot AS REAL) <= CAST(owner_threshold_snapshot AS REAL)
        AND CAST(owner_threshold_snapshot AS REAL) <= CAST(maximum_discount_snapshot AS REAL)
        AND CAST(maximum_discount_snapshot AS REAL) < 100
    ),
    PRIMARY KEY (quote_id, version)
);

CREATE TABLE IF NOT EXISTS quote_version_events (
    id TEXT PRIMARY KEY,
    quote_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('ISSUED', 'ACCEPTED', 'SUPERSEDED', 'REJECTED_LIMIT')),
    actor_label TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    FOREIGN KEY (quote_id, version) REFERENCES quotation_versions(quote_id, version)
);

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    quote_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    required_role TEXT NOT NULL CHECK (required_role IN ('MANAGER', 'OWNER')),
    decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
    actor_label TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    decided_at TEXT NOT NULL,
    FOREIGN KEY (quote_id, version) REFERENCES quotation_versions(quote_id, version),
    UNIQUE (quote_id, version, required_role)
);

CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    plot_id TEXT NOT NULL REFERENCES plots(id),
    quote_id TEXT NOT NULL,
    quote_version INTEGER NOT NULL,
    lead_id TEXT REFERENCES leads(id),
    agent_id TEXT REFERENCES agents(id),
    owner_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'CANCELLED')),
    net_booking_value_minor INTEGER NOT NULL CHECK (net_booking_value_minor > 0),
    created_at TEXT NOT NULL,
    confirmed_at TEXT,
    cancelled_at TEXT,
    cancellation_reason TEXT,
    FOREIGN KEY (quote_id, quote_version)
        REFERENCES quotation_versions(quote_id, version),
    CHECK (
        (status = 'DRAFT' AND confirmed_at IS NULL AND cancelled_at IS NULL)
        OR (status = 'CONFIRMED' AND confirmed_at IS NOT NULL AND cancelled_at IS NULL)
        OR (status = 'CANCELLED' AND confirmed_at IS NOT NULL AND cancelled_at IS NOT NULL)
    )
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bookings_one_active_per_plot
    ON bookings(plot_id) WHERE status = 'CONFIRMED';
CREATE INDEX IF NOT EXISTS ix_bookings_status_confirmed
    ON bookings(status, confirmed_at);

CREATE TABLE IF NOT EXISTS advance_receipts (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL REFERENCES bookings(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    received_at TEXT NOT NULL,
    method TEXT NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status = 'RECEIVED'),
    actor_label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS commissions (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
    agent_id TEXT NOT NULL REFERENCES agents(id),
    net_booking_value_minor INTEGER NOT NULL CHECK (net_booking_value_minor > 0),
    rate_snapshot TEXT NOT NULL,
    commission_amount_minor INTEGER NOT NULL CHECK (commission_amount_minor >= 0),
    approval_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at TEXT NOT NULL,
    CHECK (CAST(rate_snapshot AS REAL) >= 0 AND CAST(rate_snapshot AS REAL) <= 100)
);

CREATE TABLE IF NOT EXISTS commission_events (
    id TEXT PRIMARY KEY,
    commission_id TEXT NOT NULL REFERENCES commissions(id),
    event_type TEXT NOT NULL
        CHECK (event_type IN ('ACCRUAL', 'APPROVAL', 'REJECTION', 'PAYOUT', 'UNPAID_REVERSAL', 'OFFSET')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
    actor_label TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_events (
    id TEXT PRIMARY KEY,
    commission_id TEXT NOT NULL REFERENCES commissions(id),
    event_type TEXT NOT NULL CHECK (event_type IN ('DUE', 'REPAYMENT', 'OFFSET')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    actor_label TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    future_commission_id TEXT REFERENCES commissions(id),
    future_commission_event_id TEXT REFERENCES commission_events(id),
    occurred_at TEXT NOT NULL,
    CHECK (
        (event_type = 'OFFSET' AND future_commission_id IS NOT NULL
         AND future_commission_event_id IS NOT NULL)
        OR (event_type != 'OFFSET' AND future_commission_id IS NULL
            AND future_commission_event_id IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS business_settings (
    setting_key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    effective_at TEXT NOT NULL,
    changed_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    occurred_at TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    before_value TEXT,
    after_value TEXT,
    reason TEXT NOT NULL DEFAULT ''
);

CREATE TRIGGER IF NOT EXISTS quotation_versions_no_update
BEFORE UPDATE ON quotation_versions
BEGIN
    SELECT RAISE(ABORT, 'quotation versions are immutable');
END;
CREATE TRIGGER IF NOT EXISTS quotation_versions_no_delete
BEFORE DELETE ON quotation_versions
BEGIN
    SELECT RAISE(ABORT, 'quotation versions are immutable');
END;
CREATE TRIGGER IF NOT EXISTS quote_events_no_update
BEFORE UPDATE ON quote_version_events
BEGIN
    SELECT RAISE(ABORT, 'quotation events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS quote_events_no_delete
BEFORE DELETE ON quote_version_events
BEGIN
    SELECT RAISE(ABORT, 'quotation events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS approvals_no_update
BEFORE UPDATE ON approvals
BEGIN
    SELECT RAISE(ABORT, 'approvals are append-only');
END;
CREATE TRIGGER IF NOT EXISTS approvals_no_delete
BEFORE DELETE ON approvals
BEGIN
    SELECT RAISE(ABORT, 'approvals are append-only');
END;
CREATE TRIGGER IF NOT EXISTS commission_snapshot_no_update
BEFORE UPDATE OF booking_id, agent_id, net_booking_value_minor, rate_snapshot,
                 commission_amount_minor ON commissions
BEGIN
    SELECT RAISE(ABORT, 'commission snapshots are immutable');
END;
CREATE TRIGGER IF NOT EXISTS booking_snapshot_no_update
BEFORE UPDATE OF customer_id, plot_id, quote_id, quote_version, lead_id, agent_id,
                 owner_label, net_booking_value_minor ON bookings
BEGIN
    SELECT RAISE(ABORT, 'booking confirmation inputs are immutable');
END;
CREATE TRIGGER IF NOT EXISTS commission_events_no_update
BEFORE UPDATE ON commission_events
BEGIN
    SELECT RAISE(ABORT, 'commission events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS commission_events_no_delete
BEFORE DELETE ON commission_events
BEGIN
    SELECT RAISE(ABORT, 'commission events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS recovery_events_no_update
BEFORE UPDATE ON recovery_events
BEGIN
    SELECT RAISE(ABORT, 'recovery events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS recovery_events_no_delete
BEFORE DELETE ON recovery_events
BEGIN
    SELECT RAISE(ABORT, 'recovery events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
    SELECT RAISE(ABORT, 'audit events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
    SELECT RAISE(ABORT, 'audit events are append-only');
END;
"""


DEFAULT_SETTINGS = {
    "commission_default_rate": "2",
    "discount_manager_threshold": "5",
    "discount_owner_threshold": "10",
    "discount_maximum": "15",
    "minimum_advance_percent": "10",
    "currency": "INR",
}


def connect(database_path):
    connection = sqlite3.connect(str(database_path), timeout=10, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 10000")
    return connection


def initialize_database(database_path):
    path = Path(database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = connect(path)
    try:
        connection.executescript(SCHEMA)
        timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
        connection.execute("BEGIN IMMEDIATE")
        for key, value in DEFAULT_SETTINGS.items():
            connection.execute(
                "INSERT OR IGNORE INTO business_settings "
                "(setting_key, value, effective_at, changed_by) VALUES (?, ?, ?, ?)",
                (key, value, timestamp, "system"),
            )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def main():
    database_path = Path(__file__).resolve().parent.parent / "data" / "plotledger.sqlite3"
    initialize_database(database_path)
    print(f"PlotLedger database initialized at {database_path}")


if __name__ == "__main__":
    main()
