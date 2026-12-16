# Local API Reference

The MVP serves JSON and static files from `http://127.0.0.1:8000`. It binds only to loopback. JSON request bodies are objects, limited to 1 MB. Mutating requests may include `actor_label`; when omitted, the audit actor is `local-demo-operator`. Actor labels are not authenticated identities.

Errors use this shape:

```json
{
  "error": {
    "code": "DUPLICATE_CUSTOMER",
    "message": "A customer with this normalized phone or email already exists.",
    "details": { "matches": [] }
  }
}
```

## Health and analytics

| Method and path | Purpose |
|---|---|
| `GET /` | Responsive local workspace frontend with dashboard and Phase 3B–3E business modules. |
| `GET /health` | Server status, app version, and configured SQLite path. |
| `GET /api/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` | Database-derived dashboard metrics. Dates are optional and inclusive. |
| `GET /api/agents/performance?from=YYYY-MM-DD&to=YYYY-MM-DD` | Per-agent lead, conversion, customer, booking, sales, and commission metrics. Lead counts use the lead's current assignment; booking/commission measures use booking attribution. |

Example dashboard response shape:

```json
{
  "as_of": "2026-12-16T12:00:00+05:30",
  "period": { "from": null, "to": null },
  "metrics": {
    "total_leads": 60,
    "unique_customers": 60,
    "completed_site_visits": 10,
    "active_confirmed_bookings": 10,
    "distinct_confirmed_customers": 10,
    "available_plots": 30,
    "booked_plots": 10,
    "lead_conversion": {
      "numerator": 10,
      "denominator": 60,
      "rate_percent": "16.67",
      "display": "16.67%"
    },
    "total_confirmed_booking_value": "1234567.00",
    "total_advances_received": "123456.70",
    "pending_commission_approval": "24691.34",
    "approved_commission_payable": "10000.00",
    "commission_paid": "5000.00",
    "outstanding_commission": "40000.00",
    "commission_recovery_due": "2000.00"
  },
  "definitions": {}
}
```

The example numbers are illustrative only. Booking/customer counts are distinct counts. Lead conversion uses distinct non-duplicate leads created in the selected cohort and distinct leads with an active confirmed booking as of the report time. Commission paid counts payout events, not both payouts and commission summaries. Recovery due is the current unpaid recovery balance.

The Phase 3B–3D frontend consumes the existing routes; no new API endpoints were added. There is no individual project/customer/lead read route, project update route, or global activity-list route. Project and customer detail screens use list responses, lead details use the lead list plus its activity route, and the activities screen requests each lead's activity in small batches. Plot filters for availability, property type, facing, and text search are applied to the fetched inventory in the browser; `GET /api/plots` only supports project filtering. These are current API limitations, not additional server capabilities.

## Inventory, customers, leads, and activity

| Method and path | Purpose |
|---|---|
| `GET /api/projects` / `POST /api/projects` | List or create a project (`name`, `location`). |
| `GET /api/plots?project_id={id}` / `POST /api/plots` | List plots or create one with project, plot number, location, facing, dimensions (`length_ft`, `width_ft`), area, property type, and `price_per_sqft`. Response includes calculated `base_price`. |
| `PUT /api/plots/{plot_id}` | Update plot details or `active` state. |
| `GET /api/customers` / `POST /api/customers` | List or register customers. A normalized phone/email collision returns HTTP 409 with matching records and does not create a customer. |
| `GET /api/agents` / `POST /api/agents` | List or create an agent (`name`, optional `commission_rate`); an omitted rate uses the configured default. |
| `PUT /api/agents/{agent_id}/rate` | Set an agent-specific `commission_rate`; send `null` to return to the configured default. Optional `actor_label` records local workflow attribution. |
| `POST /api/leads` / `GET /api/leads` | Create or list leads (`customer_id`, `source`, `owner_label`, optional `agent_id`). |
| `PUT /api/leads/{lead_id}` | Update lead stage, owner, or assigned agent. |
| `GET /api/leads/{lead_id}/activity` | Read follow-up and site-visit history. |
| `POST /api/leads/{lead_id}/follow-ups` | Add dated follow-up (`due_at`, `owner_label`, optional status/outcome/notes). |
| `PUT /api/follow-ups/{follow_up_id}` | Update follow-up date, owner, status, outcome, or notes. |
| `POST /api/leads/{lead_id}/site-visits` | Schedule a visit or record an outcome (`scheduled_at`, `owner_label`, optional status/outcome/notes). |
| `PUT /api/site-visits/{visit_id}` | Update the visit date, owner, status, outcome, or notes. |

