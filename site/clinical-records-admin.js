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

function optionalDate(value) {
  return value ? formatDate(value) : "—";
}

function appendClinicalText(parent, title, value) {
  if (typeof value !== "string" || !value.trim()) return;
  const section = document.createElement("section");
  section.className = "clinical-record-detail__block";
  section.append(textElement("h4", "", title), textElement("p", "", value.trim()));
  parent.append(section);
}

function appendClinicalList(parent, title, values) {
  if (!Array.isArray(values) || values.length === 0) return;
  const section = document.createElement("section");
  section.className = "clinical-record-detail__block";
  section.append(textElement("h4", "", title));
  const list = document.createElement("ul");
  list.className = "clinical-record-detail__list";
  for (const value of values) list.append(textElement("li", "", value));
  section.append(list);
  parent.append(section);
}

function renderClinicalRecordDetails(record) {
  const content = record.clinicalContent && typeof record.clinicalContent === "object" ? record.clinicalContent : {};
  const wrapper = document.createElement("div");
  wrapper.className = "clinical-record-detail";
  const metadata = document.createElement("dl");
  metadata.className = "clinical-record-detail__meta";
  for (const [label, value] of [
    ["Statut", readable(record.status)], ["Version", String(record.version || 1)],
    ["Créé le", optionalDate(record.createdAt)], ["Mis à jour le", optionalDate(record.updatedAt)],
    ["Finalisé le", optionalDate(record.finalizedAt)], ["Médecin", record.providerName || "Non renseigné"],
    ["Spécialité", record.specialtyName || "Non renseignée"],
  ]) {
    const item = document.createElement("div");
    item.append(textElement("dt", "", label), textElement("dd", "", value));
    metadata.append(item);
  }
  wrapper.append(metadata);

  const textLabels = [
    ["consultationReason", "Motif de consultation"], ["history", "Antécédents et habitudes"],
    ["relevantHistory", "Antécédents médicaux pertinents"], ["allergies", "Allergies"],
    ["currentTreatments", "Traitements actuels"], ["symptoms", "Symptômes"],
    ["clinicalObservations", "Observations cliniques"], ["clinicalAssessment", "Évaluation clinique"],
    ["diagnoses", "Diagnostic"], ["carePlan", "Plan de soins"], ["recommendations", "Recommandations"],
    ["followUp", "Suivi"], ["additionalNotes", "Notes complémentaires"],
  ];
  for (const [field, label] of textLabels) appendClinicalText(wrapper, label, content[field]);

  const vitalLabels = {
    systolic: "Pression systolique", diastolic: "Pression diastolique", heartRate: "Fréquence cardiaque",
    respiratoryRate: "Fréquence respiratoire", spo2: "SpO₂", glycemia: "Glycémie", temperature: "Température",
    weight: "Poids", height: "Taille",
  };
  const vitals = content.patientVitals && typeof content.patientVitals === "object" ? content.patientVitals : {};
  const vitalItems = Object.entries(vitalLabels).flatMap(([field, label]) => {
    const value = vitals[field];
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    const unit = field === "weight" ? ` ${vitals.weightUnit || "kg"}`
      : field === "height" ? ` ${vitals.heightUnit || "cm"}`
        : field === "temperature" ? " °C" : field === "glycemia" ? " mg/dL"
          : field === "systolic" || field === "diastolic" ? " mmHg"
            : field === "heartRate" || field === "respiratoryRate" ? " /min"
              : field === "spo2" ? " %" : "";
    return [[label, `${value}${unit}`]];
  });
  if (vitalItems.length) {
    const section = document.createElement("section");
    section.className = "clinical-record-detail__block";
    section.append(textElement("h4", "", "Signes vitaux"));
    const list = document.createElement("dl");
    list.className = "clinical-record-detail__vitals";
    for (const [label, value] of vitalItems) {
      const item = document.createElement("div");
      item.append(textElement("dt", "", label), textElement("dd", "", value));
      list.append(item);
    }
    section.append(list);
    wrapper.append(section);
  }

  if (Array.isArray(content.medications) && content.medications.length) {
    const section = document.createElement("section");
    section.className = "clinical-record-detail__block";
    section.append(textElement("h4", "", "Médicaments prescrits"));
    const list = document.createElement("ul");
    list.className = "clinical-record-detail__medications";
    for (const medication of content.medications) {
      if (!medication || typeof medication !== "object") continue;
      const item = document.createElement("li");
      item.append(textElement("strong", "", medication.name || "Médicament"));
      const facts = [medication.dosage, medication.form, medication.route, medication.quantity === null ? "" : `Quantité : ${medication.quantity}`, medication.duration, medication.instructions].filter(Boolean);
      if (facts.length) item.append(textElement("p", "", facts.join(" · ")));
      list.append(item);
    }
    section.append(list);
    wrapper.append(section);
  }

  appendClinicalList(wrapper, "Examens de laboratoire", content.laboratoryTests);
  appendClinicalList(wrapper, "Examens d’imagerie", content.imagingExams);
  if (record.signature?.name || record.signature?.signedAt) {
    const signature = document.createElement("section");
    signature.className = "clinical-record-detail__signature";
    signature.append(textElement("h4", "", "Signature médicale"));
    signature.append(textElement("p", "", [record.signature.name, record.signature.specialty, record.signature.signedAt ? formatDate(record.signature.signedAt) : ""].filter(Boolean).join(" · ")));
    wrapper.append(signature);
  }
  if (Array.isArray(record.addenda) && record.addenda.length) {
    const section = document.createElement("section");
    section.className = "clinical-record-detail__block";
    section.append(textElement("h4", "", "Addenda signés"));
    for (const addendum of record.addenda) {
      const article = document.createElement("article");
      article.className = "clinical-record-detail__addendum";
      article.append(textElement("strong", "", addendum.signatureName || "Médecin NEXA"));
      if (addendum.createdAt) article.append(textElement("p", "", formatDate(addendum.createdAt)));
      appendClinicalText(article, "Motif", addendum.reason);
      appendClinicalText(article, "Correction", addendum.content);
      section.append(article);
    }
    wrapper.append(section);
  }
  return wrapper;
}

