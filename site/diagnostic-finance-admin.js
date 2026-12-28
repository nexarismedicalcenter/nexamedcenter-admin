import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#diagnostic-finance-admin-panel");
const form = document.querySelector("#diagnostic-finance-period");
const fromInput = document.querySelector("#diagnostic-finance-from");
const toInput = document.querySelector("#diagnostic-finance-to");
const reloadButton = document.querySelector("#diagnostic-finance-reload");
const message = document.querySelector("#diagnostic-finance-message");
const loading = document.querySelector("#diagnostic-finance-loading");
const summary = document.querySelector("#diagnostic-finance-summary");
const services = document.querySelector("#diagnostic-finance-services");

let adminUser = null;
let loadingReport = false;
let generation = 0;

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initializePeriod() {
  if (fromInput.value && toInput.value) return;
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  fromInput.value = localDateValue(start);
  toInput.value = localDateValue(end);
}

function money(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) return "Montant indisponible";
  return new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(amount) + " HTG";
}

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function renderSummary(report) {
  const metrics = [
    ["Commandes sur la période", report.orderCount],
    ["Paiements confirmés", report.confirmedPaymentCount],
    ["Prix des services", money(report.grossServiceAmount)],
    ["Frais de transaction NEXARIS", money(report.transactionFeesForNexaris)],
    ["Total facturé", money(report.grossTotalCharged)],
    ["Services remboursés", money(report.refundedServiceAmount)],
  ];
  summary.replaceChildren(...metrics.map(([label, value]) => {
    const card = node("article", "overview-card");
    card.append(node("span", "", label), node("strong", "", String(value)));
    return card;
  }));
  summary.hidden = false;

  const labels = { laboratory: "Nexa - Lab", imaging: "Nexa - Imaging" };
  services.replaceChildren(...Object.entries(labels).map(([key, label]) => {
    const data = report.byService?.[key] || {};
    const card = node("article", "diagnostic-finance-service");
    card.append(node("h3", "", label));
    card.append(node("p", "", `${Number(data.orderCount) || 0} commande(s) · ${Number(data.confirmedPaymentCount) || 0} paiement(s) confirmé(s)`));
    card.append(node("p", "", `Prix des services : ${money(data.grossServiceAmount)} · Frais NEXARIS : ${money(data.transactionFeesForNexaris)}`));
    card.append(node("p", "", `Total facturé : ${money(data.grossTotalCharged)} · Services remboursés : ${money(data.refundedServiceAmount)}`));
    const paymentMethods = Object.entries(data.paymentMethodCounts || {}).map(([method, count]) => `${method.replaceAll("_", " ")} : ${count}`).join(" · ");
    if (paymentMethods) card.append(node("p", "", `Modes : ${paymentMethods}`));
    return card;
  }));
}

async function loadReport() {
  if (!adminUser || loadingReport) return;
  const from = fromInput.value;
  const to = toInput.value;
  if (!from || !to) {
    setMessage("Choisissez les deux dates de la période.", true);
    return;
  }
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T00:00:00.000Z`);
  const days = (toDate.getTime() - fromDate.getTime()) / 86_400_000 + 1;
  if (!Number.isFinite(days) || days < 1 || days > 31) {
    setMessage("Choisissez une période comprise entre 1 et 31 jours.", true);
    return;
  }

  generation += 1;
  const requestGeneration = generation;
  const user = adminUser;
  loadingReport = true;
  root.setAttribute("aria-busy", "true");
  loading.hidden = false;
  reloadButton.disabled = true;
  fromInput.disabled = true;
  toInput.disabled = true;
  form.querySelector("button[type='submit']").disabled = true;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticFinanceReport", "GET", undefined, { from, to });
    if (adminUser !== user || requestGeneration !== generation) return;
    renderSummary(payload.report || {});
    setMessage(`Rapport du ${from} au ${to}. ${payload.report?.accountingNote || ""}`);
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) {
      setMessage(error instanceof Error ? error.message : "Le rapport financier ne peut pas être chargé.", true);
    }
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loadingReport = false;
      root.setAttribute("aria-busy", "false");
      loading.hidden = true;
      reloadButton.disabled = false;
      fromInput.disabled = false;
      toInput.disabled = false;
      form.querySelector("button[type='submit']").disabled = false;
    }
  }
}

export function loadDiagnosticFinanceAdmin(user) {
  const nextUser = user || null;
  if (adminUser !== nextUser) {
    generation += 1;
    loadingReport = false;
    adminUser = nextUser;
  }
  if (!adminUser) return;
  initializePeriod();
  return loadReport();
}

export function clearDiagnosticFinanceAdmin() {
  generation += 1;
  adminUser = null;
  loadingReport = false;
  root.setAttribute("aria-busy", "false");
  loading.hidden = true;
  reloadButton.disabled = false;
  fromInput.disabled = false;
  toInput.disabled = false;
  form.querySelector("button[type='submit']").disabled = false;
  summary.hidden = true;
  summary.replaceChildren();
  services.replaceChildren();
  setMessage("");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void loadReport();
});
reloadButton.addEventListener("click", () => { void loadReport(); });
