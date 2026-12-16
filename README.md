# PlotLedger — Real Estate Sales Operations & Commission Management

PlotLedger is an independent, implemented local prototype for managing property sales from enquiry through booking and agent commission settlement. It connects inventory, customers, leads, quotations, approvals, advances, and commission records in one workflow. The project demonstrates Business Analysis and a working software prototype; it is not a production or multi-user system.

## Business problem

Property sales teams may track plot availability, customer enquiries, discount decisions, advances, and broker commissions in separate spreadsheets and messages. That separation makes follow-up, approval, and financial reconciliation harder to review.

## Solution

- Project and plot inventory with area-based pricing and current availability.
- Customer and lead records, duplicate-contact review, follow-ups, and site visits.
- Versioned quotations with configurable discount approvals.
- Booking confirmation checks quote approval, received advance, and plot availability.
- Commission snapshots, approvals, payout records, cancellation reversals, and recovery balances.
- Dashboard KPIs, supported CSV exports, prospective settings, and read-only audit history.

## Business workflow

```mermaid
flowchart LR
    A[Enquiry] --> B[Lead and activities] --> C[Versioned quote] --> D{Approval needed?}
    D -->|Yes| E[Manager or owner decision] --> F[Accept quote]
    D -->|No| F
    F --> G[Booking draft and advance] --> H{Checks pass?}
    H -->|No| G
    H -->|Yes| I[Confirm booking] --> J[Commission and settlement]
```

## Screenshots
| Dashboard | Commission ledger |
|---|---|
| ![PlotLedger dashboard](docs/screenshots/dashboard.png) | ![PlotLedger commission ledger](docs/screenshots/commission-ledger.png) |

<details>
<summary>More application screenshots</summary>

| Screen | Screenshot |
|---|---|
| Inventory | ![Property inventory](docs/screenshots/inventory.png) |
| Leads | ![Leads](docs/screenshots/leads.png) |
| Quotations | ![Quotations](docs/screenshots/quotation.png) |
| Bookings | ![Bookings](docs/screenshots/booking.png) |
| Discount approvals | ![Discount approvals](docs/screenshots/approvals.png) |
| Reports | ![Reports](docs/screenshots/reports.png) |

</details>

## Business Analysis deliverables
| Deliverable | Link |
|---|---|
| Business Requirements Document (BRD) | [BRD](docs/BRD.md) |
| Software Requirements Specification (SRS) | [SRS](docs/SRS.md) |
| Business rules | [Rules](docs/processes-and-rules.md#business-rules) |
| Discount decision tables | [Decision tables](docs/processes-and-rules.md#discount-decision-table) |
| UML use case diagram | [Use case](docs/portfolio-diagrams.md#uml-use-case) |
| Sequence diagram | [Booking confirmation](docs/portfolio-diagrams.md#booking-confirmation-sequence) |
| BPMN-style process diagram | [Workflow](docs/portfolio-diagrams.md#bpmn-workflow) |
| Wireframes | [Low-fidelity screens](docs/portfolio-diagrams.md#low-fidelity-wireframes) |
| ER model and KPI definitions | [Data model](docs/data-and-kpis.md) |
| Requirements Traceability Matrix (RTM) | [RTM](docs/requirements-traceability.md) |
| SQLite queries and verified outputs | [SQL cookbook](docs/sql-cookbook.md) |
| Excel-compatible reports and exercises | [Excel exercises](docs/excel-exercises.md) |

## Technology
Python 3.11 standard library, SQLite, HTML, CSS, and vanilla JavaScript. A local Python HTTP server provides JSON APIs and CSV reports; no external services or package dependencies are required.

## Run on Windows

Install Python 3.11, clone the repository, then run the startup script:

```powershell
git clone https://github.com/mahadeepak6/PlotLedger-Business-Analysis.git
cd PlotLedger-Business-Analysis
.\start.bat
```

Open `http://127.0.0.1:8000`. The script initializes SQLite and generates the synthetic demo records. Stop the server with Ctrl+C. Run tests with `python -m unittest discover -s tests -v`.

## Verification

Recorded results: **28 automated tests passed**, **24 developer-executed UAT scenarios**, **20 SQLite queries verified against the seeded database**, and **39 viewport checks**. Developer-executed UAT is not stakeholder approval.

## Limitations and disclosure

There is no secure authentication, role enforcement, tamper-proof audit storage, payment transfer, or customer refund workflow. Booking detail exposes aggregate advances, not receipt history; some quotation, activity, agent-performance, and commission event exports are unavailable. See the [RTM](docs/requirements-traceability.md).

All demo records and business policies are synthetic or hypothetical. Development was AI-assisted. Industry product pages informed general workflow context only; PlotLedger is independent and unaffiliated. Sources and limitations are documented in [industry research notes](docs/research-notes.md).

For phase-by-phase implementation notes, see [development history](docs/development-history.md).
