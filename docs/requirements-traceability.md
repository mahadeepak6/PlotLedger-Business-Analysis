# PlotLedger — Requirements Traceability and Verification

## Verification basis

This matrix reflects the implemented local MVP, automated backend tests, isolated-database browser flows, the observed responsive-screen checks, and documentation review. Detailed developer-executed cases and actual outcomes are in [UAT.md](./UAT.md). This is not stakeholder acceptance or production certification.

Verification labels:

- **Verified** — requirement behavior was exercised through the backend, UI, or both, as stated.
- **Partially verified** — implemented scope was exercised, but a known API/UI/reporting gap prevents full requirement coverage.
- **Not implemented / out of scope** — no claim of completion.

Backend verification means an API/integration or unit test exercised the authoritative server behavior. Frontend verification means a browser interaction or rendered-screen check exercised the user-facing behavior. Documentation verification means the rule, gap, or scope is explicitly recorded. A successful backend test alone is not evidence that a screen is complete.

## Business requirements

| ID | Business need | Mapped requirements | Evidence and status |
|---|---|---|---|
| BR-001 | Keep a current, project-scoped view of detailed plot inventory and calculated pricing. | FR-001, FR-015 | Plot schema/pricing and inventory screen tested; **Verified**. |
| BR-002 | Make customer identity, lead ownership, visits, follow-ups, and quote decisions traceable. | FR-002–FR-004, FR-014 | API/browser customer, lead, activity, quote, and duplicate-review flows exercised; **Verified**. |
| BR-003 | Prevent invalid or duplicate booking confirmations. | FR-005, FR-006 | Required fields, approval, advance threshold, atomicity, and plot uniqueness tested; receipt-history detail limitation is noted under FR-006; **Verified for confirmation controls**. |
| BR-004 | Make commission accrual, payout, cancellation reversal, and recovery explainable. | FR-007, FR-008 | Snapshot, payout, cancellation, recovery, and offset behavior tested; detailed event-history endpoint remains unavailable; **Partially verified**. |
| BR-005 | Give operators a small set of consistent performance measures and reusable CSV reports. | FR-009–FR-012 | KPI formulas and supported CSVs verified; several requested datasets have no export route; **Partially verified**. |
| BR-006 | Avoid accidental duplicate customer records. | FR-014 | Normalized phone/email duplicate detection and review tested; **Verified**. |
| BR-007 | Calculate a consistent starting plot price. | FR-001, FR-015 | Positive area × unit-price calculation and price preview/save tested; **Verified**. |

## Functional requirements