Example plot request:

```json
{
  "project_id": "project-id",
  "plot_number": "A-001",
  "location": "North Block",
  "facing": "East",
  "length_ft": "40",
  "width_ft": "30",
  "area_sqft": "1200",
  "property_type": "Residential Plot",
  "price_per_sqft": "125"
}
```

Plot base price is `area_sqft × price_per_sqft`, rounded half-up to two currency decimals.

## Quotations, approvals, and bookings

| Method and path | Purpose |
|---|---|
| `GET /api/quotes` / `GET /api/quotes/{quote_id}?version={n}` | List current quote versions or read a specified immutable version. |
| `POST /api/quotes` | Create an immutable quote version from a lead, customer, plot, and discount percentage. Optional `tax_amount` and `statutory_fee_amount` are recorded but excluded from net booking/commission basis. |
| `POST /api/quotes/{quote_id}/versions` | Create a new immutable version; prior versions and decisions remain recorded. |
| `POST /api/quotes/{quote_id}/approval` | Submit `version`, `role` (`MANAGER` or `OWNER`), `decision` (`APPROVED` or `REJECTED`), and optional reason. |
| `POST /api/quotes/{quote_id}/accept` | Accept a version after any required approval has been granted. |
| `GET /api/bookings` / `GET /api/bookings/{booking_id}` | List/read booking requests and current state. |
| `POST /api/bookings` | Create a draft from an accepted quotation (`quote_id`, `quote_version`, `owner_label`, optional `lead_id`, `agent_id`). |
| `POST /api/bookings/{booking_id}/advances` | Record a received advance (`amount`, `method`, optional reference/date). |
| `POST /api/bookings/{booking_id}/confirm` | Atomically confirm only if required fields, approvals, minimum advance, and plot availability pass. |
| `POST /api/bookings/{booking_id}/cancel` | Cancel with a required `reason`; releases the plot and records commission reversal/recovery events. |

Example create-quote body:

```json
{
  "lead_id": "lead-id",
  "customer_id": "customer-id",
  "plot_id": "plot-id",
  "discount_percent": "12",
  "tax_amount": "0",
  "statutory_fee_amount": "0"
}
```

Default discount routing is 0–5% no approval, over 5–10% manager, over 10–15% owner, and over 15% rejected. Threshold values are saved with each quote version. A booking draft does not reserve a plot; a database uniqueness constraint and transaction prevent duplicate active confirmations.

To inspect an immutable historical quotation version, use the existing read route with its version query parameter, for example `GET /api/quotes/{quote_id}?version=1`. The frontend uses this contract for version history and does not add a separate endpoint.

`GET /api/bookings/{booking_id}` currently returns `advances_received` as an aggregate total; it does not return receipt-level entries or a receipt-history route. The Phase 3C frontend confirms successful receipt creation from the POST response and displays the aggregate total from booking detail. **Smallest proposed API enhancement for a later phase:** add a read-only `advances` array to booking detail, with each receipt's amount, method, reference, and receipt date. No such capability is implemented or claimed in this phase.

Commission action endpoints append backend events and use server-generated timestamps. The payout and repayment request bodies do not support caller-supplied dates or references; the UI therefore accepts an optional reason/note only and does not display a fabricated date/reference history. There is no commission event-history route: commission GET responses expose immutable snapshot fields and aggregate approval, paid, reversal, offset, recovery-due, and settled balances. The read-only audit screen can show supported audit events, but it does not provide commission event rows. Actor labels are workflow attribution, not authenticated identity or role enforcement. A recorded payout or repayment is a ledger entry; it does not initiate or verify a transfer.

