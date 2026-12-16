# PlotLedger — Project Summary

## Business problem

Small land developers, residential plot promoters, and real-estate sales teams may keep leads, site visits, plot availability, quotations, discount approvals, booking advances, and broker commission in separate spreadsheets. This makes it harder to follow up consistently, trust current inventory, prevent duplicate bookings, and reconcile commission.

## Proposed solution

PlotLedger is an independent, local-first portfolio MVP that connects plot inventory to customers, leads, activities, quotations, bookings, advances, agents, commission, settings, reports, and audit events. It uses synthetic records and hypothetical business rules.

## Objectives

- Keep a current, project-scoped inventory and transparent area-based price.
- Make lead, visit, quotation, approval, and booking decisions traceable.
- Validate booking confirmation and prevent two active bookings for one plot.
- Preserve the commission rate and amount calculated at booking confirmation.
- Separate commission payable, paid, reversal, and recovery balances.
- Provide understandable KPIs, CSV downloads, editable prospective rules, and read-only audit history.

## Stakeholders

| Stakeholder | Information or decisions |
|---|---|
| Developer/promoter owner | Inventory, price policy, higher-discount decisions, sales and commission exposure |
| Sales manager | Lead follow-up, visits, manager-level discounts, conversion |
| Sales executive | Customer and lead records, activities, quotations, booking requests |
| Broker/channel agent | Booking attribution and commission status |
| Finance team | Recorded advances, commission approvals, payouts, reversals, and recoveries |
| Local operator | Synthetic reference data, business settings, reports, and actor attribution |
| Customer/buyer | Receives accurate service from staff; no customer-facing portal is included |

## Scope and processes

**AS-IS:** Enquiries, inventory, discount decisions, booking evidence, and broker commission are tracked in separate files or messages. Staff reconcile them manually, risking missed follow-ups, stale plot availability, duplicate records, and inconsistent commission calculations.

**TO-BE:** Create the project and plots; capture a lead and activities; issue a versioned quote; route a discount for approval when required; create a non-reserving booking draft; record received advances; confirm only when backend validation passes; snapshot attributed-agent commission; then record approval, payouts, cancellation reversals, and recoveries. Review defined KPIs, export supported CSVs, and inspect audit records.

## Implemented features

- Projects, plot inventory, area × unit-price calculation, customer duplicate matching, leads, follow-ups, and site visits.
- Immutable quotation versions, configurable discount approval, booking drafts, advance receipts, confirmation, and cancellation.
- Agent registration/rates/performance and commission snapshot, approval, payout, reversal, recovery repayment, and same-agent future payable offset.
- Dashboard KPI and agent-performance views, six existing CSV downloads, business settings, and read-only audit history.
- Browser UI with search, filters, status indicators, validation, loading/empty/error states, notifications, confirmation dialogs, and responsive navigation.

## Technology and architecture

Python 3.11 standard library, SQLite, HTML, CSS, and vanilla JavaScript. A loopback-only Python HTTP server calls the service layer; analytics and report builders read the SQLite database. No external API, package installation, Node.js, Docker, or CDN is used.

## Business value

The project demonstrates a coherent, testable record trail from lead to booking and commission settlement. No real business impact, revenue improvement, user adoption, or time saving has been measured or is claimed.

## Current limitations

- The API has no CSV routes for quotation/approval history, activity rows, agent-performance CSV, or individual commission/recovery events.
- Booking detail returns aggregate advances, not receipt-level history; commission detail returns aggregate balances, not event rows.
- Payout/repayment caller-set dates and references, customer refunds, historical lead reassignment analytics, project editing, and moving plots between projects are unsupported.
- Actor labels are not authentication or role enforcement. Audit history is application-level, not tamper-proof. Multi-workstation use and production deployment are out of scope.

See the [requirements traceability matrix](requirements-traceability.md) and [API reference](api.md) for verified scope and gaps.
