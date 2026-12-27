import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const list = document.querySelector("#appointment-admin-list");
const loading = document.querySelector("#appointment-admin-loading");
const empty = document.querySelector("#appointment-admin-empty");
const message = document.querySelector("#appointment-admin-message");
const count = document.querySelector("#appointment-admin-count");
const moreButton = document.querySelector("#appointment-admin-more");
let activeUser = null;
let nextCursor = null;
let loadSequence = 0;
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
}

moreButton.addEventListener("click", () => {
  if (activeUser) void loadAppointmentsAdmin(activeUser);
});
