# PlotLedger

**Real Estate Sales Operations & Commission Management**

PlotLedger is a proposed, local-first portfolio MVP for small land developers, residential plot promoters, real estate agencies, sales executives, brokers, and finance teams. It brings property inventory, leads, visits, quotations, bookings, advances, and commission records into one traceable workflow instead of disconnected spreadsheets.

## Project status

**Phases 1 through 3E are implemented.** The product is a local portfolio MVP, not a production system. Development was AI-assisted; all included records and policy examples are synthetic. See the [BRD](docs/BRD.md), [SRS](docs/SRS.md), [business rules and decision tables](docs/processes-and-rules.md), [UML, sequence, BPMN-style diagrams and wireframes](docs/portfolio-diagrams.md), [ER model and KPIs](docs/data-and-kpis.md), [process diagrams](docs/process-diagrams.md), [stories and acceptance criteria](docs/stories-and-acceptance.md), [requirements traceability matrix](docs/requirements-traceability.md), [SQLite SQL cookbook](docs/sql-cookbook.md), [Excel practice reports](docs/excel-exercises.md), [API reference](docs/api.md), [research notes](docs/research-notes.md), [change-request register](docs/change-requests.md), and [implementation plan](docs/implementation-plan.md). Portfolio materials: [project summary](docs/project-summary.md), [user guide](docs/user-guide.md), [five-minute demo script](docs/demo-script.md), [interview revision guide](docs/interview-preparation.md), [resume bullets](docs/resume-description.md), and [developer-executed UAT](docs/UAT.md).

## Screenshots

Captured from the running local application with the seeded synthetic database. The Approvals image shows the quotation approval workspace as it exists in the demo data; no approval queue items were pending in that snapshot.

| Dashboard | Property inventory |
|---|---|
| ![PlotLedger dashboard](docs/screenshots/dashboard.png) | ![PlotLedger property inventory](docs/screenshots/inventory.png) |

| Leads | Quotations |
|---|---|
| ![PlotLedger leads](docs/screenshots/leads.png) | ![PlotLedger quotations](docs/screenshots/quotation.png) |

| Booking | Discount approvals |
|---|---|
| ![PlotLedger booking workspace](docs/screenshots/booking.png) | ![PlotLedger discount approval workspace](docs/screenshots/approvals.png) |

| Commission ledger | Reports |
|---|---|
| ![PlotLedger commission ledger](docs/screenshots/commission-ledger.png) | ![PlotLedger reports](docs/screenshots/reports.png) |

## MVP technology and boundaries

- Python 3.11 standard library, SQLite, HTML, CSS, and vanilla JavaScript only.
- Local files on the D: drive; project target is under 10 MB.
- No new installations, external APIs, Node.js, or Docker.
- Synthetic data and explicitly hypothetical commercial policies.
- No tax/legal advice, payment gateway, statutory-fee calculation, customer portal, or production identity/security system.
- The initial operating assumption is one local workstation and one active operator at a time. Role-based workflow and actor attribution are useful for a demo, but do not constitute secure authentication.

## Implemented backend MVP

- Relational SQLite schema, foreign keys, constraints, indexes, transactional booking confirmation, and immutable quote/commission snapshots.
- Project/plot inventory, area-based plot prices, normalized customer duplicate detection, leads, follow-ups, visits, quote approvals, bookings, advances, commission approvals/payouts, cancellation reversals, repayments, and same-agent future commission offsets.
- Loopback-only JSON API, database-derived dashboard and agent analytics, CSV reports, audit history, and a minimal local health page.
- Synthetic data: 3 projects, 40 plots, 60 customers/leads, 5 agents, 12 confirmed bookings (10 active and 2 cancelled), with approval and commission scenarios.

## Phase 3A frontend foundation

- Responsive light-theme workspace shell with collapsible desktop navigation, mobile menu, top navigation, and a visible local demonstration-mode indicator.
- Navigation for all implemented modules, including reports, business settings, and read-only audit history.
- Dashboard pulls reporting-period metrics and agent performance from the existing SQLite-backed API. Inventory counts are a current snapshot; commission recovery is labeled as an as-of balance.
- Reusable JSON request/error handling, period filter form, data table, status/availability indicators, loading and retry states, accessible notifications, and a reusable confirmation dialog.
- KPI definitions are shown from API response definitions. No KPI values are hardcoded in the browser.
- Actor/workspace labeling explicitly does not claim authentication. The UI is for synthetic local demo data only.

