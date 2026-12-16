# PlotLedger — Developer-Executed Acceptance Testing

**This is developer-executed acceptance testing, not sign-off from business stakeholders.** The product and policies are hypothetical; all records are synthetic. Mutating browser scenarios used an isolated copy of the demo SQLite database. The persistent demo database was not used for destructive tests.

## Test environment and result key

- Python 3.11 standard library, SQLite, local browser, loopback-only server.
- Backend tests: `python -m unittest discover -s tests -v`.
- UI checks: browser at 1280px, 390px, and 320px.
- **Pass** means the described scope was observed to meet its expected result. A pass for supported CSV downloads does not imply missing report types exist.
- The complete automated test output and code compilation result are in the project README and traceability matrix.

## UAT scenarios

### UAT-001 — Create a project

- **Requirement references:** FR-001; US-001.
- **Business scenario:** The operator adds a project to organize plot inventory.
- **Preconditions:** Local server is running; isolated test database is available.
- **Test data:** Fictional project name and location.
- **Steps:** Create a project; return to its list and open its detail.
- **Expected result:** API saves the project and the UI shows the new record.
- **Actual observed result:** The Phase 3B browser flow created a project; the list and project detail displayed it. The API project create/list integration test also passed.
- **Status:** Pass.

### UAT-002 — Register a plot and calculate its price

- **Requirement references:** FR-001, FR-015; US-001; AC-001, AC-028, AC-029.
- **Business scenario:** The operator registers a plot using area and unit price.
- **Preconditions:** A project exists in the isolated database.
- **Test data:** 1,200 sq ft × 125 = 150,000; revised values 1,400 sq ft × 130 = 182,000.
- **Steps:** Create a plot, inspect its price preview, edit area/unit price, save, then submit non-positive values through backend tests.
- **Expected result:** The UI and server calculate base price consistently; non-positive values are rejected.
- **Actual observed result:** Browser preview showed 150,000 and saved response showed 182,000 after the edit. API tests rejected zero area and zero unit price; the quotation-version repricing test confirmed existing versions remain unchanged.
- **Status:** Pass.

### UAT-003 — Detect a duplicate customer

- **Requirement references:** FR-002, FR-014; US-002; AC-004, AC-031, AC-032.
- **Business scenario:** Staff attempts to register a customer whose normalized contact matches an existing record.
- **Preconditions:** A synthetic customer already exists.
- **Test data:** Matching phone with different punctuation and matching email with whitespace/case differences.
- **Steps:** Submit with a blank name, then a name with no contact, and confirm neither request is saved. Submit the new-customer form with each normalized matching contact.
- **Expected result:** The matching record is returned for review; a duplicate record is not silently created.
- **Actual observed result:** Blank name was blocked by required-field validation; name without phone/email focused the contact field, made no POST request, and kept the form open. Browser then showed matched customers for duplicate contacts; backend tests returned HTTP 409 for normalized phone/email duplicates.
- **Status:** Pass.

### UAT-004 — Create and assign a lead

- **Requirement references:** FR-002; US-002.
- **Business scenario:** A sales executive creates a lead and assigns an agent.
- **Preconditions:** A customer and active agent exist.
- **Test data:** Synthetic customer, source, owner, and agent.
- **Steps:** Create the lead, assign its owner/agent, then review the lead list and details.
- **Expected result:** The lead is linked to the customer and the current agent assignment is visible.
- **Actual observed result:** Browser created a lead using an existing customer match and displayed the assigned agent/stage. Backend API tests covered lead create/update.
- **Status:** Pass.

### UAT-005 — Schedule a follow-up

- **Requirement references:** FR-003; US-002; AC-005.
- **Business scenario:** The sales owner records a dated next action.
- **Preconditions:** A lead exists.
- **Test data:** Synthetic due date/time, responsible owner, status, and note.
- **Steps:** Add a follow-up from the lead detail and inspect its history.
- **Expected result:** The date, responsible owner, and status appear in the lead's chronological history.
- **Actual observed result:** Browser created and updated a follow-up; the history displayed the dated record. The API create/update integration test passed.
- **Status:** Pass.

### UAT-006 — Complete a site visit

- **Requirement references:** FR-003; US-002; AC-005.
- **Business scenario:** Staff completes a scheduled visit and records an outcome.
- **Preconditions:** A lead and scheduled visit exist.
- **Test data:** Synthetic visit date, owner, `COMPLETED` status, and outcome.
- **Steps:** Update the visit status/outcome and reopen lead activity history.
- **Expected result:** The completed visit is retained and visible with its date and outcome.
- **Actual observed result:** Browser updated a site visit to a completed state with an outcome; chronological lead history showed it. The API create/update test passed.
- **Status:** Pass.

