"use strict";

const API = Object.freeze({
  dashboard: "/api/dashboard",
  agentPerformance: "/api/agents/performance",
  projects: "/api/projects",
  plots: "/api/plots",
  customers: "/api/customers",
  agents: "/api/agents",
  leads: "/api/leads",
  quotes: "/api/quotes",
  bookings: "/api/bookings",
  settings: "/api/settings",
  audit: "/api/audit",
  commissions: "/api/commissions"
});

const LEAD_STAGES = ["NEW", "CONTACTED", "QUALIFIED", "VISIT_SCHEDULED", "QUOTED", "BOOKED", "LOST"];
const FOLLOW_UP_STATUSES = ["OPEN", "DONE", "CANCELLED"];
const VISIT_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"];
const NAV_FOR_VIEW = {
  dashboard: "dashboard",
  projects: "projects",
  "project-detail": "projects",
  "project-form": "projects",
  inventory: "inventory",
  "plot-form": "inventory",
  customers: "customers",
  "customer-detail": "customers",
  "customer-form": "customers",
  leads: "leads",
  "lead-detail": "leads",
  "lead-form": "leads",
  activities: "activities",
  "activity-edit": "activities",
  agents: "agents",
  "agent-create": "agents",
  "agent-detail": "agents",
  quotations: "quotations",
  "quote-form": "quotations",
  "quote-detail": "quotations",
  bookings: "bookings",
  "booking-form": "bookings",
  "booking-detail": "bookings",
  commissions: "commissions",
  "commission-detail": "commissions",
  reports: "reports",
  settings: "settings",
  audit: "audit",
  "audit-detail": "audit"
};
const VIEW_LABELS = {
  dashboard: "Dashboard",
  projects: "Projects",
  "project-detail": "Project details",
  "project-form": "New project",
  inventory: "Inventory",
  "plot-form": "Plot details",
  customers: "Customers",
  "customer-detail": "Customer details",
  "customer-form": "Register customer",
  leads: "Leads",
  "lead-detail": "Lead details",
  "lead-form": "New lead",
  activities: "Activities",
  "activity-edit": "Edit activity",
  agents: "Agents",
  "agent-create": "Register agent",
  "agent-detail": "Agent details",
  quotations: "Quotations",
  "quote-form": "New quotation",
  "quote-detail": "Quotation details",
  bookings: "Bookings",
  "booking-form": "Booking request",
  "booking-detail": "Booking details",
  commissions: "Commissions",
  "commission-detail": "Commission details",
  reports: "Reports",
  settings: "Business settings",
  audit: "Audit history",
  "audit-detail": "Audit event details"
};
const KPI_LABELS = Object.freeze({
  total_leads: "Total leads",
  unique_customers: "Unique customers",
  completed_site_visits: "Completed site visits",
  active_confirmed_bookings: "Active confirmed bookings",
  distinct_confirmed_customers: "Distinct confirmed customers",
  available_plots: "Available plots",
  booked_plots: "Booked plots",
  lead_conversion: "Lead conversion",
  total_confirmed_booking_value: "Confirmed booking value",
  total_advances_received: "Advances received",
  pending_commission_approval: "Pending commission approval",
  approved_commission_payable: "Approved commission payable",
  commission_paid: "Commission paid",
  outstanding_commission: "Outstanding commission",
  commission_recovery_due: "Commission recovery due"
});
let currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
});
const numberFormatter = new Intl.NumberFormat("en-IN");
const root = document.documentElement;
const main = document.querySelector("#main-content");
const appState = {
  view: "dashboard",
  params: {},
  projects: [],
  plots: [],
  customers: [],
  leads: [],
  agents: [],
  activities: [],
  quotations: [],
  bookings: [],
  settings: {},
  commissions: [],
  agentPerformance: [],
  currentAgent: null,
  currentCommission: null,
  commissionFilters: {},
  currentQuote: null,
  currentBooking: null,
  currentBookingQuote: null,
  inventoryFilters: {},
  activityFilter: "ALL",
  sorts: {},
  dashboardPeriod: { from: "", to: "" },
  reportPeriod: { from: "", to: "" },
  reportDashboard: null,
  reportPerformance: [],
  auditEvents: [],
  auditLimit: 200,
  auditFilters: { search: "", entity: "", action: "", from: "", to: "" },
  currentAuditEvent: null,
  pendingLeadCustomer: null
};
let toastTimer;

if (document.body.dataset.demoMode === "read-only") {
  document.querySelector("#read-only-notice").hidden = false;
  document.querySelector("#workspace-mode-label").textContent = "Public demo";
  document.querySelector("#demo-mode-label").textContent = "Read-only demo";
  document.querySelector("#deployment-mode-label").textContent = "Public read-only demo";
}

