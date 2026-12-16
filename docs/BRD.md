# Business Requirements Document (BRD)

**Product:** PlotLedger – Real Estate Sales Operations & Commission Management  
**Status:** Phase 3E portfolio MVP implemented; reporting export coverage has documented API gaps  
**Policy note:** All rates and thresholds below are hypothetical demo defaults, not legal, tax, or market advice.

## 1. Business context

Small real-estate sales operations often keep leads, plot availability, negotiation approvals, booking evidence, advance receipts, and broker commissions in separate spreadsheets and messages. That fragmentation can cause missed follow-ups, stale availability, unapproved discounts, duplicate bookings, and disputes over commission.

PlotLedger proposes one local record trail from enquiry through booking and commission settlement. The first release is intentionally small and uses synthetic data.

## 2. Objectives and outcomes

| ID | Business objective | Intended evidence |
|---|---|---|
| BR-001 | Keep a current, project-scoped view of detailed plot inventory and calculated pricing. | Availability, property attributes, and calculated base price agree. |
| BR-002 | Make customer identity, lead ownership, visits, follow-ups, and quote decisions traceable. | Staff can review normalized duplicate matches and each lead's dated activity and quote approvals. |
| BR-003 | Prevent invalid or duplicate booking confirmations. | Required fields, discount approvals, advance threshold, and inventory uniqueness are checked at confirmation. |
| BR-004 | Make commission accrual, payout, cancellation reversal, and recovery explainable. | Each commission record preserves the confirmation snapshot and subsequent ledger events. |
| BR-005 | Give operators a small set of consistent performance measures and reusable CSV reports. | KPI definitions and report filters match the SRS and data model. |
| BR-006 | Avoid accidental duplicate customer records. | Phone/email matches are detected after the documented normalization. |
| BR-007 | Calculate a consistent starting plot price. | Base plot price equals area in square feet multiplied by price per square foot. |

These are intended outcomes, not claims of achieved performance.

The current UI includes the supported CSV downloads, KPI and agent-performance previews, editable business settings, and a read-only audit viewer. The existing reporting API has no CSV routes for quotation histories, follow-up/site-visit rows, agent performance, or individual commission/recovery events; these gaps are visible in the Reports workspace and traceability matrix rather than represented as completed exports.

## 3. Stakeholders

| Stakeholder | Interest / responsibility | Primary decisions or information |
|---|---|---|
| Developer / promoter owner | Inventory, pricing, discount authority, commercial policy | Approves discounts above 10% through 15%; reviews sales and commission exposure. |
| Sales manager | Lead distribution, follow-up quality, visits, team results | Approves discounts above 5% through 10%; reviews funnel and conversion. |
| Sales executive | Lead notes, follow-ups, visits, quotations, booking requests | Maintains accurate customer and sales activity records. |
| Broker / channel agent | Referred customers, booking attribution, commission status | Needs a visible, consistent commission basis and payout status. |
| Finance team | Advance receipts, commission approval and payout records | Reconciles recorded receipts, liabilities, reversals, and recoveries. |
| Local operator / administrator | Reference data, rule settings, CSV export, audit trail | Maintains the local dataset and records the acting user/role. |
| Customer / buyer | Accurate quote and booking details | Receives service through staff; no customer-facing portal is in MVP scope. |

## 4. Scope

### In scope for the MVP

- Project and plot inventory with plot number, location, facing, dimensions, property type, area, price per square foot, calculated base price, and availability.
- Customer and lead records, assignment, dated follow-ups, and site visits.
- Quotations with immutable price snapshots and approval routing using the discount rules in [processes and rules](processes-and-rules.md).
- Duplicate customer detection using normalized phone numbers and email addresses.
- Booking confirmation and cancellation, including duplicate confirmation prevention.
- Basic advance receipt records and a configurable minimum advance percentage.
- Agent-specific commission rates, confirmation snapshots, approvals, payout tracking, and cancellation handling.
- Agent performance and conversion reporting, editable business settings, an application-level audit log, and CSV export.

### Out of scope

- External lead portals, messaging, calling, email, payments, accounting, or ERP integrations.
- Tax, stamp duty, statutory-fee, legal-document, refund, or payment-plan calculation.
- Customer/broker self-service, mobile apps, GPS, AI, marketing automation, and multi-developer inventory federation.
- Secure multi-user identity, network deployment, concurrent team operation, and production-grade disaster recovery.

## 5. AS-IS process

1. Enquiries arrive by phone, walk-in, broker, or other informal channels.
2. Staff record them in personal or shared spreadsheets and remember follow-ups in calendars or messages.
3. Inventory and current prices are checked from a separate list or by asking colleagues.
4. A quote and discount are discussed outside a consistent approval trail.
5. Booking and advance evidence are recorded in separate files or receipts.
6. Broker attribution, commission calculations, approval, and payout are reconciled manually.
7. Managers combine spreadsheets to estimate conversion and performance.

**Pain points:** duplicated entry, unclear record ownership, stale availability, approval ambiguity, inconsistent commission bases, and time-consuming reporting.

## 6. TO-BE process

1. Create a project and its plots with current list price and availability.
2. Capture a lead, assign an owner and (if applicable) an agent, and record follow-ups and site visits.
3. Prepare a versioned quote from the plot's list price; route discount approval according to the calculated percentage.
4. Create a booking request linked to the customer, plot, accepted quote, and attributed agent.
5. Record received advance(s). Confirm only after required fields, approvals, the minimum advance, and current plot availability all pass.
6. In one database transaction, confirm the booking, lock the plot against another active confirmed booking, and snapshot the eligible agent rate and commission amount.
7. Track commission approval and payout. If a booking is cancelled, reverse unpaid commission and create a recovery balance for commission already paid.
8. Review defined KPIs, export filtered CSV reports, and inspect the audit trail.

## 7. Business value and success measures

The MVP should demonstrate that one booking can be traced from lead through plot, quote, approvals, advances, commission, cancellation, and reporting without contradictory states. Quantitative adoption or revenue targets are not set because there is no production baseline.

## 8. Assumptions and open decisions

- **A-01:** One local workstation and one active operator at a time; no shared-network or multi-user deployment.
- **A-02:** INR is the demo currency; monetary amounts use two decimal places. No currency conversion.
- **A-03:** Default commission is 2%; an agent-specific setting can override it. The rate and resulting amount are snapshotted at booking confirmation.
- **A-04:** Discount bands are 0–5% (no approval), over 5% through 10% (sales-manager approval), over 10% through 15% (owner approval), and over 15% (rejected). Thresholds are configurable within validated bounds.
- **A-05:** Minimum advance is 10% of net booking value and must be recorded as received before confirmation.
- **A-06:** A cancelled plot becomes available again unless the project or plot is inactive.
- **A-07:** Customer refunds are not managed; cancellation records do not imply that an advance has been refunded.
- **A-08:** Local operator identity/role selection is for workflow and audit attribution only, not authentication.

Confirm these assumptions before treating the MVP as suitable for real operations.
