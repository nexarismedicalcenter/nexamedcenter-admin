import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#agenda-admin-panel");
const form = document.querySelector("#agenda-admin-period");
const fromInput = document.querySelector("#agenda-admin-from");
const toInput = document.querySelector("#agenda-admin-to");
const bookingTypeInput = document.querySelector("#agenda-admin-booking-type");
const statusInput = document.querySelector("#agenda-admin-status");
const providerInput = document.querySelector("#agenda-admin-provider");
const list = document.querySelector("#agenda-admin-list");
const loading = document.querySelector("#agenda-admin-loading");
const empty = document.querySelector("#agenda-admin-empty");
const message = document.querySelector("#agenda-admin-message");
const reloadButton = document.querySelector("#agenda-admin-reload");
const moreButton = document.querySelector("#agenda-admin-more");

const bookingLabels = {
  teleconsultation: "Téléconsultation",
  doctor_proposed_appointment: "Rendez-vous proposé par le médecin",
  home_visit: "Visite médicale à domicile",
};

let adminUser = null;
let cursor = "";
let loadingPage = false;
let generation = 0;
let activeFilters = null;

function dateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initializePeriod() {
  if (fromInput.value && toInput.value) return;
  const from = new Date();
  const to = new Date(from);
  to.setDate(to.getDate() + 6);
  fromInput.value = dateValue(from);
  toInput.value = dateValue(to);
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function readable(value) {
  return String(value || "—").replace(/[_-]+/g, " ").toLocaleLowerCase("fr-HT");
}

function money(value) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0
    ? new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(amount) + " HTG"
    : "Montant indisponible";
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince" }).format(date)
    : "Horaire indisponible";
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function renderAppointment(appointment) {
  const card = element("article", "record-card appointment-admin-card");
  const kind = bookingLabels[appointment.bookingType] || "Rendez-vous NEXA";
  const interval = appointment.endsAt
    ? `${formatDate(appointment.startsAt)} – ${formatDate(appointment.endsAt)}`
    : formatDate(appointment.startsAt);
  card.append(
    element("h3", "", `${kind} · ${appointment.appointmentId || "Référence indisponible"}`),
    element("p", "record-card__meta", `${appointment.providerName || "Professionnel NEXA"} · ${interval}`),
    element("p", "record-card__meta", `État : ${readable(appointment.status)} · Paiement : ${readable(appointment.paymentStatus)} · Mode : ${readable(appointment.paymentMethod)}`),
    element("p", "record-card__amount", `Service ${money(appointment.amount)} · frais ${money(appointment.transactionFee)} · total ${money(appointment.totalAmount)}`),
  );
  if (appointment.homeVisitMissionStatus) {
    card.append(element("p", "record-card__meta", `Mission : ${readable(appointment.homeVisitMissionStatus)}`));
  }
  return card;
}

function currentFilters() {
  return {
    from: fromInput.value,
    to: toInput.value,
    bookingType: bookingTypeInput.value,
    status: statusInput.value.trim().toUpperCase(),
    provider: providerInput.value.trim(),
  };
}

function filtersChanged() {
  if (!activeFilters) return true;
  const draft = currentFilters();
  return Object.keys(activeFilters).some((key) => draft[key] !== activeFilters[key]);
}

function updateMoreButton() {
  moreButton.disabled = loadingPage || !cursor || filtersChanged();
}

async function loadPage(reset = false) {
  if (!adminUser || loadingPage) return;
  const filters = reset ? currentFilters() : activeFilters;
  if (!filters) return;
  const { from, to } = filters;
  const start = new Date(`${from}T00:00:00.000Z`).getTime();
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  const days = (end - start) / 86_400_000 + 1;
  if (!from || !to || !Number.isFinite(days) || days < 1 || days > 31) {
    setMessage("Choisissez une période comprise entre 1 et 31 jours.", true);
    return;
  }
  if (reset) {
    generation += 1;
    cursor = "";
    activeFilters = filters;
    list.replaceChildren();
    empty.hidden = true;
    moreButton.hidden = true;
    setMessage("");
  } else if (!cursor) {
    return;
  }

  const requestGeneration = generation;
  const user = adminUser;
  const requestCursor = reset ? "" : cursor;
  loadingPage = true;
  root.setAttribute("aria-busy", "true");
  loading.hidden = false;
  reloadButton.disabled = true;
  for (const control of form.querySelectorAll("input, select, button")) control.disabled = true;
  moreButton.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminAgenda", "GET", undefined, {
      ...filters,
      ...(requestCursor ? { cursor: requestCursor } : {}),
    });
    if (adminUser !== user || requestGeneration !== generation) return;
    const appointments = Array.isArray(payload.appointments) ? payload.appointments : [];
    list.append(...appointments.map(renderAppointment));
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    moreButton.hidden = !cursor;
    empty.hidden = list.childElementCount > 0;
    setMessage(list.childElementCount
      ? `${list.childElementCount} rendez-vous affiché(s) pour cette recherche.`
      : cursor
        ? "Aucun rendez-vous correspondant sur cette page; chargez la suite pour continuer la recherche."
        : "Aucun rendez-vous ne correspond à ces filtres.");
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) {
      setMessage(error instanceof NexaAdminError ? error.message : "L’agenda ne peut pas être chargé.", true);
    }
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loadingPage = false;
      root.setAttribute("aria-busy", "false");
      loading.hidden = true;
      reloadButton.disabled = false;
      for (const control of form.querySelectorAll("input, select, button")) control.disabled = false;
      updateMoreButton();
    }
  }
}

export function loadAgendaAdmin(user) {
  const nextUser = user || null;
  if (adminUser !== nextUser) {
    generation += 1;
    loadingPage = false;
    activeFilters = null;
    adminUser = nextUser;
  }
  if (!adminUser) return;
  initializePeriod();
  return loadPage(true);
}

export function clearAgendaAdmin() {
  generation += 1;
  adminUser = null;
  cursor = "";
  loadingPage = false;
  activeFilters = null;
  root.setAttribute("aria-busy", "false");
  list.replaceChildren();
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = true;
  reloadButton.disabled = false;
  fromInput.disabled = false;
  toInput.disabled = false;
  form.querySelector("button[type='submit']").disabled = false;
  for (const control of form.querySelectorAll("input, select")) control.disabled = false;
  setMessage("");
}

form.addEventListener("submit", (event) => { event.preventDefault(); void loadPage(true); });
reloadButton.addEventListener("click", () => { void loadPage(true); });
moreButton.addEventListener("click", () => { if (cursor) void loadPage(false); });
for (const control of form.querySelectorAll("input, select")) {
  control.addEventListener("input", updateMoreButton);
  control.addEventListener("change", updateMoreButton);
}
