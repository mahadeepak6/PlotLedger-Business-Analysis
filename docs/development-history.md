# PlotLedger — Development History

This document preserves the phase-by-phase implementation notes formerly included in the repository README. The phases describe development history, not separate product tiers or a production release claim.

## Backend MVP

- Relational SQLite schema with foreign keys, constraints, indexes, transactional booking confirmation, and immutable quote and commission snapshots.
- Project and plot inventory, area-based plot prices, normalized customer duplicate detection, leads, follow-ups, visits, quote approvals, bookings, advances, commission approvals and payout records, cancellation reversals, repayments, and same-agent future commission offsets.
- Loopback-only JSON API, database-derived dashboard and agent analytics, CSV reports, audit history, and local health endpoint.
- Synthetic seed: 3 projects, 40 plots, 60 customers/leads, 5 agents, and 12 bookings (10 confirmed and 2 cancelled), with approval and commission scenarios.

## Phase 3A — Frontend foundation

- Responsive workspace shell with collapsible desktop navigation, mobile menu, top navigation, and visible local demonstration-mode indicator.
- Navigation for implemented modules, including reports, business settings, and read-only audit history.
- Dashboard metrics and agent performance loaded from the SQLite-backed API. Inventory counts are a current snapshot; commission recovery is labeled as an as-of balance.
- Reusable JSON request/error handling, period filter, data table, status and availability indicators, loading and retry states, accessible notifications, and confirmation dialog.
- KPI definitions come from API responses; values are not hardcoded in the browser.
- Actor and workspace labels are explicitly workflow attribution, not authentication.

## Phase 3B — Business-module frontend

- Projects: searchable list, project detail, project-wise inventory counts, project creation, and navigation to plots.
- Plot inventory: searchable/sortable table, project/availability/type/facing filters, creation and supported editing, inactive/booked distinctions, and INR price preview using the backend response.
- Customers: searchable list, registration, linked-lead details, and normalized duplicate-match review; operators can open or reuse a match rather than silently create a duplicate.
- Leads: searchable/filterable list, stage summary, creation with existing or new customer, agent assignment, and supported stage/owner/agent updates.
- Activities: follow-up and site-visit scheduling, supported status/outcome updates, chronological lead history, and cross-lead upcoming/overdue view.
- The activities view reads per-lead histories in bounded batches because no global activity endpoint exists. Customer and lead details are composed from existing list routes.

## Phase 3C — Quotations and bookings

- Quotations: searchable/filterable list, plot-based price preview, policy thresholds from settings API, immutable version details/history, revisions, version-specific approval/rejection attribution, and eligible acceptance.
- Bookings: draft creation from accepted quotations, booking detail, advance entry, confirmation review, cancellation with required reason, and refresh after successful mutations.
- Confirmation displays backend-calculated minimum advance and blocks underfunded bookings. Browser verification checked the boundary where 99,999.99 was insufficient against a 100,000.00 minimum and an additional 0.01 met it.
- Confirmed booking details show a read-only commission snapshot; commission decisions, payouts, and recoveries are managed separately.
- Booking detail exposes aggregate advances, not individual receipt history. The UI discloses this API limitation and does not fabricate receipt rows.
- Browser mutations used a separate temporary database.

## Phase 3D — Agents and commissions

- Agents: registration, search, agent-specific/default rates, rate editing, current assigned-lead and attributed-booking details, and backend-derived performance/balances.
- Commissions: searchable/filterable snapshots; pending approval/rejection; partial/full payout entries; cancellation reversal/recovery; recovery repayments; and atomic same-agent offsets against eligible future approved commission.
- Commission balances use backend API values. The UI does not recalculate historical snapshots or imply that a ledger entry transfers money.
- Cancellation preserves unpaid reversal and paid recovery as separate balances. Customer advance refunds are not supported.
- The commission API does not expose commission event rows, decision history, payout dates, or payout references. The UI discloses this limitation. Booking detail also lacks receipt-level advance history.

## Phase 3E — Reports, settings, and audit

- Reports: six existing CSV exports (inventory, lead/customer metadata, bookings, advance receipts, aggregate commission/recovery balances, and dashboard KPIs); dashboard and agent-performance previews use existing JSON APIs.
- Dashboard CSV includes the conversion display, numerator, denominator, and numeric rate.
- Reports distinguish current inventory snapshots, lead cohorts, booking/receipt/commission event dates, and as-of recovery balances. Gross advances are not described as net cash retained.
- Settings: editable default commission rate, discount thresholds, maximum discount, minimum advance percentage, and currency display code. Changes are confirmed and audited, apply prospectively, and do not recalculate snapshots.
- Audit: search/filter a limited newest-first result set and inspect before/after values. The view is read-only and discloses the limit, lack of authentication, and lack of tamper-proof storage.
- The reporting API has no CSV routes for quotation/approval history, activity rows, agent-performance CSV, or individual commission/recovery events.

## Verification history and retained boundaries

- Phase 3D historical automated baseline: 27 tests passed; Python compilation passed. Isolated browser checks covered agent rate changes, commission approvals/rejections, partial/full payouts, cancellation and recovery, same-agent offsets, and invalid recovery operations.
- Phase 3D browser checks at 1280px, 390px, and 320px found no page-level horizontal overflow; negative financial/advance validations returned expected client errors. The isolated browser database was removed after testing.
- Final Phase 3E recorded verification: 28 automated tests passed; compilation passed; clean startup, `/health`, and `/` succeeded; 39 screen/viewport checks across 13 primary screens found no page-level horizontal overflow or JavaScript page errors.
- Final database check recorded `PRAGMA integrity_check = ok`, with 3 projects, 40 plots, 60 customers/leads, 5 agents, and 12 bookings (10 confirmed, 2 cancelled). The persistent synthetic database was preserved locally.
- The portfolio README separately summarizes the verification evidence. Full scenarios and requirement-level coverage remain in [developer-executed UAT](UAT.md) and the [RTM](requirements-traceability.md).

The application remains a local prototype. Secure authentication, multi-workstation deployment, payment gateway, customer refunds, historical lead reassignment analytics, receipt-history detail API, complete commission event-history API, several report routes, and audit records for CSV exports remain outside or incomplete in the implementation.
