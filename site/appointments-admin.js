import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const list = document.querySelector("#appointment-admin-list");
const loading = document.querySelector("#appointment-admin-loading");
const empty = document.querySelector("#appointment-admin-empty");
const message = document.querySelector("#appointment-admin-message");
const count = document.querySelector("#appointment-admin-count");
const moreButton = document.querySelector("#appointment-admin-more");
const summaryForm = document.querySelector("#consultation-summary-form");
const summaryFrom = document.querySelector("#consultation-summary-from");
const summaryTo = document.querySelector("#consultation-summary-to");
const summaryMessage = document.querySelector("#consultation-summary-message");
const summaryLoading = document.querySelector("#consultation-summary-loading");
const summaryGrid = document.querySelector("#consultation-summary-grid");
let activeUser = null;
let nextCursor = null;
let loadSequence = 0;
let summarySequence = 0;
let isLoading = false;

const bookingLabels = {
  teleconsultation: "Téléconsultation",
  doctor_proposed_appointment: "Rendez-vous proposé par le médecin",
  home_visit: "Visite médicale à domicile",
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
  return new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(Number(value) || 0) + " " + currency;
}

function readable(value) {
  return String(value || "—").replaceAll("_", " ").toLocaleLowerCase("fr-HT");
}

function haitiDateValue(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Port-au-Prince",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDateValue(value, days) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function initializeSummaryPeriod() {
  if (!summaryFrom || !summaryTo) return;
  const today = haitiDateValue();
  if (!summaryTo.value) summaryTo.value = today;
  if (!summaryFrom.value) summaryFrom.value = shiftDateValue(today, -30);
}

function showSummaryMessage(text, isError = false) {
  summaryMessage.textContent = text || "";
  summaryMessage.hidden = !text;
  summaryMessage.classList.toggle("message--error", isError);
}

function renderConsultationSummary(summary) {
  const metrics = [
    ["Consultations", summary.total],
    ["Confirmées / actives", summary.confirmed],
    ["Terminées", summary.completed],
    ["Absences", summary.noShow],
    ["Annulées / refusées", summary.cancelled],
    ["Paiements réussis", summary.paid],
    ["Prix des services payés", formatMoney(summary.serviceRevenue, summary.currency)],
    ["Frais de transaction", formatMoney(summary.transactionFees, summary.currency)],
    ["Total payé", formatMoney(summary.paidTotal, summary.currency)],
  ];
  summaryGrid.replaceChildren(...metrics.map(([label, value]) => {
    const item = document.createElement("article");
    item.className = "overview-card";
    item.append(textElement("span", "", label), textElement("strong", "", typeof value === "number" ? new Intl.NumberFormat("fr-HT").format(value) : value));
    return item;
  }));
}

async function loadConsultationSummary(user) {
  if (!user) return;
  initializeSummaryPeriod();
  const sequence = ++summarySequence;
  const from = summaryFrom.value;
  const to = summaryTo.value;
  showSummaryMessage("");
  summaryGrid.replaceChildren();
  summaryLoading.hidden = false;
  try {
    const payload = await requestNexaAdminFunction(
      user,
      "nexaAdminConsultationSummary",
      "GET",
      undefined,
      { from, to },
    );
    if (sequence !== summarySequence || activeUser !== user) return;
    renderConsultationSummary(payload.summary || {});
  } catch (error) {
    if (sequence === summarySequence && activeUser === user) {
      showSummaryMessage(error instanceof NexaAdminError ? error.message : "La synthèse des consultations n’est pas disponible.", true);
    }
  } finally {
    if (sequence === summarySequence && activeUser === user) summaryLoading.hidden = true;
  }
}

