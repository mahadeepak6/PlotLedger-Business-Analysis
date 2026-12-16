# User Stories and Acceptance Criteria

Stories use `US-###`, acceptance checks use `AC-###`, and references point to SRS requirements `FR-###` / `NFR-###`. Existing acceptance IDs remain unchanged; new checks extend the baseline.

## US-001 — Maintain plot availability

**As a** sales executive, **I want** to see each active plot's property details, calculated base price, and availability, **so that** I quote only valid inventory.  
**Requirements:** FR-001, FR-004, FR-015

- **AC-001:** Given a project with plots, when I view inventory, each plot shows its project, unique plot number, property attributes, calculated base price, and active/availability status.
- **AC-002:** When a plot is confirmed booked, it is no longer available for another confirmation.
- **AC-003:** When a booking is cancelled, its plot becomes available only if the plot remains active.

## US-002 — Manage leads and activity

**As a** sales executive, **I want** to record customers, leads, follow-ups, and visits together, **so that** I can see the next action and history.  
**Requirements:** FR-002, FR-003, FR-014

- **AC-004:** A lead cannot be saved without a name and at least one contact method; the form identifies the missing field.
- **AC-005:** A follow-up or site visit records its date/time, responsible person, and outcome/status; entries appear in dated lead history.

## US-003 — Quote and obtain discount approval

**As a** sales executive, **I want** a quote with approval routing, **so that** customers receive a documented, authorized price.  
**Requirements:** FR-004, FR-005, FR-011

- **AC-006:** The system calculates plot base price as area in square feet multiplied by price per square foot, then calculates discount from that base price and agreed price, excluding taxes and statutory fees.
- **AC-007:** With defaults, exactly 5% needs no approval, exactly 10% requires sales-manager approval, exactly 15% requires owner approval, and any value above 15% is rejected.
- **AC-008:** Editing a quote price creates/requires a current version and prevents reliance on an approval for an earlier price.

## US-004 — Confirm a booking with sufficient advance

**As a** sales manager, **I want** confirmation checks to run together, **so that** incomplete, underfunded, or duplicate plot bookings are not confirmed.  
**Requirements:** FR-005, FR-006, NFR-002, NFR-004

- **AC-009:** Confirmation is blocked with an actionable message for any missing required field, unapproved discount, inactive/unavailable plot, or insufficient received advance.
- **AC-010:** Given net booking value of 1,000,000 and the default 10% setting, received advances totaling 100,000 pass the advance check; 99,999.99 do not.
- **AC-011:** If two requests try to confirm the same plot, no more than one succeeds; the failed attempt leaves no partial confirmation or commission record.
- **AC-012:** Successful confirmation changes the booking and plot state and records a confirmation timestamp.

## US-005 — Accrue agent commission transparently

**As a** broker or finance user, **I want** commission calculated from the confirmed net booking value and preserved at confirmation, **so that** later price/rate edits do not change the agreed calculation.  
**Requirements:** FR-007, FR-008

- **AC-013:** With net booking value 1,000,000 and no agent override, the default 2% snapshot is 20,000.00; taxes and statutory fees do not affect it.
- **AC-014:** If the agent rate is changed after confirmation, the existing confirmation snapshot remains unchanged while future confirmations use the new rate.
- **AC-015:** Commission approval and partial/full payouts are visible as separate events; a payout cannot exceed the remaining payable amount.
- **AC-027:** A booking without an attributed agent creates no agent commission case; an attributed agent with no individual rate uses the configured default.
- **AC-028:** Inventory captures plot number, location, facing, dimensions, property type, area, and price per square foot; non-positive area or unit price cannot produce a quote.
- **AC-029:** Changing a plot's area or price per square foot changes its calculated base price for new quotes, but leaves every existing quotation version unchanged.
- **AC-030:** A quote above the configured maximum discount is rejected; it cannot be approved or used for booking confirmation.
- **AC-031:** A customer submission whose normalized phone or email matches an existing customer returns the existing match and does not create a duplicate record.
- **AC-032:** Phone matching ignores punctuation and spaces; email matching ignores surrounding whitespace and case.
- **AC-033:** Editing a quoted plot, area, unit price, or agreed price creates a new immutable quotation version; old versions and their approval decisions remain unchanged.
- **AC-034:** Updating agent rates or business settings does not change the rate, commission amount, or net booking value stored in an existing commission snapshot.

## US-006 — Cancel a booking and settle commission consequences

**As a** finance user, **I want** cancellation to reverse unpaid commission and track recovery of paid commission, **so that** no financial history is silently lost.  
**Requirements:** FR-005, FR-008, FR-012

- **AC-016:** If no commission has been paid, cancellation reverses the unpaid accrual and creates no paid-commission recovery balance.
- **AC-017:** If commission has been partially or fully paid, cancellation reverses any remaining unpaid balance and creates recovery due equal to the amount already paid.
- **AC-018:** Repayment or future-approved-commission offset is recorded as a linked recovery event; remaining recovery is due minus recorded recoveries and cannot be negative.
- **AC-019:** Cancellation records reason, actor, and time, and does not mark an advance as refunded.

## US-007 — Review agent and funnel performance

**As a** sales manager, **I want** defined performance measures, **so that** I can compare leads, customers, bookings, and visits without confusing their counts.  
**Requirements:** FR-009

- **AC-020:** The report distinguishes active confirmed booking count from distinct customers having at least one active confirmed booking; a customer with two active bookings counts once in the customer measure and twice in the booking measure.
- **AC-021:** Lead conversion uses distinct eligible leads created in the selected cohort as denominator and distinct leads linked to at least one active confirmed booking as numerator.
- **AC-022:** Reports show the selected period, as-of date, formula/definition, and zero-denominator behavior.

## US-008 — Edit rules and export traceable reports

**As a** local operator, **I want** to edit business settings and export CSV reports, **so that** future transactions use current policies and teams can analyze records offline.  
**Requirements:** FR-010, FR-011, FR-012, NFR-001, NFR-003

- **AC-023:** Invalid settings (including rates or advance percentages outside 0%–100%, or discount thresholds that do not satisfy `0% ≤ manager ≤ owner ≤ maximum < 100%`) are rejected with a field-level message.
- **AC-024:** A valid setting change is attributed and audited, affects future decisions, and leaves historical snapshots unchanged.
- **AC-025:** CSV export respects the selected filters, uses the documented field definitions, includes a generated/as-of date, and neutralizes formula-like cell content.
- **AC-026:** The audit view shows the actor label, timestamp, entity, action, and relevant change/reason; the UI has no edit/delete action for audit records.
