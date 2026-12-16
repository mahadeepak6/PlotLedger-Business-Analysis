# PlotLedger — Business Analyst Interview Preparation

PlotLedger is an independently designed portfolio project for a hypothetical land-sales business. Requirements were not gathered from real clients. Public product pages informed general industry context only; no affiliation or proprietary material is claimed.

## Project explanations

### 30 seconds

“PlotLedger is a local portfolio MVP that connects plot inventory, customers, leads, visits, quotations, approvals, bookings, advances, and agent commission. I designed the BRD, SRS, processes, rules, stories, data model, KPIs, traceability, and UAT, then implemented a small Python/SQLite and vanilla-web solution. All data is synthetic, and production security is out of scope.”

### One minute

“The hypothetical business had fragmented spreadsheets for leads, plot availability, discount approvals, bookings, advances, and broker commission. PlotLedger links those records in a traceable workflow. The backend validates discount thresholds, advance requirements, duplicate plot confirmations, and immutable commission snapshots. It also tracks commission approval, payouts, cancellation reversals, and recovery. The frontend provides responsive modules, dashboard measures, supported CSV exports, editable prospective settings, and read-only audit history. I documented API gaps such as missing event-level commission exports, and I distinguish verified behavior from remaining limitations. The project uses only Python's standard library, SQLite, HTML, CSS, and vanilla JavaScript with synthetic data.”

### 90-second project explanation

“PlotLedger is my Business Analyst portfolio project for a hypothetical small land-sales business. The problem scenario is that teams may keep plot inventory, leads, quotations, discount approvals, advances, and broker commission in separate spreadsheets, which makes the current state and decision history hard to reconcile.

I documented the business problem in a BRD, translated it into functional and non-functional requirements in an SRS, and connected the requirements to user stories, acceptance criteria, business rules, decision tables, a data model, KPIs, and a traceability matrix. The process moves from customer and lead capture to a versioned quote, required approval, booking draft, advance validation, confirmation, and commission settlement.

The important controls are that drafts do not reserve plots; confirmation rechecks availability, quote approval, required fields, and the minimum advance in one database transaction; and the commission rate and net booking value are snapshotted at confirmation. Cancellation reverses unpaid commission and creates a separate recovery for amounts already paid. Refunds are not inferred.

The implementation is a local Python and SQLite app with a plain HTML, CSS, and JavaScript interface. Its records and policies are synthetic, and development was AI-assisted. I ran 28 automated tests and recorded developer-executed UAT and viewport checks. I also documented the remaining reporting, audit, and security limitations; this is not stakeholder-approved or production software.”

### Two minutes

“I started by defining a hypothetical business problem: small land-sales teams may split inventory, customer, lead, booking, and commission work across spreadsheets and messages. I translated that into BRD objectives and stakeholders, an SRS with functional and non-functional requirements, AS-IS/TO-BE process flows, business rules and decision tables, user stories, measurable acceptance criteria, a data dictionary, conceptual ER model, and KPI definitions.

On the solution side, PlotLedger calculates plot base price from area and unit price, detects normalized customer duplicates, versions quotations, and routes discounts using editable thresholds. A booking draft does not reserve inventory. Confirmation checks the current plot, exact approved quote version, required data, and advance in an atomic transaction. If an agent is attributed, the commission rate and net booking value are snapshotted. Subsequent approval, payouts, cancellation reversals, recovery repayments, and same-agent offsets remain separate ledger events.

I also created the responsive browser UI, dashboard and agent performance views, supported CSV exports, business-settings editor, and read-only audit screen. The reports disclose what the existing API does not expose instead of faking results. I used backend tests and isolated browser testing, and recorded pass, partial, blocked, and out-of-scope items in traceability and developer-executed UAT. This is a portfolio demonstration, not a production deployment or real-client implementation.”

## Common questions and answers

### 1. What is the difference between a BRD and an SRS?

