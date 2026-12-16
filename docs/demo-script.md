# PlotLedger — Five-Minute Interview Demo

Use the seeded fictional data for a read-only walkthrough. To perform writes, first make an isolated copy of the project and run that copy's `start.bat`; do not test destructive actions on a database you need to preserve.

Suggested isolated copy from PowerShell (choose a destination that does not already exist):

```powershell
Copy-Item -Recurse 'D:\BA_Projects\PlotLedger' 'D:\BA_Projects\PlotLedger-Demo'
Set-Location 'D:\BA_Projects\PlotLedger-Demo'
.\start.bat
```

## Run of show

| Time | Screen/action | What to say |
|---|---|---|
| 0:00–0:25 | Introduce PlotLedger | “This is an independently designed Business Analyst portfolio MVP for a hypothetical small land-sales operation. It brings spreadsheet-fragmented sales and finance steps into one local workflow. All records and policies are synthetic.” |
| 0:25–0:55 | Dashboard | “The measures distinguish bookings from distinct customers, use eligible leads as the conversion denominator, and explain cohort dates versus current snapshots. Gross advances are not called net cash retained.” |
| 0:55–1:20 | Inventory | Open a plot and show area × unit-price base pricing. “A booking draft does not reserve this plot; availability changes only after backend confirmation.” |
| 1:20–1:45 | Customer and lead | Search a customer, show linked lead/activity. In the isolated copy, try a matching phone/email submission to show duplicate detection. “A match is returned for review rather than silently creating another record.” |
| 1:45–2:10 | Quotations | Open a quote and version/approval details. “Discounts are evaluated against editable settings; each decision applies to one immutable quote version.” |
| 2:10–2:40 | Bookings | Open a booking detail or create an isolated draft. Show the minimum advance and confirmation review. “The server checks approval, advance, mandatory data, and plot uniqueness in one transaction.” |
| 2:40–3:25 | Agents and commissions | Open an attributed agent's performance and a commission snapshot. Explain default versus agent rate, approved payable, payout ledger entry, and immutability. “This is not a payment gateway or evidence of money transfer.” |
| 3:25–3:55 | Cancellation/recovery | Use a cancelled synthetic booking, or cancel only in the isolated copy. Show unpaid reversal versus recovery due. “Cancellation does not refund the customer advance.” |
| 3:55–4:25 | Reports | Apply dates and download a supported CSV. Show that inventory is current-state, while leads/receipts use their own dates. Point out the unavailable report types instead of implying they exist. |
| 4:25–4:50 | Settings and audit | Show prospective policy settings, then read-only before/after audit details. “Actor labels are attribution, not authentication; the audit store is not tamper-proof.” |
| 4:50–5:00 | Close | “The traceability matrix and developer-executed UAT connect requirements to test evidence. The remaining items are documented API gaps and production/security boundaries.” |

## Before the interview

- Run the unit tests and open the app before the meeting.
- Use only the synthetic dataset. Do not show personal or financial production data.
- Keep any interactive mutation inside the isolated copy.
- Avoid claiming real-client requirements, measured business impact, stakeholder sign-off, secure authorization, or production readiness.
