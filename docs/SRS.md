# Software Requirements Specification (SRS)

**Product:** PlotLedger  
**Status:** Updated requirements baseline; Phase 3E MVP implemented and verified with documented reporting and audit gaps
**Requirement identifiers:** Functional requirements use `FR-###`; non-functional requirements use `NFR-###`. User stories and acceptance checks trace to these IDs in [stories and acceptance criteria](stories-and-acceptance.md).

## 1. Product and operating environment

PlotLedger is a local-first sales operations application for a small real-estate business. The proposed MVP uses Python 3.11 standard library for application logic, SQLite for persistence, and HTML/CSS/vanilla JavaScript for the interface. It must not depend on external APIs, new packages, Node.js, Docker, or files outside the D: drive. Project size target is under 10 MB.

The MVP assumes a single local workstation and one active operator. It is not a secure multi-user application. Actor and role values support workflow attribution only.

## 2. Functional requirements

| ID | Requirement |
|---|---|
| FR-001 | The system shall maintain projects and plots, including unique plot number per project, location, facing, dimensions, property type, area in square feet, price per square foot, active state, and availability state. Base plot price shall be calculated from area × price per square foot. A confirmed booking shall make its plot unavailable; cancellation shall release it unless inactive. |
| FR-002 | The system shall maintain customer and lead records, including contact details, source, owner, stage, and optional assigned agent. Each booking shall reference a customer and may reference the originating lead. |
| FR-003 | The system shall record dated follow-ups and site visits, including responsible user, scheduled time, outcome, and notes. |
| FR-004 | The system shall create immutable, versioned quotations for a plot and customer, recording property/area/price inputs, calculated list/base price, agreed base price, discount percentage, excluded taxes/statutory fees, and status. A changed input or price shall create a new quotation version and require approvals to be re-evaluated. |
| FR-005 | The system shall create booking requests and permit confirmation only when mandatory fields are valid, the accepted quote has required approval, the plot is available, and recorded advances meet the configured minimum. Confirmation shall prevent another active booking for that plot. |
| FR-006 | The system shall record basic advance receipts against a booking request or confirmed booking, including amount, date, method, and reference. It shall not process payments or calculate refunds. |
| FR-007 | The system shall maintain agent commission-rate settings, defaulting to 2% for an attributed agent when no agent-specific rate is configured. At confirmation, it shall snapshot the applicable rate and commission amount calculated from net booking value. A booking without an attributed agent shall not create an agent commission case. |
| FR-008 | The system shall track commission approval and payout amounts, including partial payouts. On cancellation, it shall reverse any unpaid commission balance and record recovery due for commission already paid. Recoveries shall support recorded repayments or offsets against future approved commission, retaining the linked records. |
| FR-009 | The system shall provide agent and sales performance measures, including lead conversion, site-visit outcomes, bookings, and commission status, using the formulas in [data model and KPIs](data-and-kpis.md). |
| FR-010 | The system shall export filtered inventory, lead/activity, booking, advance, commission, and KPI data to CSV. Exported fields and totals shall follow the same definitions used on screen. |
| FR-011 | The local operator shall be able to edit hypothetical business settings, including commission default/rates, manager/owner/maximum discount thresholds, minimum advance percentage, and currency display. Discount thresholds shall be validated as `0% ≤ manager threshold ≤ owner threshold ≤ maximum discount < 100%`. Changes shall be audited and shall not alter existing confirmation snapshots. Actor labels do not establish authorization or identity. |
| FR-012 | The system shall keep an application-level, append-only audit history of material create/update/status/approval/payment/export actions, recording timestamp, actor label, entity, action, and relevant before/after values or reason. The UI shall not offer audit-entry edits or deletion. |
| FR-013 | The system shall persist business data in a local SQLite database and serve local static interface files without a third-party runtime dependency. |
| FR-014 | The system shall detect an existing customer when a normalized phone number or normalized email matches, return the matching customer for review, and prevent accidental duplicate registration. Phone normalization shall retain digits only; email normalization shall trim whitespace and compare case-insensitively. |
| FR-015 | The system shall calculate base plot price from positive area in square feet multiplied by a positive price per square foot, using decimal-safe arithmetic and currency rounding. |

## 3. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-001 | The complete project and synthetic dataset shall remain under 10 MB; the application shall use only the specified installed Python runtime and standard library. |
| NFR-002 | Confirmation and inventory-availability checks shall be atomic so two requests cannot confirm the same plot. A failed confirmation shall leave no partial booking, payment, commission, or inventory changes. |
| NFR-003 | Monetary calculations shall use decimal-safe arithmetic and round calculated currency amounts to two decimal places using round-half-up. Stored confirmation snapshots shall remain unchanged when settings or list prices change later. |
| NFR-004 | Forms shall clearly identify required fields and show validation or business-rule failures without silently accepting or discarding input. |
| NFR-005 | The interface and documentation shall use beginner-friendly language and define status/KPI terms. Reports shall include filter dates and an as-of date where needed to interpret results. |

### Reporting implementation note

The UI currently exposes CSVs for inventory, lead/customer metadata, bookings, advance receipts, aggregate commission/recovery balances, and dashboard KPIs. It also previews agent performance from the existing JSON API. Quotation history, follow-up/site-visit rows, agent-performance CSV, and event-level commission/recovery history have no existing CSV route and are not represented as available downloads. The smallest future API enhancement is to add read-only report routes for these datasets with explicit period semantics; this is a documented gap, not an implemented endpoint.

## 4. Core validation and state rules

The detailed rules and decision tables are in [processes and rules](processes-and-rules.md). Minimum confirmation checks are:

1. Customer, plot, accepted quote, confirmation date, and an identified sales owner are present; amounts are positive and internally consistent.
2. Any required discount approval is approved for the exact quote version.
3. The plot is active and available at the time of the confirmation transaction.
4. Total recorded received advances are at least the configured percentage of net booking value.
5. No other active confirmed booking exists for that plot.
6. If an agent is attributed, the system snapshots the applicable rate and calculated commission; otherwise it creates no agent commission case. All confirmation effects are recorded atomically.

## 5. Security, privacy, and integrity boundaries

This local MVP is not designed for confidential or regulated production information. Use synthetic data only. It has no login or secure role enforcement; selecting an actor/role does not prove identity. The audit trail is an application control, not tamper-proof storage. CSV files can contain business information and must be stored and shared carefully. Formula-like text in CSV exports should be neutralized to reduce spreadsheet formula execution risk.

## 6. Requirement traceability

`BR-001` maps to `FR-001` and `FR-015`; `BR-002` maps to `FR-002`–`FR-004` and `FR-014`; `BR-003` maps to `FR-005`–`FR-006`; `BR-004` maps to `FR-007`–`FR-008`; `BR-005` maps to `FR-009`–`FR-012`; `BR-006` maps to `FR-014`; and `BR-007` maps to `FR-001` and `FR-015`. `FR-013` and `NFR-001`–`NFR-005` support the operating constraints and quality expectations. Acceptance checks are `AC-###` in the stories document. Existing requirement identifiers are retained; `BR-006`, `BR-007`, `FR-014`, and `FR-015` extend the baseline.
