import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-report-form");
const fromInput = document.querySelector("#pharmacy-report-from");
const toInput = document.querySelector("#pharmacy-report-to");
const submitButton = document.querySelector("#pharmacy-report-submit");
const message = document.querySelector("#pharmacy-report-message");
const loading = document.querySelector("#pharmacy-report-loading");
const content = document.querySelector("#pharmacy-report-content");

let activeUser = null;
let requestSequence = 0;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function localInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function setDefaultPeriod() {
  if (!fromInput.value || !toInput.value) {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1_000);
    fromInput.value = localInputValue(start);
    toInput.value = localInputValue(end);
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
  content.replaceChildren();
  const from = report.period?.from ? new Date(report.period.from) : null;
  const to = report.period?.to ? new Date(report.period.to) : null;
  const periodText = from && to && Number.isFinite(from.getTime()) && Number.isFinite(to.getTime())
    ? `Période : ${new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(from)} – ${new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(to)}`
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
      from: from.toISOString(),
      to: to.toISOString(),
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
  setMessage("");
  content.replaceChildren();
}
