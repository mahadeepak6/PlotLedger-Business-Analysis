# Data Dictionary, Conceptual ER Model, and KPIs

**Status:** Conceptual model aligned to the implemented SQLite schema; currency examples use hypothetical INR values. Implementation uses integer minor units for stored money and `Decimal` calculations.

## 1. Conceptual entity relationship model

```text
Project 1 ─── * Plot
Customer 1 ─── * Lead
Lead 1 ─── * FollowUp
Lead 1 ─── * SiteVisit
Lead 1 ─── * Quote
Quote 1 ─── * QuoteVersion
QuoteVersion 1 ─── * QuoteVersionEvent
QuoteVersion 1 ─── * QuoteApproval
Customer 1 ─── * Booking * ─── 1 Plot
QuoteVersion 1 ─── * Booking
Booking 1 ─── * AdvanceReceipt
Booking 1 ─── 0..1 CommissionCase (only when an agent is attributed)
Agent 1 ─── * Booking (optional attribution)
CommissionCase 1 ─── * CommissionEvent
CommissionCase 1 ─── * RecoveryEvent
Any auditable entity 1 ─── * AuditEvent
```

Each booking references a customer, plot, and accepted quote; it may reference a lead and an attributed agent. `CommissionCase` preserves the confirmation snapshot. `CommissionEvent` records accrual, approval, payout, and unpaid reversal. `RecoveryEvent` records repayment or offset against future approved commission. The audit entity is cross-cutting and references the affected entity by type and identifier.

## 2. Data dictionary

`PK` means primary key; `FK` means foreign key. Calculations use Python `Decimal` with round-half-up; SQLite stores currency as integer minor units (paise for INR) to avoid floating-point rounding. Area and dimensions are stored as decimal text and parsed as `Decimal`. Timestamps are local ISO 8601 values in the MVP.

| Entity | Important fields and meaning | Key constraints |
|---|---|---|
| Project | `project_id` PK; `name`; `active` | Name required. |
| Plot | `plot_id` PK; `project_id` FK; `plot_number`; `location`; `facing`; `length_ft`; `width_ft`; `area_sqft`; `property_type`; `price_per_sqft_minor`; `base_price_minor`; `active`; `availability` | Unique (`project_id`, `plot_number`); area and unit price positive; base price = area × unit price, rounded half-up to currency minor unit. Availability follows booking state. |
| Customer | `customer_id` PK; `full_name`; `phone`; `normalized_phone`; `email`; `normalized_email`; `created_at` | Name and at least one contact method required. Normalized non-empty phone/email values are unique; duplicate detection checks either value. |
| Lead | `lead_id` PK; `customer_id` FK; `source`; `owner_label`; optional `agent_id` FK; `stage`; `created_at`; `is_duplicate` | Conversion reports exclude duplicate-marked leads. |
| FollowUp | `follow_up_id` PK; `lead_id` FK; `due_at`; `owner_label`; `status`; `outcome`; `notes` | Dated activity linked to a lead. |
| SiteVisit | `visit_id` PK; `lead_id` FK; `scheduled_at`; `status`; `outcome`; `owner_label`; `notes` | Status distinguishes scheduled, completed, cancelled, and no-show. |
| Quote | `quote_id` PK; `lead_id` FK; `customer_id` FK; `plot_id` FK; `created_at` | One quote header may have multiple versions. |
| QuoteVersion | (`quote_id`, `version`) composite PK; plot/area/price-per-sqft/base-price snapshots; `agreed_base_price_minor`; `discount_percent`; manager/owner/maximum threshold snapshots; optional `tax_minor` / `statutory_fee_minor`; `created_at` | Snapshot fields are immutable; approval and booking reference this exact version. A price change creates a new version. |
| QuoteVersionEvent | `event_id` PK; `quote_id` + version composite FK; `event_type` (issued/accepted/superseded); `actor_label`; `occurred_at` | Append-only status history; never mutates version pricing. |
| QuoteApproval | `approval_id` PK; `quote_id` + version composite FK; `required_role`; `decision`; `actor_label`; `decided_at`; `reason` | At most one effective decision per required role and quote version; changes require fresh approval. |
| Agent | `agent_id` PK; `name`; `commission_rate` (optional) | Rate is 0%–100%; unset rate uses configured default. A booking without an agent has no agent commission case. |
| Booking | `booking_id` PK; `customer_id` FK; `plot_id` FK; `quote_id` + version composite FK; optional `lead_id`/`agent_id` FK; `status`; `confirmed_at`; `cancelled_at`; `cancellation_reason`; `net_booking_value` | `net_booking_value` equals agreed base price, excluding tax/statutory fees; only one active confirmed booking per plot. |
| AdvanceReceipt | `receipt_id` PK; `booking_id` FK; `amount`; `received_at`; `method`; `reference`; `status` | Only received receipts count toward minimum advance. Refund/disbursement is out of MVP. |
| CommissionCase | `commission_id` PK; `booking_id` FK; `net_booking_value_snapshot_minor`; `rate_snapshot`; `commission_amount_snapshot_minor`; `approval_status`; `paid_total_minor`; `offset_total_minor`; `unpaid_reversal_total_minor`; `recovery_due_minor`; `recovery_settled_total_minor` | Unique booking; value/rate/commission snapshots immutable after confirmation; payouts plus offsets cannot exceed approved payable; repayments plus offsets cannot exceed recovery due. |
| CommissionEvent | `event_id` PK; `commission_id` FK; `event_type`; `amount`; `event_at`; `actor_label`; `reason` | Event type includes accrual, approval, payout, unpaid reversal, and recovery offset; positive monetary amounts, direction determined by event type. |
| RecoveryEvent | `recovery_event_id` PK; `commission_id` FK; `type` (repayment/offset); `amount`; `event_at`; `actor_label`; optional linked future commission and its offset event | A recovery must be explicit, linked, and no greater than outstanding recovery. An offset also reduces payable on the linked future commission. |
| BusinessSetting | `setting_key` PK; `value`; `effective_at`; `changed_by` | Includes commission default, discount manager/owner/maximum thresholds, minimum advance, and currency; validated prospective configuration; changes audited. |
| AuditEvent | `audit_id` PK; `occurred_at`; `actor_label`; `entity_type`; `entity_id`; `action`; `before_value`; `after_value`; `reason` | Append-only through application UI; no personal/sensitive data beyond synthetic demo data. |