A BRD explains the business problem, objectives, stakeholders, scope, and expected outcomes. The SRS converts those needs into functional and non-functional system requirements. In PlotLedger, the BRD frames fragmented land-sales operations; the SRS defines inventory, quote, booking, commission, settings, reporting, and audit behavior.

### 2. Give an example of a functional and a non-functional requirement.

FR-005 is functional: confirmation requires a valid accepted quote, available plot, and sufficient advance. NFR-002 is non-functional: the checks and confirmation must be atomic so competing requests cannot book the same plot.

### 3. How did you analyze stakeholders?

I listed each stakeholder's information needs, decisions, and responsibilities: owners approve higher discounts, managers approve the next band and review performance, sales staff maintain leads and activities, brokers need commission clarity, and finance reconciles advances and commission. The roles are workflow concepts, not secured identities in this local demo.

### 4. How do AS-IS and TO-BE help?

AS-IS identifies fragmentation and failure points; TO-BE shows the future sequence and controls. The AS-IS uses separate spreadsheets and informal approvals. The TO-BE links a lead to a quote, approval, booking, advance, confirmation, and commission snapshot.

### 5. Why write user stories?

Stories express value from a user's perspective and provide a manageable unit for discussion and testing. Each PlotLedger story links to requirements and acceptance checks so design and testing can trace back to the business need.

### 6. What makes an acceptance criterion useful?

It states an observable condition and result with testable data. For example, with a net booking value of 1,000,000 and a 10% minimum advance, 99,999.99 must fail while 100,000.00 passes, assuming all other checks succeed.

### 7. Why use business rules and decision tables?

Rules define consistent policy; decision tables expose boundary outcomes. PlotLedger's default discount bands are no approval through 5%, manager above 5% through 10%, owner above 10% through 15%, and rejection above 15%. The application reads configured thresholds instead of hardcoding the defaults.

### 8. What is requirements traceability?

It links business requirements to system requirements, stories, acceptance criteria, implementation, and evidence. The matrix helps identify missing coverage and prevents a feature from being called complete merely because code exists.

### 9. How do you handle change requests?

I document the request, affected IDs, rules, data, modules, acceptance checks, and verification impact. CR-001 records refinements for property attributes/pricing, duplicate detection, immutable snapshots, and configurable discount bands. Existing IDs were retained.

### 10. What did the ER model contribute?

It clarified relationships, ownership, and integrity. For example, a booking references a customer, plot, and exact quotation version; an attributed agent may have a commission; receipts belong to bookings; recovery events link to the original commission and optionally a future commission offset.

### 11. How did you define KPIs?

I specify population, date basis, formula, distinct-count behavior, and zero-denominator behavior. Active confirmed bookings count booking IDs; distinct confirmed customers count customer IDs. Lead conversion uses distinct eligible non-duplicate leads created in the cohort as denominator and counts each converted lead once.

### 12. How did you handle data validation?

I validate at the interface for usability and again in the backend for correctness. Monetary values use decimal-safe calculations and stored minor units; confirmation rechecks availability, approval, required fields, and minimum advance transactionally.

### 13. What is UAT, and what did you do?

UAT checks whether business scenarios meet acceptance criteria. The PlotLedger document is explicitly developer-executed acceptance testing, not stakeholder sign-off. It records scenario, setup, data, steps, expected result, observed result, and status; destructive checks use an isolated database copy.

### 14. How do you handle exceptions?

Show an actionable message, preserve entered values when a request fails, prevent duplicate submissions, and rely on backend validation for final decisions. A failed booking confirmation should not partially update inventory or commission.

### 15. What is gap analysis?

It compares required capabilities with the actual contracts and implementation. The existing reporting API lacks quotation-history, activity-row, agent-performance CSV, and event-level commission/recovery exports. The UI discloses these gaps and does not invent routes.

### 16. How do you do impact analysis?

Trace a change through policies, requirements, data model, API, UI, tests, reports, and documentation. Changing a commission default affects future confirmations but must not alter historical snapshots; that impact is captured in rules, tests, and AC-034.

