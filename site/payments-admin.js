import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const list = document.querySelector("#payment-admin-list");
const loading = document.querySelector("#payment-admin-loading");
const empty = document.querySelector("#payment-admin-empty");
const message = document.querySelector("#payment-admin-message");
const count = document.querySelector("#payment-admin-count");
const summaryCount = document.querySelector("#payment-admin-summary-count");
const summaryTotal = document.querySelector("#payment-admin-summary-total");
const summaryPaid = document.querySelector("#payment-admin-summary-paid");
const moreButton = document.querySelector("#payment-admin-more");
const reloadButton = document.querySelector("#payment-admin-reload");
const exportButton = document.querySelector("#payment-admin-export");
const periodForm = document.querySelector("#payment-admin-period");
const fromInput = document.querySelector("#payment-admin-from");
const toInput = document.querySelector("#payment-admin-to");
const periodSubmitButton = periodForm.querySelector("button[type='submit']");
const exportButtonLabel = exportButton.textContent;

let activeUser = null;
let nextCursor = null;
let loadSequence = 0;
let isLoading = false;
let payments = [];
let activePeriod = null;
let isExporting = false;

const typeLabels = {
  appointment: "Rendez-vous",
  "pharmacy-order": "Nexa - Pharma",
  "laboratory-order": "Nexa - Lab",
  "imaging-order": "Nexa - Imaging",
  "nursing-order": "Soins infirmiers",
};

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text || "";
  return element;
}