| ID | Requirement | Business rule / story / acceptance criteria | Backend verification | Frontend verification | Status |
|---|---|---|---|---|---|
| FR-001 | Maintain projects/plots, attributes, pricing, and availability. | BR-001, BR-007; RULE-001, RULE-007, RULE-016; US-001; AC-001–003, AC-028–029 | Project/plot create/list, supported plot updates, base price, quote-version immutability, and active-plot uniqueness tested. | Inventory attributes, price, and availability; project/plot create, plot edit, booking/cancellation refresh exercised. | **Verified** |
| FR-002 | Maintain customer-linked leads, ownership/stage, and booking references. | BR-002; RULE-002; US-002; AC-004 | Lead/customer association, required customer data, and current assignment API behavior tested. | Customer and lead create/list/detail/assignment exercised. | **Verified** for current assignment |
| FR-003 | Record dated follow-ups and site visits with owner, status, outcome, and notes. | BR-002; US-002; AC-005 | Activity create/update behavior tested. | Follow-up and visit creation/status/outcome displayed in chronological history. | **Verified** |
| FR-004 | Create immutable, versioned quotations and re-evaluate approvals after changes. | BR-002; RULE-003–005, RULE-018; US-001, US-003; AC-006–008, AC-030, AC-033 | Quote calculation, version/approval rules, exact-version decisions, and acceptance eligibility tested. | Search/filter, quote pricing, approval workspace, version detail/revision, decision, and acceptance exercised. | **Verified** |
| FR-005 | Create booking requests and atomically confirm/cancel only eligible bookings. | BR-003; RULE-002, RULE-004, RULE-007, RULE-013; US-003, US-004, US-006; AC-007–012, AC-019, AC-030 | Transaction, required fields/approval/advance, plot uniqueness, confirmation/cancellation, and audit effects tested. | Draft does not reserve plot; review/confirm/cancel dialogs and affected data refresh exercised. | **Verified** |
| FR-006 | Record advance receipts with amount, date, method, and reference; do not process refunds. | BR-003; RULE-006, RULE-013; US-004; AC-009–010, AC-019 | Receipt creation and configured minimum threshold tested, including exact threshold boundary. | Receipt creation and required/received/remaining summary tested. | **Partially verified** — receipt rows are available in CSV, but booking detail API exposes only aggregate advances; no refund processing exists. |
| FR-007 | Apply agent/default rate at confirmation and preserve immutable net-value commission snapshots. | BR-004; RULE-008–009; US-005; AC-013–014, AC-027, AC-034 | Net-value formula, agent override/default, no-agent behavior, prospective rate changes, and snapshot immutability tested. | Agent rate editing and read-only booking/commission snapshot display tested. | **Verified** |
| FR-008 | Approve commission, record payouts, and account for cancellation reversal/recovery/repayment/offset. | BR-004; RULE-010–013; US-005, US-006; AC-015–019 | Decision transitions, payout/recovery balances, cancellation cases, overpayment/over-recovery, and same-agent/cross-agent offsets tested. | Approval, partial/full payout, cancellation consequences, recovery, repayment, and offset actions exercised. | **Partially verified** — no commission event-history endpoint; UI shows supported balances/actions, not a complete event timeline. |
| FR-009 | Provide agent and sales performance measures using defined populations/formulas. | BR-005; US-007; AC-020–022, AC-027 | Distinct booking/customer and lead-conversion formulas plus agent performance API exercised. | Dashboard/agent measures and KPI definitions displayed. Historical lead reassignment analytics are not implemented. | **Verified** for current-assignment metrics |
| FR-010 | Export filtered inventory, lead/activity, booking, advance, commission, and KPI data to CSV. | BR-005; US-008; AC-022, AC-025 | Supported CSV endpoints, date-filter behavior, KPI mapping, and formula neutralization tested. | Report previews/links, period selection, headers/content, and dashboard JSON/CSV comparison exercised. | **Partially verified** — no quotation/approval, activity-row, agent-performance CSV, or individual commission/recovery event export endpoints. |
| FR-011 | Edit hypothetical business settings with validation, audit, and prospective effect. | BR-005; RULE-014, RULE-018; US-008; AC-023–024, AC-034 | Supported value ranges/threshold order and prospective effect tested. | Validation, review/confirmation, save, currency preview, and input retention on error tested. | **Verified for supported settings** |
| FR-012 | Retain append-only application audit events and provide a read-only audit UI. | BR-005; RULE-015; US-006, US-008; AC-019, AC-024, AC-026 | Supported mutations emit audit events with before/after details. | Search/filter/detail and read-only behavior exercised. | **Partially verified** — CSV exports are not recorded as audit events; labels are not authentication and storage is not tamper-proof. |
| FR-013 | Persist business data in local SQLite and serve static interface without third-party runtime dependencies. | Operating constraint; NFR-001 | Python standard-library server and SQLite tests pass. | `start.bat`, `/health`, and static app responded successfully. | **Verified** |
| FR-014 | Detect normalized customer duplicates, return matches, and prevent accidental registration. | BR-002, BR-006; RULE-017; US-002; AC-031–032 | Normalized phone/email matching and conflict response tested. | Duplicate warning/match review tested. | **Verified** |
| FR-015 | Calculate plot base price from positive area × positive unit price using decimal-safe rounding. | BR-001, BR-007; RULE-001, RULE-016; US-001; AC-001, AC-006, AC-028–029 | Positive value checks, price formula, rounding, and quote-version preservation tested. | Price preview and saved response checked. | **Verified** |

## Non-functional requirements

| ID | Requirement | Verification evidence | Status |
|---|---|---|---|
| NFR-001 | Keep the complete project and synthetic dataset under 10 MB and use the specified Python runtime/standard library. | After adding portfolio screenshots, sample CSVs, and documentation, the working tree measured 1,934,196 bytes including the local SQLite database and ignored Python caches; source/runtime inspected. | **Verified** |
| NFR-002 | Make confirmation atomic and protect plot uniqueness under competing requests. | Backend transaction and competing-confirmation tests; isolated browser duplicate attempt. | **Verified** |
| NFR-003 | Keep monetary calculations and stored values accurate, with currency display separate from conversion. | Monetary backend tests, boundary cases, snapshots, CSV/KPI comparison, settings currency preview. | **Verified** |
| NFR-004 | Forms identify required fields and show validation/business-rule failures without silently accepting or discarding input. | Backend validation tests; browser required-field validation, error retention, and booking/commission boundary checks. | **Verified for tested forms** |
| NFR-005 | Use beginner-friendly language; define status/KPI terms; include report filters and as-of dates where needed. | User guide, KPI definitions, screen labels, CSV metadata, and known limitations reviewed. | **Verified for documented and implemented measures** |