### UAT-007 — Create a quotation

- **Requirement references:** FR-004, FR-015; US-003; AC-006.
- **Business scenario:** Staff quotes an existing lead/customer for an available plot.
- **Preconditions:** Lead, customer, and available plot exist.
- **Test data:** Plot list price, discount, and optional separate tax/statutory fee values.
- **Steps:** Create the quotation and review calculated base price, discount, agreed price, net booking value, status, and version.
- **Expected result:** Backend-calculated values are displayed; net booking value excludes taxes and statutory fees.
- **Actual observed result:** Browser created/inspected quotations using server-calculated plot pricing and showed the price components separately. Backend quotation tests passed.
- **Status:** Pass.

### UAT-008 — Route a discount approval

- **Requirement references:** FR-004, FR-011; US-003; AC-007, AC-030.
- **Business scenario:** The quotation routes to the correct decision level under configured settings.
- **Preconditions:** Default thresholds are 5%, 10%, and 15%.
- **Test data:** 5%, 5.01%, 10%, 10.01%, 15%, and 15.01%.
- **Steps:** Create quotes at each boundary; approve/reject eligible versions and attempt an above-maximum value.
- **Expected result:** 5% needs no approval; over 5–10% requires manager; over 10–15% requires owner; above 15% is rejected.
- **Actual observed result:** Backend boundary tests passed for all values. Browser showed no-approval, manager/owner routing, rejection, and above-maximum handling.
- **Status:** Pass.

### UAT-009 — Revise a quotation

- **Requirement references:** FR-004; US-003; AC-008, AC-033.
- **Business scenario:** Staff changes quoted terms after an earlier decision.
- **Preconditions:** A quotation version with an approval decision exists.
- **Test data:** Revised price/discount producing a new version.
- **Steps:** Create the revised version, inspect both versions, and attempt acceptance before making the new decision.
- **Expected result:** Old version and decision remain unchanged; revised version requires a fresh approval when applicable.
- **Actual observed result:** Browser and API tests showed the new version is distinct, earlier approval remains recorded, and the new version is not eligible until its own required decision is complete.
- **Status:** Pass.

### UAT-010 — Reject insufficient advance

- **Requirement references:** FR-005, FR-006; US-004; AC-009, AC-010.
- **Business scenario:** Confirmation is attempted just below the configured advance threshold.
- **Preconditions:** Eligible accepted quote; minimum advance is 10%.
- **Test data:** Net value 1,000,000; minimum 100,000; received 99,999.99.
- **Steps:** Record the amount and request confirmation.
- **Expected result:** Confirmation is blocked and the message identifies required and received amounts.
- **Actual observed result:** Browser blocked 99,999.99 against 100,000.00; API validation and atomicity tests passed.
- **Status:** Pass.

### UAT-011 — Confirm a booking

- **Requirement references:** FR-005, FR-006; US-004; AC-009, AC-010, AC-012.
- **Business scenario:** A fully eligible booking passes confirmation.
- **Preconditions:** Exact quote version accepted and approved as required; plot active/available; required data present.
- **Test data:** Net booking value 1,000,000 and received advance 100,000.
- **Steps:** Review the confirmation dialog, confirm, then reopen booking and inventory.
- **Expected result:** Booking is confirmed, the plot becomes unavailable, and a timestamp is stored.
- **Actual observed result:** After the missing 0.01 was recorded, the browser confirmed successfully and refreshed booking/inventory. Backend tests verified the transaction.
- **Status:** Pass.

### UAT-012 — Prevent a duplicate plot booking

- **Requirement references:** FR-001, FR-005; US-001, US-004; AC-002, AC-011.
- **Business scenario:** A second request attempts to confirm the same plot.
- **Preconditions:** One booking has already confirmed on the plot.
- **Test data:** A second otherwise eligible booking for that plot.
- **Steps:** Attempt confirmation through the UI and run the competing-confirmation backend test.
- **Expected result:** At most one confirmation succeeds; the failed attempt makes no partial inventory or commission change.
- **Actual observed result:** Browser/API rejected the second confirmation; the concurrency test passed with one active confirmation and no partial side effects.
- **Status:** Pass.

### UAT-013 — Create a commission snapshot

- **Requirement references:** FR-007; US-005; AC-013, AC-027, AC-034.
- **Business scenario:** An attributed booking confirms with the default agent rate.
- **Preconditions:** Agent has no individual override; default rate is 2%.
- **Test data:** Net booking value 1,000,000; taxes/statutory fees excluded.
- **Steps:** Confirm the eligible booking and inspect its commission detail.
- **Expected result:** Snapshot rate is 2% and original commission is 20,000.00; no commission is created for a booking without an agent.
- **Actual observed result:** Backend calculation tests and browser flow showed a 2% / 20,000.00 snapshot on net value. Backend also confirmed a direct booking without an attributed agent has no commission case.
- **Status:** Pass.