function formatDate(value) {
  if (!value) return "Date indisponible";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatMoney(value, currency = "HTG") {
  const amount = Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(amount) + " " + currency;
}

function readable(value) {
  return String(value || "—").replaceAll("_", " ").toLocaleLowerCase("fr-HT");
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initializePaymentPeriod() {
  if (fromInput.value && toInput.value) return;
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  fromInput.value = localDateValue(start);
  toInput.value = localDateValue(end);
}

function readPaymentPeriod() {
  const from = fromInput.value;
  const to = toInput.value;
  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);
  const dayCount = (toMs - fromMs) / 86_400_000 + 1;
  if (!from || !to || !Number.isFinite(dayCount) || !Number.isSafeInteger(dayCount) || dayCount < 1 || dayCount > 31) {
    throw new NexaAdminError("invalid-payment-period", "Choisissez une période comprise entre 1 et 31 jours.", 400);
  }
  return { from, to };
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function renderPayment(payment) {
  const card = document.createElement("article");
  card.className = "record-card payment-admin-card";
  const type = typeLabels[payment.resourceType] || "Paiement NEXA";
  const reference = payment.paymentRef || "Référence indisponible";
  const amount = formatMoney(payment.amount, payment.currency);
  const serviceAmount = formatMoney(payment.serviceAmount, payment.currency);
  const fee = formatMoney(payment.transactionFee, payment.currency);
  card.append(
    textElement("h3", "", type + " · " + reference),
    textElement("p", "record-card__meta", "Ressource : " + (payment.resourceId || "référence indisponible")),
    textElement("p", "record-card__meta", "Statut : " + readable(payment.status) + " · Mode : " + readable(payment.paymentMethod)),
    textElement("p", "record-card__amount", "Total " + amount + " · service " + serviceAmount + " · frais " + fee),
    textElement("p", "record-card__meta", "Créé le : " + formatDate(payment.createdAt)),
  );
  return card;
}

function renderSummary() {
  const totalAmount = payments.reduce((sum, payment) => sum + (Number.isSafeInteger(payment.amount) ? payment.amount : 0), 0);
  const paidAmount = payments.reduce((sum, payment) => sum + (payment.status === "paid" && Number.isSafeInteger(payment.amount) ? payment.amount : 0), 0);
  count.textContent = String(payments.length) + (nextCursor ? "+" : "");
  count.setAttribute("aria-label", nextCursor ? `Au moins ${payments.length} paiements chargés` : `${payments.length} paiements chargés`);
  summaryCount.textContent = String(payments.length);
  summaryTotal.textContent = formatMoney(totalAmount);
  summaryPaid.textContent = formatMoney(paidAmount);
  exportButton.disabled = payments.length === 0 || isLoading || isExporting;
}

function updateList() {
  list.replaceChildren(...payments.map(renderPayment));
  empty.hidden = payments.length > 0;
  moreButton.hidden = !nextCursor;
  moreButton.disabled = !nextCursor || isLoading || isExporting;
  renderSummary();
}

function downloadPaymentsCsv(paymentRows, period) {
  if (!paymentRows.length) return;
  const rows = [
    ["Référence paiement", "Type de service", "Référence ressource", "Statut", "Mode", "Montant total", "Montant service", "Frais transaction", "Devise", "Date"],
    ...paymentRows.map((payment) => [
      payment.paymentRef,
      typeLabels[payment.resourceType] || payment.resourceType,
      payment.resourceId,
      payment.status,
      payment.paymentMethod,
      payment.amount,
      payment.serviceAmount,
      payment.transactionFee,
      payment.currency,
      payment.createdAt,
    ]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `nexaris-paiements-${period.from}-${period.to}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportPaymentPeriod() {
  const user = activeUser;
  const period = activePeriod;
  const sequence = loadSequence;
  if (!user || !period || isLoading || isExporting || !payments.length) return;

  isExporting = true;
  exportButton.textContent = "Préparation de l’export…";
  moreButton.disabled = true;
  reloadButton.disabled = true;
  periodSubmitButton.disabled = true;
  fromInput.disabled = true;
  toInput.disabled = true;
  renderSummary();

  try {
    const exportedPayments = [];
    let cursor = "";
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      if (sequence !== loadSequence || activeUser !== user) return;
      const query = { ...period, export: "1", ...(cursor ? { cursor } : {}) };
      const payload = await requestNexaAdminFunction(user, "nexaAdminPayments", "GET", undefined, query);
      if (sequence !== loadSequence || activeUser !== user) return;

      const page = Array.isArray(payload.payments) ? payload.payments : [];
      exportedPayments.push(...page);
      setMessage(`Préparation de l’export : ${exportedPayments.length} paiements…`);
      const pageCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
      if (!pageCursor) {
        if (!exportedPayments.length) {
          setMessage("Aucun paiement dans la période choisie.");
          return;
        }
        downloadPaymentsCsv(exportedPayments, period);
        setMessage(`${exportedPayments.length} paiements exportés du ${period.from} au ${period.to}.`);
        return;
      }
      cursor = pageCursor;
    }

    throw new NexaAdminError("payment-export-too-large", "La période dépasse 5 000 paiements. Réduisez la période puis relancez l’export.", 413);
  } catch (error) {
    if (sequence === loadSequence && activeUser === user) {
      setMessage(error instanceof NexaAdminError ? error.message : "L’export des paiements n’a pas pu être préparé.", true);
    }
  } finally {
    if (sequence === loadSequence && activeUser === user) {
      isExporting = false;
      exportButton.textContent = exportButtonLabel;
      fromInput.disabled = false;
      toInput.disabled = false;
      reloadButton.disabled = false;
      periodSubmitButton.disabled = false;
      moreButton.disabled = !nextCursor;
      renderSummary();
    }
  }
}

export async function loadPaymentsAdmin(user, { reset = false } = {}) {
  if (!user) return;
  if (isExporting) return;
  if (reset) {
    initializePaymentPeriod();
    try {
      activePeriod = readPaymentPeriod();
    } catch (error) {
      setMessage(error instanceof NexaAdminError ? error.message : "Choisissez une période valide.", true);
      return;
    }
    activeUser = user;
    nextCursor = null;
    loadSequence += 1;
    payments = [];
    updateList();
    setMessage("");
  } else if (isLoading || activeUser !== user || !nextCursor) {
    return;
  }

  const sequence = loadSequence;
  const cursor = reset ? "" : nextCursor;
  isLoading = true;
  loading.hidden = false;
  moreButton.disabled = true;
  reloadButton.disabled = true;
  periodSubmitButton.disabled = true;
  fromInput.disabled = true;
  toInput.disabled = true;
  renderSummary();
  try {
    const query = { ...activePeriod, ...(cursor ? { cursor } : {}) };
    const payload = await requestNexaAdminFunction(
      user,
      "nexaAdminPayments",
      "GET",
      undefined,
      query,
    );
    if (sequence !== loadSequence || activeUser !== user) return;
    const page = Array.isArray(payload.payments) ? payload.payments : [];
    payments = reset ? page : [...payments, ...page];
    nextCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    updateList();
    setMessage(`Paiements du ${activePeriod.from} au ${activePeriod.to}.`);
  } catch (error) {
    if (sequence === loadSequence && activeUser === user) {
      const text = error instanceof NexaAdminError ? error.message : "Les paiements ne sont pas disponibles pour le moment.";
      setMessage(text, true);
    }
  } finally {
    if (sequence === loadSequence && activeUser === user) {
      isLoading = false;
      loading.hidden = true;
      moreButton.disabled = !nextCursor;
      reloadButton.disabled = false;
      periodSubmitButton.disabled = false;
      fromInput.disabled = false;
      toInput.disabled = false;
      renderSummary();
    }
  }
}

export function clearPaymentsAdmin() {
  loadSequence += 1;
  activeUser = null;
  activePeriod = null;
  nextCursor = null;
  isLoading = false;
  isExporting = false;
  payments = [];
  list.replaceChildren();
  count.textContent = "0";
  count.setAttribute("aria-label", "0 paiements chargés");
  summaryCount.textContent = "0";
  summaryTotal.textContent = "0 HTG";
  summaryPaid.textContent = "0 HTG";
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = false;
  reloadButton.disabled = false;
  periodSubmitButton.disabled = false;
  fromInput.disabled = false;
  toInput.disabled = false;
  exportButton.textContent = exportButtonLabel;
  exportButton.disabled = true;
  setMessage("");
}

moreButton.addEventListener("click", () => {
  if (activeUser) void loadPaymentsAdmin(activeUser);
});

periodForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeUser) void loadPaymentsAdmin(activeUser, { reset: true });
});

reloadButton.addEventListener("click", () => {
  if (activeUser) void loadPaymentsAdmin(activeUser, { reset: true });
});

exportButton.addEventListener("click", () => { void exportPaymentPeriod(); });