## User stories

| ID | User story | Verification | Status |
|---|---|---|---|
| US-001 | As a sales executive, I can see each active plot's property details, calculated base price, and availability. | UAT-002, UAT-012; API and browser evidence. | **Verified** |
| US-002 | As a sales executive, I can record customers, leads, follow-ups, and visits together. | UAT-003–006; API and browser evidence. | **Verified** |
| US-003 | As a sales executive, I can quote and obtain documented discount approval. | UAT-007–009; API and browser evidence. | **Verified** |
| US-004 | As a sales manager, I can confirm bookings only after validation, approvals, and sufficient advance. | UAT-010–012; API and browser evidence. | **Partially verified** — booking-level receipt history is not available through detail API. |
| US-005 | As a broker or finance user, I can see commission calculated from the confirmed net value and preserve its snapshot. | UAT-013–016; API and browser evidence. | **Partially verified** — action/balance flows work, but complete commission event history is not exposed. |
| US-006 | As finance, I can cancel bookings and settle commission consequences. | UAT-017–019; API and browser evidence. | **Verified** for supported cancellation/recovery actions. |
| US-007 | As a sales manager, I can review defined measures without confusing lead, customer, booking, and visit counts. | UAT-023; performance endpoint and rendered dashboard/agent screens. | **Verified** for current-attribution measures. |
| US-008 | As a local operator, I can edit supported settings and export traceable reports. | UAT-020–023; report endpoints, settings, and audit UI. | **Partially verified** — only supported report datasets export; actor labels are not secure identity. |

## Acceptance criteria