### UAT-014 — Change an agent rate

- **Requirement references:** FR-007; US-005; AC-014, AC-034.
- **Business scenario:** Finance updates an agent's current rate after a commission was accrued.
- **Preconditions:** Existing confirmed commission snapshot and an agent profile.
- **Test data:** Change current rate from 2% to 1.5%.
- **Steps:** Save the rate change, reopen the old commission, and inspect its snapshot.
- **Expected result:** Existing rate/value snapshot is unchanged; future confirmations use the changed rate.
- **Actual observed result:** Browser showed the existing 2% / 3,484.35 snapshot after the current agent rate changed to 1.5%. Backend prospective-effect test passed.
- **Status:** Pass.

### UAT-015 — Approve commission

- **Requirement references:** FR-008; US-005; AC-015.
- **Business scenario:** Finance approves or rejects a pending commission.
- **Preconditions:** Active confirmed commission with pending approval.
- **Test data:** One approval and one rejection with a reason, using local actor labels.
- **Steps:** Record the decisions and inspect status/payable.
- **Expected result:** Approved payable is distinct from pending; rejected cases do not become payable.
- **Actual observed result:** Browser approved one pending case and rejected another with a reason; the UI kept the decision states distinct.
- **Status:** Pass.

### UAT-016 — Record partial and full payout

- **Requirement references:** FR-008; US-005; AC-015.
- **Business scenario:** Finance records payout ledger entries up to approved payable.
- **Preconditions:** Commission is approved.
- **Test data:** Partial 500.00, remaining 2,421.93, then full settlement; also an excessive amount.
- **Steps:** Record partial payout, inspect remaining payable, complete the payout, and try an excessive value.
- **Expected result:** Partial/full entries update balances; excessive payout is rejected without discarding input.
- **Actual observed result:** Browser recorded the partial amount and showed 2,421.93 remaining, completed approved payable, and rejected an excessive amount while retaining the form value. Payout remains a ledger entry, not a money transfer.
- **Status:** Pass.

### UAT-017 — Cancel a booking

- **Requirement references:** FR-005, FR-012; US-006; AC-003, AC-019.
- **Business scenario:** An eligible booking is cancelled with a reason.
- **Preconditions:** Booking is confirmed and the plot remains active.
- **Test data:** Non-empty cancellation reason.
- **Steps:** Cancel in the isolated database and inspect booking, plot, and recorded advances.
- **Expected result:** Cancellation reason/time are retained, plot is released if active, and no advance refund is inferred.
- **Actual observed result:** Browser cancellation stored reason/time, released the active plot, and retained the received advance without creating a refund.
- **Status:** Pass.

### UAT-018 — Reverse unpaid commission and track recovery

- **Requirement references:** FR-008; US-006; AC-016, AC-017.
- **Business scenario:** Cancel bookings with no payout, a partial payout, and a full payout.
- **Preconditions:** Three isolated cases with different paid balances.
- **Test data:** No payment; partial payout; full payout.
- **Steps:** Cancel each case and inspect reversal/recovery balances.
- **Expected result:** Unpaid commission is reversed; recovery due equals commission already paid; original snapshot remains.
- **Actual observed result:** Backend tests passed for unpaid and partial-paid cases. Browser and seeded cancelled examples showed unpaid reversal separated from paid recovery, including full recovery after full payout.
- **Status:** Pass.

### UAT-019 — Offset and repay recovery

- **Requirement references:** FR-008; US-006; AC-018.
- **Business scenario:** Settle recovery by repayment and by offset against a future approved commission for the same agent.
- **Preconditions:** Recovery due exists; eligible future commission is approved and belongs to the same agent.
- **Test data:** Partial/full repayment; partial offset; cross-agent and excessive attempts.
- **Steps:** Record repayment/offset and compare both recovery and future payable balances.
- **Expected result:** Balances reduce once; invalid, excessive, or cross-agent offsets are rejected.
- **Actual observed result:** Browser/API tests recorded a 1,000.00 same-agent offset and repayments; settled recovery reached 4,180.31 with zero outstanding. Zero, excessive, and cross-agent attempts were rejected without balance changes.
- **Status:** Pass.

### UAT-020 — Generate supported CSV reports