## Phase 3B business-module frontend

- Projects: searchable list, project detail, project-wise inventory counts, project creation, and navigation to its plots.
- Plot inventory: searchable/sortable table, project/availability/type/facing filters, creation and supported editing, inactive/booked distinctions, and an INR price preview. Saved price is taken from the backend response.
- Customers: searchable list, registration, details with related leads, and normalized duplicate-match review. Operators can open a match or reuse it to create a lead; duplicate submission does not silently create a record.
- Leads: searchable/filterable list, stage summary using returned data, creation with an existing or new customer, agent assignment, and supported stage/owner/agent updates.
- Activities: follow-up and site-visit scheduling, supported status/outcome updates, chronological lead history, and a cross-lead upcoming/overdue view.
- All screens use existing API contracts. Since no global activity endpoint exists, the activities view reads activity history for each lead in bounded batches. Customer and lead detail views are composed from existing list routes.

## Phase 3C quotation and booking frontend

- Quotations: searchable/filterable list, plot-based price preview, policy thresholds read from the settings API, immutable version details/history, revisions, version-specific approval/rejection attribution, and eligible acceptance.
- Bookings: draft creation from accepted quotations, booking detail, advance entry, confirmation review, cancellation with a required reason, and refresh of inventory/dashboard state after successful mutations.
- Confirmation displays backend-calculated minimum advance and blocks underfunded bookings. A browser workflow verified that Rs. 99,999.99 is insufficient against a Rs. 1,00,000.00 minimum and that adding Rs. 0.01 reaches the exact threshold.
- Confirmed booking details show the backend-created commission snapshot as read-only; commission decisions, payouts, and recoveries are managed in the Commissions workspace.
- The booking detail endpoint exposes only aggregate advances received, not individual receipt history. The UI discloses this API limitation and does not fabricate receipt records.
- Actor and role labels are local workflow attribution only, not secure authentication. All browser mutations were performed in a separate temporary database.

## Phase 3D agent and commission frontend

- Agents: registration, search, agent-specific/default rates, rate editing, current assigned-lead and attributed-booking details, and backend-derived performance and balances.
- Commissions: searchable and filterable immutable snapshots; pending approval/rejection; partial/full payout entries; cancellation reversal/recovery; recovery repayments; and atomic same-agent offsets against eligible future approved commissions.
- Commission summaries and balances use backend API values. The UI does not recalculate historical snapshots, initiate money transfers, or imply authentication.
- Cancellation preserves unpaid reversal and paid recovery as separate balances; customer advance refunds are not supported.
- The commission API does not expose commission event rows, decision history, payout dates, or payout references. The UI discloses this limitation; it does not invent an event history. Booking detail also still lacks receipt-level advance history.
- Reports, business-settings editing, and audit-history screens are implemented in Phase 3E below.

## Phase 3E reports, settings, and audit

- Reports: download the six existing CSV exports (inventory, leads/customer metadata, bookings, advance receipts, aggregate commission/recovery balances, and dashboard KPIs); preview dashboard KPIs and agent performance from existing JSON APIs. The dashboard CSV exports conversion display, numerator, denominator, and numeric rate.
- Reports distinguish current inventory snapshots, lead cohorts, booking/receipt/commission event dates, and as-of recovery balances. Gross advances are not described as net cash retained.
- Settings: edit default commission rate, discount thresholds, maximum discount, minimum advance percentage, and currency display code. Changes require confirmation, are audited, affect future decisions, and do not recalculate snapshots.
- Audit: search/filter a limited newest-first result set and inspect before/after values. The view is read-only and discloses the limit, lack of authentication, and lack of tamper-proof storage.
- The reporting API has no CSV routes for quotation/approval history, activity rows, agent-performance CSV, or individual commission/recovery events. These are visible as gaps; no routes or exports are invented.

## Run locally

From `D:\BA_Projects\PlotLedger`:

```powershell
.\start.bat
```

Or run the steps separately:

```powershell
python -m plotledger.database
python -m plotledger.seed
python -m plotledger.server
```

Open `http://127.0.0.1:8000`. The SQLite database is stored at `data\plotledger.sqlite3`. To run verification:

```powershell
python -m unittest discover -s tests -v
```

The API and status response examples are in the [API reference](docs/api.md).

The local database is intentionally ignored by Git; it is not part of the portfolio release. On a clean checkout, `start.bat` recreates the schema and synthetic demo records. To do this without starting the server, run `python -m plotledger.database` followed by `python -m plotledger.seed`. Seeding is idempotent for the marked demo database and refuses to mix its records into a non-empty, unmarked database.

## Phase 3D historical verification

- Automated verification: `python -m unittest discover -s tests -v` passed **27/27 tests**; `python -m compileall -q plotledger tests` passed.
- Phase 3D browser checks used a separate seeded SQLite database. They covered agent registration with the default rate, editing rates while preserving an existing 2% commission snapshot, commission approval and rejection, partial and full payout, overpayment validation with input preservation, cancellation after partial payment, unpaid reversal and paid recovery, partial/full recovery repayment, same-agent offset, and rejection of zero, excessive, and cross-agent recovery operations without balance changes. Dashboard and agent metrics refreshed from API data.
- Agents and Commissions were checked at 1280px, 390px, and 320px after responsive layout settled; there was no page-level horizontal overflow. No JavaScript page errors occurred after fixing the duplicate function declaration. Negative financial/advance validations returned expected HTTP 400/409 responses. The app launched through `start.bat` and `/health` returned HTTP 200.
- SQLite `PRAGMA integrity_check` returned `ok` for both databases before cleanup. The persistent database was not mutated and retains 3 projects, 40 plots, 60 customers/leads, 5 agents, and 12 bookings (10 confirmed, 2 cancelled). The isolated browser database was removed after testing.

At Phase 3D completion, before Phase 3E, the project occupied **1,134,744 bytes** including local Python bytecode caches. Commission event rows, payout/repayment dates and references, receipt-level advance history, historical lead reassignment analytics, customer refunds, and secure authentication were not implemented; reports, settings editing, and audit-history screens were still planned. See the [requirements traceability matrix](docs/requirements-traceability.md) and [API reference](docs/api.md) for current evidence and API limitations.

## Final Phase 3E verification

Final Phase 3E verification:

- `python -m unittest discover -s tests -v`: **28 tests passed**.
- `python -m compileall -q plotledger tests`: **passed**.
- `start.bat` initialized idempotently and launched the app; `/health` returned HTTP 200 and `/` returned HTTP 200. The verification server was stopped afterward.
- All 13 primary screens were checked at 1280px, 390px, and 320px (**39 screen/viewport checks**): zero page-level horizontal overflow and zero JavaScript page errors. The mobile menu opened and closed at 320px. A separate 13-screen desktop sweep recorded no console or page errors.
- Report checks: the filtered CSV endpoint returned HTTP 200 with CSV content type and attachment filename; dashboard CSV values matched the API, including conversion numerator, denominator, display, and rate. The conversion regression test passed.
- Business-settings validation and save, audit search/filter/detail, and the `Business Setting` audit entity label were checked in the browser.
- Persistent SQLite: `PRAGMA integrity_check` returned `ok`; **3 projects, 40 plots, 60 customers, 60 leads, 5 agents, and 12 bookings** (10 confirmed, 2 cancelled); currency remains INR. Database size: **352,256 bytes**.
- The pre-portfolio MVP footprint was **1,238,143 bytes**. The committed GitHub payload is about **1.30 MB**; the full worktree excluding `.git` metadata, including the ignored local SQLite database and caches, is about **1.93 MB**. Both are below the 10 MB limit. The persistent synthetic database was preserved locally and is not committed.

The full scenario steps and observed outcomes are in [developer-executed UAT](docs/UAT.md); requirement-specific backend/frontend coverage and limitations are in [requirements traceability](docs/requirements-traceability.md). Known API gaps remain: receipt-level history in booking detail, quotation/activity/agent-performance exports, commission/recovery event-history exports, and audit entries for CSV exports. Currency is display-only, actor labels are not authentication, audit storage is not tamper-proof, and customer refunds are out of scope.

## Research and independence

Public product pages were consulted for industry patterns only. PlotLedger is an independent concept, is not affiliated with Sell.Do or Buildesk, and does not reproduce their design or proprietary materials. See [research notes](docs/research-notes.md) for accessed pages and limitations.
