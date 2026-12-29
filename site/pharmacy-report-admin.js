import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-report-form");
const fromInput = document.querySelector("#pharmacy-report-from");
const toInput = document.querySelector("#pharmacy-report-to");
const submitButton = document.querySelector("#pharmacy-report-submit");
const exportButton = document.querySelector("#pharmacy-report-export");
const printButton = document.querySelector("#pharmacy-report-print");
const message = document.querySelector("#pharmacy-report-message");
const loading = document.querySelector("#pharmacy-report-loading");
const content = document.querySelector("#pharmacy-report-content");

let activeUser = null;
let requestSequence = 0;
let latestReport = null;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function haitiDateValue(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Port-au-Prince",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function shiftDate(value, days) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function setDefaultPeriod() {
  if (!fromInput.value || !toInput.value) {
    const end = haitiDateValue(new Date());
    fromInput.value = shiftDate(end, -30);
    toInput.value = end;
  }
}

function formatMoney(value) {
  return `${new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(Number(value) || 0)} HTG`;
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportReportCsv(report) {
  const rows = [
    ["Section", "Indicateur", "Valeur"],
    ["Période", "Début", report.period?.from || ""],
    ["Période", "Fin", report.period?.to || ""],
    ["Synthèse", "Commandes créées", report.orderCount ?? 0],
    ["Synthèse", "Paiements initiaux confirmés", report.confirmedPaymentCount ?? 0],
    ["Synthèse", "Prix service et livraison (HTG)", report.grossServiceAmount ?? 0],
    ["Synthèse", "Frais de transaction NEXARIS (HTG)", report.transactionFeesForNexaris ?? 0],
    ["Synthèse", "Total initial facturé (HTG)", report.grossTotalCharged ?? 0],
    ["Synthèse", "Montant remboursé (HTG)", report.refundedServiceAmount ?? 0],
  ];
  const breakdowns = [
    ["Commandes par état", report.statusCounts],
    ["Paiements par état", report.paymentStatusCounts],
    ["Moyen de paiement", report.paymentMethodCounts],
    ["Mode de remise", report.deliveryMethodCounts],
    ["Mode de remboursement enregistré", report.refundMethodCounts],
  ];
  for (const [title, counts] of breakdowns) {
    for (const [label, count] of Object.entries(counts || {}).sort(([left], [right]) => left.localeCompare(right, "fr"))) {
      rows.push([title, label, count]);
    }
  }
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const datePart = (value) => String(value || "").slice(0, 10).replaceAll("-", "") || "periode";
  link.href = url;
  link.download = `nexa-pharma-rapport-${datePart(report.period?.from)}-${datePart(report.period?.to)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

exportButton.addEventListener("click", () => {
  if (!latestReport) return;
  exportReportCsv(latestReport);
  setMessage("Le rapport agrégé a été exporté en CSV.");
});

printButton.addEventListener("click", () => {
  if (!latestReport) return;
  document.body.classList.add("pharmacy-report-printing");
  window.addEventListener("afterprint", () => document.body.classList.remove("pharmacy-report-printing"), { once: true });
  window.print();
});

function renderCountList(title, counts) {
  const section = element("section", "pharmacy-report-breakdown");
  section.append(element("h3", "", title));
  const list = element("ul", "pharmacy-report-breakdown__list");
  const rows = Object.entries(counts || {}).sort(([left], [right]) => left.localeCompare(right, "fr"));
  if (!rows.length) list.append(element("li", "", "Aucune donnée"));
  rows.forEach(([label, count]) => list.append(element("li", "", `${label} : ${count}`)));
  section.append(list);
  return section;
}

function renderReport(report) {
  latestReport = report;
  exportButton.hidden = false;
  printButton.hidden = false;
  content.replaceChildren();
  const from = report.period?.from || "";
  const to = report.period?.to || "";
  const periodText = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)
    ? `Période inclusive (heure d’Haïti) : ${new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeZone: "America/Port-au-Prince" }).format(new Date(`${from}T12:00:00Z`))} – ${new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeZone: "America/Port-au-Prince" }).format(new Date(`${to}T12:00:00Z`))}`
    : "Période sélectionnée";
  content.append(element("p", "pharmacy-report-period", periodText));

  const metrics = element("div", "pharmacy-report-metrics");
  [
    ["Commandes créées", report.orderCount],
    ["Paiements initiaux confirmés", report.confirmedPaymentCount],
    ["Prix service + livraison", formatMoney(report.grossServiceAmount)],
    ["Frais de transaction NEXARIS", formatMoney(report.transactionFeesForNexaris)],
    ["Total initial facturé", formatMoney(report.grossTotalCharged)],
    ["Montant remboursé", formatMoney(report.refundedServiceAmount)],
  ].forEach(([label, value]) => {
    const card = element("article", "pharmacy-report-metric");
    card.append(element("span", "", String(label)), element("strong", "", String(value)));
    metrics.append(card);
  });
  content.append(metrics, element("p", "section-note", report.accountingNote || "Les remboursements sont indiqués séparément. Aucune commission ni somme due aux partenaires n’est calculée."));

  const breakdowns = element("div", "pharmacy-report-breakdowns");
  breakdowns.append(
    renderCountList("Commandes par état", report.statusCounts),
    renderCountList("Paiements par état", report.paymentStatusCounts),
    renderCountList("Moyen de paiement", report.paymentMethodCounts),
    renderCountList("Mode de remise", report.deliveryMethodCounts),
    renderCountList("Mode de remboursement enregistré", report.refundMethodCounts),
  );
  content.append(breakdowns);
}

async function loadReport(user) {
  const sequence = ++requestSequence;
  latestReport = null;
  exportButton.hidden = true;
  printButton.hidden = true;
  setMessage("");
  content.replaceChildren();
  loading.hidden = false;
  submitButton.disabled = true;
  try {
    const from = new Date(fromInput.value);
    const to = new Date(toInput.value);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
      throw new NexaAdminError("invalid-pharmacy-report-period", "Sélectionnez les deux dates du rapport.", 400);
    }
    const result = await requestNexaAdminFunction(user, "nexaAdminPharmacyReport", "GET", undefined, {
      from: fromInput.value,
      to: toInput.value,
    });
    if (sequence !== requestSequence || user !== activeUser) return;
    renderReport(result.report || {});
  } catch (error) {
    if (sequence !== requestSequence || user !== activeUser) return;
    setMessage(error instanceof NexaAdminError ? error.message : "Le rapport pharmacie ne peut pas être chargé.", true);
  } finally {
    if (sequence === requestSequence) {
      loading.hidden = true;
      submitButton.disabled = false;
    }
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeUser) void loadReport(activeUser);
});

export function loadPharmacyReportAdmin(user) {
  activeUser = user;
  setDefaultPeriod();
  void loadReport(user);
}

export function clearPharmacyReportAdmin() {
  activeUser = null;
  requestSequence += 1;
  loading.hidden = true;
  submitButton.disabled = false;
  latestReport = null;
  exportButton.hidden = true;
  printButton.hidden = true;
  setMessage("");
  content.replaceChildren();
}
