import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#diagnostic-orders-admin-panel");
const list = document.querySelector("#diagnostic-orders-list");
const message = document.querySelector("#diagnostic-orders-message");
const filter = document.querySelector("#diagnostic-orders-type");
const fromInput = document.querySelector("#diagnostic-orders-from");
const toInput = document.querySelector("#diagnostic-orders-to");
const applyPeriodButton = document.querySelector("#diagnostic-orders-apply-period");
const clearPeriodButton = document.querySelector("#diagnostic-orders-clear-period");
const reloadButton = document.querySelector("#diagnostic-orders-reload");
const moreButton = document.querySelector("#diagnostic-orders-more");

let adminUser = null;
let cursor = "";
let hasMore = false;
let loading = false;
let loadedCount = 0;
let generation = 0;
let activeType = "all";
let activePeriod = { from: "", to: "" };

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", {
      dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince",
    }).format(date)
    : "Date non disponible";
}

function formatCalendarDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeZone: "America/Port-au-Prince" }).format(date)
    : value;
}

function formatMoney(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) return "Montant indisponible";
  try {
    return new Intl.NumberFormat("fr-HT", {
      style: "currency", currency: "HTG", maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return amount.toLocaleString("fr-HT") + " HTG";
  }
}

function readableStatus(value) {
  return String(value || "UNKNOWN").replace(/[_-]+/g, " ").toLocaleLowerCase("fr-HT");
}

function readablePaymentMethod(value) {
  if (value === "MONCASH") return "MonCash";
  if (value === "SMART_WALLET") return "Wallet NEXA";
  if (value === "FREE") return "Gratuit";
  return readableStatus(value);
}

function renderOrder(order) {
  const card = element("article", "record-card diagnostic-admin-order");
  const kind = order.kind === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging";
  card.append(element("h3", "", order.orderNumber || "Commande diagnostic"));
  card.append(element("p", "record-card__meta",
    kind + " · " + (order.providerName || "Partenaire NEXA") + " · " + formatDate(order.createdAt)));
  card.append(element("p", "record-card__meta",
    "État : " + readableStatus(order.status) +
    " · Paiement : " + readableStatus(order.paymentStatus) +
    " · Règlement : " + readableStatus(order.settlementStatus) +
    " · Mode : " + readablePaymentMethod(order.paymentMethod)));
  card.append(element("p", "record-card__amount",
    String(Number(order.itemCount) || 0) + " service(s) · Prix : " + formatMoney(order.amount) +
    " · Frais : " + formatMoney(order.transactionFee) +
    " · Total : " + formatMoney(order.totalAmount)));
  return card;
}

async function loadPage(reset) {
  if (!adminUser || loading) return;
  if (reset) {
    activeType = filter.value;
    activePeriod = { from: fromInput?.value || "", to: toInput?.value || "" };
    generation += 1;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
    list.replaceChildren();
    setMessage("");
  }
  const requestGeneration = generation;
  const user = adminUser;
  const requestCursor = reset ? "" : cursor;
  const requestType = activeType;
  const requestPeriod = { ...activePeriod };
  loading = true;
  root.setAttribute("aria-busy", "true");
  filter.disabled = true;
  if (fromInput) fromInput.disabled = true;
  if (toInput) toInput.disabled = true;
  if (applyPeriodButton) applyPeriodButton.disabled = true;
  if (clearPeriodButton) clearPeriodButton.disabled = true;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  try {
    const { from, to } = requestPeriod;
    if (Boolean(from) !== Boolean(to)) throw new Error("Choisissez les deux dates, ou effacez-les pour afficher toutes les dates.");
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticOrders", "POST", {
      action: "LIST",
      type: requestType,
      ...(from && to ? { from, to } : {}),
      ...(requestCursor ? { cursor: requestCursor } : {}),
    });
    if (adminUser !== user || requestGeneration !== generation) return;
    const orders = Array.isArray(payload.orders) ? payload.orders : [];
    const fragment = document.createDocumentFragment();
    for (const order of orders) fragment.append(renderOrder(order));
    list.append(fragment);
    loadedCount += orders.length;
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = payload.hasMore === true && Boolean(cursor);
    moreButton.hidden = !hasMore;
    const periodLabel = from && to ? ` pour la période du ${formatCalendarDate(from)} au ${formatCalendarDate(to)}` : "";
    setMessage(orders.length
      ? loadedCount + " commande(s) affichée(s)" + periodLabel + "."
      : (loadedCount ? loadedCount + " commande(s) affichée(s)" + periodLabel + "." : "Aucune commande pour ce filtre" + periodLabel + "."));
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) {
      setMessage(error instanceof Error ? error.message : "Les commandes ne peuvent pas être chargées.", true);
    }
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loading = false;
      root.removeAttribute("aria-busy");
      filter.disabled = false;
      if (fromInput) fromInput.disabled = false;
      if (toInput) toInput.disabled = false;
      if (applyPeriodButton) applyPeriodButton.disabled = false;
      if (clearPeriodButton) clearPeriodButton.disabled = false;
      reloadButton.disabled = false;
      moreButton.disabled = !hasMore;
    }
  }
}

export function loadDiagnosticOrdersAdmin(user) {
  const nextUser = user || null;
  if (adminUser !== nextUser) {
    generation += 1;
    loading = false;
    adminUser = nextUser;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
  }
  if (!adminUser || loading) return;
  cursor = "";
  hasMore = false;
  loadedCount = 0;
  return loadPage(true);
}

export function clearDiagnosticOrdersAdmin() {
  generation += 1;
  adminUser = null;
  cursor = "";
  hasMore = false;
  loadedCount = 0;
  loading = false;
  activeType = "all";
  activePeriod = { from: "", to: "" };
  if (list) list.replaceChildren();
  if (message) { message.textContent = ""; message.hidden = true; }
  if (filter) { filter.value = "all"; filter.disabled = false; }
  if (fromInput) { fromInput.value = ""; fromInput.disabled = false; }
  if (toInput) { toInput.value = ""; toInput.disabled = false; }
  if (applyPeriodButton) applyPeriodButton.disabled = false;
  if (clearPeriodButton) clearPeriodButton.disabled = false;
  if (reloadButton) reloadButton.disabled = false;
  if (moreButton) { moreButton.hidden = true; moreButton.disabled = true; }
  if (root) root.removeAttribute("aria-busy");
}

filter?.addEventListener("change", () => { void loadPage(true); });
reloadButton?.addEventListener("click", () => { void loadPage(true); });
moreButton?.addEventListener("click", () => { if (hasMore) void loadPage(false); });
applyPeriodButton?.addEventListener("click", () => { void loadPage(true); });
clearPeriodButton?.addEventListener("click", () => {
  if (fromInput) fromInput.value = "";
  if (toInput) toInput.value = "";
  void loadPage(true);
});