| ID | Acceptance criterion summary | Backend evidence | Frontend evidence | Status |
|---|---|---|---|---|
| AC-001 | Inventory shows each plot's project, number, property attributes, base price, and state. | Plot list/detail API tests. | UAT-002 inventory and price display. | **Verified** |
| AC-002 | Confirmed plot cannot be booked again; active plot uniqueness holds. | Transaction/uniqueness tests. | UAT-012 duplicate confirmation rejected. | **Verified** |
| AC-003 | Cancellation records reason/time and releases eligible inventory without refund. | Cancellation tests. | UAT-017 status, reason, plot, and advance rechecked. | **Verified** |
| AC-004 | Lead/customer entry requires a name and at least one contact method, with missing fields identified. | Customer/lead required-field API tests. | UAT-003 verifies blank name and missing-contact validation without a POST. | **Verified** |
| AC-005 | Follow-ups/site visits retain status, date, and outcome. | Activity API tests. | UAT-005–006 history. | **Verified** |
| AC-006 | Quotation calculation separates base, discount, tax/fees, and net booking value. | Quote calculation tests. | UAT-007 breakdown displayed. | **Verified** |
| AC-007 | At defaults, 5% needs no approval, 10% needs manager, 15% needs owner, and above 15% is rejected. | Boundary/setting tests. | UAT-008 approval workspace and boundary flow. | **Verified** |
| AC-008 | Revised quote receives a new version and cannot reuse prior decision. | Version/decision tests. | UAT-009 version detail and eligibility. | **Verified** |
| AC-009 | Missing fields, unapproved discount, inactive/unavailable plot, or insufficient advance block confirmation with an actionable message. | Booking validation tests. | Draft/confirmation checks and UAT-010–012. | **Verified** |
| AC-010 | Confirmation requires at least configured minimum advance. | Exact/below threshold tests. | UAT-010–011; 99,999.99 blocked, 100,000.00 satisfies threshold. | **Verified** |
| AC-011 | Confirmation is atomic and duplicate confirmation has no partial effects. | Atomicity/competing request tests. | UAT-012 duplicate attempt. | **Verified** |
| AC-012 | Successful confirmation changes booking/plot state and records a confirmation timestamp. | API integration tests. | UAT-011 booking and inventory refresh. | **Verified** |
| AC-013 | Default 2% rate applies to net booking value when no individual rate exists. | Commission formula test. | UAT-013 snapshot display. | **Verified** |
| AC-014 | Existing commission snapshots do not change when agent rate changes. | Immutability/prospective-rate test. | UAT-014 old snapshot remains 2%. | **Verified** |
| AC-015 | Approval and partial/full payouts are separate events; payout cannot exceed remaining payable. | Backend event and overpayment tests. | UAT-015–016 actions/balances; complete event rows are not exposed by the UI/API. | **Partially verified** |
| AC-016 | Unpaid commission is reversed when booking is cancelled. | Unpaid cancellation reversal test. | UAT-018 balance display. | **Verified** |
| AC-017 | Paid amount creates recovery due on cancellation; unpaid remainder is reversed. | Partial/full paid cancellation tests. | UAT-018 recovery/reversal details. | **Verified** |
| AC-018 | Repayment or linked future-commission offset is recorded; recovery cannot become negative. | Backend event/balance, limit, and same-agent tests. | UAT-019 actions and balances; individual recovery event rows are not exposed. | **Partially verified** |
| AC-019 | Cancellation reason/history is retained; no customer refund is implied. | Cancellation/audit tests. | UAT-017–018 details and explanatory dialog. | **Verified** |
| AC-020 | Active confirmed bookings and distinct customers with an active booking are separate; two bookings for one customer count 2 and 1. | Dashboard test confirms 2 bookings and 1 distinct customer for the same customer. | Dashboard labels distinguish booking and customer measures. | **Verified** |
| AC-021 | Conversion is distinct converted eligible leads divided by distinct eligible leads created in the cohort. | KPI formula tests. | UAT-023 same-period display/CSV comparison. | **Verified** |
| AC-022 | Reports include period, as-of date, definition/formula, and zero-denominator behavior. | Dashboard/report responses include definitions; empty-database conversion returned numerator 0, denominator 0, and `N/A (no eligible records)`. | Dashboard definitions and report-period metadata checked. | **Partially verified** — missing report datasets have no endpoints. |
| AC-023 | Settings reject invalid ranges/order and save supported business values. | Settings validation tests. | UAT-021 invalid/valid flow. | **Verified** |
| AC-024 | Settings changes apply prospectively; currency is display-only. | Prospective setting behavior tested. | UAT-021 confirmation and preview. | **Verified** |
| AC-025 | CSV respects selected filters, uses documented definitions, includes generated/as-of metadata, and neutralizes formula-like cells. | CSV filter and formula-neutralization tests. | UAT-020 filtered CSV response headers/content verified in-browser. | **Partially verified** — inventory is a current snapshot, and some requested export routes do not exist. |
| AC-026 | Audit history supports read-only search/filter/detail with actor and before/after values. | Audit event content tests. | UAT-022 search, filter, detail, no mutation controls. | **Verified** for supported audit events. |
| AC-027 | No agent commission is created without booking attribution; an attributed agent without an individual rate uses the configured default. | Direct-booking and default-rate tests. | UAT-013 commission snapshot and agent attribution. | **Verified** |
| AC-028 | Inventory captures required plot attributes; non-positive area or unit price cannot produce a quote. | Plot validation tests. | UAT-002 attributes and price entry. | **Verified** |
| AC-029 | Plot area/price changes affect new quote pricing but leave existing quotation versions unchanged. | Quote-version repricing/immutability test. | Plot price edit and quotation version detail. | **Verified** |
| AC-030 | Discount policy uses live configured thresholds rather than UI constants. | Settings/discount decision tests. | UAT-008 and UAT-021. | **Verified** |
| AC-031 | Customer duplicate contact detection is normalized. | Duplicate conflict tests. | UAT-003 match flow. | **Verified** |
| AC-032 | Duplicate customer is not silently created; user can review match. | Duplicate conflict response tests. | UAT-003 review. | **Verified** |
| AC-033 | Historical quote versions and approval decisions are immutable. | Version/approval immutability tests. | UAT-009 inspection. | **Verified** |
| AC-034 | Agent-rate/settings changes leave existing commission rate, commission amount, and net booking value snapshots unchanged. | Snapshot/prospective-settings tests. | Existing commission snapshot rechecked after rate/settings changes. | **Verified** |

## Business rule traceability