- **Requirement references:** FR-010; US-008; AC-022, AC-025.
- **Business scenario:** Operator applies a date period and downloads an available report.
- **Preconditions:** Seeded synthetic database and Reports screen.
- **Test data:** 2026-12-16 through 2026-12-16.
- **Steps:** Apply the date filter; inspect download links; request advances and dashboard CSVs; compare dashboard fields; run formula-neutralization test.
- **Expected result:** Supported exports return CSV with generated/period columns and correct filter behavior; formula-like content is neutralized.
- **Actual observed result:** Browser showed six existing CSV links. The Playwright harness did not surface a native download event, so the link target was verified with a same-origin browser request instead; it returned HTTP 200, CSV content type, attachment filename, expected columns, and filtered rows. Dashboard CSV metrics matched dashboard JSON, including flattened conversion. Formula-neutralization test passed. Quotation/activity/agent-performance/event-level exports remain unavailable and are disclosed.
- **Status:** Pass — for supported CSV exports; see FR-010 partial status.

### UAT-021 — Validate and save business settings

- **Requirement references:** FR-011; US-008; AC-023, AC-024.
- **Business scenario:** Operator rejects an invalid threshold relationship, then saves a valid display setting.
- **Preconditions:** Isolated database with default thresholds.
- **Test data:** Manager 11%, owner 10% (invalid); then restore manager 5% and change display code to USD.
- **Steps:** Submit the invalid relationship; correct it; review and confirm the valid change; inspect currency preview and audit record.
- **Expected result:** Invalid values are blocked with field feedback; valid changes require confirmation, are audited, affect future decisions only, and do not convert amounts.
- **Actual observed result:** Browser rejected manager 11% > owner 10% before opening confirmation. The valid USD display change saved; preview formatting changed while values remained unchanged. Existing settings validation/prospective-effect tests passed.
- **Status:** Pass.

### UAT-022 — Review read-only audit history

- **Requirement references:** FR-012; US-008; AC-026.
- **Business scenario:** Operator finds a settings event and reads its before/after details.
- **Preconditions:** A setting update has been recorded.
- **Test data:** Search “currency”; filter entity and action; load limit 100.
- **Steps:** Search/filter the event, open details, and inspect available actions.
- **Expected result:** Timestamp, actor, entity, action, reason, and before/after values are readable; no edit/delete action exists; result limit is disclosed.
- **Actual observed result:** The viewer initially loaded 200 newest events, filtered to one Business Setting/Updated event, then accepted limit 100. Detail showed before `"INR"` and after `"USD"`; no edit/delete controls were present. The screen states that actor identity is unverified and storage is not tamper-proof.
- **Status:** Pass.

### UAT-023 — Compare dashboard KPIs with CSV

- **Requirement references:** FR-009, FR-010; US-007, US-008; AC-020, AC-021, AC-022, AC-025.
- **Business scenario:** Finance checks that dashboard measures and CSV output use the same definitions.
- **Preconditions:** Seeded data; same reporting period selected for JSON and CSV.
- **Test data:** 2026-12-16; 60 eligible leads, 10 converted leads, 10 active bookings, and 10 distinct confirmed customers in the observed seed. A separate backend regression creates two active bookings for one customer.
- **Steps:** Compare every dashboard metric with its CSV cell and compare lead-conversion numerator/denominator/rate.
- **Expected result:** Values match; conversion is 10 ÷ 60 = 16.67%; booking and customer counts remain distinct.
- **Actual observed result:** All 18 KPI comparisons matched. CSV conversion was `16.67%`, numerator `10`, denominator `60`, rate `16.67`; dashboard JSON and preview showed the same values. The backend distinct-count test returned 2 active bookings and 1 distinct customer for the same customer.
- **Status:** Pass.

### UAT-024 — Check mobile usability

- **Requirement references:** NFR-004, NFR-005.
- **Business scenario:** An operator uses the responsive UI on desktop and narrow mobile widths.
- **Preconditions:** Local browser connected to the loopback server. This navigation/viewport sweep was read-only on the persistent database; destructive flows used the isolated database.
- **Test data:** 13 primary screens at 1280px, 390px, and 320px.
- **Steps:** Navigate all screens, measure document overflow, open/close mobile navigation, and observe browser errors.
- **Expected result:** No page-level horizontal overflow; navigation is usable; no JavaScript page errors.
- **Actual observed result:** All 39 screen/viewport combinations had zero page-level horizontal overflow and zero JavaScript page errors. At 320px, the menu opened and closed around route navigation. A separate 13-screen desktop sweep recorded no console or page errors.
- **Status:** Pass.

## Not covered by these acceptance cases

The existing API cannot provide quotation-history, activity-row, agent-performance CSV, or individual commission/recovery event exports. Booking detail omits individual advance receipts; commission detail omits event rows and payout/repayment caller-set dates/references. These are documented API gaps, not failed tests of an implemented endpoint. Customer refunds, authentication, multi-workstation operation, and production deployment are out of scope.