async function toggleClinicalRecordDetails(record, details, button) {
  if (!details.hidden) {
    details.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.textContent = "Ouvrir le dossier clinique";
    return;
  }
  details.hidden = false;
  button.setAttribute("aria-expanded", "true");
  button.textContent = "Masquer le dossier clinique";
  if (details.dataset.loaded === "true") return;
  const user = activeUser;
  if (!user) return;
  button.disabled = true;
  details.replaceChildren(textElement("p", "loading", "Chargement du dossier clinique…"));
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminClinicalRecordDetails", "GET", undefined, { recordId: record.id });
    if (activeUser !== user) return;
    details.replaceChildren(renderClinicalRecordDetails(payload.record || {}));
    details.dataset.loaded = "true";
  } catch (error) {
    if (activeUser === user) details.replaceChildren(textElement("p", "message--error", error instanceof NexaAdminError ? error.message : "Le dossier clinique ne peut pas être affiché."));
  } finally {
    button.disabled = false;
  }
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
  const detailButton = document.createElement("button");
  detailButton.type = "button";
  detailButton.className = "button button--secondary clinical-record-detail__toggle";
  detailButton.textContent = "Ouvrir le dossier clinique";
  detailButton.setAttribute("aria-expanded", "false");
  const details = document.createElement("section");
  details.className = "clinical-record-detail-panel";
  details.id = `clinical-record-details-${String(record.id).replace(/[^A-Za-z0-9_-]/g, "")}`;
  details.hidden = true;
  details.setAttribute("aria-label", `Dossier clinique ${record.recordNumber || record.id}`);
  detailButton.setAttribute("aria-controls", details.id);
  detailButton.addEventListener("click", () => void toggleClinicalRecordDetails(record, details, detailButton));
  card.append(detailButton, details);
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