| ID | Rule summary | Enforced by | Evidence / status |
|---|---|---|---|
| RULE-001 | Plot number is project-unique; plot is active with positive area/unit price and positive calculated base price; base is area × unit price, rounded half-up to cents. | Inventory/pricing service and database constraints. | UAT-002; positive-value and price tests; **Verified**. |
| RULE-002 | Lead requires name and phone/email; booking requires customer, plot, accepted quote, confirmation date, and sales owner; invalid/missing values block confirmation. | Customer/lead and booking validation. | UAT-003–004, UAT-010–011; backend validation tests; **Verified**. |
| RULE-003 | Discount is calculated against pre-tax/pre-fee base price; discount is 0–<100%; agreed price is positive. | Quotation calculation service. | UAT-007–008 and quotation calculation tests; **Verified**. |
| RULE-004 | Default discounts 0–5% need no approval, >5–10% need manager, >10–15% need owner, >15% reject; required approval is exact-version-bound. | Quote/approval service. | UAT-008–009 and boundary/version tests; **Verified**. |
| RULE-005 | Net booking value is agreed price after discount, excluding taxes/statutory fees; fees do not enter advance/commission calculations. | Quote, booking, commission services. | UAT-007, UAT-013; backend monetary tests; **Verified**. |
| RULE-006 | Required advance is configured percentage of net booking value (default 10%); only received linked receipts count; equality passes. | Booking service/settings. | UAT-010–011 exact boundary; **Verified**. |
| RULE-007 | At most one active confirmed booking per plot; availability check and confirmation are one transaction; draft does not reserve. | SQLite transaction/unique index. | UAT-012 and backend concurrency tests; **Verified**. |
| RULE-008 | Commission base is confirmed net value; agent rate overrides default 2%; no-agent booking has no commission case; rate is 0–100%. | Commission service/settings. | UAT-013–014 and formula/validation tests; **Verified**. |
| RULE-009 | Rate and calculated commission are snapshotted at confirmation; later rates/prices do not recalculate; round half-up to cents. | Confirmation/commission service. | UAT-013–014 and immutability tests; **Verified**. |
| RULE-010 | Confirmation creates accrual; approval and payout are distinct; partial payout is allowed but cannot exceed payable. | Commission service. | UAT-015–016; **Verified** in backend, with event-history display limitation. |
| RULE-011 | Cancellation reverses unpaid commission and creates recovery due equal to paid commission; payout history is retained. | Cancellation/commission service. | UAT-017–018; **Verified**. |
| RULE-012 | Repayment/offset reduces recovery; offset also reduces future approved payable exactly once; retain linked records and non-negative balance. | Recovery/offset service. | UAT-019 and backend balance/limit tests; **Verified** in backend, with event-history display limitation. |
| RULE-013 | Cancellation records reason, actor, time; releases plot unless inactive; cancellation does not imply advance refund. | Cancellation service and audit. | UAT-017–018; **Verified**. |
| RULE-014 | Settings affect future decisions only; existing commission snapshots and approvals remain unchanged. | Settings/approval services. | UAT-014, UAT-021 and prospective-effect tests; **Verified**. |
| RULE-015 | Material actions are written to application audit history; UI offers no audit edit/delete action. | Mutation audit hooks and read-only screen. | UAT-022; **Partially verified** — CSV exports are not audit events. |
| RULE-016 | Plot stores location, number, facing, dimensions, type, area, and unit price; positive area × unit price determines base. | Inventory model/service. | UAT-002 and plot validation tests; **Verified**. |
| RULE-017 | Phone normalization keeps digits; email trims/lowercases; either match returns existing customers and prevents duplicate. | Customer service. | UAT-003 and normalized-duplicate tests; **Verified**. |
| RULE-018 | Discount settings default to 5%, 10%, 15%; validate `0 ≤ manager ≤ owner ≤ maximum < 100`; above maximum rejects. | Settings/quote service. | UAT-008, UAT-021 and threshold tests; **Verified**. |

## Constraints and limitations (CR-001)

| Constraint | Implementation/evidence | Status |
|---|---|---|
| Python 3.11 standard library; SQLite; HTML/CSS/vanilla JavaScript only. | Runtime and source inspected; no package installation or external service required. | **Verified** |
| No Node.js, Docker, external APIs, CDNs, or new dependencies. | Project launch and test workflow is local; no new dependencies added. | **Verified** |
| Persistent synthetic database must be preserved; destructive testing isolated. | Browser mutation tests used an isolated database copy; final persistent DB integrity/counts verified and the temporary copy removed. | **Verified** |
| Total project below 10 MB. | Final evidence-expanded working tree is 1,934,196 bytes (1.934 MB), including the local database and ignored Python caches. | **Verified** |
| No production authentication, refund, multi-workstation deployment, or payment gateway. | Not implemented and explicitly not claimed. | **Out of scope** |

## Known gaps — do not infer completion

1. Booking detail API returns aggregate advance received, not individual receipt history. Individual receipt rows are available through the existing advances CSV.
2. No quote/version/approval-history CSV route, activity-row CSV route, agent-performance CSV route, or individual commission/recovery event-history export route exists.
3. Commission detail does not expose a complete event timeline. Existing balances and supported records are not a substitute for that API.
4. Historical lead reassignment analytics are not implemented; lead performance uses current assignment, while booking attribution uses the agent linked to the booking.
5. Actor labels and workflow roles identify local attribution only; they do not authenticate a person. The SQLite audit log is not tamper-proof.
6. Currency setting affects formatting only; it performs no exchange-rate conversion.
7. Payout/repayment are local ledger records, not evidence that money was transferred. Customer advance refunds are not implemented.
8. CSV export/download actions are not currently written to the audit history.