## 3. KPI definitions

All time-windowed reports must state whether a measure uses event date or creation cohort, its selected dates, and its as-of time. Unless stated otherwise, "active confirmed" means `Booking.status = CONFIRMED` at report time; subsequently cancelled bookings are excluded.

| KPI | Formula | Counting rules |
|---|---|---|
| Total leads | `COUNT(DISTINCT eligible lead_id)` | Exclude duplicate-marked leads; use lead creation date for a cohort filter. |
| Unique customers | `COUNT(DISTINCT customer_id)` | Counts customer records created in the selected period; this is not the confirmed-customer KPI. |
| Completed site visits | `COUNT(DISTINCT visit_id)` where status is completed | Period is based on the scheduled visit date; cancelled/no-show visits are excluded. |
| Available plots | `COUNT(DISTINCT plot_id)` where active and available | Current inventory snapshot, not historical availability by date. |
| Booked plots | `COUNT(DISTINCT plot_id)` where active and booked | Current inventory snapshot; one active confirmed booking per plot. |
| Active confirmed bookings | `COUNT(DISTINCT booking_id)` for active confirmed bookings | One booking per confirmation; cancellations excluded from current active snapshot. |
| Distinct active confirmed customers | `COUNT(DISTINCT customer_id)` across active confirmed bookings | A customer with multiple active bookings counts once. Keep distinct from booking count. |
| Lead conversion rate (cohort) | `distinct eligible leads in cohort with ≥1 active confirmed booking ÷ distinct eligible leads created in cohort × 100` | Denominator = distinct non-duplicate leads created in selected cohort period. Numerator = those same leads linked to at least one active confirmed booking as of report time. Multiple bookings do not multiply a lead. Exclude duplicate-marked leads from both. |
| Site-visit completion rate | `completed visits ÷ (completed + no-show visits) × 100` | Use visits scheduled in the selected period; exclude visits cancelled before the appointment. |
| Net booking value | `SUM(net_booking_value)` for active confirmed bookings | Agreed base price after discount; excludes tax and statutory fees. |
| Weighted average discount | `(SUM(list_base_price) − SUM(agreed_base_price)) ÷ SUM(list_base_price) × 100` | Use confirmed active bookings; exclude taxes/fees. Weighted by value, not average of individual percentages. |
| Commission accrued (active) | `SUM(commission_amount_snapshot)` for active confirmed bookings | Uses immutable snapshot; cancellations excluded from active accrued total. Historical accrual/reversal events remain available separately. |
| Total advances received | `SUM(receipt_amount)` for received advance receipts | Filter by receipt date; gross amount received. Refunds are not tracked in the MVP, so do not interpret as net cash retained. |
| Pending commission approval | `SUM(commission_amount_snapshot)` for active confirmed cases pending approval | Filter by booking confirmation date; pending amounts are not approved payable. |
| Approved commission payable | `SUM(approved amount − payouts − offsets − unpaid reversals)` for active confirmed approved cases | Never below zero; report excludes pending/rejected and cancelled commission cases. |
| Commission paid | `SUM(PAYOUT event amount)` | Filter by payout event date. Historical paid amounts remain counted even if later recovered; recovery is a separate measure. |
| Unpaid commission payable (alias for approved commission payable) | `SUM(approved commission amount − payouts − offsets − unpaid reversals)` for non-cancelled commission cases | Never below zero; pending/unapproved amounts are reported separately and are not payable. An offset is counted once against the future payable and once as settlement of the separate recovery due, not as a second payable reduction. |
| Commission recovery outstanding | `SUM(recovery_due − recovery_settled_total)` for cancelled cases | `recovery_settled_total` includes recorded repayments and offsets. Separate from payable; do not net it into commission accrued. |

`Outstanding commission` on the dashboard is the active confirmed accrued amount less payouts, offsets, and unpaid reversals; it includes both pending and approved balances. `Approved commission payable` is its approved-only portion. `Commission recovery due` is the current unpaid recovery balance at report time, independent of the selected transaction-date filter.

**Zero denominator:** show `N/A (no eligible records)` rather than 0% for conversion or visit rates when the denominator is zero. Display numerator and denominator with each percentage.

**Agent attribution:** agent performance uses the agent linked to the booking for booking/commission measures. Lead measures use the lead's current assigned agent at report time unless a historical assignment snapshot is explicitly added; the MVP must label this limitation rather than imply historical attribution.

The dashboard CSV exports the lead-conversion display value together with its numerator, denominator, and numeric percentage. This keeps the CSV representation consistent with the dashboard API's zero-denominator behavior and avoids serializing the API's nested conversion object as a programming-language value.
