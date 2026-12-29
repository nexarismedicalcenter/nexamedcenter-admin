import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#clinical-records-admin-panel");
const form = document.querySelector("#clinical-records-filter-form");
const patientUidInput = document.querySelector("#clinical-records-patient-uid");
const list = document.querySelector("#clinical-records-list");
const loading = document.querySelector("#clinical-records-loading");
const empty = document.querySelector("#clinical-records-empty");
const message = document.querySelector("#clinical-records-message");
const count = document.querySelector("#clinical-records-count");
const reloadButton = document.querySelector("#clinical-records-reload");
const moreButton = document.querySelector("#clinical-records-more");

let activeUser = null;
let activePatientUid = "";
let nextCursor = null;
let requestSequence = 0;
let loadingRecords = false;

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text || "";
  return element;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function formatDate(value) {
  if (!value) return "Date indisponible";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-HT", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Port-au-Prince",
  }).format(date);
}

function readable(value) {
  return String(value || "Non renseigné").replaceAll("_", " ").toLocaleLowerCase("fr-HT");
}

function renderRecord(record) {
  const card = document.createElement("article");
  card.className = "record-card clinical-record-card";
  const heading = document.createElement("div");
  heading.className = "record-card__head";
  heading.append(textElement("h3", "", record.recordNumber ? `Dossier ${record.recordNumber}` : `Dossier ${record.id}`));
  heading.append(textElement("span", "count-badge", readable(record.status)));
  card.append(heading);
  card.append(textElement("p", "record-card__meta", `Patient : ${record.patientName || "Nom non renseigné"} · N° NEXA : ${record.patientNumber || "non attribué"}`));
  card.append(textElement("p", "record-card__meta", `UID patient : ${record.patientUid || "—"}`));
  card.append(textElement("p", "record-card__meta", `Professionnel : ${record.providerName || "Nom non renseigné"} · UID : ${record.providerUid || "—"}`));
  card.append(textElement("p", "record-card__meta", `Spécialité : ${record.specialtyName || "non renseignée"} · Type : ${readable(record.type)} · Créé le : ${formatDate(record.createdAt)}`));
  return card;
}

async function loadRecords(user, { append = false, patientUid = activePatientUid } = {}) {
  if (!user || loadingRecords) return false;
  if (!append) {
    activePatientUid = patientUid;
    nextCursor = null;
    list.replaceChildren();
    empty.hidden = true;
  }
  const requestCursor = append ? nextCursor : null;
  const sequence = ++requestSequence;
  loadingRecords = true;
  panel.setAttribute("aria-busy", "true");
  loading.hidden = false;
  for (const control of form.elements) control.disabled = true;
  moreButton.disabled = true;
  setMessage("");

  try {
    const query = {
      ...(activePatientUid ? { patientUid: activePatientUid } : {}),
      ...(requestCursor ? { cursor: requestCursor } : {}),
    };
    const payload = await requestNexaAdminFunction(user, "nexaAdminClinicalRecords", "GET", undefined, query);
    if (activeUser !== user || sequence !== requestSequence) return false;
    const records = Array.isArray(payload.records) ? payload.records : [];
    list.append(...records.map(renderRecord));
    nextCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    count.textContent = nextCursor ? `${list.childElementCount}+` : String(list.childElementCount);
    count.setAttribute("aria-label", nextCursor ? `Au moins ${list.childElementCount} dossiers chargés` : `${list.childElementCount} dossiers chargés`);
    moreButton.hidden = !nextCursor;
    empty.hidden = list.childElementCount > 0;
    return true;
  } catch (error) {
    if (activeUser === user && sequence === requestSequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "Les dossiers médicaux ne sont pas accessibles.", true);
    }
    return false;
  } finally {
    if (sequence === requestSequence) loadingRecords = false;
    if (activeUser === user && sequence === requestSequence) {
      panel.removeAttribute("aria-busy");
      loading.hidden = true;
      for (const control of form.elements) control.disabled = false;
      moreButton.disabled = !nextCursor;
    }
  }
}

export function loadClinicalRecordsAdmin(user) {
  activeUser = user || null;
  return loadRecords(activeUser, { patientUid: patientUidInput.value.trim() });
}

export function clearClinicalRecordsAdmin() {
  activeUser = null;
  activePatientUid = "";
  nextCursor = null;
  requestSequence += 1;
  loadingRecords = false;
  form.reset();
  list.replaceChildren();
  count.textContent = "0";
  count.setAttribute("aria-label", "0 dossier chargé");
  loading.hidden = true;
  empty.hidden = false;
  for (const control of form.elements) control.disabled = false;
  moreButton.hidden = true;
  moreButton.disabled = true;
  panel.removeAttribute("aria-busy");
  setMessage("");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeUser) void loadRecords(activeUser, { patientUid: patientUidInput.value.trim() });
});

reloadButton.addEventListener("click", () => {
  if (activeUser) void loadRecords(activeUser);
});

moreButton.addEventListener("click", () => {
  if (activeUser && nextCursor) void loadRecords(activeUser, { append: true });
});
