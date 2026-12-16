# Processes, Business Rules, and Decision Tables

**Status:** Product policy baseline for a synthetic-data MVP. Rates and approval roles are hypothetical and editable.

## 1. Core processes

### 1.1 Lead to booking

`New lead → Assigned → Follow-up / site visit → Quote draft → Discount decision (if needed) → Quote accepted → Booking request + received advance(s) → Validation → Confirmed`

- A lead may have multiple follow-ups, visits, and quote versions.
- A quote approval is tied to its exact version and price. Any change to its base price invalidates the prior approval.
- A booking request is not a plot reservation. The plot becomes booked only on successful confirmation.
- Confirmation validates all requirements and changes booking, plot, commission snapshot, and audit history atomically.

### 1.2 Commission to payout

`Booking confirmed → Commission accrued from snapshot → Submitted for approval → Approved → Partial/full payout`

The commission case retains separate approval, payout, and cancellation/recovery information; a cancellation must not erase the original rate, calculation, or payout history.

### 1.3 Cancellation and commission recovery

`Cancellation requested → Reason recorded → Booking cancelled → Unpaid commission reversed → Already-paid commission becomes recovery due → Recovery by repayment or future-commission offset → Recovery settled`

The booking cancellation does not mark a customer advance as refunded. Advance refund processing and reconciliation are outside this MVP.

<a id="business-rules"></a>
## 2. Business rules

| ID | Rule |
|---|---|
| RULE-001 | A plot number is unique within a project. A plot must be active, have positive area and price per square foot, and have a positive calculated base price to be quoted or booked. Base plot price = area in square feet × price per square foot, rounded to two currency decimals using round-half-up. |
| RULE-002 | A lead requires a name and at least one contact method (phone or email); a booking requires a linked customer, plot, accepted quote, confirmation date, and sales owner. Required omissions or invalid amounts block confirmation with a clear message. |
| RULE-003 | Discount percentage = `(list/base price − agreed base price) ÷ list/base price × 100`. Compute using the pre-tax, pre-statutory-fee base price. Discount must be at least 0% and less than 100%; agreed base price must be greater than zero. |
| RULE-004 | With default thresholds, discount of 0% through 5%, inclusive, needs no approval; over 5% through 10%, inclusive, needs sales-manager approval; over 10% through 15%, inclusive, needs owner approval; over 15% is rejected. If thresholds are edited, band 1 ends at threshold 1, band 2 ends at threshold 2, and the owner band ends at the maximum allowed discount; each boundary is inclusive. Confirmation is blocked until required approval is recorded for the current quote version. |
| RULE-005 | Net booking value = agreed base price after discount, excluding taxes and statutory fees. Tax and statutory fee values, if displayed or recorded, do not enter the advance or commission calculation. |
| RULE-006 | Minimum advance required = configured advance percentage × net booking value. Default is 10%. Sum only receipts marked received and linked to the booking request/booking. Confirmation requires received total greater than or equal to the threshold. |
| RULE-007 | A plot may have at most one active confirmed booking. The final availability check and confirmation must occur in a single database transaction; drafts do not reserve plots. |
| RULE-008 | Commission base is confirmed net booking value, excluding taxes and statutory fees. For a booking attributed to an agent, commission = net booking value × applicable agent rate. The default rate is 2%; an agent-specific rate, when configured, takes precedence. A booking with no attributed agent has no agent commission case. Rates must be between 0% and 100%. |
| RULE-009 | Applicable rate and calculated commission amount are snapshotted at confirmation. Later rate, price, or setting changes do not recalculate existing snapshots. Use two decimal places and round-half-up for currency amounts. |
| RULE-010 | Confirmation creates commission accrual. Approval and payout are separate states; payouts may be partial and must not exceed the amount still payable. |
| RULE-011 | On cancellation, reverse the unpaid commission amount. If some or all commission was paid, record the paid amount as recovery due; do not erase or silently net away the payout. |
| RULE-012 | Commission recovery is reduced only by a recorded repayment or an explicitly recorded offset against future approved commission. An offset reduces both recovery outstanding and the future commission payable; count it against neither balance more than once. Keep the original recovery due, each recovery event, and remaining balance visible. |
| RULE-013 | Cancellation records a reason, actor, and timestamp. It releases the plot unless inactive. Advance refund is not inferred or tracked as completed by cancellation. |
| RULE-014 | Business-setting edits affect future decisions only, except explicitly chosen report filters; commission snapshots and already-recorded approvals remain unchanged. |
| RULE-015 | Material changes and actions are written to application-level audit history. Audit history has no edit/delete action in the MVP UI. |
| RULE-016 | Each plot stores location, plot number, facing, dimensions, property type, area in square feet, and price per square foot. Positive area × positive price per square foot determines its base price. |
| RULE-017 | Customer phone numbers are normalized to digits only; emails are trimmed and lower-cased. If either normalized value matches an existing customer, registration returns the matching customer(s) for review and does not create another customer. |
| RULE-018 | The configurable discount settings are manager threshold (default 5%), owner threshold (default 10%), and maximum discount (default 15%). Validate `0 ≤ manager ≤ owner ≤ maximum < 100`. A discount above maximum is rejected, not routed for approval. |

<a id="discount-decision-table"></a>
## 3. Decision table: discount approval

| Discount percentage | No approval | Sales-manager approval | Owner approval | Decision |
|---:|:---:|:---:|:---:|---|
| 0%–5%, inclusive (default thresholds) | Yes | No | No | Eligible for confirmation if other checks pass. |
| Over 5%–10%, inclusive (default thresholds) | No | Yes | No | Eligible after current quote version is manager-approved. |
| Over 10%–15%, inclusive (default thresholds) | No | No | Yes | Eligible after current quote version is owner-approved. |
| Over 15% and below 100% (default maximum) | No | No | No | Reject; do not permit approval or booking. |
| Invalid / negative / 100% or above | No | No | No | Reject; correct the quote or settings. |

## 4. Decision table: cancellation and commission

| Commission already paid | Unpaid commission balance | Cancellation outcome | Recovery balance |
|---|---|---|---|
| No | Positive | Reverse the full unpaid balance; retain original accrual and reversal record. | Zero. |
| Positive (including partial payout) | Positive | Reverse the unpaid balance; retain payout history. | Create recovery due equal to paid amount. |
| Positive | Zero | Retain payout history; do not create an unpaid reversal. | Create recovery due equal to paid amount. |
| No | Zero | Record cancellation and release plot; retain commission history. | Zero. |

For each case, a cancelled plot returns to available only if it remains active. A recovery is settled only when recorded repayments and/or recorded offsets equal the recovery due.

## 5. Editable default settings

| Setting | Initial hypothetical value | Effect |
|---|---:|---|
| Default commission rate | 2% | Used when the attributed agent has no individual rate. |
| Discount approval thresholds | 5%, 10%, 15% maximum | Controls manager, owner, and rejection bands; semantics are defined above. |
| Minimum advance percentage | 10% | Applied to net booking value before confirmation. |
| Currency display | INR | Display/format only; no currency conversion. |

Rates and advance percentages must be between 0% and 100%. Discount thresholds must satisfy `0% ≤ manager threshold ≤ owner threshold ≤ maximum discount < 100%`. Changes must be validated, attributed, timestamped, and applied prospectively.
