import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#diagnostic-finance-admin-panel");
const form = document.querySelector("#diagnostic-finance-period");
const fromInput = document.querySelector("#diagnostic-finance-from");
const toInput = document.querySelector("#diagnostic-finance-to");
const reloadButton = document.querySelector("#diagnostic-finance-reload");
const exportButton = document.querySelector("#diagnostic-finance-export");
const message = document.querySelector("#diagnostic-finance-message");
const loading = document.querySelector("#diagnostic-finance-loading");
const summary = document.querySelector("#diagnostic-finance-summary");
const services = document.querySelector("#diagnostic-finance-services");

let adminUser = null;
let loadingReport = false;
let generation = 0;
let latestReport = null;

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
  latestReport = report;
  exportButton.hidden = false;
  exportButton.disabled = false;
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

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportReport(report) {
  const rows = [
    ["Section", "Service", "Indicateur", "Valeur"],
    ["Période", "", "Début", report.period?.from || ""],
    ["Période", "", "Fin", report.period?.to || ""],
    ["Synthèse", "", "Commandes", report.orderCount ?? 0],
    ["Synthèse", "", "Paiements confirmés", report.confirmedPaymentCount ?? 0],
    ["Synthèse", "", "Prix des services (HTG)", report.grossServiceAmount ?? 0],
    ["Synthèse", "", "Frais de transaction NEXARIS (HTG)", report.transactionFeesForNexaris ?? 0],
    ["Synthèse", "", "Total facturé (HTG)", report.grossTotalCharged ?? 0],
    ["Synthèse", "", "Services remboursés (HTG)", report.refundedServiceAmount ?? 0],
    ["Synthèse", "", "Note comptable", report.accountingNote || ""],
  ];
  for (const [key, label] of [["laboratory", "Nexa - Lab"], ["imaging", "Nexa - Imaging"]]) {
    const data = report.byService?.[key] || {};
    rows.push(
      ["Service", label, "Commandes", data.orderCount ?? 0],
      ["Service", label, "Paiements confirmés", data.confirmedPaymentCount ?? 0],
      ["Service", label, "Prix des services (HTG)", data.grossServiceAmount ?? 0],
      ["Service", label, "Frais de transaction NEXARIS (HTG)", data.transactionFeesForNexaris ?? 0],
      ["Service", label, "Total facturé (HTG)", data.grossTotalCharged ?? 0],
      ["Service", label, "Services remboursés (HTG)", data.refundedServiceAmount ?? 0],
    );
    for (const [title, counts] of [
      ["Commandes par état", data.statusCounts],
      ["Paiements par état", data.paymentStatusCounts],
      ["Modes de paiement", data.paymentMethodCounts],
      ["Modes de remboursement", data.refundMethodCounts],
    ]) {
      for (const [value, count] of Object.entries(counts || {}).sort(([left], [right]) => left.localeCompare(right, "fr"))) {
        rows.push([title, label, value, count]);
      }
    }
  }
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  const datePart = (value) => String(value || "").replaceAll("-", "") || "periode";
  link.href = url;
  link.download = `nexa-lab-imagerie-finances-${datePart(report.period?.from)}-${datePart(report.period?.to)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function loadReport() {
  if (!adminUser || loadingReport) return;
  latestReport = null;
  exportButton.hidden = true;
  exportButton.disabled = true;
  summary.hidden = true;
  summary.replaceChildren();
  services.replaceChildren();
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
  latestReport = null;
  exportButton.hidden = true;
  exportButton.disabled = true;
  setMessage("");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void loadReport();
});
reloadButton.addEventListener("click", () => { void loadReport(); });
exportButton.addEventListener("click", () => {
  if (!latestReport) return;
  exportReport(latestReport);
  setMessage("Le rapport financier agrégé a été exporté en CSV.");
});
