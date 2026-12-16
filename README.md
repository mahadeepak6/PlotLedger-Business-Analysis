# PlotLedger
### Real Estate Sales Operations & Commission Management
An implemented local prototype connecting property inventory, customer enquiries, quotations, bookings, and agent commission settlement.
## Business problem and solution
Property sales records often live in separate spreadsheets and messages. PlotLedger links leads, plot availability, discount decisions, advances, and commission records in one traceable workflow.
## Application screenshots
![PlotLedger dashboard](docs/screenshots/dashboard.png)

| Property inventory | Customer leads |
|---|---|
| ![Property inventory](docs/screenshots/inventory.png) | ![Customer leads](docs/screenshots/leads.png) |

| Booking management | Commission ledger |
|---|---|
| ![Booking management](docs/screenshots/booking.png) | ![Commission ledger](docs/screenshots/commission-ledger.png) |

<details>
<summary>Quotations, approvals and reports</summary>

| Quotations | Discount approvals | Reports |
|---|---|---|
| ![Quotations](docs/screenshots/quotation.png) | ![Discount approvals](docs/screenshots/approvals.png) | ![Reports](docs/screenshots/reports.png) |

</details>
## Key features
- Project and plot inventory with area-based pricing and availability.
- Customer and lead tracking, duplicate review, follow-ups, and site visits.
- Versioned quotations with configurable discount approvals.
- Booking confirmation checks for quote approval, advance, and plot availability.
- Commission snapshots, approvals, payout records, and cancellation recovery.
- Dashboard KPIs, CSV reports, prospective settings, and read-only audit history.
## Business workflow
```mermaid
flowchart LR
    A[Enquiry] --> B[Lead and follow-up] --> C[Quotation]
    C --> D{Approval needed?}
    D -->|Yes| E[Manager or owner approval] --> F[Accept quote]
    D -->|No| F
    F --> G[Booking draft and advance] --> H{Checks pass?}
    H -->|No| G
    H -->|Yes| I[Confirm booking] --> J[Commission settlement]
```
## Business Analysis documentation
| Deliverable | Link |
|---|---|
| BRD and SRS | [BRD](docs/BRD.md) / [SRS](docs/SRS.md) |
| Business rules and decision tables | [Rules](docs/processes-and-rules.md#business-rules) / [Discount decisions](docs/processes-and-rules.md#discount-decision-table) |
| UML use case, sequence, BPMN-style diagrams, wireframes | [Use case](docs/portfolio-diagrams.md#uml-use-case) / [Sequence](docs/portfolio-diagrams.md#booking-confirmation-sequence) / [BPMN](docs/portfolio-diagrams.md#bpmn-workflow) / [Wireframes](docs/portfolio-diagrams.md#low-fidelity-wireframes) |
| Requirements Traceability Matrix | [RTM](docs/requirements-traceability.md) |
| SQL examples and verified outputs | [SQL cookbook](docs/sql-cookbook.md) |
| Excel-compatible reports and exercises | [Excel exercises](docs/excel-exercises.md) |
## Technology
Python 3.11 standard library, SQLite, HTML, CSS, and vanilla JavaScript. The local Python server provides JSON APIs and CSV reports; no external services or package installation are required.

## Render public demo
1. Push the repository to GitHub and create a Render **Blueprint** from it.
2. Render reads [`render.yaml`](render.yaml), builds with Python's standard library, and starts `python -m plotledger.server`.
3. Check `/health` after deploy. Render supplies `PORT`; the service binds to `0.0.0.0`.

The public demo enables backend-enforced read-only mode: `POST`, `PUT`, `PATCH`, and `DELETE` requests are rejected. Startup initializes SQLite and seeds synthetic records in `/tmp/plotledger.sqlite3`. Free Render storage is ephemeral, so the demo database can reset after restarts or redeployments. No hosted deployment is claimed until the live service is checked.

## Quick start
Install Python 3.11, clone the repository, and run `start.bat`:
```powershell
git clone https://github.com/mahadeepak6/PlotLedger-Business-Analysis.git
cd PlotLedger-Business-Analysis
.\start.bat
```
Open `http://127.0.0.1:8000`. The startup script initializes SQLite and generates the synthetic demo records. Stop with Ctrl+C.

## Testing
Recorded verification: **28 automated tests passed**, **24 developer-executed UAT scenarios**, and **20 SQLite queries verified against the seeded database**. Developer-executed UAT is not stakeholder approval.

## Limitations and disclosure
This prototype has no secure authentication or role enforcement, payment processing, customer refunds, or tamper-proof audit storage. Some receipt, quotation, activity, and commission-event details are not exposed by existing APIs.

All demo data and business policies are synthetic or hypothetical. Development was AI-assisted. Industry workflow research references [Sell.Do and Buildesk](docs/research-notes.md); PlotLedger is independent and unaffiliated.
