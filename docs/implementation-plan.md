# MVP Implementation Plan

**Status:** Phases 1–3E are implemented and verified as a local portfolio MVP. Supported reporting exports are complete; missing report routes are documented as gaps.  
**Delivery constraint:** Python 3.11 standard library, SQLite, HTML/CSS/vanilla JavaScript; local D: drive; under 10 MB; no new dependencies, APIs, Node.js, or Docker.

## Delivery approach

The small local MVP prioritizes a complete booking-to-commission path. Use synthetic data only. Phase 1 is the foundation; Phase 2 is the database-backed workflow/API; Phase 3 is the full browser frontend. Related requirements are in [SRS](SRS.md), [stories and acceptance](stories-and-acceptance.md), [data and KPIs](data-and-kpis.md), and [API reference](api.md).

| Phase / state | Deliverable | Requirement / acceptance coverage | Status / exit check |
|---|---|---|---|
| 1. Foundation | Requirements baseline, CR-001, ER model, business rules, acceptance criteria, and synthetic-data policy. | BR-001–BR-007; FR-001–FR-015; NFR-001–NFR-005 | **Complete.** Existing IDs retained; new changes trace through BR/FR/AC IDs. |
| 2. Inventory and booking core | SQLite schema; area-based inventory pricing; customer deduplication; leads/activity; immutable quotes; discount approvals; advances; atomic booking and cancellation. | FR-001–FR-006, FR-014–FR-015; AC-001–AC-012, AC-019, AC-028–AC-033 | **Complete.** Required fields, boundaries, pricing, duplicate checks, rollback, and plot uniqueness are tested. |
| 2. Commission lifecycle | Agent rates; immutable confirmation snapshot; approval; partial payout; unpaid reversal; paid commission recovery by repayment or future approved offset. | FR-007–FR-008; AC-013–AC-019, AC-027, AC-034 | **Complete.** Snapshot, payout, cancellation, recovery, and offset balances are tested. |
| 2. Local operations | Standard-library HTTP server, follow-ups, visits, editable settings, audit events, loopback health page. | FR-003, FR-011–FR-013; AC-005, AC-023–AC-024, AC-026 | **Complete.** Server binds to `127.0.0.1:8000`; live endpoints were probed. |
| 2. Analytics and synthetic data | Database-derived dashboard, agent performance, CSV reports, and repeat-safe demo seed. | FR-009–FR-010; AC-020–AC-022, AC-025 | **Complete.** Seed has 3 projects, 40 plots, 60 leads, 5 agents, 12 confirmed bookings (10 active, 2 cancelled). |
| 3A. Frontend foundation and dashboard | Responsive workspace shell, module navigation, local-demo disclosure, dashboard period filters, API-backed KPIs, inventory and commission summaries, agent table, KPI definitions, loading/error/notification/dialog components. | FR-009–FR-010; NFR-004–NFR-005; AC-020–AC-026 | **Implemented.** Dashboard uses the existing `/api/dashboard` and `/api/agents/performance` contracts; date filters and KPI definitions remain API-backed. |
| 3B. Project, inventory, customer, lead, and activity screens | Searchable project and plot views; create/update supported inventory; customer list, registration and duplicate review; lead creation/assignment/stage updates; follow-up and site-visit history and updates. | FR-001–FR-003, FR-014–FR-015; AC-001, AC-004–AC-005, AC-028–AC-032 | **Implemented and browser-verified** against the existing API using an isolated temporary database for writes. No backend route was added. See [requirements traceability](requirements-traceability.md). |
| 3C. Quotation, approval, and booking screens | Quote/version inspection and revision; settings-backed discount routing; approval decisions; quote acceptance; booking drafts; advances; confirmation; cancellation; read-only commission snapshot. | FR-001, FR-004–FR-007, FR-011; AC-002–AC-003, AC-006–AC-012, AC-013, AC-019, AC-029–AC-030, AC-033 | **Implemented and browser-verified** against the existing API. Underfunded and exact-minimum advance cases, commission snapshot, cancellation, inventory release, and dashboard refresh were exercised on an isolated database. Receipt-level history is unavailable from the current API. |
| 3D. Agent and commission management screens | Agent list/registration/rates/performance; immutable commission snapshots; approval/rejection; partial/full payout; cancellation reversals and recovery; repayment; same-agent future-commission offsets. | FR-007–FR-009, FR-012; NFR-003–NFR-004; AC-013–AC-020, AC-027, AC-034 | **Implemented and browser-verified** against the existing API using an isolated database. Commission event rows are not exposed by the API; dates/references cannot be supplied for payout or repayment. |
| 3E. Reports, settings, audit, and portfolio closeout | Existing CSV downloads, KPI and agent-performance previews, editable rules with prospective effect, read-only audit history, complete traceability, UAT, and portfolio materials. | BR-001–BR-007; FR-001–FR-015; NFR-001–NFR-005; US-001–US-008; AC-001–AC-034; RULE-001–RULE-018; CR-001 | **Implemented and verified.** Missing quotation/activity/agent CSV and detailed commission/recovery exports remain disclosed; CSV exports are not audit-logged. No unsupported report routes were invented. |