class ApiError extends Error {
  constructor(message, status, code, details = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiRequest(path, options = {}) {
  let response;
  try {
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    if (body !== undefined) headers["Content-Type"] = "application/json";
    response = await fetch(path, { method: options.method || "GET", headers, body });
  } catch (error) {
    throw new ApiError(
      "Could not reach the PlotLedger server. Check that it is running.",
      0,
      "NETWORK_ERROR"
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new ApiError("The server returned an unreadable response.", response.status, "INVALID_RESPONSE");
  }
  if (!response.ok) {
    const apiError = payload && payload.error;
    throw new ApiError(
      apiError && apiError.message ? apiError.message : `The request failed (${response.status}).`,
      response.status,
      apiError && apiError.code ? apiError.code : "HTTP_ERROR",
      apiError && apiError.details ? apiError.details : {}
    );
  }
  return payload;
}

function userFacingErrorMessage(error) {
  if (error instanceof ApiError && error.code === "INSUFFICIENT_ADVANCE") {
    const required = error.details.required ? formatCurrency(error.details.required) : "the configured minimum";
    const received = error.details.received ? formatCurrency(error.details.received) : "the recorded total";
    return `${error.message} Required: ${required}. Received: ${received}.`;
  }
  return error instanceof Error ? error.message : "The request failed.";
}

function esc(value) {
  return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatCurrency(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : "—";
}

function applySettings(settings) {
  appState.settings = settings || {};
  const currency = String(appState.settings.currency || "INR").toUpperCase();
  currencyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2
  });
}

function formatCount(value) {
  const count = Number(value);
  return Number.isFinite(count) ? numberFormatter.format(count) : "—";
}

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function dateTimeLocalValue(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function labelFor(value) {
  return String(value || "").toLowerCase().replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusBadge(status, active) {
  const normalized = String(status || "").toUpperCase();
  const display = active === false || normalized === "INACTIVE" ? "Inactive" : labelFor(normalized);
  const style = normalized.toLowerCase().replace(/[^a-z0-9-]/g, "-") || "unknown";
  return `<span class="status-badge status-${esc(style)}">${esc(display)}</span>`;
}

function pageHeader(title, subtitle, actions = "") {
  return `<section class="page-heading">
    <div><p class="eyebrow">PLOTLEDGER WORKSPACE</p><h1>${esc(title)}</h1><p class="page-subtitle">${esc(subtitle)}</p></div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ""}
  </section>`;
}

function tableShell(headers, bodyId, emptyText, colspan) {
  return `<div class="panel-card table-panel"><div class="table-wrap"><table>
    <thead><tr>${headers}</tr></thead>
    <tbody id="${esc(bodyId)}"><tr><td class="table-empty" colspan="${Number(colspan)}">${esc(emptyText)}</td></tr></tbody>
  </table></div></div>`;
}

function sortHeader(label, key, view) {
  const sort = appState.sorts[view] || { key: "", direction: 1 };
  const marker = sort.key === key ? (sort.direction === 1 ? " ↑" : " ↓") : "";
  return `<th scope="col"><button class="sort-button" type="button" data-sort-view="${esc(view)}" data-sort-key="${esc(key)}">${esc(label)}${marker}</button></th>`;
}

function sortedRows(rows, view) {
  const sort = appState.sorts[view] || { key: "", direction: 1 };
  if (!sort.key) return [...rows];
  return [...rows].sort((first, second) => {
    const left = first[sort.key];
    const right = second[sort.key];
    const numeric = ["plot_count", "available_count", "booked_count", "inactive_count", "area_sqft", "base_price", "price_per_sqft", "lead_count", "booking_count", "sales_value", "version", "quote_version", "discount_percent", "agreed_base_price", "net_booking_value", "advances_received"].includes(sort.key);
    let comparison;
    if (numeric) {
      comparison = (Number.parseFloat(left) || 0) - (Number.parseFloat(right) || 0);
    } else {
      comparison = String(left || "").localeCompare(String(right || ""), undefined, {
        numeric: true,
        sensitivity: "base"
      });
    }
    return comparison * sort.direction;
  });
}

function updateBreadcrumb() {
  const navLabel = VIEW_LABELS[NAV_FOR_VIEW[appState.view]] || "Dashboard";
  const currentLabel = VIEW_LABELS[appState.view] || "Dashboard";
  document.querySelector("#breadcrumbs").innerHTML =
    `<span>Workspace</span><span class="crumb-separator">/</span><span>${esc(navLabel)}</span>` +
    (navLabel === currentLabel ? "" : `<span class="crumb-separator">/</span><strong>${esc(currentLabel)}</strong>`);
  document.title = `${currentLabel} | PlotLedger`;
}

function updateNavigation() {
  const activeView = NAV_FOR_VIEW[appState.view] || "dashboard";
  document.querySelectorAll(".primary-nav [data-view]").forEach((button) => {
    const active = button.dataset.view === activeView;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function setMobileNavigation(open) {
  root.classList.toggle("sidebar-mobile-open", open);
  const button = document.querySelector("#menu-toggle");
  button.setAttribute("aria-expanded", String(open));
  button.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}

function loadingPage(message = "Loading records from the local database…") {
  return `<div class="loading-panel" role="status" aria-live="polite"><span class="spinner" aria-hidden="true"></span><span>${esc(message)}</span></div>`;
}

function renderLoadError(error) {
  main.innerHTML = `<section class="load-error panel-card" role="alert">
    <h2>Unable to load this page</h2><p>${esc(error.message || "The local request failed.")}</p>
    <button class="button button-primary" type="button" data-action="retry">Try again</button>
  </section>`;
}

async function navigate(view, params = {}) {
  appState.view = view;
  appState.params = params;
  updateBreadcrumb();
  updateNavigation();
  setMobileNavigation(false);
  main.setAttribute("aria-busy", "true");
  main.focus({ preventScroll: true });
  if (view === "dashboard") {
    main.innerHTML = dashboardMarkup();
    loadDashboard();
    main.setAttribute("aria-busy", "false");
    return;
  }
  main.innerHTML = loadingPage();
  try {
    switch (view) {
      case "projects": await loadProjectsPage(); break;
      case "project-detail": await loadProjectDetail(params.projectId); break;
      case "project-form": renderProjectForm(); break;
      case "inventory": await loadInventoryPage(params.projectId); break;
      case "plot-form": await loadPlotForm(params.plotId, params.projectId); break;
      case "customers": await loadCustomersPage(); break;
      case "customer-detail": await loadCustomerDetail(params.customerId); break;
      case "customer-form": renderCustomerForm(); break;
      case "leads": await loadLeadsPage(); break;
      case "lead-detail": await loadLeadDetail(params.leadId); break;
      case "lead-form": await loadLeadForm(params.customerId); break;
      case "activities": await loadActivitiesPage(); break;
      case "activity-edit": await loadActivityEdit(params); break;
      case "agents": await loadAgentsPage(); break;
      case "agent-create": await loadAgentForm(); break;
      case "agent-detail": await loadAgentDetail(params.agentId); break;
      case "quotations": await loadQuotationsPage(); break;
      case "quote-form": await loadQuoteForm(params); break;
      case "quote-detail": await loadQuoteDetail(params); break;
      case "bookings": await loadBookingsPage(); break;
      case "booking-form": await loadBookingForm(params); break;
      case "booking-detail": await loadBookingDetail(params.bookingId); break;
      case "commissions": await loadCommissionsPage(); break;
      case "commission-detail": await loadCommissionDetail(params.commissionId); break;
      case "reports": await loadReportsPage(); break;
      case "settings": await loadSettingsPage(); break;
      case "audit": await loadAuditPage(); break;
      case "audit-detail": await loadAuditDetail(params.auditId); break;
      default: await navigate("dashboard");
    }
  } catch (error) {
    renderLoadError(error instanceof Error ? error : new Error("The local request failed."));
  } finally {
    main.setAttribute("aria-busy", "false");
  }
}

function notify(message, type = "success") {
  const region = document.querySelector("#toast-region");
  region.replaceChildren();
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " error" : ""}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.textContent = message;
  region.append(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.remove(), 4500);
}

function confirmDialog(message, title, actionLabel) {
  const dialog = document.querySelector("#confirm-dialog");
  document.querySelector("#confirm-title").textContent = title;
  document.querySelector("#confirm-message").textContent = message;
  document.querySelector("#confirm-accept").textContent = actionLabel;
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    dialog.showModal();
  });
}

function dashboardMarkup() {
  const from = esc(appState.dashboardPeriod.from);
  const to = esc(appState.dashboardPeriod.to);
  return `${pageHeader("Sales dashboard", "A current view of inventory, lead activity and commission position.",
    `<span class="local-indicator"><span class="indicator-dot"></span>Local demonstration</span>`)}
    <section class="filter-panel" aria-label="Dashboard date filters">
      <form id="dashboard-filter-form" class="filter-form">
        <div class="filter-title"><span class="filter-symbol" aria-hidden="true">▦</span><div><strong>Reporting period</strong><small>Filter time-based measures</small></div></div>
        <label class="date-field"><span>From</span><input id="dashboard-from" name="from" type="date" value="${from}"></label>
        <span class="date-arrow" aria-hidden="true">→</span>
        <label class="date-field"><span>To</span><input id="dashboard-to" name="to" type="date" value="${to}"></label>
        <div class="filter-actions"><button class="button button-primary" type="submit">Apply filters</button><button class="button button-quiet" type="button" data-action="dashboard-clear">Clear</button></div>
      </form>
      <p class="filter-note">Inventory is a current snapshot. Recovery due is current as of report time, independent of the selected period.</p>
    </section>
    <div class="loading-banner" id="dashboard-loading" role="status" aria-live="polite" hidden><span class="spinner" aria-hidden="true"></span><span>Loading database metrics…</span></div>
    <div class="error-banner" id="dashboard-error" role="alert" hidden><span id="dashboard-error-text"></span><button class="button button-small" type="button" data-action="dashboard-retry">Try again</button></div>
    <section class="section-block" aria-labelledby="sales-heading">
      <div class="section-heading"><div><h2 id="sales-heading">Sales overview</h2><p>Lead activity and confirmed business for the selected period.</p></div><span class="period-chip" id="period-label">All recorded data</span></div>
      <div class="metric-grid">
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Total leads</span><span class="metric-icon icon-blue">◎</span></div><strong class="metric-value" id="metric-leads">—</strong><span class="metric-caption">Eligible leads created in period</span></article>
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Unique customers</span><span class="metric-icon icon-teal">♙</span></div><strong class="metric-value" id="metric-customers">—</strong><span class="metric-caption">Customer records created in period</span></article>
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Active bookings</span><span class="metric-icon icon-purple">▣</span></div><strong class="metric-value" id="metric-bookings">—</strong><span class="metric-caption"><span id="metric-confirmed-customers">—</span> distinct confirmed customers</span></article>
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Completed site visits</span><span class="metric-icon icon-amber">◷</span></div><strong class="metric-value" id="metric-visits">—</strong><span class="metric-caption">Visits scheduled in period</span></article>
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Confirmed booking value</span><span class="metric-icon icon-teal">₹</span></div><strong class="metric-value" id="metric-sales-value">—</strong><span class="metric-caption">Active net value; excludes taxes and statutory fees</span></article>
        <article class="metric-card"><div class="metric-top"><span class="metric-label">Advances received</span><span class="metric-icon icon-green">↗</span></div><strong class="metric-value" id="metric-advances">—</strong><span class="metric-caption">Gross receipts recorded in the period</span></article>
        <article class="metric-card conversion-card"><div class="metric-top"><span class="metric-label">Lead conversion</span><span class="metric-icon icon-blue">%</span></div><strong class="metric-value" id="metric-conversion">—</strong><span class="metric-caption" id="conversion-count">Converted leads / eligible leads</span></article>
      </div>
    </section>
    <div class="dashboard-columns">
      <section class="panel-card" aria-labelledby="inventory-heading"><div class="panel-heading"><div><h2 id="inventory-heading">Inventory status</h2><p>Active plot availability right now</p></div><span class="panel-icon icon-blue">⌂</span></div>
        <div class="inventory-summary"><strong id="inventory-total">—</strong><span>active plots</span></div>
        <div class="inventory-bar" id="inventory-bar" role="img" aria-label="Plot availability breakdown"><span class="inventory-available" id="available-bar"></span><span class="inventory-booked" id="booked-bar"></span></div>
        <div class="inventory-legend"><div><span class="legend-dot available-dot"></span><span>Available</span><strong id="inventory-available">—</strong></div><div><span class="legend-dot booked-dot"></span><span>Booked</span><strong id="inventory-booked">—</strong></div></div>
        <p class="panel-footnote">Inactive plots are excluded; date filters do not change this snapshot.</p>
      </section>
      <section class="panel-card" aria-labelledby="funnel-heading"><div class="panel-heading"><div><h2 id="funnel-heading">Lead funnel</h2><p>Created leads that reached an active booking</p></div><span class="panel-icon icon-teal">↗</span></div>
        <div class="funnel-result"><strong id="funnel-rate">—</strong><span>conversion rate</span></div>
        <div class="funnel-track"><span id="funnel-bar"></span></div>
        <div class="funnel-count"><strong id="funnel-numerator">—</strong><span>converted of</span><strong id="funnel-denominator">—</strong><span>eligible leads</span></div>
        <p class="panel-footnote">Each lead counts once. Cancelled bookings are excluded from active conversions.</p>
      </section>
    </div>
    <section class="section-block commission-section"><div class="section-heading"><div><h2>Commission summary</h2><p>Balances from active commission records and payout events.</p></div><span class="as-of-chip">Recovery is current as of report time</span></div>
      <div class="commission-grid">
        <article class="commission-card"><span class="commission-label">Pending approval</span><strong id="commission-pending">—</strong><small>Active confirmed cases awaiting decision</small></article>
        <article class="commission-card"><span class="commission-label">Approved payable</span><strong id="commission-payable">—</strong><small>Approved balance after payouts and offsets</small></article>
        <article class="commission-card"><span class="commission-label">Commission paid</span><strong id="commission-paid">—</strong><small>Payout events recorded in period</small></article>
        <article class="commission-card"><span class="commission-label">Outstanding commission</span><strong id="commission-outstanding">—</strong><small>Active accrual; includes pending approval</small></article>
        <article class="commission-card recovery-card"><span class="commission-label">Recovery due</span><strong id="commission-recovery">—</strong><small>Unsettled paid commission recovery</small></article>
      </div>
    </section>
    <section class="panel-card agents-panel"><div class="panel-heading agents-heading"><div><h2>Agent performance</h2><p>Lead and booking activity in the selected period.</p></div><span class="table-note">Lead figures use current lead assignment.</span></div>
      <div class="table-wrap"><table><caption class="visually-hidden">Agent performance metrics</caption>
        <thead><tr><th>Agent</th><th>Leads</th><th>Customers</th><th>Bookings</th><th>Conversion</th><th>Sales value</th><th>Commission accrued</th></tr></thead>
        <tbody id="agents-table-body"><tr><td colspan="7" class="table-empty">Loading agent performance…</td></tr></tbody>
      </table></div>
    </section>
    <details class="definitions-panel" id="definitions-panel"><summary><span><strong>KPI definitions</strong><small>How dashboard figures are counted</small></span><span class="summary-chevron" aria-hidden="true">⌄</span></summary><div class="definition-list" id="definition-list"><p>Definitions load with the dashboard.</p></div></details>
    <footer class="page-footer"><span>PlotLedger local demonstration</span><span>Use synthetic data only · No secure sign-in or role enforcement</span></footer>`;
}

function setDashboardLoading(loading) {
  const banner = document.querySelector("#dashboard-loading");
  if (banner) banner.hidden = !loading;
  main.setAttribute("aria-busy", String(loading));
}

function conversionDisplay(conversion) {
  return conversion && conversion.display ? conversion.display : "N/A (no eligible records)";
}

function setDashboardConversion(metrics) {
  const conversion = metrics.lead_conversion || {};
  const numerator = Number(conversion.numerator) || 0;
  const denominator = Number(conversion.denominator) || 0;
  const display = conversionDisplay(conversion);
  document.querySelector("#metric-conversion").textContent = display;
  document.querySelector("#conversion-count").textContent =
    `${formatCount(numerator)} converted leads / ${formatCount(denominator)} eligible leads`;
  document.querySelector("#funnel-rate").textContent = display;
  document.querySelector("#funnel-numerator").textContent = formatCount(numerator);
  document.querySelector("#funnel-denominator").textContent = formatCount(denominator);
  document.querySelector("#funnel-bar").style.width =
    `${denominator ? Math.min(100, (numerator / denominator) * 100) : 0}%`;
}

function renderDashboardDefinitions(definitions) {
  const container = document.querySelector("#definition-list");
  container.replaceChildren();
  for (const [key, description] of Object.entries(definitions || {})) {
    const item = document.createElement("div");
    item.className = "definition-item";
    const heading = document.createElement("strong");
    heading.textContent = KPI_LABELS[key] || labelFor(key);
    const text = document.createElement("p");
    text.textContent = String(description);
    item.append(heading, text);
    container.append(item);
  }
  if (!container.childElementCount) {
    const empty = document.createElement("p");
    empty.textContent = "The API did not return KPI definitions.";
    container.append(empty);
  }
}

function renderDashboardAgents(agents) {
  const body = document.querySelector("#agents-table-body");
  body.replaceChildren();
  if (!Array.isArray(agents) || agents.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="table-empty">No agent performance records for this period.</td></tr>';
    return;
  }
  agents.forEach((agent) => {
    const row = document.createElement("tr");
    [
      agent.agent_name || "Unassigned",
      formatCount(agent.lead_count),
      formatCount(agent.confirmed_customers),
      formatCount(agent.confirmed_bookings),
      conversionDisplay(agent.conversion),
      formatCurrency(agent.sales_value),
      formatCurrency(agent.commission_accrued)
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    body.append(row);
  });
}

function renderDashboardData(dashboard, performance) {
  const metrics = dashboard.metrics || {};
  const values = {
    "metric-leads": formatCount(metrics.total_leads),
    "metric-customers": formatCount(metrics.unique_customers),
    "metric-bookings": formatCount(metrics.active_confirmed_bookings),
    "metric-confirmed-customers": formatCount(metrics.distinct_confirmed_customers),
    "metric-visits": formatCount(metrics.completed_site_visits),
    "metric-sales-value": formatCurrency(metrics.total_confirmed_booking_value),
    "metric-advances": formatCurrency(metrics.total_advances_received),
    "commission-pending": formatCurrency(metrics.pending_commission_approval),
    "commission-payable": formatCurrency(metrics.approved_commission_payable),
    "commission-paid": formatCurrency(metrics.commission_paid),
    "commission-outstanding": formatCurrency(metrics.outstanding_commission),
    "commission-recovery": formatCurrency(metrics.commission_recovery_due)
  };
  Object.entries(values).forEach(([id, value]) => {
    document.getElementById(id).textContent = value;
  });
  const available = Number(metrics.available_plots) || 0;
  const booked = Number(metrics.booked_plots) || 0;
  const total = available + booked;
  document.querySelector("#inventory-total").textContent = formatCount(total);
  document.querySelector("#inventory-available").textContent = formatCount(available);
  document.querySelector("#inventory-booked").textContent = formatCount(booked);
  document.querySelector("#available-bar").style.width = `${total ? available / total * 100 : 0}%`;
  document.querySelector("#booked-bar").style.width = `${total ? booked / total * 100 : 0}%`;
  document.querySelector("#inventory-bar").setAttribute(
    "aria-label",
    `${formatCount(available)} available and ${formatCount(booked)} booked plots; ${formatCount(total)} active plots`
  );
  setDashboardConversion(metrics);
  const period = dashboard.period || {};
  document.querySelector("#period-label").textContent =
    period.from && period.to ? `${period.from} to ${period.to}` :
      period.from ? `From ${period.from}` :
        period.to ? `Through ${period.to}` : "All recorded data";
  renderDashboardDefinitions(dashboard.definitions);
  renderDashboardAgents(performance.agents);
  const banner = document.querySelector("#dashboard-error");
  banner.hidden = true;
}

function dashboardQuery(period) {
  const query = new URLSearchParams();
  if (period.from) query.set("from", period.from);
  if (period.to) query.set("to", period.to);
  return query.toString() ? `?${query.toString()}` : "";
}

async function loadDashboard() {
  setDashboardLoading(true);
  const errorBanner = document.querySelector("#dashboard-error");
  if (errorBanner) errorBanner.hidden = true;
  try {
    const suffix = dashboardQuery(appState.dashboardPeriod);
    const [dashboard, performance, settingsResult] = await Promise.all([
      apiRequest(`${API.dashboard}${suffix}`),
      apiRequest(`${API.agentPerformance}${suffix}`),
      apiRequest(API.settings)
    ]);
    applySettings(settingsResult.settings);
    renderDashboardData(dashboard, performance);
  } catch (error) {
    const banner = document.querySelector("#dashboard-error");
    document.querySelector("#dashboard-error-text").textContent =
      error instanceof Error ? error.message : "The dashboard could not be loaded.";
    banner.hidden = false;
    notify(error instanceof Error ? error.message : "The dashboard could not be loaded.", "error");
  } finally {
    setDashboardLoading(false);
  }
}

const CSV_REPORTS = Object.freeze([
  {
    name: "inventory",
    title: "Plot inventory",
    purpose: "Current plot details, list pricing, and availability.",
    fields: "Project, plot number, location, facing, dimensions, area, unit price, base price, active state, availability.",
    period: "Current snapshot. Date filters do not change inventory rows."
  },
  {
    name: "leads",
    title: "Customers and leads",
    purpose: "Lead cohort with linked customer name and current assignment.",
    fields: "Lead/customer IDs and name, source, owner, current agent, stage, created date.",
    period: "Filtered by lead creation date. Follow-up and site-visit event histories are not included."
  },
  {
    name: "bookings",
    title: "Bookings",
    purpose: "Booking status, customer/plot attribution, net value, and cancellation reason.",
    fields: "Booking/customer/plot IDs, lead/agent, owner, status, net booking value, advances received, confirmation/cancellation details.",
    period: "Confirmed date, or booking creation date when not yet confirmed."
  },
  {
    name: "advances",
    title: "Advance receipts",
    purpose: "Individual receipt rows for reconciliation.",
    fields: "Receipt/booking/customer IDs, amount, received date, method, reference, status.",
    period: "Filtered by receipt date. This is a CSV export; no receipt-history JSON endpoint exists."
  },
  {
    name: "commissions",
    title: "Commission and recovery balances",
    purpose: "Immutable commission snapshots and current aggregate settlement balances.",
    fields: "Commission/booking/agent, net value and rate snapshots, original amount, approval, paid, reversal, offset, payable, recovery due/settled/outstanding.",
    period: "Filtered by commission creation/confirmation date. Detailed event rows are not included."
  },
  {
    name: "dashboard",
    title: "Dashboard KPIs",
    purpose: "One-row KPI export using the dashboard's documented formulas.",
    fields: "All dashboard metrics plus report-generated time and selected period.",
    period: "Time-based measures use their documented cohort/event dates; inventory and recovery are current/as-of balances."
  }
]);

function reportDownloadHref(name) {
  const query = dashboardQuery(appState.reportPeriod);
  return `/api/reports/${encodeURIComponent(name)}.csv${query}`;
}

function reportCardsMarkup() {
  return CSV_REPORTS.map((report) => `<article class="panel-card report-card">
    <div class="report-card-heading"><div><h3>${esc(report.title)}</h3><p>${esc(report.purpose)}</p></div><span class="report-filetype">CSV</span></div>
    <p class="report-fields"><strong>Includes:</strong> ${esc(report.fields)}</p>
    <p class="report-period"><strong>Date behavior:</strong> ${esc(report.period)}</p>
    <a class="button button-primary" href="${esc(reportDownloadHref(report.name))}" download="${esc(report.name)}.csv">Download ${esc(report.name)} CSV</a>
  </article>`).join("");
}

function reportsMarkup() {
  const from = esc(appState.reportPeriod.from);
  const to = esc(appState.reportPeriod.to);
  const period = appState.reportDashboard && appState.reportDashboard.period || {};
  const periodLabel = period.from && period.to ? `${period.from} to ${period.to}` :
    period.from ? `From ${period.from}` : period.to ? `Through ${period.to}` : "All recorded data";
  return `${pageHeader("Reports", "Download supported CSV reports and review database-backed performance measures.",
    `<span class="local-indicator"><span class="indicator-dot"></span>Local data</span>`)}
    <section class="filter-panel reports-filter-panel" aria-label="Report period filters">
      <form id="reports-filter-form" class="filter-form">
        <div class="filter-title"><span class="filter-symbol" aria-hidden="true">▦</span><div><strong>Reporting period</strong><small>Used by time-based reports; inventory remains a current snapshot</small></div></div>
        <label class="date-field"><span>From</span><input id="reports-from" name="from" type="date" value="${from}"></label>
        <span class="date-arrow" aria-hidden="true">→</span>
        <label class="date-field"><span>To</span><input id="reports-to" name="to" type="date" value="${to}"></label>
        <button class="button button-primary" type="submit">Apply to preview and downloads</button>
      </form>
    </section>
    <section class="section-block" aria-labelledby="csv-report-heading">
      <div class="section-heading"><div><h2 id="csv-report-heading">Available CSV downloads</h2><p>Each export is generated by the existing local reporting API.</p></div></div>
      <div class="report-grid">${reportCardsMarkup()}</div>
    </section>
    <section class="panel-card report-gap-panel" aria-labelledby="report-gaps-heading">
      <h2 id="report-gaps-heading">Not available through the current reporting API</h2>
      <p>Quotation version and approval history, follow-up/site-visit activity rows, agent-performance CSV, and detailed commission/recovery event history have no matching CSV export. The API does provide agent performance as a date-filtered JSON view below. These missing exports are not simulated.</p>
    </section>
    <section class="section-block" aria-labelledby="report-kpi-heading">
      <div class="section-heading"><div><h2 id="report-kpi-heading">KPI preview</h2><p>Values and definitions come from the dashboard API. Selected period: <strong>${esc(periodLabel)}</strong>.</p></div><span class="as-of-chip" id="report-as-of"></span></div>
      <div class="panel-card table-panel"><div class="table-wrap"><table>
        <caption class="visually-hidden">Dashboard KPI report preview</caption>
        <thead><tr><th scope="col">Measure</th><th scope="col">Value</th><th scope="col">Definition</th></tr></thead>
        <tbody id="report-kpi-body"><tr><td class="table-empty" colspan="3">Loading KPI preview…</td></tr></tbody>
      </table></div></div>
    </section>
    <section class="section-block" aria-labelledby="report-agent-heading">
      <div class="section-heading"><div><h2 id="report-agent-heading">Agent performance</h2><p>Current lead assignment and booking attribution, as returned by the performance API.</p></div></div>
      <p class="commercial-note">Lead figures use each lead's currently assigned agent. Booking and commission figures use the agent attributed to the booking. Historical lead reassignment analytics are not available.</p>
      <div class="panel-card table-panel"><div class="table-wrap"><table>
        <caption class="visually-hidden">Agent performance report preview</caption>
        <thead><tr><th scope="col">Agent</th><th scope="col">Leads</th><th scope="col">Confirmed customers</th><th scope="col">Bookings</th><th scope="col">Conversion</th><th scope="col">Net booking value</th><th scope="col">Commission accrued</th></tr></thead>
        <tbody id="report-agent-body"><tr><td class="table-empty" colspan="7">Loading agent performance…</td></tr></tbody>
      </table></div></div>
    </section>`;
}

function reportMetricValue(key, value) {
  if (key === "lead_conversion") return value && value.display ? value.display : "N/A (no eligible records)";
  const currencyKeys = new Set([
    "total_confirmed_booking_value", "total_advances_received",
    "pending_commission_approval", "approved_commission_payable",
    "commission_paid", "outstanding_commission", "commission_recovery_due"
  ]);
  if (currencyKeys.has(key)) return formatCurrency(value);
  return Number.isFinite(Number(value)) ? formatCount(value) : String(value ?? "—");
}

function renderReportPreview(dashboard, performance) {
  const metrics = dashboard.metrics || {};
  const definitions = dashboard.definitions || {};
  const kpiBody = document.querySelector("#report-kpi-body");
  kpiBody.replaceChildren();
  Object.entries(metrics).forEach(([key, value]) => {
    const row = document.createElement("tr");
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = KPI_LABELS[key] || labelFor(key);
    const result = document.createElement("td");
    result.textContent = reportMetricValue(key, value);
    const definition = document.createElement("td");
    definition.textContent = String(definitions[key] || "The API did not return a definition for this measure.");
    row.append(label, result, definition);
    kpiBody.append(row);
  });
  if (!kpiBody.childElementCount) {
    kpiBody.innerHTML = '<tr><td class="table-empty" colspan="3">No KPI values were returned.</td></tr>';
  }
  document.querySelector("#report-as-of").textContent =
    `As of ${formatDateTime(dashboard.as_of)}`;

  const agentBody = document.querySelector("#report-agent-body");
  agentBody.replaceChildren();
  const agents = performance.agents || [];
  if (!agents.length) {
    agentBody.innerHTML = '<tr><td class="table-empty" colspan="7">No agent performance records for this period.</td></tr>';
    return;
  }
  agents.forEach((agent) => {
    const row = document.createElement("tr");
    [
      agent.agent_name || "Unassigned",
      formatCount(agent.lead_count),
      formatCount(agent.confirmed_customers),
      formatCount(agent.confirmed_bookings),
      agent.conversion && agent.conversion.display || "N/A (no eligible records)",
      formatCurrency(agent.sales_value),
      formatCurrency(agent.commission_accrued)
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    agentBody.append(row);
  });
}

async function loadReportsPage() {
  const suffix = dashboardQuery(appState.reportPeriod);
  const [dashboard, performance, settingsResult] = await Promise.all([
    apiRequest(`${API.dashboard}${suffix}`),
    apiRequest(`${API.agentPerformance}${suffix}`),
    apiRequest(API.settings)
  ]);
  applySettings(settingsResult.settings);
  appState.reportDashboard = dashboard;
  appState.reportPerformance = performance.agents || [];
  main.innerHTML = reportsMarkup();
  renderReportPreview(dashboard, performance);
}

function settingsMarkup(settings) {
  const fields = [
    ["commission_default_rate", "Default agent commission rate (%)", "Used for future confirmations when the attributed agent has no individual rate."],
    ["discount_manager_threshold", "Manager approval threshold (%)", "Discounts above this boundary enter the manager approval band."],
    ["discount_owner_threshold", "Owner approval threshold (%)", "Discounts above the manager boundary through this value require owner approval."],
    ["discount_maximum", "Maximum discount (%)", "Discounts above this limit are rejected."],
    ["minimum_advance_percent", "Minimum advance (%)", "Required received advance as a share of net booking value."],
    ["currency", "Display currency code", "Three-letter currency code. This changes formatting only; it does not convert stored amounts."]
  ];
  return `${pageHeader("Business settings", "Edit the hypothetical rules used by future transactions.",
    `<span class="local-indicator"><span class="indicator-dot"></span>Local workflow</span>`)}
    <p class="commercial-note warning">These values are prospective. Existing quotation, booking, and commission snapshots are not recalculated. Actor labels are local workflow attribution, not authentication.</p>
    <section class="panel-card form-panel settings-panel">
      <form data-form="business-settings">
        <div class="form-intro"><h2>Commercial rules</h2><p>Values are read from and saved through the existing settings API. The server validates the final policy.</p></div>
        <div class="settings-grid">${fields.map(([name, label, help]) => `<label class="field" for="setting-${esc(name)}">
          <span>${esc(label)} <b>Required</b></span>
          <input id="setting-${esc(name)}" name="${esc(name)}" ${name === "currency"
            ? `type="text" minlength="3" maxlength="3" pattern="[A-Za-z]{3}" autocomplete="off"`
            : `type="number" min="0" max="100" step="0.01"`} required value="${esc(settings[name] ?? "")}">
          <small>${esc(help)}</small>
        </label>`).join("")}</div>
        <p class="settings-preview">Current display example: <strong>${esc(formatCurrency("1000000.00"))}</strong></p>
        <div class="form-alert" data-form-alert role="alert" hidden></div>
        <div class="form-actions"><button class="button button-primary" type="submit">Save business settings</button></div>
      </form>
    </section>
    <section class="panel-card settings-boundaries">
      <h2>Validation and effect</h2>
      <ul><li>Rates and percentages must be between 0% and 100%.</li><li>Discounts must satisfy 0 ≤ manager threshold ≤ owner threshold ≤ maximum discount &lt; 100%.</li><li>Changing the currency code changes displayed formatting only. It does not convert monetary values.</li></ul>
    </section>`;
}

async function loadSettingsPage() {
  const result = await apiRequest(API.settings);
  applySettings(result.settings);
  main.innerHTML = settingsMarkup(appState.settings);
}

function auditMarkup() {
  const entities = [...new Set(appState.auditEvents.map((event) => event.entity_type).filter(Boolean))].sort();
  const actions = [...new Set(appState.auditEvents.map((event) => event.action).filter(Boolean))].sort();
  const filters = appState.auditFilters;
  return `${pageHeader("Audit history", "Review recent application events and their recorded before/after values.",
    `<button class="button button-quiet" type="button" data-action="audit-refresh">Refresh events</button>`)}
    <p class="commercial-note warning">Read-only event viewer. The API returns at most 1,000 newest events; older records may be omitted when the selected limit is reached. Actor labels do not establish identity, and this local audit store is not tamper-proof.</p>
    <section class="filter-panel audit-filter-panel" aria-label="Audit history filters">
      <label class="search-field"><span class="visually-hidden">Search audit events</span><span aria-hidden="true">⌕</span>
        <input id="audit-search" type="search" placeholder="Search actor, entity, action, reason…" value="${esc(filters.search)}" autocomplete="off"></label>
      <label class="filter-control"><span>Entity</span><select id="audit-entity"><option value="">All entities</option>${entities.map((entity) => `<option value="${esc(entity)}"${filters.entity === entity ? " selected" : ""}>${esc(auditLabel(entity))}</option>`).join("")}</select></label>
      <label class="filter-control"><span>Action</span><select id="audit-action"><option value="">All actions</option>${actions.map((action) => `<option value="${esc(action)}"${filters.action === action ? " selected" : ""}>${esc(labelFor(action))}</option>`).join("")}</select></label>
      <label class="date-field"><span>From</span><input id="audit-from" type="date" value="${esc(filters.from)}"></label>
      <label class="date-field"><span>To</span><input id="audit-to" type="date" value="${esc(filters.to)}"></label>
      <label class="filter-control"><span>Recent event limit</span><select id="audit-limit">${[100, 200, 500, 1000].map((limit) => `<option value="${limit}"${appState.auditLimit === limit ? " selected" : ""}>${limit}</option>`).join("")}</select></label>
    </section>
    <div class="module-toolbar"><span class="result-count" id="audit-result-count"></span><span class="table-note">Newest events first · filtering applies to the loaded result</span></div>
    <div class="panel-card table-panel"><div class="table-wrap"><table>
      <caption class="visually-hidden">Read-only application audit events</caption>
      <thead><tr><th scope="col">Time</th><th scope="col">Actor label</th><th scope="col">Entity</th><th scope="col">Action</th><th scope="col">Reason</th><th scope="col">Details</th></tr></thead>
      <tbody id="audit-table-body"></tbody>
    </table></div></div>`;
}

function auditLabel(value) {
  return labelFor(String(value || "").replace(/([a-z0-9])([A-Z])/g, "$1_$2"));
}

function filteredAuditEvents() {
  const filters = appState.auditFilters;
  if (filters.from && filters.to && filters.from > filters.to) return null;
  const search = filters.search.trim().toLocaleLowerCase();
  return appState.auditEvents.filter((event) => {
    const day = String(event.occurred_at || "").slice(0, 10);
    if (filters.entity && event.entity_type !== filters.entity) return false;
    if (filters.action && event.action !== filters.action) return false;
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (!search) return true;
    return [
      event.actor_label, event.entity_type, event.entity_id, event.action,
      event.reason, event.before_value, event.after_value
    ].some((value) => String(value || "").toLocaleLowerCase().includes(search));
  });
}

function renderAuditRows() {
  const body = document.querySelector("#audit-table-body");
  if (!body) return;
  body.replaceChildren();
  const events = filteredAuditEvents();
  const count = document.querySelector("#audit-result-count");
  if (events === null) {
    count.textContent = "End date must be on or after the start date.";
    body.innerHTML = '<tr><td class="table-empty" colspan="6">Correct the date range to view audit events.</td></tr>';
    return;
  }
  count.textContent = `${formatCount(events.length)} event${events.length === 1 ? "" : "s"} shown from up to ${formatCount(appState.auditLimit)} loaded`;
  if (!events.length) {
    body.innerHTML = '<tr><td class="table-empty" colspan="6">No audit events match these filters.</td></tr>';
    return;
  }
  events.forEach((event) => {
    const row = document.createElement("tr");
    row.innerHTML = `<td>${esc(formatDateTime(event.occurred_at))}</td>
      <td>${esc(event.actor_label || "—")}</td>
      <td><strong>${esc(auditLabel(event.entity_type))}</strong><small class="audit-entity-id">${esc(event.entity_id || "")}</small></td>
      <td>${statusBadge(event.action)}</td>
      <td class="audit-reason">${esc(event.reason || "—")}</td>
      <td><button class="button button-quiet button-small" type="button" data-action="audit-detail" data-id="${esc(event.id)}">View details</button></td>`;
    body.append(row);
  });
}

async function loadAuditPage() {
  const result = await apiRequest(`${API.audit}?limit=${encodeURIComponent(appState.auditLimit)}`);
  appState.auditEvents = result.events || [];
  main.innerHTML = auditMarkup();
  renderAuditRows();
}

function auditValueText(value) {
  if (value === null || value === undefined || value === "") return "No value recorded";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch (error) {
    return String(value);
  }
}

async function loadAuditDetail(auditId) {
  const event = appState.auditEvents.find((item) => item.id === auditId) ||
    (appState.currentAuditEvent && appState.currentAuditEvent.id === auditId ? appState.currentAuditEvent : null);
  if (!event) throw new Error("This audit event is no longer in the loaded recent-event result. Return to Audit history and refresh.");
  appState.currentAuditEvent = event;
  main.innerHTML = `${pageHeader("Audit event details", "Read-only details for one recorded application event.",
    `<button class="button button-quiet" type="button" data-action="back-audit">Back to audit history</button>`)}
    <section class="panel-card audit-detail-panel">
      <dl class="detail-grid">
        <div><dt>Event ID</dt><dd>${esc(event.id)}</dd></div>
        <div><dt>Timestamp</dt><dd>${esc(formatDateTime(event.occurred_at))}</dd></div>
        <div><dt>Actor label</dt><dd>${esc(event.actor_label || "—")}</dd></div>
        <div><dt>Entity type</dt><dd>${esc(auditLabel(event.entity_type))}</dd></div>
        <div><dt>Entity reference</dt><dd>${esc(event.entity_id || "—")}</dd></div>
        <div><dt>Action</dt><dd>${esc(labelFor(event.action))}</dd></div>
        <div class="detail-full"><dt>Reason</dt><dd>${esc(event.reason || "No reason recorded")}</dd></div>
      </dl>
      <div class="audit-values-grid">
        <section><h2>Before</h2><pre>${esc(auditValueText(event.before_value))}</pre></section>
        <section><h2>After</h2><pre>${esc(auditValueText(event.after_value))}</pre></section>
      </div>
      <p class="commercial-note warning">This display does not prove the actor's identity and is not tamper-proof.</p>
    </section>`;
}

function validateSettingsForm(form) {
  const manager = form.elements.namedItem("discount_manager_threshold");
  const owner = form.elements.namedItem("discount_owner_threshold");
  const maximum = form.elements.namedItem("discount_maximum");
  [manager, owner, maximum].forEach((input) => input.setCustomValidity(""));
  const managerValue = Number(manager.value);
  const ownerValue = Number(owner.value);
  const maximumValue = Number(maximum.value);
  if (managerValue > ownerValue) {
    owner.setCustomValidity("The owner threshold must be at least the manager threshold.");
  } else if (ownerValue > maximumValue) {
    maximum.setCustomValidity("The maximum discount must be at least the owner threshold.");
  } else if (maximumValue >= 100) {
    maximum.setCustomValidity("The maximum discount must be below 100%.");
  }
  if (form.reportValidity()) return true;
  setFormAlert(form, "Correct the highlighted business setting before saving.");
  return false;
}

async function submitBusinessSettings(form, data) {
  if (!validateSettingsForm(form)) return;
  const settings = {
    commission_default_rate: data.commission_default_rate,
    discount_manager_threshold: data.discount_manager_threshold,
    discount_owner_threshold: data.discount_owner_threshold,
    discount_maximum: data.discount_maximum,
    minimum_advance_percent: data.minimum_advance_percent,
    currency: data.currency.trim().toUpperCase()
  };
  const confirmed = await confirmDialog(
    "The new rules apply prospectively to future decisions. Existing quotations, bookings, and commission snapshots will not be recalculated. The currency changes display formatting only; no conversion occurs.",
    "Save business settings?",
    "Save settings"
  );
  if (!confirmed) return;
  const result = await apiRequest(API.settings, {
    method: "PUT",
    body: { settings, actor_label: "Local demo operator" }
  });
  applySettings(result.settings);
  notify("Business settings saved. Existing snapshots remain unchanged.");
  await navigate("settings");
}

function pageFilter(searchId, placeholder, resultId) {
  return `<div class="module-toolbar">
    <label class="search-field"><span class="visually-hidden">Search records</span><span aria-hidden="true">⌕</span>
      <input id="${esc(searchId)}" type="search" placeholder="${esc(placeholder)}" autocomplete="off"></label>
    <span class="result-count" id="${esc(resultId)}"></span>
  </div>`;
}

function projectCounts(projectId, plots) {
  const scoped = plots.filter((plot) => plot.project_id === projectId);
  return {
    plot_count: scoped.length,
    available_count: scoped.filter((plot) => plot.active && plot.availability === "AVAILABLE").length,
    booked_count: scoped.filter((plot) => plot.availability === "BOOKED").length,
    inactive_count: scoped.filter((plot) => !plot.active || plot.availability === "INACTIVE").length
  };
}

async function loadProjectsPage() {
  const [projectResult, plotResult] = await Promise.all([
    apiRequest(API.projects),
    apiRequest(API.plots)
  ]);
  appState.projects = projectResult.projects || [];
  appState.plots = plotResult.plots || [];
  main.innerHTML = `${pageHeader("Projects", "Manage development projects and review their plot availability.",
    '<button class="button button-primary" type="button" data-action="project-create">Create project</button>')}
    ${pageFilter("project-search", "Search projects by name or location", "project-result-count")}
    ${tableShell(
      `${sortHeader("Project", "name", "projects")}${sortHeader("Location", "location", "projects")}${sortHeader("Plots", "plot_count", "projects")}${sortHeader("Available", "available_count", "projects")}${sortHeader("Booked", "booked_count", "projects")}${sortHeader("Inactive", "inactive_count", "projects")}${sortHeader("Created", "created_at", "projects")}`,
      "projects-table-body",
      "No projects match your search.",
      7
    )}`;
  renderProjectRows();
}

function renderProjectRows() {
  const body = document.querySelector("#projects-table-body");
  if (!body) return;
  const term = (document.querySelector("#project-search")?.value || "").trim().toLowerCase();
  const rows = appState.projects.map((project) => ({ ...project, ...projectCounts(project.id, appState.plots) }))
    .filter((project) => `${project.name} ${project.location}`.toLowerCase().includes(term));
  const sorted = sortedRows(rows, "projects");
  body.innerHTML = sorted.length ? sorted.map((project) => `<tr>
      <td><button class="table-link" type="button" data-action="project-detail" data-id="${esc(project.id)}">${esc(project.name)}</button></td>
      <td>${esc(project.location)}</td><td>${formatCount(project.plot_count)}</td><td>${formatCount(project.available_count)}</td>
      <td>${formatCount(project.booked_count)}</td><td>${formatCount(project.inactive_count)}</td>
      <td>${esc(formatDateTime(project.created_at))}</td>
    </tr>`).join("") : '<tr><td class="table-empty" colspan="7">No projects match your search.</td></tr>';
  document.querySelector("#project-result-count").textContent = `${formatCount(rows.length)} projects`;
}

function renderProjectForm() {
  main.innerHTML = `${pageHeader("Create project", "Add a project to organize its plot inventory.",
    '<button class="button button-quiet" type="button" data-action="back-projects">Back to projects</button>')}
    <section class="panel-card form-panel"><form data-form="project-create" novalidate>
      <div class="form-intro"><h2>Project information</h2><p>Both project name and location are required.</p></div>
      <div class="form-grid">
        <label class="field"><span>Project name <b>Required</b></span><input name="name" required maxlength="200" autocomplete="organization"></label>
        <label class="field"><span>Location <b>Required</b></span><input name="location" required maxlength="200" autocomplete="address-level2"></label>
      </div>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">Save project</button><button class="button button-quiet" type="button" data-action="back-projects">Cancel</button></div>
    </form></section>`;
}

async function loadProjectDetail(projectId) {
  const [projectResult, plotResult] = await Promise.all([
    apiRequest(API.projects),
    apiRequest(`${API.plots}?project_id=${encodeURIComponent(projectId)}`)
  ]);
  const project = (projectResult.projects || []).find((item) => item.id === projectId);
  if (!project) throw new Error("Project was not found in the local project list.");
  appState.currentProject = project;
  const plots = plotResult.plots || [];
  const counts = projectCounts(project.id, plots);
  main.innerHTML = `${pageHeader(project.name, `Project details · ${project.location}`,
    `<button class="button button-primary" type="button" data-action="project-inventory" data-id="${esc(project.id)}">View inventory</button><button class="button button-quiet" type="button" data-action="back-projects">Back to projects</button>`)}
    <div class="summary-grid">
      <article class="summary-item"><span>Total plots</span><strong>${formatCount(counts.plot_count)}</strong></article>
      <article class="summary-item"><span>Available</span><strong>${formatCount(counts.available_count)}</strong></article>
      <article class="summary-item"><span>Booked</span><strong>${formatCount(counts.booked_count)}</strong></article>
      <article class="summary-item"><span>Inactive</span><strong>${formatCount(counts.inactive_count)}</strong></article>
    </div>
    <section class="panel-card table-panel"><div class="panel-heading panel-heading-padded"><div><h2>Project plots</h2><p>Plot records returned by the existing inventory API.</p></div>
      <button class="button button-small" type="button" data-action="project-inventory" data-id="${esc(project.id)}">Open plot inventory</button></div>
      <div class="table-wrap"><table><thead><tr><th>Plot</th><th>Location</th><th>Facing</th><th>Area</th><th>Base price</th><th>Availability</th></tr></thead>
      <tbody>${plots.length ? plots.map((plot) => `<tr><td>${esc(plot.plot_number)}</td><td>${esc(plot.location)}</td><td>${esc(plot.facing)}</td>
        <td>${esc(plot.area_sqft)} sq ft</td><td>${formatCurrency(plot.base_price)}</td><td>${statusBadge(plot.availability, plot.active)}</td></tr>`).join("")
        : '<tr><td class="table-empty" colspan="6">No plots are recorded for this project.</td></tr>'}</tbody></table></div></section>`;
}

async function loadInventoryPage(projectId) {
  const [projectResult, plotResult] = await Promise.all([
    apiRequest(API.projects),
    apiRequest(API.plots)
  ]);
  appState.projects = projectResult.projects || [];
  appState.plots = plotResult.plots || [];
  if (projectId !== undefined) appState.inventoryFilters.project = projectId || "";
  const filter = appState.inventoryFilters;
  const projects = appState.projects.map((project) => `<option value="${esc(project.id)}"${filter.project === project.id ? " selected" : ""}>${esc(project.name)}</option>`).join("");
  const properties = [...new Set(appState.plots.map((plot) => plot.property_type).filter(Boolean))].sort();
  const facings = [...new Set(appState.plots.map((plot) => plot.facing).filter(Boolean))].sort();
  main.innerHTML = `${pageHeader("Plot inventory", "Search, filter and maintain plot details using the local inventory API.",
    '<button class="button button-primary" type="button" data-action="plot-create">Add plot</button>')}
    <section class="filter-panel module-filters" aria-label="Inventory filters">
      <label class="filter-control"><span>Project</span><select id="inventory-project"><option value="">All projects</option>${projects}</select></label>
      <label class="filter-control"><span>Availability</span><select id="inventory-availability">${optionList(["AVAILABLE", "BOOKED", "INACTIVE"], filter.availability || "", "All availability")}</select></label>
      <label class="filter-control"><span>Property type</span><select id="inventory-property">${optionList(properties, filter.property || "", "All types")}</select></label>
      <label class="filter-control"><span>Facing</span><select id="inventory-facing">${optionList(facings, filter.facing || "", "All directions")}</select></label>
      <label class="search-field inventory-search"><span class="visually-hidden">Search inventory</span><span aria-hidden="true">⌕</span><input id="inventory-search" type="search" placeholder="Search plots…" autocomplete="off"></label>
      <span class="result-count" id="inventory-result-count"></span>
    </section>
    <div class="page-note">Base price preview is area × price per square foot; the server calculates and returns the saved amount. Inactive plots are distinct from booked plots.</div>
    ${tableShell(
      `${sortHeader("Project", "project_name", "inventory")}${sortHeader("Plot", "plot_number", "inventory")}${sortHeader("Location", "location", "inventory")}${sortHeader("Facing", "facing", "inventory")}${sortHeader("Property type", "property_type", "inventory")}${sortHeader("Dimensions", "length_ft", "inventory")}${sortHeader("Area", "area_sqft", "inventory")}${sortHeader("Price / sq ft", "price_per_sqft", "inventory")}${sortHeader("Base price", "base_price", "inventory")}<th>Availability</th><th>Active</th><th>Action</th>`,
      "inventory-table-body", "No plots match these filters.", 12
    )}`;
  renderInventoryRows();
}

function optionList(values, selected, allLabel) {
  return `<option value="">${esc(allLabel)}</option>${values.map((value) =>
    `<option value="${esc(value)}"${selected === value ? " selected" : ""}>${esc(labelFor(value))}</option>`
  ).join("")}`;
}

function renderInventoryRows() {
  const body = document.querySelector("#inventory-table-body");
  if (!body) return;
  const filters = {
    project: document.querySelector("#inventory-project").value,
    availability: document.querySelector("#inventory-availability").value,
    property: document.querySelector("#inventory-property").value,
    facing: document.querySelector("#inventory-facing").value
  };
  appState.inventoryFilters = filters;
  const term = document.querySelector("#inventory-search").value.trim().toLowerCase();
  const projectNames = new Map(appState.projects.map((project) => [project.id, project.name]));
  const rows = appState.plots.map((plot) => ({ ...plot, project_name: projectNames.get(plot.project_id) || "Unknown project" }))
    .filter((plot) => !filters.project || plot.project_id === filters.project)
    .filter((plot) => !filters.availability || plot.availability === filters.availability)
    .filter((plot) => !filters.property || plot.property_type === filters.property)
    .filter((plot) => !filters.facing || plot.facing === filters.facing)
    .filter((plot) => `${plot.project_name} ${plot.plot_number} ${plot.location} ${plot.facing} ${plot.property_type}`.toLowerCase().includes(term));
  const sorted = sortedRows(rows, "inventory");
  body.innerHTML = sorted.length ? sorted.map((plot) => `<tr>
      <td>${esc(plot.project_name)}</td><td>${esc(plot.plot_number)}</td><td>${esc(plot.location)}</td><td>${esc(plot.facing)}</td>
      <td>${esc(plot.property_type)}</td><td>${esc(plot.length_ft)} × ${esc(plot.width_ft)} ft</td><td>${esc(plot.area_sqft)} sq ft</td>
      <td>${formatCurrency(plot.price_per_sqft)}</td><td>${formatCurrency(plot.base_price)}</td>
      <td>${statusBadge(plot.availability, plot.active)}</td><td>${statusBadge(plot.active ? "ACTIVE" : "INACTIVE", plot.active)}</td>
      <td><button class="button button-small" type="button" data-action="plot-edit" data-id="${esc(plot.id)}">Edit</button></td>
    </tr>`).join("") : '<tr><td class="table-empty" colspan="12">No plots match these filters.</td></tr>';
  document.querySelector("#inventory-result-count").textContent = `${formatCount(rows.length)} plots`;
}

async function loadPlotForm(plotId, projectId) {
  const activeProjects = appState.projects.length ? appState.projects : (await apiRequest(API.projects)).projects;
  appState.projects = activeProjects || [];
  let plot = null;
  if (plotId) {
    const plots = appState.plots.length ? appState.plots : (await apiRequest(API.plots)).plots;
    appState.plots = plots || [];
    plot = appState.plots.find((item) => item.id === plotId);
    if (!plot) throw new Error("Plot was not found in the current inventory list.");
  }
  const title = plot ? `Edit plot ${plot.plot_number}` : "Add plot";
  const projectOptions = appState.projects.filter((project) => project.active).map((project) =>
    `<option value="${esc(project.id)}"${(plot ? plot.project_id : projectId) === project.id ? " selected" : ""}>${esc(project.name)}</option>`
  ).join("");
  const fields = plot || {};
  main.innerHTML = `${pageHeader(title, plot ? "Update supported plot fields and availability state." : "Create a plot under an active project.",
    '<button class="button button-quiet" type="button" data-action="back-inventory">Back to inventory</button>')}
    <section class="panel-card form-panel"><form data-form="plot-save" data-plot-id="${esc(plotId || "")}">
      <div class="form-intro"><h2>Plot information</h2><p>Required fields are validated by the form and again by the local service.</p></div>
      <div class="form-grid">
        <label class="field"><span>Project <b>Required</b></span><select name="project_id" required ${plot ? "disabled" : ""}><option value="">Select a project</option>${projectOptions}</select></label>
        <label class="field"><span>Plot number <b>Required</b></span><input name="plot_number" required maxlength="80" value="${esc(fields.plot_number)}"></label>
        <label class="field"><span>Location <b>Required</b></span><input name="location" required value="${esc(fields.location)}"></label>
        <label class="field"><span>Facing direction <b>Required</b></span><input name="facing" required maxlength="80" value="${esc(fields.facing)}"></label>
        <label class="field"><span>Property type <b>Required</b></span><input name="property_type" required maxlength="80" value="${esc(fields.property_type)}"></label>
        <label class="field"><span>Length (ft) <b>Required</b></span><input name="length_ft" type="number" min="0.0001" step="any" required value="${esc(fields.length_ft)}"></label>
        <label class="field"><span>Width (ft) <b>Required</b></span><input name="width_ft" type="number" min="0.0001" step="any" required value="${esc(fields.width_ft)}"></label>
        <label class="field"><span>Area (sq ft) <b>Required</b></span><input name="area_sqft" id="plot-area" type="number" min="0.0001" step="any" required value="${esc(fields.area_sqft)}"></label>
        <label class="field"><span>Price per sq ft (INR) <b>Required</b></span><input name="price_per_sqft" id="plot-unit-price" type="number" min="0.01" step="any" required value="${esc(fields.price_per_sqft)}"></label>
        ${plot ? `<label class="field"><span>Active status</span><select name="active"><option value="true"${plot.active ? " selected" : ""}>Active</option><option value="false"${!plot.active ? " selected" : ""}>Inactive</option></select></label>` : ""}
      </div>
      <div class="price-preview"><span>Calculated base price preview</span><strong id="plot-price-preview">—</strong><small>The server response is authoritative and is shown after save.</small></div>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">${plot ? "Save changes" : "Create plot"}</button><button class="button button-quiet" type="button" data-action="back-inventory">Cancel</button></div>
    </form></section>`;
  updatePricePreview();
}

function updatePricePreview() {
  const areaInput = document.querySelector("#plot-area");
  const priceInput = document.querySelector("#plot-unit-price");
  const preview = document.querySelector("#plot-price-preview");
  if (!areaInput || !priceInput || !preview) return;
  const area = Number(areaInput.value);
  const price = Number(priceInput.value);
  preview.textContent = Number.isFinite(area) && area > 0 && Number.isFinite(price) && price > 0
    ? `${formatCurrency(Math.round(area * price * 100) / 100)} (preview)`
    : "Enter positive area and unit price";
}

async function loadCustomersPage() {
  const result = await apiRequest(API.customers);
  appState.customers = result.customers || [];
  main.innerHTML = `${pageHeader("Customers", "Review customer records and register new contacts.",
    '<button class="button button-primary" type="button" data-action="customer-create">Register customer</button>')}
    ${pageFilter("customer-search", "Search name, phone or email", "customer-result-count")}
    <div class="page-note">Registration checks for normalized phone or email matches. Customer records cannot be edited through the current API.</div>
    ${tableShell(
      `${sortHeader("Customer", "full_name", "customers")}${sortHeader("Phone", "phone", "customers")}${sortHeader("Email", "email", "customers")}${sortHeader("Created", "created_at", "customers")}<th>Action</th>`,
      "customers-table-body", "No customers match your search.", 5
    )}`;
  renderCustomerRows();
}

function renderCustomerRows() {
  const body = document.querySelector("#customers-table-body");
  if (!body) return;
  const term = document.querySelector("#customer-search").value.trim().toLowerCase();
  const rows = appState.customers.filter((customer) =>
    `${customer.full_name} ${customer.phone || ""} ${customer.email || ""}`.toLowerCase().includes(term));
  const sorted = sortedRows(rows, "customers");
  body.innerHTML = sorted.length ? sorted.map((customer) => `<tr>
      <td><button class="table-link" type="button" data-action="customer-detail" data-id="${esc(customer.id)}">${esc(customer.full_name)}</button></td>
      <td>${esc(customer.phone || "—")}</td><td>${esc(customer.email || "—")}</td><td>${esc(formatDateTime(customer.created_at))}</td>
      <td><button class="button button-small" type="button" data-action="customer-detail" data-id="${esc(customer.id)}">Details</button></td>
    </tr>`).join("") : '<tr><td class="table-empty" colspan="5">No customers match your search.</td></tr>';
  document.querySelector("#customer-result-count").textContent = `${formatCount(rows.length)} customers`;
}

function renderCustomerForm() {
  main.innerHTML = `${pageHeader("Register customer", "Add a customer with at least one usable contact method.",
    '<button class="button button-quiet" type="button" data-action="back-customers">Back to customers</button>')}
    <section class="panel-card form-panel"><form data-form="customer-create">
      <div class="form-intro"><h2>Customer details</h2><p>Phone matching keeps digits only. Email matching ignores surrounding spaces and case.</p></div>
      <div class="form-grid">
        <label class="field"><span>Full name <b>Required</b></span><input name="full_name" required maxlength="200" autocomplete="name"></label>
        <label class="field"><span>Phone number <small>Phone or email is required</small></span><input name="phone" type="tel" maxlength="80" autocomplete="tel"></label>
        <label class="field"><span>Email address <small>Phone or email is required</small></span><input name="email" type="email" maxlength="254" autocomplete="email"></label>
      </div>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div id="customer-duplicates" class="duplicate-results" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">Save customer</button><button class="button button-quiet" type="button" data-action="back-customers">Cancel</button></div>
    </form></section>`;
}

function renderDuplicateCustomers(container, matches, context) {
  if (!container) return;
  if (!Array.isArray(matches) || matches.length === 0) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  container.hidden = false;
  container.innerHTML = `<h3>Possible duplicate customer</h3>
    <p>No new customer was saved. The API found a match by normalized phone or email. Select the existing record to review or reuse it.</p>
    <div class="duplicate-list">${matches.map((customer) => `<article class="duplicate-item">
      <div><strong>${esc(customer.full_name)}</strong><span>${esc(customer.phone || "No phone")} · ${esc(customer.email || "No email")}</span></div>
      ${context === "lead"
        ? `<button class="button button-small" type="button" data-action="lead-use-customer" data-id="${esc(customer.id)}">Use existing customer</button>`
        : `<div class="duplicate-actions"><button class="button button-small" type="button" data-action="duplicate-view-customer" data-id="${esc(customer.id)}">View customer</button><button class="button button-small" type="button" data-action="duplicate-use-lead" data-id="${esc(customer.id)}">Create lead</button></div>`}
    </article>`).join("")}</div>`;
}

async function loadCustomerDetail(customerId) {
  const [customerResult, leadResult] = await Promise.all([
    apiRequest(API.customers),
    apiRequest(API.leads)
  ]);
  appState.customers = customerResult.customers || [];
  appState.leads = leadResult.leads || [];
  const customer = appState.customers.find((item) => item.id === customerId);
  if (!customer) throw new Error("Customer was not found in the local customer list.");
  const leads = appState.leads.filter((lead) => lead.customer_id === customer.id);
  main.innerHTML = `${pageHeader(customer.full_name, "Customer record and related leads.",
    `<button class="button button-primary" type="button" data-action="lead-create-for-customer" data-id="${esc(customer.id)}">Create lead</button><button class="button button-quiet" type="button" data-action="back-customers">Back to customers</button>`)}
    <section class="panel-card detail-panel"><h2>Contact information</h2><dl class="detail-grid">
      <div><dt>Phone</dt><dd>${esc(customer.phone || "Not recorded")}</dd></div>
      <div><dt>Email</dt><dd>${esc(customer.email || "Not recorded")}</dd></div>
      <div><dt>Customer since</dt><dd>${esc(formatDateTime(customer.created_at))}</dd></div>
      <div><dt>Customer ID</dt><dd class="id-value">${esc(customer.id)}</dd></div>
    </dl></section>
    <section class="section-block"><div class="section-heading"><div><h2>Related leads</h2><p>Lead records linked to this customer.</p></div></div>
      ${tableShell("<th>Source</th><th>Sales owner</th><th>Agent</th><th>Stage</th><th>Created</th><th>Action</th>", "customer-leads-body", "No lead is linked to this customer.", 6)}
    </section>`;
  const body = document.querySelector("#customer-leads-body");
  body.innerHTML = leads.length ? leads.map((lead) => `<tr><td>${esc(lead.source)}</td><td>${esc(lead.owner_label)}</td>
    <td>${esc(lead.agent_name || "Unassigned")}</td><td>${statusBadge(lead.stage)}</td><td>${esc(formatDateTime(lead.created_at))}</td>
    <td><button class="button button-small" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">Open lead</button></td></tr>`).join("")
    : '<tr><td class="table-empty" colspan="6">No lead is linked to this customer.</td></tr>';
}

async function loadLeadsPage() {
  const [leadResult, customerResult, agentResult] = await Promise.all([
    apiRequest(API.leads),
    apiRequest(API.customers),
    apiRequest(API.agents)
  ]);
  appState.leads = leadResult.leads || [];
  appState.customers = customerResult.customers || [];
  appState.agents = (agentResult.agents || []).filter((agent) => agent.active);
  const stageSummary = [...new Set(appState.leads.map((lead) => lead.stage))].sort();
  const agentFilterOptions = `<option value="">All agents</option>${appState.agents.map((agent) =>
    `<option value="${esc(agent.id)}">${esc(agent.name)}</option>`
  ).join("")}`;
  main.innerHTML = `${pageHeader("Leads", "Manage sales opportunities, ownership and next actions.",
    '<button class="button button-primary" type="button" data-action="lead-create">Create lead</button>')}
    <div class="stage-summary" id="lead-stage-summary">${stageSummary.map((stage) => `<button class="stage-summary-item" type="button" data-stage-filter="${esc(stage)}"><span>${esc(labelFor(stage))}</span><strong>${formatCount(appState.leads.filter((lead) => lead.stage === stage).length)}</strong></button>`).join("")}</div>
    <section class="filter-panel module-filters">
      <label class="filter-control"><span>Stage</span><select id="lead-stage-filter">${optionList(stageSummary, "", "All stages")}</select></label>
      <label class="filter-control"><span>Agent</span><select id="lead-agent-filter">${agentFilterOptions}</select></label>
      <label class="search-field inventory-search"><span class="visually-hidden">Search leads</span><span aria-hidden="true">⌕</span><input id="lead-search" type="search" placeholder="Search customer, source, owner…" autocomplete="off"></label>
      <span class="result-count" id="lead-result-count"></span>
    </section>
    ${tableShell(
      `${sortHeader("Customer", "customer_name", "leads")}${sortHeader("Source", "source", "leads")}${sortHeader("Sales owner", "owner_label", "leads")}${sortHeader("Agent", "agent_name", "leads")}${sortHeader("Stage", "stage", "leads")}${sortHeader("Created", "created_at", "leads")}<th>Action</th>`,
      "leads-table-body", "No leads match these filters.", 7
    )}`;
  renderLeadRows();
}

function renderLeadRows() {
  const body = document.querySelector("#leads-table-body");
  if (!body) return;
  const stage = document.querySelector("#lead-stage-filter").value;
  const agentId = document.querySelector("#lead-agent-filter").value;
  const term = document.querySelector("#lead-search").value.trim().toLowerCase();
  const rows = appState.leads.filter((lead) =>
    (!stage || lead.stage === stage) &&
    (!agentId || lead.agent_id === agentId) &&
    `${lead.customer_name} ${lead.source} ${lead.owner_label} ${lead.agent_name || ""}`.toLowerCase().includes(term));
  const sorted = sortedRows(rows, "leads");
  body.innerHTML = sorted.length ? sorted.map((lead) => `<tr>
      <td><button class="table-link" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">${esc(lead.customer_name)}</button></td>
      <td>${esc(lead.source)}</td><td>${esc(lead.owner_label)}</td><td>${esc(lead.agent_name || "Unassigned")}</td>
      <td>${statusBadge(lead.stage)}</td><td>${esc(formatDateTime(lead.created_at))}</td>
      <td><button class="button button-small" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">Details</button></td>
    </tr>`).join("") : '<tr><td class="table-empty" colspan="7">No leads match these filters.</td></tr>';
  document.querySelector("#lead-result-count").textContent = `${formatCount(rows.length)} leads`;
}

async function loadLeadForm(customerId) {
  const [customerResult, agentResult] = await Promise.all([
    apiRequest(API.customers),
    apiRequest(API.agents)
  ]);
  appState.customers = customerResult.customers || [];
  appState.agents = (agentResult.agents || []).filter((agent) => agent.active);
  const selected = customerId || "";
  const customerOptions = appState.customers.map((customer) =>
    `<option value="${esc(customer.id)}"${selected === customer.id ? " selected" : ""}>${esc(customer.full_name)} · ${esc(customer.phone || customer.email || "No contact")}</option>`
  ).join("");
  const agentOptions = appState.agents.map((agent) =>
    `<option value="${esc(agent.id)}">${esc(agent.name)}</option>`
  ).join("");
  appState.pendingLeadCustomer = null;
  main.innerHTML = `${pageHeader("Create lead", "Link a customer, record the source and assign a sales owner.",
    '<button class="button button-quiet" type="button" data-action="back-leads">Back to leads</button>')}
    <section class="panel-card form-panel"><form data-form="lead-create">
      <div class="form-intro"><h2>Lead information</h2><p>The API creates new leads in the supported NEW stage. Stage and assignment can be updated afterwards.</p></div>
      <div class="form-grid">
        <label class="field"><span>Customer entry</span><select id="lead-customer-mode" name="customer_mode"><option value="existing"${selected ? " selected" : ""}>Use existing customer</option><option value="new"${selected ? "" : " selected"}>Register a new customer</option></select></label>
        <div id="lead-existing-customer-fields" class="field"${selected ? "" : " hidden"}>
          <label for="lead-customer-id">Existing customer <b>Required</b></label><select id="lead-customer-id" name="customer_id"><option value="">Select a customer</option>${customerOptions}</select>
        </div>
        <div id="lead-new-customer-fields" class="field-grid"${selected ? " hidden" : ""}>
          <label class="field"><span>Customer name <b>Required</b></span><input name="new_full_name" maxlength="200"></label>
          <label class="field"><span>Phone</span><input name="new_phone" type="tel" maxlength="80"></label>
          <label class="field"><span>Email</span><input name="new_email" type="email" maxlength="254"></label>
          <p class="field-hint">At least one usable phone number or email address is required.</p>
        </div>
        <label class="field"><span>Lead source <b>Required</b></span><input name="source" required maxlength="200" placeholder="For example, walk-in or referral"></label>
        <label class="field"><span>Sales owner <b>Required</b></span><input name="owner_label" required maxlength="100" value="Local demo operator"></label>
        <label class="field"><span>Assigned agent <small>Optional</small></span><select name="agent_id"><option value="">No agent</option>${agentOptions}</select></label>
      </div>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div id="lead-duplicates" class="duplicate-results" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">Create lead</button><button class="button button-quiet" type="button" data-action="back-leads">Cancel</button></div>
    </form></section>`;
}

async function loadLeadDetail(leadId) {
  const [leadResult, activity] = await Promise.all([
    apiRequest(API.leads),
    apiRequest(`${API.leads}/${encodeURIComponent(leadId)}/activity`)
  ]);
  appState.leads = leadResult.leads || [];
  const lead = appState.leads.find((item) => item.id === leadId);
  if (!lead) throw new Error("Lead was not found in the local lead list.");
  appState.currentLead = lead;
  appState.currentActivity = activity;
  const [customerResult, agentResult] = await Promise.all([
    apiRequest(API.customers),
    apiRequest(API.agents)
  ]);
  appState.customers = customerResult.customers || [];
  appState.agents = (agentResult.agents || []).filter((agent) => agent.active);
  const customer = appState.customers.find((item) => item.id === lead.customer_id);
  const agentOptions = appState.agents.map((agent) =>
    `<option value="${esc(agent.id)}"${lead.agent_id === agent.id ? " selected" : ""}>${esc(agent.name)}</option>`
  ).join("");
  main.innerHTML = `${pageHeader(lead.customer_name || "Lead details", `${lead.source} · Created ${formatDateTime(lead.created_at)}`,
    `<button class="button button-primary" type="button" data-action="lead-new-followup" data-id="${esc(lead.id)}">Schedule follow-up</button><button class="button button-small" type="button" data-action="lead-new-visit" data-id="${esc(lead.id)}">Schedule site visit</button><button class="button button-quiet" type="button" data-action="back-leads">Back to leads</button>`)}
    <div class="lead-detail-grid">
      <section class="panel-card detail-panel"><div class="panel-heading"><div><h2>Lead details</h2><p>Supported stage and assignment fields.</p></div>${statusBadge(lead.stage)}</div>
        <dl class="detail-grid">
          <div><dt>Customer</dt><dd><button class="table-link" type="button" data-action="customer-detail" data-id="${esc(lead.customer_id)}">${esc(lead.customer_name || "Customer")}</button></dd></div>
          <div><dt>Source</dt><dd>${esc(lead.source)}</dd></div>
          <div><dt>Sales owner</dt><dd>${esc(lead.owner_label)}</dd></div>
          <div><dt>Agent</dt><dd>${esc(lead.agent_name || "Unassigned")}</dd></div>
          <div><dt>Stage</dt><dd>${statusBadge(lead.stage)}</dd></div>
          <div><dt>Created</dt><dd>${esc(formatDateTime(lead.created_at))}</dd></div>
        </dl>
        <h3 class="subsection-title">Update stage and assignment</h3>
        <form data-form="lead-update" data-lead-id="${esc(lead.id)}" class="compact-form">
          <label class="field"><span>Lead stage</span><select name="stage">${optionList(LEAD_STAGES, lead.stage, "Select a stage")}</select></label>
          <label class="field"><span>Sales owner</span><input name="owner_label" required maxlength="100" value="${esc(lead.owner_label)}"></label>
          <label class="field"><span>Assigned agent</span><select name="agent_id"><option value="">No agent</option>${agentOptions}</select></label>
          <div class="form-alert" data-form-alert role="alert" hidden></div><button class="button button-primary" type="submit">Save lead changes</button>
        </form>
      </section>
      <section class="panel-card detail-panel customer-contact-panel"><h2>Customer contact</h2>
        <dl class="detail-grid"><div><dt>Phone</dt><dd>${esc(customer && customer.phone || "Not recorded")}</dd></div>
          <div><dt>Email</dt><dd>${esc(customer && customer.email || "Not recorded")}</dd></div></dl>
      </section>
    </div>
    <section class="section-block activity-create-section"><div class="section-heading"><div><h2>Record an activity</h2><p>Schedule or update a follow-up or site visit for this lead.</p></div></div>
      <div class="activity-form-grid">
        ${activityCreateForm("follow-up", lead)}
        ${activityCreateForm("site-visit", lead)}
      </div>
    </section>
    <section class="section-block"><div class="section-heading"><div><h2>Lead activity history</h2><p>Follow-ups and site visits shown in date order.</p></div>
      <span class="result-count">${formatCount((activity.follow_ups || []).length + (activity.site_visits || []).length)} activities</span></div>
      <div id="lead-activity-history">${renderLeadHistory(activity)}</div>
    </section>`;
}

function activityCreateForm(kind, lead) {
  const isVisit = kind === "site-visit";
  const typeLabel = isVisit ? "Site visit" : "Follow-up";
  const dateField = isVisit ? "scheduled_at" : "due_at";
  const statuses = isVisit ? VISIT_STATUSES : FOLLOW_UP_STATUSES;
  const initialStatus = isVisit ? "SCHEDULED" : "OPEN";
  const route = isVisit ? "site-visits" : "follow-ups";
  return `<section class="activity-form-card"><h3>${typeLabel}</h3>
    <form data-form="activity-create" data-lead-id="${esc(lead.id)}" data-activity-kind="${isVisit ? "visit" : "followup"}">
      <label class="field"><span>${isVisit ? "Scheduled date and time" : "Due date and time"} <b>Required</b></span><input id="${isVisit ? "site-visit-date" : "followup-date"}" name="${dateField}" type="datetime-local" required></label>
      <label class="field"><span>Responsible owner <b>Required</b></span><input name="owner_label" required maxlength="100" value="${esc(lead.owner_label)}"></label>
      <label class="field"><span>Status</span><select name="status">${optionList(statuses, initialStatus, "Select status")}</select></label>
      <label class="field"><span>Outcome</span><input name="outcome" maxlength="2000"></label>
      <label class="field"><span>Notes</span><textarea name="notes" rows="2" maxlength="2000"></textarea></label>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <button class="button button-primary" type="submit">Save ${typeLabel.toLowerCase()}</button>
    </form></section>`;
}

function activityDate(activity) {
  return activity.kind === "followup" ? activity.due_at : activity.scheduled_at;
}

function activityIsActive(activity) {
  return activity.kind === "followup" ? activity.status === "OPEN" : activity.status === "SCHEDULED";
}

function activityTiming(activity) {
  if (!activityIsActive(activity)) return "";
  const timestamp = new Date(activityDate(activity)).getTime();
  if (!Number.isFinite(timestamp)) return "";
  return timestamp < Date.now() ? "overdue" : "upcoming";
}

function renderLeadHistory(activity) {
  const entries = [
    ...(activity.follow_ups || []).map((item) => ({ ...item, kind: "followup" })),
    ...(activity.site_visits || []).map((item) => ({ ...item, kind: "visit" }))
  ].sort((first, second) => new Date(activityDate(first)) - new Date(activityDate(second)));
  if (!entries.length) return '<div class="empty-state"><strong>No activity recorded</strong><span>Schedule a follow-up or site visit to start a dated history.</span></div>';
  return `<div class="activity-history">${entries.map((item) => {
    const timing = activityTiming(item);
    const typeLabel = item.kind === "visit" ? "Site visit" : "Follow-up";
    return `<article class="activity-entry ${timing ? `activity-${timing}` : ""}">
      <div class="activity-date">${esc(formatDateTime(activityDate(item)))}</div>
      <div class="activity-entry-content"><div class="activity-entry-heading"><strong>${typeLabel}</strong>${statusBadge(item.status)}${timing ? `<span class="timing-badge timing-${timing}">${labelFor(timing)}</span>` : ""}</div>
        <p><span>Owner:</span> ${esc(item.owner_label)}</p>
        ${item.outcome ? `<p><span>Outcome:</span> ${esc(item.outcome)}</p>` : ""}
        ${item.notes ? `<p class="activity-notes">${esc(item.notes)}</p>` : ""}
      </div>
      <button class="button button-small" type="button" data-action="activity-edit" data-lead-id="${esc(activity.lead_id)}" data-kind="${item.kind}" data-id="${esc(item.id)}">Edit</button>
    </article>`;
  }).join("")}</div>`;
}

async function loadActivitiesPage() {
  const result = await apiRequest(API.leads);
  appState.leads = result.leads || [];
  const activities = [];
  for (let index = 0; index < appState.leads.length; index += 8) {
    const batch = appState.leads.slice(index, index + 8);
    const activityResults = await Promise.all(batch.map((lead) =>
      apiRequest(`${API.leads}/${encodeURIComponent(lead.id)}/activity`)
    ));
    activityResults.forEach((activity, offset) => {
      const lead = batch[offset];
      (activity.follow_ups || []).forEach((item) => activities.push({
        ...item, kind: "followup", lead_name: lead.customer_name, lead_id: lead.id
      }));
      (activity.site_visits || []).forEach((item) => activities.push({
        ...item, kind: "visit", lead_name: lead.customer_name, lead_id: lead.id
      }));
    });
  }
  appState.activities = activities.sort((first, second) => new Date(activityDate(first)) - new Date(activityDate(second)));
  const overdue = activities.filter((activity) => activityTiming(activity) === "overdue").length;
  const upcoming = activities.filter((activity) => activityTiming(activity) === "upcoming").length;
  main.innerHTML = `${pageHeader("Follow-ups & site visits", "Review scheduled and completed activities across lead records.",
    '<button class="button button-quiet" type="button" data-action="back-leads">Open leads</button>')}
    <div class="summary-grid activity-summary">
      <article class="summary-item"><span>Total activities</span><strong>${formatCount(activities.length)}</strong></article>
      <article class="summary-item summary-alert"><span>Overdue and still open</span><strong>${formatCount(overdue)}</strong></article>
      <article class="summary-item"><span>Upcoming and scheduled</span><strong>${formatCount(upcoming)}</strong></article>
    </div>
    <section class="filter-panel module-filters" aria-label="Activity filters">
      <label class="filter-control"><span>Timing</span><select id="activity-scope"><option value="ALL">All activities</option><option value="OVERDUE">Overdue</option><option value="UPCOMING">Upcoming</option></select></label>
      <label class="search-field inventory-search"><span class="visually-hidden">Search activities</span><span aria-hidden="true">⌕</span><input id="activity-search" type="search" placeholder="Search lead, owner, outcome…" autocomplete="off"></label>
      <span class="result-count" id="activity-result-count"></span>
    </section>
    ${tableShell(
      `${sortHeader("Scheduled", "due_at", "activities")}<th>Type</th><th>Lead / customer</th><th>Responsible owner</th><th>Status</th><th>Timing</th><th>Outcome / notes</th><th>Action</th>`,
      "activities-table-body", "No activities match these filters.", 8
    )}`;
  renderActivitiesRows();
}

function renderActivitiesRows() {
  const body = document.querySelector("#activities-table-body");
  if (!body) return;
  const scope = document.querySelector("#activity-scope").value;
  const term = document.querySelector("#activity-search").value.trim().toLowerCase();
  appState.activityFilter = scope;
  const rows = appState.activities.filter((item) => {
    const timing = activityTiming(item).toUpperCase();
    const scopeMatches = scope === "ALL" || timing === scope;
    const text = `${item.lead_name} ${item.owner_label} ${item.outcome || ""} ${item.notes || ""} ${item.status}`.toLowerCase();
    return scopeMatches && text.includes(term);
  });
  body.innerHTML = rows.length ? rows.map((item) => {
    const timing = activityTiming(item);
    const date = activityDate(item);
    const kind = item.kind === "visit" ? "Site visit" : "Follow-up";
    const routeKind = item.kind === "visit" ? "visit" : "followup";
    const content = [item.outcome, item.notes].filter(Boolean).join(" · ") || "—";
    return `<tr><td>${esc(formatDateTime(date))}</td><td>${kind}</td>
      <td><button class="table-link" type="button" data-action="lead-detail" data-id="${esc(item.lead_id)}">${esc(item.lead_name || "Lead")}</button></td>
      <td>${esc(item.owner_label)}</td><td>${statusBadge(item.status)}</td>
      <td>${timing ? `<span class="timing-badge timing-${timing}">${labelFor(timing)}</span>` : "—"}</td>
      <td class="activity-table-notes">${esc(content)}</td>
      <td><button class="button button-small" type="button" data-action="activity-edit" data-lead-id="${esc(item.lead_id)}" data-kind="${routeKind}" data-id="${esc(item.id)}">Edit</button></td></tr>`;
  }).join("") : '<tr><td class="table-empty" colspan="8">No activities match these filters.</td></tr>';
  document.querySelector("#activity-result-count").textContent = `${formatCount(rows.length)} activities`;
}

async function loadActivityEdit(params) {
  const [leadResult, activity] = await Promise.all([
    apiRequest(API.leads),
    apiRequest(`${API.leads}/${encodeURIComponent(params.leadId)}/activity`)
  ]);
  const lead = (leadResult.leads || []).find((item) => item.id === params.leadId);
  if (!lead) throw new Error("The related lead could not be found.");
  const collection = params.kind === "visit" ? activity.site_visits : activity.follow_ups;
  const record = (collection || []).find((item) => item.id === params.activityId);
  if (!record) throw new Error("The activity could not be found.");
  const isVisit = params.kind === "visit";
  const dateField = isVisit ? "scheduled_at" : "due_at";
  const statuses = isVisit ? VISIT_STATUSES : FOLLOW_UP_STATUSES;
  const route = isVisit ? "site-visits" : "follow-ups";
  const label = isVisit ? "site visit" : "follow-up";
  main.innerHTML = `${pageHeader(`Edit ${label}`, `Update activity for ${lead.customer_name}.`,
    `<button class="button button-quiet" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">Back to lead</button>`)}
    <section class="panel-card form-panel"><form data-form="activity-update" data-kind="${isVisit ? "visit" : "followup"}" data-activity-id="${esc(record.id)}" data-lead-id="${esc(lead.id)}" data-route="${route}">
      <div class="form-intro"><h2>${esc(labelFor(label))} details</h2><p>Changes are saved through the existing activity API.</p></div>
      <div class="form-grid">
        <label class="field"><span>${isVisit ? "Scheduled date and time" : "Due date and time"} <b>Required</b></span><input type="datetime-local" name="${dateField}" required value="${esc(dateTimeLocalValue(record[dateField]))}"></label>
        <label class="field"><span>Responsible owner <b>Required</b></span><input name="owner_label" maxlength="100" required value="${esc(record.owner_label)}"></label>
        <label class="field"><span>Status</span><select name="status">${optionList(statuses, record.status, "Select status")}</select></label>
        <label class="field"><span>Outcome</span><input name="outcome" maxlength="2000" value="${esc(record.outcome)}"></label>
        <label class="field field-span"><span>Notes</span><textarea name="notes" rows="4" maxlength="2000">${esc(record.notes)}</textarea></label>
      </div>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">Save activity</button><button class="button button-quiet" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">Cancel</button></div>
    </form></section>`;
}

function setFormAlert(form, message, type = "error") {
  const alert = form.querySelector("[data-form-alert]");
  if (!alert) {
    notify(message, type);
    return;
  }
  alert.textContent = message;
  alert.classList.toggle("form-alert-success", type === "success");
  alert.hidden = false;
  notify(message, type);
}

function clearFormAlert(form) {
  const alert = form.querySelector("[data-form-alert]");
  if (alert) {
    alert.hidden = true;
    alert.textContent = "";
    alert.classList.remove("form-alert-success");
  }
}

function setSubmitting(form, submitting) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (!button.dataset.defaultLabel) button.dataset.defaultLabel = button.textContent;
  button.disabled = submitting;
  button.textContent = submitting ? "Saving…" : button.dataset.defaultLabel;
}

function validateCustomerContact(form, name, phone, email) {
  const nameInput = form.elements.namedItem("full_name") || form.elements.namedItem("new_full_name");
  const phoneInput = form.elements.namedItem("phone") || form.elements.namedItem("new_phone");
  const emailInput = form.elements.namedItem("email") || form.elements.namedItem("new_email");
  if (!String(name || "").trim()) {
    nameInput.setCustomValidity("Full name is required.");
    nameInput.reportValidity();
    nameInput.setCustomValidity("");
    return false;
  }
  const hasPhone = String(phone || "").replace(/\D/g, "").length > 0;
  const hasEmail = String(email || "").trim().length > 0;
  if (!hasPhone && !hasEmail) {
    const target = phoneInput;
    target.setCustomValidity("Enter a phone number containing digits or an email address.");
    target.reportValidity();
    target.setCustomValidity("");
    return false;
  }
  return true;
}

function validateFinancialAmount(form, maximum, label) {
  const input = form.elements.namedItem("amount");
  const value = moneyMinorUnits(input.value);
  const limit = moneyMinorUnits(maximum);
  if (value === null || value <= 0n) {
    setFormAlert(form, `Enter a positive ${label} amount with no more than two decimal places.`);
    input.focus();
    return false;
  }
  if (limit === null || limit <= 0n || value > limit) {
    setFormAlert(form, `${label} cannot exceed the current available balance of ${formatCurrency(maximum)}.`);
    input.focus();
    return false;
  }
  return true;
}

async function submitForm(form) {
  clearFormAlert(form);
  if (!form.reportValidity()) return;
  setSubmitting(form, true);
  try {
    const data = Object.fromEntries(new FormData(form).entries());
    switch (form.dataset.form) {
      case "project-create": {
        const project = await apiRequest(API.projects, { method: "POST", body: { name: data.name, location: data.location } });
        notify("Project created.");
        await navigate("project-detail", { projectId: project.id });
        break;
      }
      case "plot-save": await submitPlotForm(form, data); break;
      case "customer-create": await submitCustomerForm(form, data); break;
      case "lead-create": await submitLeadForm(form, data); break;
      case "quote-create": await submitQuoteForm(form, data); break;
      case "quote-approval": {
        const quote = await apiRequest(`${API.quotes}/${encodeURIComponent(form.dataset.quoteId)}/approval`, {
          method: "POST",
          body: {
            version: Number(form.dataset.version),
            role: data.role,
            decision: data.decision,
            reason: data.reason || "",
            actor_label: data.actor_label
          }
        });
        notify(`Quotation v${quote.version} ${String(data.decision).toLowerCase()}.`);
        await navigate("quote-detail", { quoteId: quote.id, version: quote.version });
        break;
      }
      case "booking-create": await submitBookingForm(form, data); break;
      case "advance-create": await submitAdvanceForm(form, data); break;
      case "booking-cancel": await submitBookingCancelForm(form, data); break;
      case "lead-update": {
        await apiRequest(`${API.leads}/${encodeURIComponent(form.dataset.leadId)}`, {
          method: "PUT",
          body: { stage: data.stage, owner_label: data.owner_label, agent_id: data.agent_id || null }
        });
        notify("Lead details updated.");
        await navigate("lead-detail", { leadId: form.dataset.leadId });
        break;
      }
      case "activity-create": await submitActivityCreate(form, data); break;
      case "activity-update": await submitActivityUpdate(form, data); break;
      case "agent-create": {
        const agent = await apiRequest(API.agents, {
          method: "POST",
          body: {
            name: data.name,
            commission_rate: data.commission_rate || null,
            actor_label: data.actor_label
          }
        });
        notify("Agent registered.");
        await navigate("agent-detail", { agentId: agent.id });
        break;
      }
      case "agent-rate": {
        const agent = await apiRequest(`${API.agents}/${encodeURIComponent(form.dataset.agentId)}/rate`, {
          method: "PUT",
          body: { commission_rate: data.commission_rate || null, actor_label: data.actor_label }
        });
        notify(`Commission rate saved for ${agent.name}. Existing commission snapshots remain unchanged.`);
        await navigate("agent-detail", { agentId: agent.id });
        break;
      }
      case "business-settings": await submitBusinessSettings(form, data); break;
      case "commission-approval": {
        if (data.decision === "REJECTED" && !String(data.reason || "").trim()) {
          setFormAlert(form, "Enter a reason when rejecting commission approval.");
          form.elements.namedItem("reason").focus();
          break;
        }
        const confirmed = await confirmDialog(
          `Commission: ${form.dataset.commissionId.slice(0, 8)}\nDecision: ${labelFor(data.decision)}\nActor: ${data.actor_label}\nReason: ${String(data.reason || "").trim() || "Not provided"}`,
          "Confirm commission decision",
          "Record decision"
        );
        if (!confirmed) break;
        await apiRequest(`${API.commissions}/${encodeURIComponent(form.dataset.commissionId)}/approval`, {
          method: "POST",
          body: { decision: data.decision, actor_label: data.actor_label, reason: data.reason || "" }
        });
        await finishCommissionMutation(form.dataset.commissionId, `Commission ${data.decision.toLowerCase()}.`);
        break;
      }
      case "commission-payout": {
        const commission = appState.currentCommission;
        if (!validateFinancialAmount(form, commission.approved_payable, "Payout")) break;
        const confirmed = await confirmDialog(
          `Agent: ${commission.agent_name}\nCommission: ${commission.id.slice(0, 8)}\nProposed payout: ${formatCurrency(data.amount)}\nRemaining approved payable: ${formatCurrency(commission.approved_payable)}\nThis records a ledger event only and does not transfer money.`,
          "Confirm payout entry",
          "Record payout"
        );
        if (!confirmed) break;
        await apiRequest(`${API.commissions}/${encodeURIComponent(form.dataset.commissionId)}/payouts`, {
          method: "POST",
          body: { amount: data.amount, actor_label: data.actor_label, reason: data.reason || "" }
        });
        await finishCommissionMutation(form.dataset.commissionId, "Payout event recorded; no payment transfer was initiated.");
        break;
      }
      case "commission-repayment": {
        const commission = appState.currentCommission;
        if (!validateFinancialAmount(form, commission.recovery_outstanding, "Repayment")) break;
        const confirmed = await confirmDialog(
          `Recovery reference: ${commission.id.slice(0, 8)}\nProposed repayment: ${formatCurrency(data.amount)}\nOutstanding recovery: ${formatCurrency(commission.recovery_outstanding)}\nRecord only a repayment that has actually been received.`,
          "Confirm recovery repayment entry",
          "Record repayment"
        );
        if (!confirmed) break;
        await apiRequest(`${API.commissions}/${encodeURIComponent(form.dataset.commissionId)}/recoveries`, {
          method: "POST",
          body: { amount: data.amount, actor_label: data.actor_label, reason: data.reason || "" }
        });
        await finishCommissionMutation(form.dataset.commissionId, "Recovery repayment event recorded.");
        break;
      }
      case "commission-offset": {
        const commission = appState.currentCommission;
        const target = appState.commissions.find((item) => item.id === data.future_commission_id);
        if (!target || target.agent_id !== commission.agent_id ||
            target.booking_status !== "CONFIRMED" || target.approval_status !== "APPROVED") {
          setFormAlert(form, "Choose an active approved future commission belonging to this same agent.");
          break;
        }
        const maximum = (moneyMinorUnits(commission.recovery_outstanding) || 0n) <
          (moneyMinorUnits(target.approved_payable) || 0n)
          ? commission.recovery_outstanding : target.approved_payable;
        if (!validateFinancialAmount(form, maximum, "Offset")) break;
        const recoveryAfter = (moneyMinorUnits(commission.recovery_outstanding) || 0n) -
          (moneyMinorUnits(data.amount) || 0n);
        const payableAfter = (moneyMinorUnits(target.approved_payable) || 0n) -
          (moneyMinorUnits(data.amount) || 0n);
        const confirmed = await confirmDialog(
          `Cancelled booking recovery: ${commission.id.slice(0, 8)}\nFuture approved commission: ${target.id.slice(0, 8)}\nOffset: ${formatCurrency(data.amount)}\nRecovery remaining: ${formatCurrency(moneyFromMinorUnits(recoveryAfter))}\nFuture payable remaining: ${formatCurrency(moneyFromMinorUnits(payableAfter))}\nThe backend records both linked entries atomically.`,
          "Confirm same-agent recovery offset",
          "Record linked offset"
        );
        if (!confirmed) break;
        await apiRequest(`${API.commissions}/${encodeURIComponent(form.dataset.commissionId)}/offsets`, {
          method: "POST",
          body: {
            future_commission_id: data.future_commission_id,
            amount: data.amount,
            actor_label: data.actor_label,
            reason: data.reason || ""
          }
        });
        await finishCommissionMutation(form.dataset.commissionId, "Recovery offset recorded against the same agent's approved payable.");
        break;
      }
      default: throw new Error("This form is not supported.");
    }
  } catch (error) {
    if (error instanceof ApiError && error.code === "DUPLICATE_CUSTOMER") {
      const matches = error.details.matches || [];
      if (form.dataset.form === "customer-create") {
        renderDuplicateCustomers(document.querySelector("#customer-duplicates"), matches, "customer");
        setFormAlert(form, "No new customer was saved. Review and select a matching customer.");
      } else if (form.dataset.form === "lead-create") {
        renderDuplicateCustomers(document.querySelector("#lead-duplicates"), matches, "lead");
        setFormAlert(form, "No duplicate customer was created. Select the existing customer and submit the lead again.");
      } else {
        setFormAlert(form, error.message);
      }
    } else if (form.dataset.form === "lead-create" && appState.pendingLeadCustomer) {
      setFormAlert(
        form,
        `Customer ${appState.pendingLeadCustomer.full_name} was registered, but the lead was not created. Retry to use that saved customer. ${error.message}`
      );
    } else {
      setFormAlert(form, `${userFacingErrorMessage(error)} Your form values have been kept.`);
    }
  } finally {
    if (form.isConnected) setSubmitting(form, false);
  }
}

async function submitPlotForm(form, data) {
  const plotId = form.dataset.plotId;
  const body = {
    plot_number: data.plot_number,
    location: data.location,
    facing: data.facing,
    length_ft: data.length_ft,
    width_ft: data.width_ft,
    area_sqft: data.area_sqft,
    property_type: data.property_type,
    price_per_sqft: data.price_per_sqft
  };
  let saved;
  if (plotId) {
    body.active = data.active === "true";
    const original = appState.plots.find((plot) => plot.id === plotId);
    if (original && original.active && !body.active) {
      const confirmed = await confirmDialog(
        "Deactivating a plot changes its availability to Inactive. Continue only if this plot should no longer be offered.",
        "Deactivate this plot?",
        "Deactivate plot"
      );
      if (!confirmed) return;
    }
    saved = await apiRequest(`${API.plots}/${encodeURIComponent(plotId)}`, { method: "PUT", body });
  } else {
    body.project_id = data.project_id;
    saved = await apiRequest(API.plots, { method: "POST", body });
  }
  notify(`Plot ${saved.plot_number} saved. Base price: ${formatCurrency(saved.base_price)}.`);
  await navigate("inventory", { projectId: saved.project_id });
}

async function submitCustomerForm(form, data) {
  const fullName = data.full_name;
  const phone = data.phone;
  const email = data.email;
  if (!validateCustomerContact(form, fullName, phone, email)) return;
  const customer = await apiRequest(API.customers, {
    method: "POST",
    body: { full_name: fullName, phone: phone || null, email: email || null }
  });
  appState.customers = [];
  notify("Customer registered.");
  await navigate("customer-detail", { customerId: customer.id });
}

async function submitLeadForm(form, data) {
  let customerId = "";
  const mode = form.elements.namedItem("customer_mode").value;
  if (appState.pendingLeadCustomer) {
    customerId = appState.pendingLeadCustomer.id;
  } else if (mode === "existing") {
    customerId = data.customer_id;
    if (!customerId) {
      setFormAlert(form, "Select an existing customer before creating the lead.");
      return;
    }
  } else {
    const name = data.new_full_name;
    const phone = data.new_phone;
    const email = data.new_email;
    if (!validateCustomerContact(form, name, phone, email)) return;
    const customer = await apiRequest(API.customers, {
      method: "POST",
      body: { full_name: name, phone: phone || null, email: email || null }
    });
    appState.pendingLeadCustomer = customer;
    customerId = customer.id;
  }
  const lead = await apiRequest(API.leads, {
    method: "POST",
    body: {
      customer_id: customerId,
      source: data.source,
      owner_label: data.owner_label,
      agent_id: data.agent_id || null
    }
  });
  appState.pendingLeadCustomer = null;
  notify("Lead created and linked to its customer.");
  await navigate("lead-detail", { leadId: lead.id });
}

async function submitActivityCreate(form, data) {
  const leadId = form.dataset.leadId;
  const isVisit = form.dataset.activityKind === "visit";
  const route = isVisit ? "site-visits" : "follow-ups";
  const body = {
    owner_label: data.owner_label,
    status: data.status,
    outcome: data.outcome || "",
    notes: data.notes || ""
  };
  body[isVisit ? "scheduled_at" : "due_at"] = data[isVisit ? "scheduled_at" : "due_at"];
  await apiRequest(`${API.leads}/${encodeURIComponent(leadId)}/${route}`, { method: "POST", body });
  notify(`${isVisit ? "Site visit" : "Follow-up"} saved.`);
  await navigate("lead-detail", { leadId });
}

async function submitActivityUpdate(form, data) {
  const route = form.dataset.route;
  const id = form.dataset.activityId;
  const dateKey = form.dataset.kind === "visit" ? "scheduled_at" : "due_at";
  const body = {
    [dateKey]: data[dateKey],
    owner_label: data.owner_label,
    status: data.status,
    outcome: data.outcome || "",
    notes: data.notes || ""
  };
  await apiRequest(`/api/${route}/${encodeURIComponent(id)}`, { method: "PUT", body });
  notify("Activity updated.");
  await navigate("lead-detail", { leadId: form.dataset.leadId });
}

function moneyMinorUnits(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? "").trim());
  if (!match) return null;
  return BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0"));
}

function moneyFromMinorUnits(value) {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}

function sumMoney(rows, field) {
  return formatCurrency(moneyFromMinorUnits(rows.reduce(
    (total, row) => total + (moneyMinorUnits(row[field]) || 0n),
    0n
  )));
}

function commissionOutstandingMinor(commission) {
  const accrued = moneyMinorUnits(commission.commission_amount) || 0n;
  const paid = moneyMinorUnits(commission.paid_total) || 0n;
  const reversed = moneyMinorUnits(commission.unpaid_reversal_total) || 0n;
  const offsets = moneyMinorUnits(commission.offset_total) || 0n;
  return accrued > paid + reversed + offsets ? accrued - paid - reversed - offsets : 0n;
}

async function loadAgentContext() {
  const [agentResult, performanceResult, commissionResult, bookingResult, settingsResult, leadResult] =
    await Promise.all([
      apiRequest(API.agents),
      apiRequest(API.agentPerformance),
      apiRequest(API.commissions),
      apiRequest(API.bookings),
      apiRequest(API.settings),
      apiRequest(API.leads)
    ]);
  appState.agents = agentResult.agents || [];
  appState.agentPerformance = performanceResult.agents || [];
  appState.commissions = commissionResult.commissions || [];
  appState.bookings = bookingResult.bookings || [];
  applySettings(settingsResult.settings || {});
  appState.leads = leadResult.leads || [];
  return {
    agents: appState.agents,
    performance: appState.agentPerformance,
    commissions: appState.commissions,
    bookings: appState.bookings,
    leads: appState.leads,
    settings: appState.settings
  };
}

function agentPerformanceFor(agentId, performance) {
  return performance.find((item) => item.agent_id === agentId) || {
    agent_id: agentId,
    lead_count: 0,
    confirmed_customers: 0,
    confirmed_bookings: 0,
    conversion: { display: "N/A (no eligible records)", numerator: 0, denominator: 0 },
    sales_value: "0.00",
    commission_accrued: "0.00"
  };
}

function agentCommissionBalances(agentId, commissions) {
  const cases = commissions.filter((item) => item.agent_id === agentId);
  const activeCases = cases.filter((item) => item.booking_status === "CONFIRMED");
  const recoveryCases = cases.filter((item) => item.booking_status === "CANCELLED");
  const outstanding = activeCases.reduce((total, item) => total + commissionOutstandingMinor(item), 0n);
  return {
    paid: sumMoney(cases, "paid_total"),
    outstanding: formatCurrency(moneyFromMinorUnits(outstanding)),
    recovery: sumMoney(recoveryCases, "recovery_outstanding")
  };
}

async function loadAgentsPage() {
  const data = await loadAgentContext();
  main.innerHTML = `${pageHeader("Agents", "Maintain agent commission rates and review current performance attribution.",
    '<button class="button button-primary" type="button" data-action="agent-create">Register agent</button>')}
    <p class="commercial-note">Lead counts and conversion use each lead's currently assigned agent. Booking value, commission and recoveries use the agent attributed to the booking. Historical lead reassignment analytics are not available.</p>
    <section class="filter-panel module-filters" aria-label="Agent search">
      <label class="search-field"><span class="visually-hidden">Search agents</span><span aria-hidden="true">⌕</span><input id="agent-search" type="search" placeholder="Search agent name…" autocomplete="off"></label>
      <span class="result-count" id="agent-result-count"></span>
    </section>
    ${tableShell(
      `${sortHeader("Agent", "name", "agents")}<th>Commission rate</th>${sortHeader("Assigned leads", "lead_count", "agents")}${sortHeader("Attributed bookings", "booking_count", "agents")}${sortHeader("Confirmed sales value", "sales_value", "agents")}<th>Lead conversion</th><th>Commission outstanding</th><th>Recovery balance</th>`,
      "agents-table-body", "No agents match your search.", 8
    )}`;
  renderAgentRows(data);
}

function renderAgentRows(context = {}) {
  const body = document.querySelector("#agents-table-body");
  if (!body) return;
  const performance = context.performance || appState.agentPerformance;
  const commissions = context.commissions || appState.commissions;
  const bookings = context.bookings || appState.bookings;
  const agents = context.agents || appState.agents;
  const settings = context.settings || appState.settings;
  const term = (document.querySelector("#agent-search")?.value || "").trim().toLowerCase();
  const rows = agents.filter((agent) => agent.name.toLowerCase().includes(term)).map((agent) => {
    const metrics = agentPerformanceFor(agent.id, performance);
    const balances = agentCommissionBalances(agent.id, commissions);
    return {
      ...agent,
      lead_count: metrics.lead_count,
      booking_count: bookings.filter((booking) => booking.agent_id === agent.id).length,
      sales_value: metrics.sales_value,
      conversion: metrics.conversion,
      balances,
      rate_label: agent.commission_rate === null || agent.commission_rate === ""
        ? `${settings.commission_default_rate ?? "2"}% default`
        : `${agent.commission_rate}% agent rate`
    };
  });
  const sorted = sortedRows(rows, "agents");
  body.innerHTML = sorted.length ? sorted.map((agent) => `<tr>
    <td><button class="table-link" type="button" data-action="agent-detail" data-id="${esc(agent.id)}">${esc(agent.name)}</button>${agent.active ? "" : ` ${statusBadge("INACTIVE")}`}</td>
    <td>${esc(agent.rate_label)}</td><td>${formatCount(agent.lead_count)}</td><td>${formatCount(agent.booking_count)}</td>
    <td>${formatCurrency(agent.sales_value)}</td><td>${esc(conversionDisplay(agent.conversion))}</td>
    <td>${agent.balances.outstanding}</td><td>${agent.balances.recovery}</td>
  </tr>`).join("") : '<tr><td class="table-empty" colspan="8">No agents match your search.</td></tr>';
  const count = document.querySelector("#agent-result-count");
  if (count) count.textContent = `${formatCount(rows.length)} agents`;
}

function loadAgentForm() {
  main.innerHTML = `${pageHeader("Register agent", "Add an agent to available booking attribution options.",
    '<button class="button button-quiet" type="button" data-action="back-agents">Back to agents</button>')}
    <section class="panel-card form-panel"><form data-form="agent-create">
      <div class="form-intro"><h2>Agent information</h2><p>An empty rate uses the current default commission rate. Rates are applied to future confirmations only.</p></div>
      <div class="form-grid">
        <label class="field"><span>Agent name <b>Required</b></span><input name="name" required maxlength="200" autocomplete="name"></label>
        <label class="field"><span>Agent commission rate (%) <small>Optional</small></span><input name="commission_rate" type="number" min="0" max="100" step="any" placeholder="Use current default"></label>
        <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
      </div>
      <p class="page-note">Actor labels record workflow attribution only; they do not prove identity.</p>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">Register agent</button><button class="button button-quiet" type="button" data-action="back-agents">Cancel</button></div>
    </form></section>`;
}

async function loadAgentDetail(agentId) {
  const [context, projectResult, plotResult] = await Promise.all([
    loadAgentContext(),
    apiRequest(API.projects),
    apiRequest(API.plots)
  ]);
  const agent = context.agents.find((item) => item.id === agentId);
  if (!agent) throw new Error("Agent was not found in the agent list.");
  appState.currentAgent = agent;
  const metrics = agentPerformanceFor(agent.id, context.performance);
  const balances = agentCommissionBalances(agent.id, context.commissions);
  const assignedLeads = context.leads.filter((lead) => lead.agent_id === agent.id);
  const attributedBookings = context.bookings.filter((booking) => booking.agent_id === agent.id);
  const projectNames = new Map((projectResult.projects || []).map((project) => [project.id, project.name]));
  const plots = plotResult.plots || [];
  const commissionsByBooking = new Map(context.commissions.map((item) => [item.booking_id, item]));
  const agentRate = agent.commission_rate === null || agent.commission_rate === ""
    ? `${context.settings.commission_default_rate ?? "2"}% default rate`
    : `${agent.commission_rate}% agent-specific rate`;
  main.innerHTML = `${pageHeader(agent.name, agent.active ? "Agent profile and current performance." : "Inactive agent profile and historical attribution.",
    '<button class="button button-quiet" type="button" data-action="back-agents">Back to agents</button>')}
    <p class="commercial-note">Lead metrics follow the currently assigned agent. Booking and commission metrics follow the agent linked to each booking. Historical lead reassignment analytics are not available.</p>
    <div class="summary-grid agent-summary">
      <article class="summary-item"><span>Assigned leads</span><strong>${formatCount(metrics.lead_count)}</strong></article>
      <article class="summary-item"><span>Attributed bookings</span><strong>${formatCount(attributedBookings.length)}</strong></article>
      <article class="summary-item"><span>Confirmed customers</span><strong>${formatCount(metrics.confirmed_customers)}</strong></article>
      <article class="summary-item"><span>Lead conversion</span><strong>${esc(conversionDisplay(metrics.conversion))}</strong></article>
      <article class="summary-item"><span>Confirmed sales value</span><strong>${formatCurrency(metrics.sales_value)}</strong></article>
      <article class="summary-item"><span>Commission accrued</span><strong>${formatCurrency(metrics.commission_accrued)}</strong></article>
      <article class="summary-item"><span>Commission paid</span><strong>${balances.paid}</strong></article>
      <article class="summary-item"><span>Commission outstanding</span><strong>${balances.outstanding}</strong></article>
      <article class="summary-item"><span>Recovery outstanding</span><strong>${balances.recovery}</strong></article>
    </div>
    <section class="panel-card form-panel agent-rate-panel">
      <div class="form-intro"><h2>Commission rate</h2><p>Current effective rate: <strong>${esc(agentRate)}</strong>. Updating this affects future booking confirmations, not saved commission snapshots.</p></div>
      <form data-form="agent-rate" data-agent-id="${esc(agent.id)}">
        <div class="form-grid">
          <label class="field"><span>Agent-specific rate (%) <small>Leave blank to use default</small></span><input name="commission_rate" type="number" min="0" max="100" step="any" value="${esc(agent.commission_rate ?? "")}" placeholder="Use current default"></label>
          <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
        </div>
        <div class="form-alert" data-form-alert role="alert" hidden></div>
        <div class="form-actions"><button class="button button-primary" type="submit">Save commission rate</button></div>
      </form>
    </section>
    <section class="panel-card table-panel"><div class="panel-heading panel-heading-padded"><div><h2>Currently assigned leads</h2><p>These counts reflect current assignment, not historical ownership.</p></div></div>
      <div class="table-wrap"><table><thead><tr><th>Customer</th><th>Source</th><th>Stage</th><th>Sales owner</th><th>Created</th></tr></thead>
      <tbody>${assignedLeads.length ? assignedLeads.map((lead) => `<tr><td><button class="table-link" type="button" data-action="lead-detail" data-id="${esc(lead.id)}">${esc(lead.customer_name)}</button></td><td>${esc(lead.source)}</td><td>${statusBadge(lead.stage)}</td><td>${esc(lead.owner_label)}</td><td>${esc(formatDateTime(lead.created_at))}</td></tr>`).join("")
        : '<tr><td class="table-empty" colspan="5">No leads are currently assigned to this agent.</td></tr>'}</tbody></table></div>
    </section>
    <section class="panel-card table-panel"><div class="panel-heading panel-heading-padded"><div><h2>Attributed bookings</h2><p>Booking agent attribution is retained independently from current lead assignment.</p></div></div>
      <div class="table-wrap"><table><thead><tr><th>Booking</th><th>Customer</th><th>Project / plot</th><th>Status</th><th>Net value</th><th>Commission snapshot</th></tr></thead>
      <tbody>${attributedBookings.length ? attributedBookings.map((booking) => {
        const plot = plots.find((item) => item.id === booking.plot_id);
        const commission = commissionsByBooking.get(booking.id);
        return `<tr><td><button class="table-link" type="button" data-action="booking-detail" data-id="${esc(booking.id)}">${esc(booking.id.slice(0, 8))}</button></td>
          <td>${esc(booking.customer_name)}</td><td>${esc(projectNames.get(plot?.project_id) || "Project unavailable")} · ${esc(booking.plot_number)}</td>
          <td>${statusBadge(booking.status)}</td><td>${formatCurrency(booking.net_booking_value)}</td><td>${commission ? formatCurrency(commission.commission_amount) : "—"}</td></tr>`;
      }).join("") : '<tr><td class="table-empty" colspan="6">No bookings are attributed to this agent.</td></tr>'}</tbody></table></div>
    </section>`;
}

async function loadCommissionContext() {
  const [commissionResult, bookingResult, agentResult, projectResult, plotResult] = await Promise.all([
    apiRequest(API.commissions),
    apiRequest(API.bookings),
    apiRequest(API.agents),
    apiRequest(API.projects),
    apiRequest(API.plots)
  ]);
  appState.commissions = commissionResult.commissions || [];
  appState.bookings = bookingResult.bookings || [];
  appState.agents = agentResult.agents || [];
  appState.projects = projectResult.projects || [];
  appState.plots = plotResult.plots || [];
  return {
    commissions: appState.commissions,
    bookings: appState.bookings,
    agents: appState.agents,
    projects: appState.projects,
    plots: appState.plots
  };
}

async function finishCommissionMutation(commissionId, message) {
  appState.commissions = [];
  notify(message);
  await navigate("commission-detail", { commissionId });
  try {
    const [dashboard, performance] = await Promise.all([
      apiRequest(API.dashboard),
      apiRequest(API.agentPerformance)
    ]);
    appState.dashboardMetrics = dashboard;
    appState.agentPerformance = performance.agents || [];
  } catch (error) {
    notify(`The commission action was recorded, but dashboard or agent metrics could not refresh: ${userFacingErrorMessage(error)}`, "error");
  }
}

function commissionRelatedData(commission, context = {}) {
  const bookings = context.bookings || appState.bookings;
  const plots = context.plots || appState.plots;
  const projects = context.projects || appState.projects;
  const booking = bookings.find((item) => item.id === commission.booking_id);
  const plot = booking && plots.find((item) => item.id === booking.plot_id);
  const project = plot && projects.find((item) => item.id === plot.project_id);
  return {
    booking,
    plot,
    project,
    customerName: booking ? booking.customer_name : "Booking unavailable",
    projectName: project ? project.name : "Project unavailable",
    plotNumber: booking ? booking.plot_number : "—"
  };
}

function updateOffsetPreview(form) {
  if (!form || !appState.currentCommission) return;
  const targetId = form.elements.namedItem("future_commission_id").value;
  const target = appState.commissions.find((item) => item.id === targetId);
  const preview = form.querySelector("[data-offset-preview]");
  if (!target || !preview) return;
  const amount = moneyMinorUnits(form.elements.namedItem("amount").value);
  const recovery = moneyMinorUnits(appState.currentCommission.recovery_outstanding) || 0n;
  const payable = moneyMinorUnits(target.approved_payable) || 0n;
  const upperBound = recovery < payable ? recovery : payable;
  if (amount === null || amount <= 0n || amount > upperBound) {
    preview.textContent = `Maximum permitted offset: ${formatCurrency(moneyFromMinorUnits(upperBound))}. Amount must be positive and within both balances.`;
    return;
  }
  preview.textContent = `After this offset: recovery ${formatCurrency(moneyFromMinorUnits(recovery - amount))}; future approved payable ${formatCurrency(moneyFromMinorUnits(payable - amount))}.`;
}

async function loadCommissionsPage() {
  const context = await loadCommissionContext();
  const agents = context.agents.map((agent) => `<option value="${esc(agent.id)}">${esc(agent.name)}</option>`).join("");
  main.innerHTML = `${pageHeader("Commissions", "Review immutable commission snapshots, approvals, payouts and recovery balances.",
    '<span class="local-indicator"><span class="indicator-dot"></span>Recorded events only · no payment transfer</span>')}
    <p class="commercial-note">All commission amounts and balances below come from the backend. Historical rates are never recalculated from current agent settings. Commission event rows are not exposed by the current API; detail pages disclose that limitation.</p>
    <section class="filter-panel module-filters commission-filters" aria-label="Commission filters">
      <label class="search-field"><span class="visually-hidden">Search commissions</span><span aria-hidden="true">⌕</span><input id="commission-search" type="search" placeholder="Search reference, agent, customer or plot…" autocomplete="off"></label>
      <label class="filter-control"><span>Agent</span><select id="commission-agent-filter"><option value="">All agents</option>${agents}</select></label>
      <label class="filter-control"><span>Approval</span><select id="commission-approval-filter">${optionList(["PENDING", "APPROVED", "REJECTED"], "", "All decisions")}</select></label>
      <label class="filter-control"><span>Booking</span><select id="commission-booking-filter">${optionList(["CONFIRMED", "CANCELLED"], "", "All statuses")}</select></label>
      <span class="result-count" id="commission-result-count"></span>
    </section>
    <div class="table-panel panel-card commission-table"><div class="table-wrap"><table>
      <thead><tr><th>Commission reference</th><th>Agent</th><th>Booking</th><th>Customer</th><th>Project / plot</th><th>Net snapshot</th><th>Rate</th><th>Original amount</th><th>Approval</th><th>Approved payable</th><th>Paid</th><th>Offsets</th><th>Unpaid reversal</th><th>Recovery due</th><th>Recovered</th><th>Recovery outstanding</th></tr></thead>
      <tbody id="commissions-table-body"><tr><td class="table-empty" colspan="16">Loading commission records…</td></tr></tbody>
    </table></div></div>`;
  renderCommissionRows(context);
}

function renderCommissionRows(context = {}) {
  const body = document.querySelector("#commissions-table-body");
  if (!body) return;
  const commissions = context.commissions || appState.commissions;
  const bookings = context.bookings || appState.bookings;
  const projects = context.projects || appState.projects;
  const plots = context.plots || appState.plots;
  const agents = context.agents || appState.agents;
  const agentNames = new Map(agents.map((agent) => [agent.id, agent.name]));
  const term = (document.querySelector("#commission-search")?.value || "").trim().toLowerCase();
  const agentFilter = document.querySelector("#commission-agent-filter")?.value || "";
  const approvalFilter = document.querySelector("#commission-approval-filter")?.value || "";
  const bookingFilter = document.querySelector("#commission-booking-filter")?.value || "";
  const rows = commissions.map((commission) => {
    const related = commissionRelatedData(commission, context);
    return { ...commission, ...related, agentName: commission.agent_name || agentNames.get(commission.agent_id) || "Unknown agent" };
  }).filter((item) => (!agentFilter || item.agent_id === agentFilter) &&
    (!approvalFilter || item.approval_status === approvalFilter) &&
    (!bookingFilter || item.booking_status === bookingFilter) &&
    `${item.id} ${item.agentName} ${item.booking_id} ${item.customerName} ${item.projectName} ${item.plotNumber}`.toLowerCase().includes(term));
  body.innerHTML = rows.length ? rows.map((item) => `<tr>
    <td><button class="table-link" type="button" data-action="commission-detail" data-id="${esc(item.id)}">${esc(item.id.slice(0, 8))}</button></td>
    <td><button class="table-link" type="button" data-action="agent-detail" data-id="${esc(item.agent_id)}">${esc(item.agentName)}</button></td>
    <td><button class="table-link" type="button" data-action="booking-detail" data-id="${esc(item.booking_id)}">${esc(item.booking_id.slice(0, 8))}</button></td>
    <td>${esc(item.customerName)}</td><td>${esc(item.projectName)} · ${esc(item.plotNumber)}</td>
    <td>${formatCurrency(item.net_booking_value)}</td><td>${esc(item.rate_snapshot)}%</td><td>${formatCurrency(item.commission_amount)}</td>
    <td>${statusBadge(item.approval_status)}</td><td>${formatCurrency(item.approved_payable)}</td><td>${formatCurrency(item.paid_total)}</td>
    <td>${formatCurrency(item.offset_total)}</td><td>${formatCurrency(item.unpaid_reversal_total)}</td>
    <td>${formatCurrency(item.recovery_due)}</td><td>${formatCurrency(item.recovery_settled)}</td><td>${formatCurrency(item.recovery_outstanding)}</td>
  </tr>`).join("") : '<tr><td class="table-empty" colspan="16">No commission records match these filters.</td></tr>';
  const count = document.querySelector("#commission-result-count");
  if (count) count.textContent = `${formatCount(rows.length)} commission cases`;
}

function eligibleOffsetTargets(recoveryCase, commissions = appState.commissions) {
  return commissions.filter((item) =>
    item.id !== recoveryCase.id &&
    item.agent_id === recoveryCase.agent_id &&
    item.booking_status === "CONFIRMED" &&
    item.approval_status === "APPROVED" &&
    (moneyMinorUnits(item.approved_payable) || 0n) > 0n
  );
}

async function loadCommissionDetail(commissionId) {
  const [context, commission] = await Promise.all([
    loadCommissionContext(),
    apiRequest(`${API.commissions}/${encodeURIComponent(commissionId)}`)
  ]);
  const related = commissionRelatedData(commission, context);
  const booking = related.booking;
  if (!booking) throw new Error("The related booking was not found.");
  appState.currentCommission = commission;
  const agent = context.agents.find((item) => item.id === commission.agent_id);
  const approvedPayable = moneyMinorUnits(commission.approved_payable) || 0n;
  const recoveryOutstanding = moneyMinorUnits(commission.recovery_outstanding) || 0n;
  const activeCommission = commission.booking_status === "CONFIRMED";
  const approvalForm = activeCommission && commission.approval_status === "PENDING"
    ? `<section class="panel-card form-panel finance-action-panel"><div class="form-intro"><h2>Commission approval</h2><p>Only a pending commission for an active confirmed booking can be decided.</p></div>
        <form data-form="commission-approval" data-commission-id="${esc(commission.id)}">
          <div class="commercial-form-grid">
            <label class="field"><span>Decision <b>Required</b></span><select name="decision" required><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label>
            <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
            <label class="field field-span"><span>Reason <small>Optional for approval; required for rejection</small></span><textarea name="reason" rows="2" maxlength="1000"></textarea></label>
          </div>
          <div class="form-alert" data-form-alert role="alert" hidden></div>
          <div class="form-actions"><button class="button button-primary" type="submit">Record decision</button></div>
        </form></section>`
    : "";
  const payoutForm = activeCommission && commission.approval_status === "APPROVED" && approvedPayable > 0n
    ? `<section class="panel-card form-panel finance-action-panel"><div class="form-intro"><h2>Record commission payout</h2><p>Remaining approved payable: <strong>${formatCurrency(commission.approved_payable)}</strong>. This records a payout event only; it does not transfer money.</p></div>
        <form data-form="commission-payout" data-commission-id="${esc(commission.id)}">
          <div class="commercial-form-grid">
            <label class="field"><span>Payout amount (INR) <b>Required</b></span><input name="amount" type="number" min="0.01" step="0.01" required></label>
            <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
            <label class="field field-span"><span>Reason / reference note <small>Optional; API stores this as reason</small></span><textarea name="reason" rows="2" maxlength="1000"></textarea></label>
          </div>
          <div class="form-alert" data-form-alert role="alert" hidden></div>
          <div class="form-actions"><button class="button button-primary" type="submit">Record payout event</button></div>
        </form></section>`
    : "";
  const repaymentForm = !activeCommission && recoveryOutstanding > 0n
    ? `<section class="panel-card form-panel finance-action-panel"><div class="form-intro"><h2>Record recovery repayment</h2><p>Outstanding recovery: <strong>${formatCurrency(commission.recovery_outstanding)}</strong>. Record repayment only after it has actually been received.</p></div>
        <form data-form="commission-repayment" data-commission-id="${esc(commission.id)}">
          <div class="commercial-form-grid">
            <label class="field"><span>Repayment amount (INR) <b>Required</b></span><input name="amount" type="number" min="0.01" step="0.01" required></label>
            <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
            <label class="field field-span"><span>Reason / reference note <small>Optional; API stores this as reason</small></span><textarea name="reason" rows="2" maxlength="1000"></textarea></label>
          </div>
          <div class="form-alert" data-form-alert role="alert" hidden></div>
          <div class="form-actions"><button class="button button-primary" type="submit">Record repayment</button></div>
        </form></section>`
    : "";
  const offsetTargets = !activeCommission && recoveryOutstanding > 0n
    ? eligibleOffsetTargets(commission, context.commissions)
    : [];
  const offsetOptions = offsetTargets.map((target) => {
    const targetRelated = commissionRelatedData(target, context);
    return `<option value="${esc(target.id)}" data-payable="${esc(target.approved_payable)}">${esc(target.id.slice(0, 8))} · ${esc(targetRelated.customerName)} · ${esc(targetRelated.projectName)} / ${esc(targetRelated.plotNumber)} · payable ${formatCurrency(target.approved_payable)}</option>`;
  }).join("");
  const offsetForm = !activeCommission && recoveryOutstanding > 0n && offsetTargets.length
    ? `<section class="panel-card form-panel finance-action-panel"><div class="form-intro"><h2>Offset recovery against future approved commission</h2><p>Only active, approved commissions for ${esc(agent ? agent.name : commission.agent_name)} are eligible. The backend applies both ledger entries atomically.</p></div>
        <form data-form="commission-offset" data-commission-id="${esc(commission.id)}" data-recovery-outstanding="${esc(commission.recovery_outstanding)}">
          <div class="commercial-form-grid">
            <label class="field field-span"><span>Eligible future commission <b>Required</b></span><select name="future_commission_id" required>${offsetOptions}</select></label>
            <label class="field"><span>Offset amount (INR) <b>Required</b></span><input name="amount" type="number" min="0.01" step="0.01" required></label>
            <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
            <label class="field field-span"><span>Reason <small>Optional</small></span><textarea name="reason" rows="2" maxlength="1000"></textarea></label>
          </div>
          <div class="offset-preview" data-offset-preview role="status" aria-live="polite"></div>
          <div class="form-alert" data-form-alert role="alert" hidden></div>
          <div class="form-actions"><button class="button button-primary" type="submit">Record linked offset</button></div>
        </form></section>`
    : !activeCommission && recoveryOutstanding > 0n
      ? `<section class="panel-card detail-panel commercial-card"><h2>Future commission offset</h2><p class="page-note">No active approved payable is currently available for this agent. Repayment remains available for the outstanding recovery.</p></section>`
      : "";
  const bookingActions = `<div class="commercial-detail-actions">
    <button class="button button-small" type="button" data-action="agent-detail" data-id="${esc(commission.agent_id)}">View agent</button>
    <button class="button button-quiet" type="button" data-action="booking-detail" data-id="${esc(booking.id)}">View booking</button>
    <button class="button button-quiet" type="button" data-action="back-commissions">Back to commissions</button>
  </div>`;
  main.innerHTML = `${pageHeader(`Commission ${commission.id.slice(0, 8)}`, `${commission.agent_name} · ${labelFor(commission.approval_status)} approval`,
    bookingActions)}
    <div class="commercial-columns commission-detail-columns">
      <div>
        <section class="panel-card detail-panel commercial-card"><div class="panel-heading"><div><h2>Immutable commission snapshot</h2><p>Captured at booking confirmation; current rates do not recalculate it.</p></div>${statusBadge(commission.approval_status)}</div>
          <dl class="detail-grid">
            <div><dt>Agent</dt><dd><button class="table-link" type="button" data-action="agent-detail" data-id="${esc(commission.agent_id)}">${esc(commission.agent_name)}</button></dd></div>
            <div><dt>Booking</dt><dd><button class="table-link" type="button" data-action="booking-detail" data-id="${esc(booking.id)}">${esc(booking.id.slice(0, 8))}</button></dd></div>
            <div><dt>Customer</dt><dd>${esc(booking.customer_name)}</dd></div>
            <div><dt>Project / plot</dt><dd>${esc(related.projectName)} · ${esc(related.plotNumber)}</dd></div>
            <div><dt>Booking status</dt><dd>${statusBadge(commission.booking_status)}</dd></div>
            <div><dt>Net booking value snapshot</dt><dd>${formatCurrency(commission.net_booking_value)}</dd></div>
            <div><dt>Commission rate snapshot</dt><dd>${esc(commission.rate_snapshot)}%</dd></div>
            <div><dt>Original commission amount</dt><dd>${formatCurrency(commission.commission_amount)}</dd></div>
            <div><dt>Quotation version</dt><dd>${esc(booking.quote_id.slice(0, 8))} · v${formatCount(booking.quote_version)}</dd></div>
            <div><dt>Current agent rate</dt><dd>${agent && agent.commission_rate !== null ? `${esc(agent.commission_rate)}% agent-specific` : "Current default rate"}</dd></div>
          </dl>
        </section>
        <section class="panel-card detail-panel commercial-card"><h2>Approval, payout and recovery balances</h2>
          <dl class="detail-grid">
            <div><dt>Approval status</dt><dd>${statusBadge(commission.approval_status)}</dd></div>
            <div><dt>Approved payable remaining</dt><dd>${formatCurrency(commission.approved_payable)}</dd></div>
            <div><dt>Amount paid</dt><dd>${formatCurrency(commission.paid_total)}</dd></div>
            <div><dt>Offset against payable</dt><dd>${formatCurrency(commission.offset_total)}</dd></div>
            <div><dt>Unpaid commission reversed</dt><dd>${formatCurrency(commission.unpaid_reversal_total)}</dd></div>
            <div><dt>Original recovery due</dt><dd>${formatCurrency(commission.recovery_due)}</dd></div>
            <div><dt>Recovery settled</dt><dd>${formatCurrency(commission.recovery_settled)}</dd></div>
            <div><dt>Recovery outstanding</dt><dd>${formatCurrency(commission.recovery_outstanding)}</dd></div>
          </dl>
        </section>
        <p class="commercial-note warning">Commission event rows, decision actor/reason, payout date, and payout reference are not returned by the current commission API. The API records action timestamps and actor/reason where submitted; this screen shows only the authoritative aggregate balances.</p>
        <p class="page-note">A recorded payout or repayment is a ledger entry; it does not initiate or verify a bank/payment transfer. Booking cancellation does not imply a customer advance refund.</p>
      </div>
      <div>
        ${approvalForm}
        ${payoutForm}
        ${repaymentForm}
        ${offsetForm}
      </div>
    </div>`;
  const offset = main.querySelector('[data-form="commission-offset"]');
  if (offset) {
    const payable = offset.querySelector('select[name="future_commission_id"] option:checked')?.dataset.payable;
    const initial = [commission.recovery_outstanding, payable].filter(Boolean)
      .sort((left, right) => (moneyMinorUnits(left) || 0n) < (moneyMinorUnits(right) || 0n) ? -1 : 1)[0];
    if (initial) offset.elements.namedItem("amount").value = initial;
    updateOffsetPreview(offset);
  }
}

async function loadCommercialContext() {
  const [projectResult, plotResult, customerResult, leadResult, agentResult, settingsResult] =
    await Promise.all([
      apiRequest(API.projects),
      apiRequest(API.plots),
      apiRequest(API.customers),
      apiRequest(API.leads),
      apiRequest(API.agents),
      apiRequest(API.settings)
    ]);
  appState.projects = projectResult.projects || [];
  appState.plots = plotResult.plots || [];
  appState.customers = customerResult.customers || [];
  appState.leads = leadResult.leads || [];
  appState.agents = (agentResult.agents || []).filter((agent) => agent.active);
  applySettings(settingsResult.settings || {});
}

function projectNameForPlot(plotId) {
  const plot = appState.plots.find((item) => item.id === plotId);
  const project = plot && appState.projects.find((item) => item.id === plot.project_id);
  return project ? project.name : "Unknown project";
}

function quoteCustomerName(quote) {
  const customer = appState.customers.find((item) => item.id === quote.customer_id);
  return customer ? customer.full_name : "Unknown customer";
}

function quoteLeadName(quote) {
  const lead = appState.leads.find((item) => item.id === quote.lead_id);
  return lead ? `${lead.customer_name || quoteCustomerName(quote)} · ${lead.source}` : "Unknown lead";
}

function quoteApprovalLabel(quote) {
  if (!quote.required_approval_role) return "Not required";
  if (quote.approval && quote.approval.decision === "APPROVED") return "Approved";
  if (quote.approval && quote.approval.decision === "REJECTED") return "Rejected";
  return `Pending ${labelFor(quote.required_approval_role)}`;
}

function settingsPolicyText() {
  const manager = appState.settings.discount_manager_threshold;
  const owner = appState.settings.discount_owner_threshold;
  const maximum = appState.settings.discount_maximum;
  if ([manager, owner, maximum].some((value) => value === undefined)) {
    return "Discount approval thresholds are available from the settings API but could not be displayed.";
  }
  return `Current policy: 0–${manager}% no approval; above ${manager}%–${owner}% manager approval; above ${owner}%–${maximum}% owner approval; above ${maximum}% rejected.`;
}

function quoteThresholdMarkup() {
  return `<div class="quote-policy" aria-label="Current discount thresholds">
    <span>Manager: ${esc(appState.settings.discount_manager_threshold)}%</span>
    <span>Owner: ${esc(appState.settings.discount_owner_threshold)}%</span>
    <span>Maximum: ${esc(appState.settings.discount_maximum)}%</span>
  </div>`;
}

async function loadQuotationsPage() {
  const [quoteResult] = await Promise.all([apiRequest(API.quotes), loadCommercialContext()]);
  appState.quotations = quoteResult.quotations || [];
  const statuses = [...new Set(appState.quotations.map((quote) => quote.status))].sort();
  const customers = [...new Set(appState.quotations.map((quote) => quote.customer_id))]
    .map((id) => appState.customers.find((customer) => customer.id === id))
    .filter(Boolean);
  const projects = [...new Set(appState.quotations.map((quote) => {
    const plot = appState.plots.find((item) => item.id === quote.plot_id);
    return plot && plot.project_id;
  }))].filter(Boolean).map((id) => appState.projects.find((project) => project.id === id)).filter(Boolean);
  main.innerHTML = `${pageHeader("Quotations", "Create immutable price versions and route discounts using the configured policy.",
    '<button class="button button-primary" type="button" data-action="quote-create">Create quotation</button>')}
    <p class="commercial-note">${esc(settingsPolicyText())} The current settings apply to new versions; each quotation version's approval route is determined by its backend snapshot.</p>
    <section class="section-block commercial-card" aria-labelledby="approval-queue-heading">
      <div class="section-heading"><div><h2 id="approval-queue-heading">Discount approval workspace</h2><p>Decisions apply to the exact issued quotation version. Role and actor labels are local workflow attribution, not authentication.</p></div></div>
      <div id="approval-queue"></div>
    </section>
    <section class="filter-panel module-filters" aria-label="Quotation filters">
      <label class="filter-control"><span>Status</span><select id="quote-status-filter">${optionList(statuses, "", "All statuses")}</select></label>
      <label class="filter-control"><span>Customer</span><select id="quote-customer-filter"><option value="">All customers</option>${customers.map((customer) => `<option value="${esc(customer.id)}">${esc(customer.full_name)}</option>`).join("")}</select></label>
      <label class="filter-control"><span>Project</span><select id="quote-project-filter"><option value="">All projects</option>${projects.map((project) => `<option value="${esc(project.id)}">${esc(project.name)}</option>`).join("")}</select></label>
      <label class="search-field inventory-search"><span class="visually-hidden">Search quotations</span><span aria-hidden="true">⌕</span><input id="quote-search" type="search" placeholder="Search reference, customer or plot…" autocomplete="off"></label>
      <span class="result-count" id="quote-result-count"></span>
    </section>
    ${tableShell(
      `${sortHeader("Quotation", "id", "quotations")}${sortHeader("Customer", "customer_name", "quotations")}${sortHeader("Project / plot", "plot_number", "quotations")}${sortHeader("Version", "version", "quotations")}${sortHeader("Discount", "discount_percent", "quotations")}${sortHeader("Net booking value", "agreed_base_price", "quotations")}<th>Approval</th><th>Status</th><th>Action</th>`,
      "quotes-table-body", "No quotations match these filters.", 9
    )}`;
  renderApprovalQueue();
  renderQuotationRows();
}

function renderApprovalQueue() {
  const container = document.querySelector("#approval-queue");
  if (!container) return;
  const pending = appState.quotations.filter((quote) =>
    quote.status === "ISSUED" && quote.required_approval_role &&
    (!quote.approval || quote.approval.decision !== "REJECTED")
  );
  if (!pending.length) {
    container.innerHTML = '<div class="empty-state"><strong>No pending discount decisions</strong><span>Issued versions requiring approval will appear here.</span></div>';
    return;
  }
  container.innerHTML = `<div class="table-wrap commercial-table"><table><thead><tr><th>Quotation</th><th>Customer / plot</th><th>Version</th><th>Original price</th><th>Discount</th><th>Discount amount</th><th>Agreed price</th><th>Required role</th><th>Decision</th></tr></thead>
    <tbody>${pending.map((quote) => `<tr><td><button class="table-link" type="button" data-action="quote-detail" data-id="${esc(quote.id)}">${esc(quote.id.slice(0, 8))}</button></td>
      <td>${esc(quoteCustomerName(quote))} · ${esc(quote.plot_number)}</td><td>v${formatCount(quote.version)}</td>
      <td>${formatCurrency(quote.list_base_price)}</td><td>${esc(quote.discount_percent)}%</td>
      <td>${formatCurrency(Number(quote.list_base_price) - Number(quote.agreed_base_price))}</td><td>${formatCurrency(quote.agreed_base_price)}</td>
      <td>${statusBadge(quote.required_approval_role)}</td><td>${statusBadge(quoteApprovalLabel(quote))}</td></tr>`).join("")}</tbody></table></div>`;
}

function renderQuotationRows() {
  const body = document.querySelector("#quotes-table-body");
  if (!body) return;
  const status = document.querySelector("#quote-status-filter").value;
  const customerId = document.querySelector("#quote-customer-filter").value;
  const projectId = document.querySelector("#quote-project-filter").value;
  const term = document.querySelector("#quote-search").value.trim().toLowerCase();
  const rows = appState.quotations.map((quote) => ({
    ...quote,
    customer_name: quoteCustomerName(quote),
    project_id: appState.plots.find((plot) => plot.id === quote.plot_id)?.project_id || "",
    project_name: projectNameForPlot(quote.plot_id)
  })).filter((quote) =>
    (!status || quote.status === status) &&
    (!customerId || quote.customer_id === customerId) &&
    (!projectId || quote.project_id === projectId) &&
    `${quote.id} ${quote.customer_name} ${quote.plot_number} ${quote.project_name}`.toLowerCase().includes(term)
  );
  const sorted = sortedRows(rows, "quotations");
  body.innerHTML = sorted.length ? sorted.map((quote) => `<tr>
    <td><button class="table-link" type="button" data-action="quote-detail" data-id="${esc(quote.id)}">${esc(quote.id.slice(0, 8))}</button></td>
    <td>${esc(quote.customer_name)}</td><td>${esc(quote.project_name)} · ${esc(quote.plot_number)}</td>
    <td>v${formatCount(quote.version)}</td><td>${esc(quote.discount_percent)}%</td>
    <td>${formatCurrency(quote.agreed_base_price)}</td><td>${statusBadge(quoteApprovalLabel(quote))}</td>
    <td>${statusBadge(quote.status)}</td><td><button class="button button-small" type="button" data-action="quote-detail" data-id="${esc(quote.id)}">Details</button></td>
  </tr>`).join("") : '<tr><td class="table-empty" colspan="9">No quotations match these filters.</td></tr>';
  document.querySelector("#quote-result-count").textContent = `${formatCount(rows.length)} quotations`;
}

function policyRole(discount) {
  const value = Number(discount);
  if (!Number.isFinite(value)) return "Enter a valid discount.";
  const manager = Number(appState.settings.discount_manager_threshold);
  const owner = Number(appState.settings.discount_owner_threshold);
  const maximum = Number(appState.settings.discount_maximum);
  if (value > maximum) return "Rejected by configured maximum";
  if (value > owner) return "Owner approval";
  if (value > manager) return "Sales manager approval";
  return "No approval required";
}

function quoteFormMarkup(quote, params) {
  const isRevision = Boolean(quote);
  const title = isRevision ? `Revise quotation ${quote.id.slice(0, 8)}` : "Create quotation";
  const subtitle = isRevision
    ? `Create a new immutable version from v${quote.version}. Earlier versions and decisions remain unchanged.`
    : "Select a lead, its customer and an available plot to create a price snapshot.";
  const leadOptions = appState.leads.map((lead) =>
    `<option value="${esc(lead.id)}"${quote && quote.lead_id === lead.id ? " selected" : ""}>${esc(lead.customer_name || "Customer")} · ${esc(lead.source)}</option>`
  ).join("");
  const customerOptions = quote
    ? appState.customers.filter((customer) => customer.id === quote.customer_id)
      .map((customer) => `<option value="${esc(customer.id)}" selected>${esc(customer.full_name)}</option>`).join("")
    : '<option value="">Select lead first</option>';
  const plotOptions = appState.plots.filter((plot) =>
    (plot.active && plot.availability === "AVAILABLE") || (quote && plot.id === quote.plot_id)
  ).map((plot) => {
    const project = appState.projects.find((item) => item.id === plot.project_id);
    const selected = quote ? quote.plot_id === plot.id : params.plotId === plot.id;
    return `<option value="${esc(plot.id)}" data-base-price="${esc(quote && quote.plot_id === plot.id ? quote.list_base_price : plot.base_price)}"${selected ? " selected" : ""}>${esc(project ? project.name : "Project")} · ${esc(plot.plot_number)} · ${esc(plot.availability)}</option>`;
  }).join("");
  const basePrice = quote ? quote.list_base_price : "";
  const revisionFields = isRevision
    ? `<input type="hidden" name="lead_id" value="${esc(quote.lead_id)}"><input type="hidden" name="customer_id" value="${esc(quote.customer_id)}"><input type="hidden" name="plot_id" value="${esc(quote.plot_id)}">`
    : "";
  return `${pageHeader(title, subtitle, `<button class="button button-quiet" type="button" data-action="back-quotations">Back to quotations</button>`)}
    <section class="panel-card form-panel"><form data-form="quote-create"${quote ? ` data-quote-id="${esc(quote.id)}" data-base-price="${esc(quote.list_base_price)}"` : ""}>
      <div class="form-intro"><h2>Quotation details</h2><p>${isRevision ? "Versioned price details" : "Choose the lead/customer relationship and an active plot."}</p></div>
      ${quoteThresholdMarkup()}
      <p class="commercial-note">${esc(settingsPolicyText())} The backend applies these configured rules and records the applicable thresholds in each new version.</p>
      ${revisionFields}
      <div class="commercial-form-grid">
        ${isRevision ? `<label class="field"><span>Lead and customer</span><input value="${esc(quoteLeadName(quote))} · ${esc(quoteCustomerName(quote))}" readonly></label>
          <label class="field"><span>Plot</span><input value="${esc(projectNameForPlot(quote.plot_id))} · ${esc(quote.plot_number)}" readonly></label>` :
          `<label class="field"><span>Lead <b>Required</b></span><select id="quote-lead" name="lead_id" required><option value="">Select a lead</option>${leadOptions}</select></label>
          <label class="field"><span>Customer <b>Required</b></span><select id="quote-customer" name="customer_id" required><option value="">Select lead first</option>${customerOptions}</select></label>
          <label class="field field-span"><span>Available plot <b>Required</b></span><select id="quote-plot" name="plot_id" required><option value="">Select a plot</option>${plotOptions}</select></label>`}
        <label class="field"><span>Discount percentage <b>Required</b></span><input id="quote-discount" name="discount_percent" type="number" min="0" max="99.99" step="0.01" required value="${esc(quote ? quote.discount_percent : "0")}"></label>
        <label class="field"><span>Tax amount <small>Separate from net booking value</small></span><input name="tax_amount" type="number" min="0" step="0.01" value="${esc(quote ? quote.tax_amount : "0")}"></label>
        <label class="field"><span>Statutory fees <small>Separate from net booking value</small></span><input name="statutory_fee_amount" type="number" min="0" step="0.01" value="${esc(quote ? quote.statutory_fee_amount : "0")}"></label>
      </div>
      <div class="commercial-preview">
        <div class="summary-item"><span>Base price</span><strong id="quote-base-preview">${basePrice ? formatCurrency(basePrice) : "Select a plot"}</strong></div>
        <div class="summary-item"><span>Agreed base / net booking value</span><strong id="quote-agreed-preview">—</strong></div>
        <div class="summary-item"><span>Required approval</span><strong id="quote-role-preview">—</strong></div>
      </div>
      <p class="page-note">Net booking value is the discounted agreed base price. Tax and statutory fees are shown separately and do not enter advance or commission calculations. Backend calculation is authoritative.</p>
      <div class="form-alert" data-form-alert role="alert" hidden></div>
      <div class="form-actions"><button class="button button-primary" type="submit">${isRevision ? "Create revised version" : "Create quotation"}</button><button class="button button-quiet" type="button" data-action="back-quotations">Cancel</button></div>
    </form></section>`;
}

async function loadQuoteForm(params = {}) {
  await loadCommercialContext();
  const quote = params.quoteId ? await apiRequest(`${API.quotes}/${encodeURIComponent(params.quoteId)}`) : null;
  main.innerHTML = quoteFormMarkup(quote, params);
  updateQuotePreview();
}

function updateQuotePreview() {
  const form = document.querySelector('[data-form="quote-create"]');
  if (!form) return;
  let base = form.dataset.quoteId ? Number(form.dataset.basePrice) : 0;
  if (!form.dataset.quoteId) {
    const plotOption = form.elements.namedItem("plot_id")?.selectedOptions[0];
    base = Number(plotOption && plotOption.dataset.basePrice) || 0;
  }
  const discount = Number(form.elements.namedItem("discount_percent").value);
  const agreed = Number.isFinite(base) && Number.isFinite(discount) ? (base * (1 - discount / 100)) : NaN;
  document.querySelector("#quote-base-preview").textContent = base > 0 ? formatCurrency(base) : "Select a plot";
  document.querySelector("#quote-agreed-preview").textContent =
    base > 0 && Number.isFinite(agreed) ? formatCurrency(agreed) : "—";
  document.querySelector("#quote-role-preview").textContent = policyRole(form.elements.namedItem("discount_percent").value);
}

async function loadQuoteDetail(params = {}) {
  const [quoteResult] = await Promise.all([apiRequest(API.quotes), loadCommercialContext()]);
  appState.quotations = quoteResult.quotations || [];
  const latest = appState.quotations.find((item) => item.id === params.quoteId);
  if (!latest) throw new Error("Quotation was not found.");
  const versions = await Promise.all(Array.from({ length: Number(latest.version) }, (_, index) =>
    apiRequest(`${API.quotes}/${encodeURIComponent(latest.id)}?version=${index + 1}`)
  ));
  const quote = versions.find((item) => item.version === Number(params.version || latest.version));
  if (!quote) throw new Error("Quotation version was not found.");
  appState.currentQuote = quote;
  const isLatest = quote.version === latest.version;
  const canDecide = quote.status === "ISSUED" && quote.required_approval_role && !quote.approval;
  const canAccept = quote.status === "ISSUED" &&
    (!quote.required_approval_role || (quote.approval && quote.approval.decision === "APPROVED"));
  const actions = `<div class="commercial-detail-actions">
    ${quote.status === "ACCEPTED" ? `<button class="button button-primary" type="button" data-action="booking-create" data-id="${esc(quote.id)}" data-version="${quote.version}">Create booking request</button>` : ""}
    ${isLatest && quote.status !== "REJECTED" ? `<button class="button button-small" type="button" data-action="quote-revise" data-id="${esc(quote.id)}">Create revised version</button>` : ""}
    <button class="button button-quiet" type="button" data-action="back-quotations">Back to quotations</button>
  </div>`;
  main.innerHTML = `${pageHeader(`Quotation ${quote.id.slice(0, 8)} · v${quote.version}`, `Created ${formatDateTime(quote.created_at)} · ${quoteCustomerName(quote)}`, actions)}
    <div class="commercial-columns">
      <div>
        <section class="panel-card detail-panel commercial-card"><div class="panel-heading"><div><h2>Immutable quotation snapshot</h2><p>Pricing and policy route stored by the backend for this version.</p></div>${statusBadge(quote.status)}</div>
          <dl class="detail-grid">
            <div><dt>Customer</dt><dd>${esc(quoteCustomerName(quote))}</dd></div><div><dt>Lead</dt><dd>${esc(quoteLeadName(quote))}</dd></div>
            <div><dt>Project</dt><dd>${esc(projectNameForPlot(quote.plot_id))}</dd></div><div><dt>Plot</dt><dd>${esc(quote.plot_number)} · ${esc(quote.location)}</dd></div>
            <div><dt>Property</dt><dd>${esc(quote.property_type)} · ${esc(quote.area_sqft)} sq ft</dd></div>
            <div><dt>Price / sq ft</dt><dd>${formatCurrency(quote.price_per_sqft)}</dd></div>
            <div><dt>Original base price</dt><dd>${formatCurrency(quote.list_base_price)}</dd></div>
            <div><dt>Discount</dt><dd>${esc(quote.discount_percent)}% · ${formatCurrency(Number(quote.list_base_price) - Number(quote.agreed_base_price))}</dd></div>
            <div><dt>Agreed base price / net booking value</dt><dd>${formatCurrency(quote.agreed_base_price)}</dd></div>
            <div><dt>Tax (excluded from net)</dt><dd>${formatCurrency(quote.tax_amount)}</dd></div>
            <div><dt>Statutory fees (excluded from net)</dt><dd>${formatCurrency(quote.statutory_fee_amount)}</dd></div>
            <div><dt>Required approval</dt><dd>${quote.required_approval_role ? labelFor(quote.required_approval_role) : "None"}</dd></div>
            <div><dt>Approval decision</dt><dd>${statusBadge(quoteApprovalLabel(quote))}</dd></div>
            ${quote.approval ? `<div><dt>Decision actor and time</dt><dd>${esc(quote.approval.actor_label)} · ${esc(formatDateTime(quote.approval.decided_at))}</dd></div><div><dt>Decision reason</dt><dd>${esc(quote.approval.reason || "No reason recorded")}</dd></div>` : ""}
          </dl>
        </section>
        ${canDecide ? `<section class="panel-card form-panel commercial-card"><div class="form-intro"><h2>Discount approval decision</h2><p>Decision is recorded against quotation ${esc(quote.id.slice(0, 8))}, version ${quote.version} only.</p></div>
          <p class="commercial-note warning">Selecting a role or actor is local workflow attribution only. It does not authenticate or authorize a real person.</p>
          <form data-form="quote-approval" data-quote-id="${esc(quote.id)}" data-version="${quote.version}">
            <div class="commercial-form-grid">
              <label class="field"><span>Approval role <b>Required</b></span><select name="role" required><option value="MANAGER"${quote.required_approval_role === "MANAGER" ? " selected" : ""}>Sales manager</option><option value="OWNER"${quote.required_approval_role === "OWNER" ? " selected" : ""}>Owner</option></select></label>
              <label class="field"><span>Actor label <b>Required</b></span><input name="actor_label" required maxlength="100" value="Local demo operator"></label>
              <label class="field"><span>Decision <b>Required</b></span><select name="decision" required><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label>
              <label class="field"><span>Reason <small>Optional</small></span><input name="reason" maxlength="1000"></label>
            </div><div class="form-alert" data-form-alert role="alert" hidden></div>
            <div class="form-actions"><button class="button button-primary" type="submit">Record decision</button></div>
          </form>
        </section>` : ""}
        ${canAccept ? `<section class="panel-card detail-panel commercial-card"><h2>Accept quotation</h2><p class="page-subtitle">Acceptance applies to v${quote.version} and is required before a booking request can be created.</p><button class="button button-primary" type="button" data-action="quote-accept" data-id="${esc(quote.id)}" data-version="${quote.version}">Accept this version</button></section>` : ""}
      </div>
      <aside class="panel-card detail-panel commercial-card"><h2>Version history</h2><p class="page-subtitle">Older versions and their decisions remain unchanged.</p>
        <div class="version-list">${[...versions].reverse().map((version) => `<article class="version-item"><div><strong>Version ${version.version}</strong>${statusBadge(version.status)}<span class="result-count">${esc(version.discount_percent)}% discount</span></div>
          <button class="button button-small" type="button" data-action="quote-version" data-id="${esc(quote.id)}" data-version="${version.version}">${version.version === quote.version ? "Viewing" : "Inspect"}</button></article>`).join("")}</div>
      </aside>
    </div>`;
}

function bookingProjectId(booking) {
  const plot = appState.plots.find((item) => item.id === booking.plot_id);
  return plot ? plot.project_id : "";
}

async function loadBookingsPage() {
  const [bookingResult] = await Promise.all([apiRequest(API.bookings), loadCommercialContext()]);
  appState.bookings = bookingResult.bookings || [];
  const statuses = [...new Set(appState.bookings.map((booking) => booking.status))].sort();
  main.innerHTML = `${pageHeader("Bookings", "Create draft requests, record advances and confirm or cancel using backend validation.",
    '<span class="local-indicator"><span class="indicator-dot"></span>Local demonstration</span>')}
    <p class="commercial-note">A draft does not reserve a plot. Confirmation is atomic and requires accepted quotation, applicable approval, sufficient received advance, and available inventory. Actor labels are not authentication.</p>
    <section class="filter-panel module-filters" aria-label="Booking filters">
      <label class="filter-control"><span>Status</span><select id="booking-status-filter">${optionList(statuses, "", "All statuses")}</select></label>
      <label class="filter-control"><span>Project</span><select id="booking-project-filter"><option value="">All projects</option>${appState.projects.map((project) => `<option value="${esc(project.id)}">${esc(project.name)}</option>`).join("")}</select></label>
      <label class="search-field inventory-search"><span class="visually-hidden">Search bookings</span><span aria-hidden="true">⌕</span><input id="booking-search" type="search" placeholder="Search customer, plot or reference…" autocomplete="off"></label>
      <span class="result-count" id="booking-result-count"></span>
    </section>
    ${tableShell(
      `${sortHeader("Booking", "id", "bookings")}${sortHeader("Customer", "customer_name", "bookings")}${sortHeader("Project / plot", "plot_number", "bookings")}${sortHeader("Quote version", "quote_version", "bookings")}${sortHeader("Agent", "agent_name", "bookings")}${sortHeader("Net value", "net_booking_value", "bookings")}${sortHeader("Advance received", "advances_received", "bookings")}<th>Status</th><th>Action</th>`,
      "bookings-table-body", "No booking requests match these filters.", 9
    )}`;
  renderBookingRows();
}

function renderBookingRows() {
  const body = document.querySelector("#bookings-table-body");
  if (!body) return;
  const status = document.querySelector("#booking-status-filter").value;
  const projectId = document.querySelector("#booking-project-filter").value;
  const term = document.querySelector("#booking-search").value.trim().toLowerCase();
  const rows = appState.bookings.filter((booking) =>
    (!status || booking.status === status) &&
    (!projectId || bookingProjectId(booking) === projectId) &&
    `${booking.id} ${booking.customer_name} ${booking.plot_number} ${booking.agent_name || ""}`.toLowerCase().includes(term)
  );
  const sorted = sortedRows(rows, "bookings");
  body.innerHTML = sorted.length ? sorted.map((booking) => `<tr>
    <td><button class="table-link" type="button" data-action="booking-detail" data-id="${esc(booking.id)}">${esc(booking.id.slice(0, 8))}</button></td>
    <td>${esc(booking.customer_name)}</td><td>${esc(projectNameForPlot(booking.plot_id))} · ${esc(booking.plot_number)}</td>
    <td>${esc(booking.quote_id.slice(0, 8))} · v${formatCount(booking.quote_version)}</td><td>${esc(booking.agent_name || "Unassigned")}</td>
    <td>${formatCurrency(booking.net_booking_value)}</td><td>${formatCurrency(booking.advances_received)}</td>
    <td>${statusBadge(booking.status)}</td><td><button class="button button-small" type="button" data-action="booking-detail" data-id="${esc(booking.id)}">Details</button></td>
  </tr>`).join("") : '<tr><td class="table-empty" colspan="9">No booking requests match these filters.</td></tr>';
  document.querySelector("#booking-result-count").textContent = `${formatCount(rows.length)} bookings`;
}

async function loadBookingForm(params = {}) {
  await loadCommercialContext();
  const quote = await apiRequest(`${API.quotes}/${encodeURIComponent(params.quoteId)}?version=${encodeURIComponent(params.version)}`);
  if (quote.status !== "ACCEPTED") throw new Error("A booking request can only be created from an accepted quotation version.");
  const lead = appState.leads.find((item) => item.id === quote.lead_id);
  const agentOptions = appState.agents.map((agent) =>
    `<option value="${esc(agent.id)}"${lead && lead.agent_id === agent.id ? " selected" : ""}>${esc(agent.name)}</option>`
  ).join("");
  main.innerHTML = `${pageHeader("Create booking request", "This creates a draft only; it does not reserve the plot.",
    `<button class="button button-quiet" type="button" data-action="quote-detail" data-id="${esc(quote.id)}" data-version="${quote.version}">Back to quotation</button>`)}
    <section class="panel-card form-panel"><div class="form-intro"><h2>Booking details</h2><p>Customer, plot, and quoted net value are fixed by the accepted version.</p></div>
      <p class="commercial-note">${esc(quoteCustomerName(quote))} · ${esc(projectNameForPlot(quote.plot_id))} · ${esc(quote.plot_number)} · quotation v${quote.version} · net ${formatCurrency(quote.agreed_base_price)}.</p>
      <form data-form="booking-create">
        <input type="hidden" name="quote_id" value="${esc(quote.id)}"><input type="hidden" name="quote_version" value="${quote.version}">
        <input type="hidden" name="lead_id" value="${esc(quote.lead_id)}">
        <div class="commercial-form-grid">
          <label class="field"><span>Sales owner <b>Required</b></span><input name="owner_label" required maxlength="100" value="${esc(lead ? lead.owner_label : "Local demo operator")}"></label>
          <label class="field"><span>Attributed agent <small>Optional</small></span><select name="agent_id"><option value="">No agent attribution</option>${agentOptions}</select></label>
        </div>
        <div class="form-alert" data-form-alert role="alert" hidden></div>
        <div class="form-actions"><button class="button button-primary" type="submit">Create draft booking</button><button class="button button-quiet" type="button" data-action="back-quotations">Cancel</button></div>
      </form>
    </section>`;
}

function requiredAdvanceEstimate(netValue) {
  const amount = Number(netValue);
  const percent = Number(appState.settings.minimum_advance_percent);
  if (!Number.isFinite(amount) || !Number.isFinite(percent)) return null;
  return (amount * percent / 100).toFixed(2);
}

async function loadBookingDetail(bookingId) {
  const [booking, context] = await Promise.all([
    apiRequest(`${API.bookings}/${encodeURIComponent(bookingId)}`),
    loadCommercialContext()
  ]);
  const [quote, commissions] = await Promise.all([
    apiRequest(`${API.quotes}/${encodeURIComponent(booking.quote_id)}?version=${booking.quote_version}`),
    apiRequest(API.commissions)
  ]);
  appState.currentBooking = booking;
  appState.currentBookingQuote = quote;
  appState.bookings = [booking];
  appState.commissions = commissions.commissions || [];
  const commission = appState.commissions.find((item) => item.booking_id === booking.id);
  const plot = appState.plots.find((item) => item.id === booking.plot_id);
  const requiredAdvance = requiredAdvanceEstimate(booking.net_booking_value);
  const received = Number(booking.advances_received) || 0;
  const remaining = requiredAdvance === null ? null : Math.max(0, Number(requiredAdvance) - received).toFixed(2);
  const canConfirm = booking.status === "DRAFT";
  const actions = `<div class="commercial-detail-actions">
    ${booking.status === "DRAFT" ? `<button class="button button-primary" type="button" data-action="booking-confirm" data-id="${esc(booking.id)}">Review and confirm</button>` : ""}
    ${booking.status === "CONFIRMED" ? `<button class="button button-small" type="button" data-action="booking-cancel" data-id="${esc(booking.id)}">Cancel booking</button>` : ""}
    <button class="button button-quiet" type="button" data-action="back-bookings">Back to bookings</button>
  </div>`;
  main.innerHTML = `${pageHeader(`Booking ${booking.id.slice(0, 8)}`, `${booking.customer_name} · ${formatDateTime(booking.created_at)}`, actions)}
    <div class="commercial-columns">
      <div>
        <section class="panel-card detail-panel commercial-card"><div class="panel-heading"><div><h2>Booking overview</h2><p>Booking status and accepted quotation reference.</p></div>${statusBadge(booking.status)}</div>
          <dl class="detail-grid">
            <div><dt>Customer</dt><dd>${esc(booking.customer_name)}</dd></div><div><dt>Plot</dt><dd>${esc(projectNameForPlot(booking.plot_id))} · ${esc(booking.plot_number)}</dd></div>
            <div><dt>Current plot availability</dt><dd>${statusBadge(plot ? plot.availability : "UNKNOWN", plot ? plot.active : false)}</dd></div>
            <div><dt>Quotation version</dt><dd><button class="table-link" type="button" data-action="quote-detail" data-id="${esc(booking.quote_id)}" data-version="${booking.quote_version}">${esc(booking.quote_id.slice(0, 8))} · v${booking.quote_version}</button></dd></div>
            <div><dt>Approval status</dt><dd>${statusBadge(quoteApprovalLabel(quote))}</dd></div>
            <div><dt>Sales owner</dt><dd>${esc(booking.owner_label)}</dd></div><div><dt>Attributed agent</dt><dd>${esc(booking.agent_name || "None")}</dd></div>
            <div><dt>Net booking value</dt><dd>${formatCurrency(booking.net_booking_value)}</dd></div><div><dt>Booking created</dt><dd>${esc(formatDateTime(booking.created_at))}</dd></div>
            <div><dt>Confirmed at</dt><dd>${esc(formatDateTime(booking.confirmed_at))}</dd></div>
            ${booking.cancelled_at ? `<div><dt>Cancelled at</dt><dd>${esc(formatDateTime(booking.cancelled_at))}</dd></div><div><dt>Cancellation reason</dt><dd>${esc(booking.cancellation_reason || "—")}</dd></div>` : ""}
          </dl>
          ${booking.status === "DRAFT" && (!plot || !plot.active || plot.availability !== "AVAILABLE") ? `<p class="commercial-note warning">The plot is currently not active and available. Backend confirmation will remain blocked unless availability is restored.</p>` : ""}
        </section>
        ${commission ? `<section class="panel-card detail-panel commercial-card"><h2>Commission accrual snapshot</h2><p class="page-subtitle">This summary is read-only here. Manage commission decisions, payouts, reversals, and recoveries in the Commissions workspace.</p>
          <dl class="detail-grid"><div><dt>Agent</dt><dd>${esc(commission.agent_name)}</dd></div><div><dt>Rate snapshot</dt><dd>${esc(commission.rate_snapshot)}%</dd></div>
            <div><dt>Net basis snapshot</dt><dd>${formatCurrency(commission.net_booking_value)}</dd></div><div><dt>Commission accrued</dt><dd>${formatCurrency(commission.commission_amount)}</dd></div>
            <div><dt>Commission approval</dt><dd>${statusBadge(commission.approval_status)}</dd></div></dl></section>` : ""}
      </div>
      <div>
        <section class="panel-card detail-panel commercial-card"><h2>Advance receipts</h2>
          <p class="page-subtitle">Minimum advance: ${esc(appState.settings.minimum_advance_percent)}% of net booking value (current setting).</p>
          <div class="financial-summary"><div><span>Net booking value</span><strong>${formatCurrency(booking.net_booking_value)}</strong></div>
            <div><span>Required minimum (estimate)</span><strong>${requiredAdvance === null ? "—" : formatCurrency(requiredAdvance)}</strong></div>
            <div><span>Total received (backend)</span><strong>${formatCurrency(booking.advances_received)}</strong></div>
            <div><span>Remaining to minimum</span><strong>${remaining === null ? "—" : formatCurrency(remaining)}</strong></div></div>
          <p class="commercial-note warning">The existing API returns the authoritative aggregate received amount, but does not expose receipt-level history. Each successful submission is confirmed by its response; a persisted receipt list is an API gap.</p>
          ${booking.status !== "CANCELLED" ? `<form data-form="advance-create" data-booking-id="${esc(booking.id)}">
            <div class="commercial-form-grid">
              <label class="field"><span>Amount received <b>Required</b></span><input name="amount" type="number" min="0.01" step="0.01" required></label>
              <label class="field"><span>Payment method <b>Required</b></span><select name="method" required><option value="">Select method</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="UPI">UPI</option><option value="CHEQUE">Cheque</option></select></label>
              <label class="field"><span>Receipt date and time <b>Required</b></span><input name="received_at" type="datetime-local" required value="${esc(dateTimeLocalValue(new Date().toISOString()))}"></label>
              <label class="field"><span>Reference <small>Optional</small></span><input name="reference" maxlength="120"></label>
            </div><div class="form-alert" data-form-alert role="alert" hidden></div>
            <div class="form-actions"><button class="button button-primary" type="submit">Record received advance</button></div>
          </form>` : '<p class="page-note">No additional advance can be recorded on a cancelled booking.</p>'}
        </section>
        ${canConfirm ? `<section class="panel-card detail-panel commercial-card"><h2>Confirmation checks</h2><p class="page-subtitle">Final confirmation runs atomically in the backend; the values below are a review aid.</p>
          <p>${statusBadge(plot && plot.active && plot.availability === "AVAILABLE" ? "AVAILABLE" : "UNAVAILABLE")} Plot availability</p>
          <p>${statusBadge(quote.status)} Accepted quotation v${quote.version}</p>
          <p>${statusBadge(quote.required_approval_role ? quoteApprovalLabel(quote) : "APPROVAL_NOT_REQUIRED")} Discount approval</p>
          <p>${statusBadge(requiredAdvance !== null && received >= Number(requiredAdvance) ? "ADVANCE_SUFFICIENT" : "ADVANCE_INSUFFICIENT")} Minimum advance</p></section>` : ""}
        ${booking.status === "CONFIRMED" ? `<section class="panel-card detail-panel commercial-card"><h2>Cancellation</h2>
          <p class="commercial-note warning">Cancellation may release an active plot, reverse unpaid commission, or create recovery due for paid commission. It does not refund the customer advance.</p>
          <form data-form="booking-cancel" data-booking-id="${esc(booking.id)}" class="cancel-form">
            <label class="field"><span>Cancellation reason <b>Required</b></span><textarea name="reason" required maxlength="1000"></textarea></label>
            <div class="form-alert" data-form-alert role="alert" hidden></div>
            <button class="button button-small" type="submit">Cancel confirmed booking</button>
          </form></section>` : ""}
      </div>
    </div>`;
}

async function submitQuoteForm(form, data) {
  const body = {
    discount_percent: data.discount_percent,
    tax_amount: data.tax_amount || "0",
    statutory_fee_amount: data.statutory_fee_amount || "0"
  };
  let quote;
  if (form.dataset.quoteId) {
    quote = await apiRequest(`${API.quotes}/${encodeURIComponent(form.dataset.quoteId)}/versions`, {
      method: "POST",
      body
    });
  } else {
    Object.assign(body, { lead_id: data.lead_id, customer_id: data.customer_id, plot_id: data.plot_id });
    quote = await apiRequest(API.quotes, { method: "POST", body });
  }
  appState.quotations = [];
  notify(quote.status === "REJECTED"
    ? "Quotation recorded as rejected because its discount exceeds the configured maximum."
    : "Quotation version created.");
  await navigate("quote-detail", { quoteId: quote.id, version: quote.version });
}

async function submitBookingForm(form, data) {
  const booking = await apiRequest(API.bookings, {
    method: "POST",
    body: {
      quote_id: data.quote_id,
      quote_version: data.quote_version,
      owner_label: data.owner_label,
      lead_id: data.lead_id,
      agent_id: data.agent_id || null
    }
  });
  notify("Draft booking created. The plot remains available until confirmation.");
  await navigate("booking-detail", { bookingId: booking.id });
}

async function submitAdvanceForm(form, data) {
  const bookingId = form.dataset.bookingId;
  await apiRequest(`${API.bookings}/${encodeURIComponent(bookingId)}/advances`, {
    method: "POST",
    body: {
      amount: data.amount,
      method: data.method,
      received_at: data.received_at,
      reference: data.reference || ""
    }
  });
  notify(`Advance of ${formatCurrency(data.amount)} recorded.`);
  await navigate("booking-detail", { bookingId });
}

async function submitBookingCancelForm(form, data) {
  const bookingId = form.dataset.bookingId;
  const reason = String(data.reason || "").trim();
  if (!reason) {
    setFormAlert(form, "Enter a cancellation reason.");
    form.elements.namedItem("reason").focus();
    return;
  }
  const confirmed = await confirmDialog(
    "Cancelling this booking may release the plot if it remains active.\nUnpaid commission may be reversed; already-paid commission may become recovery due.\nThe customer advance is not refunded by this action.",
    "Confirm booking cancellation",
    "Cancel booking"
  );
  if (!confirmed) return;
  await apiRequest(`${API.bookings}/${encodeURIComponent(bookingId)}/cancel`, {
    method: "POST",
    body: { reason }
  });
  appState.bookings = [];
  notify("Booking cancelled. No customer advance refund was recorded.");
  await navigate("booking-detail", { bookingId });
}

function renderSortBody(view) {
  if (view === "projects") renderProjectRows();
  else if (view === "inventory") renderInventoryRows();
  else if (view === "customers") renderCustomerRows();
  else if (view === "leads") renderLeadRows();
  else if (view === "activities") renderActivitiesRows();
  else if (view === "quotations") renderQuotationRows();
  else if (view === "bookings") renderBookingRows();
  else if (view === "agents") renderAgentRows();
}

async function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  switch (action) {
    case "retry": await navigate(appState.view, appState.params); break;
    case "project-create": await navigate("project-form"); break;
    case "project-detail": await navigate("project-detail", { projectId: id }); break;
    case "project-inventory": await navigate("inventory", { projectId: id }); break;
    case "back-projects": await navigate("projects"); break;
    case "plot-create": await navigate("plot-form", { projectId: appState.inventoryFilters.project || "" }); break;
    case "plot-edit": await navigate("plot-form", { plotId: id }); break;
    case "back-inventory": await navigate("inventory"); break;
    case "customer-create": await navigate("customer-form"); break;
    case "customer-detail": await navigate("customer-detail", { customerId: id }); break;
    case "back-customers": await navigate("customers"); break;
    case "duplicate-view-customer": await navigate("customer-detail", { customerId: id }); break;
    case "duplicate-use-lead": await navigate("lead-form", { customerId: id }); break;
    case "lead-create": await navigate("lead-form"); break;
    case "lead-create-for-customer": await navigate("lead-form", { customerId: id }); break;
    case "lead-detail": await navigate("lead-detail", { leadId: id }); break;
    case "back-leads": await navigate("leads"); break;
    case "lead-new-followup":
      await navigate("lead-detail", { leadId: id });
      document.querySelector("#followup-date")?.focus();
      document.querySelector("#followup-date")?.scrollIntoView({ behavior: "smooth", block: "center" });
      break;
    case "lead-new-visit":
      await navigate("lead-detail", { leadId: id });
      document.querySelector("#site-visit-date")?.focus();
      document.querySelector("#site-visit-date")?.scrollIntoView({ behavior: "smooth", block: "center" });
      break;
    case "activity-edit": await navigate("activity-edit", {
      leadId: button.dataset.leadId,
      kind: button.dataset.kind,
      activityId: id
    }); break;
    case "agent-create": await navigate("agent-create"); break;
    case "agent-detail": await navigate("agent-detail", { agentId: id }); break;
    case "back-agents": await navigate("agents"); break;
    case "lead-use-customer": {
      const form = document.querySelector('[data-form="lead-create"]');
      if (!form) break;
      form.elements.namedItem("customer_mode").value = "existing";
      document.querySelector("#lead-existing-customer-fields").hidden = false;
      document.querySelector("#lead-new-customer-fields").hidden = true;
      document.querySelector("#lead-customer-id").value = id;
      appState.pendingLeadCustomer = null;
      const duplicates = document.querySelector("#lead-duplicates");
      duplicates.hidden = true;
      setFormAlert(form, "Existing customer selected. Submit to create the lead.", "success");
      break;
    }
    case "quote-create": await navigate("quote-form"); break;
    case "quote-detail": await navigate("quote-detail", { quoteId: id, version: button.dataset.version }); break;
    case "quote-version": await navigate("quote-detail", { quoteId: id, version: button.dataset.version }); break;
    case "quote-revise": await navigate("quote-form", { quoteId: id }); break;
    case "back-quotations": await navigate("quotations"); break;
    case "quote-accept": {
      const quote = appState.currentQuote;
      const confirmed = await confirmDialog(
        `Customer: ${quoteCustomerName(quote)}\nPlot: ${projectNameForPlot(quote.plot_id)} · ${quote.plot_number}\nVersion: ${quote.version}\nNet booking value: ${formatCurrency(quote.agreed_base_price)}\nApproval: ${quoteApprovalLabel(quote)}`,
        "Accept this quotation version?",
        "Accept quotation"
      );
      if (!confirmed) return;
      const accepted = await apiRequest(`${API.quotes}/${encodeURIComponent(id)}/accept`, {
        method: "POST",
        body: { version: Number(button.dataset.version) }
      });
      notify(`Quotation v${accepted.version} accepted.`);
      await navigate("quote-detail", { quoteId: accepted.id, version: accepted.version });
      break;
    }
    case "booking-create": await navigate("booking-form", { quoteId: id, version: button.dataset.version }); break;
    case "bookings": await navigate("bookings"); break;
    case "booking-detail": await navigate("booking-detail", { bookingId: id }); break;
    case "back-bookings": await navigate("bookings"); break;
    case "commissions": await navigate("commissions"); break;
    case "commission-detail": await navigate("commission-detail", { commissionId: id }); break;
    case "back-commissions": await navigate("commissions"); break;
    case "audit-detail": {
      appState.currentAuditEvent = appState.auditEvents.find((item) => item.id === id) || null;
      await navigate("audit-detail", { auditId: id });
      break;
    }
    case "back-audit": await navigate("audit"); break;
    case "audit-refresh": await loadAuditPage(); break;
    case "booking-confirm": {
      const booking = appState.currentBooking;
      const quote = appState.currentBookingQuote;
      const estimate = requiredAdvanceEstimate(booking.net_booking_value);
      const confirmed = await confirmDialog(
        `Customer: ${booking.customer_name}\nPlot: ${projectNameForPlot(booking.plot_id)} · ${booking.plot_number}\nAccepted quotation: v${booking.quote_version}\nApproval status: ${quoteApprovalLabel(quote)}\nNet booking value: ${formatCurrency(booking.net_booking_value)}\nMinimum required advance (${appState.settings.minimum_advance_percent}%): ${estimate === null ? "Unavailable" : formatCurrency(estimate)}\nRecorded advance: ${formatCurrency(booking.advances_received)}\nAttributed agent: ${booking.agent_name || "None"}`,
        "Review booking confirmation",
        "Confirm booking"
      );
      if (!confirmed) return;
      const result = await apiRequest(`${API.bookings}/${encodeURIComponent(id)}/confirm`, {
        method: "POST",
        body: { actor_label: "Local demo operator" }
      });
      notify("Booking confirmed. Inventory refreshed; any attributed-agent commission accrual is shown below.");
      await navigate("booking-detail", { bookingId: result.id });
      break;
    }
    case "booking-cancel": {
      document.querySelector('[data-form="booking-cancel"] textarea')?.focus();
      document.querySelector('[data-form="booking-cancel"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      break;
    }
    case "dashboard-retry": await loadDashboard(); break;
    case "dashboard-clear": {
      const confirmed = await confirmDialog(
        "Clear the selected dates and reload dashboard measures for all recorded data?",
        "Clear dashboard filters?",
        "Clear filters"
      );
      if (!confirmed) return;
      appState.dashboardPeriod = { from: "", to: "" };
      await navigate("dashboard");
      notify("Dashboard filters cleared.");
      break;
    }
    default: break;
  }
}

document.querySelector("#sidebar").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button && !button.disabled) navigate(button.dataset.view);
});

document.querySelector("#menu-toggle").addEventListener("click", () => {
  setMobileNavigation(!root.classList.contains("sidebar-mobile-open"));
});
document.querySelector("#sidebar-scrim").addEventListener("click", () => setMobileNavigation(false));
document.querySelector("#sidebar-toggle").addEventListener("click", (event) => {
  const collapsed = root.classList.toggle("sidebar-collapsed");
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
  event.currentTarget.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
});

main.addEventListener("click", (event) => {
  const sortButton = event.target.closest("[data-sort-view][data-sort-key]");
  if (sortButton) {
    const view = sortButton.dataset.sortView;
    const current = appState.sorts[view] || {};
    appState.sorts[view] = {
      key: sortButton.dataset.sortKey,
      direction: current.key === sortButton.dataset.sortKey ? -current.direction : 1
    };
    renderSortBody(view);
    return;
  }
  const stageButton = event.target.closest("[data-stage-filter]");
  if (stageButton) {
    const filter = document.querySelector("#lead-stage-filter");
    if (filter) {
      filter.value = stageButton.dataset.stageFilter;
      renderLeadRows();
    }
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton && !actionButton.disabled) {
    handleAction(actionButton).catch((error) =>
      notify(userFacingErrorMessage(error), "error")
    );
  }
});

main.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === "reports-filter-form") {
    const from = form.elements.namedItem("from").value;
    const to = form.elements.namedItem("to").value;
    if (from && to && from > to) {
      form.elements.namedItem("to").setCustomValidity("Choose an end date on or after the start date.");
      form.elements.namedItem("to").reportValidity();
      form.elements.namedItem("to").setCustomValidity("");
      return;
    }
    appState.reportPeriod = { from, to };
    loadReportsPage().catch((error) => renderLoadError(error));
    return;
  }
  if (form.id === "dashboard-filter-form") {
    const from = form.elements.namedItem("from").value;
    const to = form.elements.namedItem("to").value;
    if (from && to && from > to) {
      form.elements.namedItem("to").setCustomValidity("Choose an end date on or after the start date.");
      form.elements.namedItem("to").reportValidity();
      form.elements.namedItem("to").setCustomValidity("");
      return;
    }
    appState.dashboardPeriod = { from, to };
    loadDashboard();
    notify("Dashboard filters applied.");
    return;
  }
  if (form.matches("[data-form]")) submitForm(form);
});

main.addEventListener("input", (event) => {
  const id = event.target.id;
  const settingsForm = event.target.closest('form[data-form="business-settings"]');
  if (settingsForm) {
    ["discount_manager_threshold", "discount_owner_threshold", "discount_maximum"].forEach((name) =>
      settingsForm.elements.namedItem(name).setCustomValidity("")
    );
    clearFormAlert(settingsForm);
  }
  if (id === "audit-search") {
    appState.auditFilters.search = event.target.value;
    renderAuditRows();
  }
  else if (id === "project-search") renderProjectRows();
  else if (id === "inventory-search") renderInventoryRows();
  else if (id === "customer-search") renderCustomerRows();
  else if (id === "lead-search") renderLeadRows();
  else if (id === "activity-search") renderActivitiesRows();
  else if (id === "agent-search") renderAgentRows();
  else if (id === "commission-search") renderCommissionRows();
  else if (id === "quote-search") renderQuotationRows();
  else if (id === "booking-search") renderBookingRows();
  else if (id === "plot-area" || id === "plot-unit-price") updatePricePreview();
  else if (id === "quote-discount") updateQuotePreview();
});

main.addEventListener("change", (event) => {
  const id = event.target.id;
  if (["audit-entity", "audit-action", "audit-from", "audit-to"].includes(id)) {
    appState.auditFilters = {
      ...appState.auditFilters,
      entity: document.querySelector("#audit-entity").value,
      action: document.querySelector("#audit-action").value,
      from: document.querySelector("#audit-from").value,
      to: document.querySelector("#audit-to").value
    };
    renderAuditRows();
  }
  else if (id === "audit-limit") {
    appState.auditLimit = Number(event.target.value);
    loadAuditPage().catch((error) => renderLoadError(error));
  }
  else if (["inventory-project", "inventory-availability", "inventory-property", "inventory-facing"].includes(id)) renderInventoryRows();
  else if (["lead-stage-filter", "lead-agent-filter"].includes(id)) renderLeadRows();
  else if (["quote-status-filter", "quote-customer-filter", "quote-project-filter"].includes(id)) renderQuotationRows();
  else if (["booking-status-filter", "booking-project-filter"].includes(id)) renderBookingRows();
  else if (["commission-agent-filter", "commission-approval-filter", "commission-booking-filter"].includes(id)) renderCommissionRows();
  else if (id === "quote-plot") updateQuotePreview();
  else if (id === "quote-lead") {
    const customer = document.querySelector("#quote-customer");
    const lead = appState.leads.find((item) => item.id === event.target.value);
    customer.replaceChildren(new Option(lead ? quoteCustomerName({ customer_id: lead.customer_id }) : "Select lead first", lead ? lead.customer_id : ""));
    customer.value = lead ? lead.customer_id : "";
  }
  else if (id === "activity-scope") renderActivitiesRows();
  else if (event.target.closest('[data-form="commission-offset"]') &&
           ["future_commission_id", "amount"].includes(event.target.name)) {
    updateOffsetPreview(event.target.closest('[data-form="commission-offset"]'));
  }
  else if (id === "lead-customer-mode") {
    const existing = event.target.value === "existing";
    document.querySelector("#lead-existing-customer-fields").hidden = !existing;
    document.querySelector("#lead-new-customer-fields").hidden = existing;
  }
});

navigate("dashboard");