### 17. What does the audit history prove?

It shows application-recorded actor labels, timestamps, entity references, actions, values, and reasons. It does not prove a person's identity and is not tamper-proof storage. The UI is read-only, but the project is not a production audit system.

### 18. How does financial reconciliation work here?

Keep original accrual, approval, payout, unpaid reversal, recovery due, repayment, and offset separate. A cancellation reverses unpaid commission and creates recovery for paid commission. An offset reduces both recovery outstanding and the eligible same-agent future payable once.

### 19. What are the main limitations?

No secure authentication, multi-workstation deployment, payment gateway, customer refund workflow, historical lead reassignment analytics, receipt-history JSON endpoint, commission event-history endpoint, or several report CSV routes. These are documented and not presented as implemented.

### 20. What would you do next?

First confirm which missing reporting histories are genuinely needed, then define minimal read-only API contracts and date semantics, update traceability/acceptance criteria, and add tests. I would not add features without validating scope and data protection requirements.

### 21. How do you explain the discount decision table?

At the default hypothetical settings, 0% through 5% needs no approval, above 5% through 10% needs a sales-manager decision, above 10% through 15% needs an owner decision, and above 15% is rejected. The thresholds are configurable and the approval is tied to one quote version.

### 22. How is plot base price calculated?

Multiply area in square feet by price per square foot. The backend uses decimal-safe arithmetic and rounds currency to two decimal places. For example, 1,200 square feet at 125 per square foot gives 150,000 before any discount.

### 23. What is the difference between list price and net booking value?

The quotation's list/base price is before discount. Net booking value is the agreed base price after discount; tax and statutory fees are separate and do not enter the minimum-advance or commission calculation.

### 24. How do SQL and the database support your analysis?

The schema links projects to plots, customers to leads, quote versions to approvals and bookings, bookings to receipts and commissions, and commissions to ledger events. I wrote 20 read-only SQLite queries for inventory, funnel, booking value, advances, commission, recovery, and audit summaries; each query has a verified output from the synthetic seed.

### 25. How would you explain SUMIF and COUNTIF?

`SUMIF` adds values for rows matching one condition; it can total inventory base prices for one project. `COUNTIF` counts rows matching one condition; it can count plots currently marked `AVAILABLE`. These spreadsheet exercises operate on report snapshots, not live application records.

### 26. How would you use a lookup function here?

Use the plot number to return a related booking status or customer name from the Bookings CSV. In a multi-project report, use a composite project-and-plot key because plot numbers are unique within a project, not across the whole database.

### 27. What does a PivotTable add?

It lets an analyst group rows and aggregate values without rewriting the source data. For example, count inventory plots by project ID and availability, or sum net booking value by booking status while keeping cancellations separate.

### 28. What do the diagrams communicate?

The use case shows who uses which functions; the sequence diagram shows messages during confirmation; the BPMN-style flow shows tasks and decision points across the sales operator and application; the ER model shows data relationships. The wireframes show rough screen structure, while screenshots show the running UI.

### 29. How do you distinguish tests from UAT approval?

Automated tests verify code behavior. Developer-executed UAT scenarios check observable acceptance criteria in a test environment. Neither means stakeholders reviewed or approved the product. PlotLedger has no stakeholder sign-off.

### 30. What exactly does the final test evidence say?

The recorded Phase 3E baseline reports 28 automated tests passed, 24 developer-executed UAT scenarios, and 39 viewport checks. I separately captured screenshots from the running local app. These are portfolio verification records, not production certification, performance evidence, or business-impact measurements.

## Interview reminders

- Say “hypothetical” and “synthetic”; do not imply real-client discovery.
- Describe the solution as a portfolio MVP, not production-ready.
- Disclose that development was AI-assisted.
- Distinguish backend test evidence from browser evidence and stakeholder acceptance.
- Explain the API gap rather than claiming unsupported report content.
- Emphasize how each policy decision is represented, validated, and traced.