## Minimum test scenarios

1. Discount boundaries at 5%, 10%, 15%, just above 15%, and invalid values; validate edited thresholds. **Backend tests cover configured boundaries; browser checks covered 5%, manager/owner routing, a rejected approval, and above-maximum rejection.**
2. Advance boundary at exactly 10% and just below it; settings changed to a different valid minimum. **Browser verified Rs. 99,999.99 blocked and Rs. 1,00,000.00 passed for a Rs. 10,00,000.00 net booking.**
3. Concurrent/competing confirmation attempts for one plot result in one active booking and no partial side effects. **Backend concurrency test passed; browser verified a second request could not claim a confirmed plot.**
4. 2% default and agent-specific commission calculation on net value excluding taxes/statutory fees; snapshot remains fixed after configuration changes. **Backend tests passed; browser displayed the 2% / Rs. 20,000.00 snapshot.**
5. Cancellation with no payout, partial payout, and full payout; verify reversal, recovery due, repayment/offset, and remaining balance. **Backend tests passed; isolated browser checks verified full payout, cancellation after partial payout, unpaid reversal, paid recovery, repayment, and same-agent offset.**
6. Two bookings for one customer count as two active confirmed bookings but one distinct active confirmed customer.
7. Cohort conversion counts unique non-duplicate leads, not bookings; a zero denominator displays N/A.
8. CSV filter correctness and formula-like text neutralization; dashboard conversion exports display, numerator, denominator, and numeric rate consistently. The audit screen is read-only and discloses its result limit and trust boundaries.

## Phase 3E verification

Phase 3E verification results, including the final automated test count, browser checks, database integrity, seeded counts, and project size, are recorded in [README](../README.md) and [developer-executed UAT](UAT.md). Browser writes use an isolated copy of the demo SQLite database; the persistent database is preserved. Dashboard CSV lead conversion exports a display rate plus numerator, denominator, and numeric percentage. Known API/report gaps and local-only security boundaries remain documented.

## Risks and controls

| Risk | Control / limitation |
|---|---|
| Confusing rate changes with historical commissions | Store confirmation snapshots and test prospective-only settings. |
| Duplicate booking under concurrent requests | Enforce transaction boundary and database uniqueness/active-booking check; test rollback. |
| Cancellation obscures amounts already paid | Keep accrual, unpaid reversal, payout, and recovery as distinct linked events and balances. |
| KPI labels conceal different populations | Display formulas, numerator/denominator, selected dates, and as-of date. |
| Local workstation is mistaken for secure team software | State that role labels are not authentication and multi-user/network use is out of scope. |
| Scope grows toward a full CRM/ERP | Keep integrations, advanced collections, portals, AI, and customer refunds out of MVP. |

## Phase 3D verification (historical)

`python -m unittest discover -s tests -v`: **27/27 passed**. `python -m compileall -q plotledger tests`: **passed**. Phase 3D browser verification used an isolated seeded SQLite database and covered agent registration/default and individual rates, immutable snapshots after a rate change, approval and rejection, partial/full payout, cancellation after partial payout, reversal/recovery, recovery repayment, same-agent offset, and invalid zero/excessive/cross-agent financial requests. Dashboard and agent performance refreshed with API-derived values. Agents and Commissions were checked at 1280px, 390px, and 320px with no page-level horizontal overflow after layout settled. No JavaScript page errors occurred after the duplicate declaration fix; expected negative validation responses were HTTP 400/409. `start.bat` served `/health` with HTTP 200. Both databases passed `PRAGMA integrity_check`; the persistent seeded counts remain 3 projects, 40 plots, 60 customers/leads, 5 agents, and 12 bookings (10 confirmed, 2 cancelled). The isolated database was removed. Final project storage is reported in [README](../README.md); the persistent database remains 352,256 bytes. See the [requirements traceability matrix](requirements-traceability.md) for requirement-specific verification and limitations.
