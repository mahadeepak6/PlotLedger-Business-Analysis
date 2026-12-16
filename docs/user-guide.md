# PlotLedger — User Guide

PlotLedger is a local demonstration application for fictional property sales. Use synthetic data only. It has no sign-in, secure role enforcement, or production-ready audit storage.

## Start the application

1. Open PowerShell.
2. Change to `D:\BA_Projects\PlotLedger`.
3. Run:

   ```powershell
   .\start.bat
   ```

4. Open `http://127.0.0.1:8000` in a browser. Keep the console window open while using the app. Press Ctrl+C in that window to stop it.

The `start.bat` script initializes the local SQLite database and synthetic seed before starting the server. Do not use real customer or financial information.

## Screen guide

### Dashboard

Review lead, customer, booking, visit, inventory, advance, commission, and recovery measures. Optional dates filter time-based values. Inventory is a current snapshot; recovery is current as of report time. Lead conversion displays numerator and denominator; cancelled bookings are excluded from active conversion.

### Projects

Search the available projects, open a project, and review its plot counts. The current API supports project creation and read-only project detail; project editing is unavailable.

### Inventory

Search/filter plots by supported attributes, create a plot, or edit supported plot fields. The base price is calculated from area in square feet × price per square foot. A plot is booked only after booking confirmation, not when a draft is created.

### Customers

Search customer records, register a customer, and review linked leads. If normalized phone or email matches an existing record, review and reuse that customer rather than creating a duplicate.

### Leads

Create a lead from an existing customer or a new customer, assign an owner and optional agent, search/filter by current status/agent, and open the lead for details. Lead attribution uses the currently assigned agent.

### Activities

From a lead, record follow-ups and site visits with a date/time, responsible owner, and status/outcome. Update supported statuses and review the chronological activity history. The cross-lead Activities view aggregates data from existing per-lead endpoints.

### Agents

Register an agent, optionally set an individual commission rate, and review lead/booking performance. If an individual rate is absent, the configured default applies to future confirmations. Lead totals use current assignment; booking and commission results use booking attribution.

### Quotations

Create a version from a lead, customer, and available plot. Review the server-calculated base price and net booking value; taxes/statutory fees are separate. The approval workspace routes the discount using current settings. Approval applies to that exact version; create a revision for changed terms and obtain a fresh decision.

### Bookings

Create a draft from an accepted quotation; it does not reserve the plot. Record received advances. Review the minimum advance, accepted quote version, approval, customer, plot, and agent before confirming. The backend validates all conditions atomically. Cancellation requires a reason; it does not refund an advance.

Booking detail shows aggregate advances, not individual receipt history. Individual receipt rows are available in the supported CSV export.

### Commissions

Review immutable confirmation snapshots. Approve/reject eligible pending cases, record partial or full payout entries, and inspect aggregate balances. For cancelled bookings, distinguish unpaid reversal from paid recovery. Record recovery repayment or offset against a future approved commission for the same agent. These actions record ledger events; no money is transferred.

Individual commission/recovery event rows and caller-set payout/repayment dates or references are not exposed by the current API.

### Reports

Apply optional dates and download inventory, leads, bookings, advances, commissions, or dashboard CSV. Each card explains its fields and date meaning. The dashboard KPI preview and agent-performance view use existing JSON endpoints.

Inventory is current state. Lead reports use lead creation dates; booking/advance/commission reports use their documented record dates. Gross advances are not net cash retained. The API does not expose CSVs for quotation history, activity rows, agent performance, or individual commission/recovery events.

### Business settings

Edit default commission, discount routing thresholds, maximum discount, minimum advance percentage, or the currency display code. Review the confirmation dialog before saving. Rates must be within 0–100%; discount thresholds must be ordered and the maximum below 100%. Settings apply prospectively; changing display currency does not convert values.

### Audit history

Search and filter the newest records returned by the API, select a row to read before/after details, and use Refresh to load the latest result. The API returns at most 1,000 records. Older events may not be present when the limit is reached. The screen has no edit/delete actions; it is not tamper-proof and actor labels do not establish identity.

## Common interaction tips

- Required fields are marked in forms. Read field-level and business-rule messages before retrying.
- Requests in progress disable their submit button. If a request fails, the form remains open so you can correct or retry the entered data.
- Confirmation dialogs summarize material financial actions. Review them before continuing.
- On a narrow screen, use the menu button to open navigation. Wide tables scroll inside their table container.

See [process diagrams](process-diagrams.md), [business rules](processes-and-rules.md), [API reference](api.md), and [UAT](UAT.md) for additional detail.