function renderAppointment(appointment) {
  const card = document.createElement("article");
  card.className = "record-card appointment-admin-card";
  const bookingType = bookingLabels[appointment.bookingType] || "Rendez-vous NEXA";
  const heading = textElement("h3", "", bookingType + " · " + (appointment.appointmentId || "Référence indisponible"));
  const visitDate = appointment.startsAt
    ? formatDate(appointment.startsAt) + (appointment.endsAt ? " – " + formatDate(appointment.endsAt) : "")
    : "Horaire indisponible";
  const service = appointment.homeVisitServiceId
    ? " · soin : " + readable(appointment.homeVisitServiceId)
    : "";
  const fee = Number(appointment.transactionFee) || 0;
  const paymentSummary = "Service " + formatMoney(appointment.amount, appointment.currency) +
    " · frais " + formatMoney(fee, appointment.currency) +
    " · total " + formatMoney(appointment.totalAmount, appointment.currency);
  card.append(
    heading,
    textElement("p", "record-card__meta", (appointment.providerName || "Professionnel NEXA") + service),
    textElement("p", "record-card__meta", "Horaire : " + visitDate + " · Statut : " + readable(appointment.status)),
    textElement("p", "record-card__amount", paymentSummary),
    textElement("p", "record-card__meta", "Paiement : " + readable(appointment.paymentStatus) +
      (appointment.refundRequired ? " · remboursement requis : " + readable(appointment.refundStatus || "à traiter") : "")),
  );
  if (appointment.homeVisitMissionStatus) {
    card.append(textElement("p", "record-card__meta", "Mission à domicile : " + readable(appointment.homeVisitMissionStatus)));
  }
  if (appointment.refundMethod) {
    card.append(textElement("p", "record-card__meta", "Mode de remboursement enregistré : " + readable(appointment.refundMethod)));
  }
  if (appointment.noShowReason === "PROVIDER_DID_NOT_ACCEPT") {
    card.append(textElement("p", "record-card__warning", "Le médecin n’a pas accepté ce rendez-vous. Le dossier reste en attente de décision administrative; aucun remboursement automatique n’a été effectué."));
  } else if (appointment.noShowOutcome) {
    const noShowSummary = appointment.noShowOutcome === "PROVIDER_UNRESPONSIVE"
      ? "Deux appels initiés par le patient sont restés sans réponse du médecin. Le prix du service est crédité au Wallet; les frais de transaction restent à NEXARIS."
      : appointment.noShowOutcome === "PATIENT_UNRESPONSIVE"
        ? "Deux appels initiés par le médecin sont restés sans réponse du patient. Le prix du service reste à NEXA; aucun versement médecin n’est dû."
        : "Absence enregistrée : " + readable(appointment.noShowOutcome);
    card.append(textElement("p", "record-card__warning", noShowSummary));
  }
  if (appointment.sessionStatus) {
    card.append(textElement("p", "record-card__meta", "Séance : " + readable(appointment.sessionStatus)));
  }
  card.append(textElement("p", "record-card__meta", "Créé le : " + formatDate(appointment.createdAt)));
  return card;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

export async function loadAppointmentsAdmin(user, { reset = false } = {}) {
  if (!user) return;
  if (reset) {
    activeUser = user;
    nextCursor = null;
    loadSequence += 1;
    void loadConsultationSummary(user);
    list.replaceChildren();
    count.textContent = "0";
    empty.hidden = true;
    moreButton.hidden = true;
    setMessage("");
  } else if (isLoading || activeUser !== user || !nextCursor) {
    return;
  }

  const sequence = loadSequence;
  const cursor = reset ? "" : nextCursor;
  isLoading = true;
  loading.hidden = false;
  moreButton.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(
      user,
      "nexaAdminAppointments",
      "GET",
      undefined,
      cursor ? { cursor } : undefined,
    );
    if (sequence !== loadSequence || activeUser !== user) return;
    const appointments = Array.isArray(payload.appointments) ? payload.appointments : [];
    list.append(...appointments.map(renderAppointment));
    count.textContent = String(list.childElementCount);
    nextCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    empty.hidden = list.childElementCount > 0;
    moreButton.hidden = !nextCursor;
    setMessage("");
  } catch (error) {
    if (sequence === loadSequence && activeUser === user) {
      const text = error instanceof NexaAdminError ? error.message : "Les rendez-vous ne sont pas disponibles pour le moment.";
      setMessage(text, true);
    }
  } finally {
    if (sequence === loadSequence && activeUser === user) {
      isLoading = false;
      loading.hidden = true;
      moreButton.disabled = false;
    }
  }
}

export function clearAppointmentsAdmin() {
  loadSequence += 1;
  summarySequence += 1;
  activeUser = null;
  nextCursor = null;
  isLoading = false;
  list.replaceChildren();
  count.textContent = "0";
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = false;
  setMessage("");
  summaryLoading.hidden = true;
  summaryGrid.replaceChildren();
  showSummaryMessage("");
}

moreButton.addEventListener("click", () => {
  if (activeUser) void loadAppointmentsAdmin(activeUser);
});

summaryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeUser) void loadConsultationSummary(activeUser);
});