## Commission, settings, audit, and CSV

| Method and path | Purpose |
|---|---|
| `GET /api/commissions` / `GET /api/commissions/{commission_id}` | Read immutable confirmation snapshots and balances derived from commission/recovery events. Returns aggregates, not individual event rows. |
| `POST /api/commissions/{commission_id}/approval` | Decide a pending commission with `decision` (`APPROVED` or `REJECTED`), optional `reason`, and optional `actor_label`. Only active confirmed bookings with a pending decision are eligible. |
| `POST /api/commissions/{commission_id}/payouts` | Record a partial/full payout (`amount`, optional `reason`, optional `actor_label`) no greater than approved payable. |
| `POST /api/commissions/{commission_id}/recoveries` | Record repayment (`amount`, optional `reason`, optional `actor_label`) against cancellation recovery. |
| `POST /api/commissions/{commission_id}/offsets` | Apply an offset to the same agent's future approved commission. Requires `future_commission_id` and `amount`; optional `reason` and `actor_label`; the linked recovery and payable balances are both updated atomically. |
| `GET /api/settings` / `PUT /api/settings` | Read or update `commission_default_rate`, `discount_manager_threshold`, `discount_owner_threshold`, `discount_maximum`, `minimum_advance_percent`, and `currency`. PUT body: `{"settings":{"discount_manager_threshold":"5","discount_owner_threshold":"10","discount_maximum":"15"},"actor_label":"Local demo operator"}`. Percentages must be 0–100; discount bands must satisfy `0 ≤ manager ≤ owner ≤ maximum < 100`. Currency is a three-letter display code only; no conversion occurs. Changes are prospective and audited. |
| `GET /api/audit?limit=200` | Read newest-first application audit events (limit 1–1,000; default 200). Fields include timestamp, actor label, entity type/reference, action, before/after values, and reason. The UI filters only within the returned result. |
| `GET /api/reports/{inventory,leads,bookings,advances,commissions,dashboard}.csv` | Download a CSV; date-window reports accept optional `from=YYYY-MM-DD&to=YYYY-MM-DD`. Each includes generated time and period columns. Formula-like text is neutralized. |

### Report periods and known export gaps

- `inventory.csv` is a current inventory snapshot; the date parameters are metadata and do not filter its rows.
- `leads.csv` filters the lead creation cohort and includes linked customer fields and current assignment, but not follow-up/site-visit histories.
- `bookings.csv` filters by confirmation date, or booking creation date for an unconfirmed draft.
- `advances.csv` contains individual received receipt rows filtered by receipt date, although booking detail exposes only an aggregate advance total and no receipt-history JSON endpoint exists.
- `commissions.csv` filters by commission creation/confirmation date and includes the immutable snapshot plus aggregate payout/reversal/offset/recovery balances; it does not include individual commission/recovery event rows.
- `dashboard.csv` applies the dashboard's measure-specific cohort/event dates. Inventory counts and recovery outstanding are current/as-of balances. Lead conversion is flattened to a display rate plus numerator, denominator, and numeric rate columns so it agrees with the JSON KPI.
- The agent-performance preview uses `GET /api/agents/performance?from=&to=`. There is no CSV route for agent performance, quotation versions/approvals, activity event rows, or detailed commission/recovery events. No substitute route is claimed.

The Reports UI previews dashboard KPIs and agent performance from their existing JSON APIs. CSV-only datasets are downloadable, not previewed. "Advances received" is a gross receipt measure; refunds are outside scope, so it must not be interpreted as net cash retained.

The current frontend includes read-only settings and audit-history screens. The audit viewer is not tamper-proof storage; actor labels do not establish identity. CSV export/download requests are not currently written as audit events. No authentication or authorization is implied.

## Local-only boundary

The server binds to `127.0.0.1`, not a LAN interface. It has no login or secure role enforcement and is suitable only for synthetic local demo data, not production personal information.
