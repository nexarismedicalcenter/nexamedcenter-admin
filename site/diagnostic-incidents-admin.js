import { requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#diagnostic-incidents-admin-panel");
const form = document.querySelector("#diagnostic-incidents-form");
const providerTypeInput = document.querySelector("#diagnostic-incident-provider-type");
const categoryInput = document.querySelector("#diagnostic-incident-category");
const severityInput = document.querySelector("#diagnostic-incident-severity");
const relatedOrderInput = document.querySelector("#diagnostic-incident-order-id");
const createButton = document.querySelector("#diagnostic-incident-create");
const reloadButton = document.querySelector("#diagnostic-incidents-reload");
const moreButton = document.querySelector("#diagnostic-incidents-more");
const list = document.querySelector("#diagnostic-incidents-list");
const loading = document.querySelector("#diagnostic-incidents-loading");
const empty = document.querySelector("#diagnostic-incidents-empty");
const message = document.querySelector("#diagnostic-incidents-message");

const CATEGORY_LABELS = {
  OFFER_REVIEW: "Revue d’une offre",
  RESULT_UPLOAD: "Dépôt d’un résultat",
  ORDER_WORKFLOW: "Parcours d’une commande",
  PARTNER_PROFILE: "Profil partenaire",
  SERVICE_AVAILABILITY: "Disponibilité du service",
  OTHER: "Autre problème opérationnel",
};
const RESOLUTION_LABELS = {
  COMPLETED: "Problème résolu",
  REFERRED_TO_PROVIDER: "Transmis au partenaire",
  NO_ACTION: "Aucune action requise",
  DUPLICATE: "Doublon",
};

let adminUser = null;
let cursor = "";
let hasMore = false;
let loadingIncidents = false;
let generation = 0;
let busyIncidentId = "";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince" }).format(date)
    : "Date non disponible";
}

function addStatusAction(container, incident, status, label, resolutionCode = "") {
  const button = element("button", "button button--secondary", label);
  button.type = "button";
  button.disabled = Boolean(busyIncidentId);
  button.addEventListener("click", () => { void updateIncident(incident, status, resolutionCode); });
  container.append(button);
}

function renderIncident(incident) {
  const card = element("article", "record-card diagnostic-incident-card");
  const heading = element("div", "record-card__head");
  const service = incident.providerType === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging";
  const statusLabel = incident.status === "IN_PROGRESS" ? "En cours" : incident.status === "RESOLVED" ? "Clôturé" : "Ouvert";
  heading.append(element("h3", "", CATEGORY_LABELS[incident.category] || "Incident opérationnel"));
  heading.append(element("span", "count-badge", statusLabel));
  card.append(heading);
  card.append(element("p", "record-card__meta", `${service} · Gravité ${incident.severity === "HIGH" ? "élevée" : incident.severity === "MEDIUM" ? "moyenne" : "faible"} · Créé le ${formatDate(incident.createdAt)}`));
  if (incident.relatedOrderId) card.append(element("p", "record-card__meta", `Référence de commande : ${incident.relatedOrderId}`));
  if (incident.resolutionCode) card.append(element("p", "record-card__meta", `Résolution : ${RESOLUTION_LABELS[incident.resolutionCode] || "Enregistrée"}`));

  if (incident.status !== "RESOLVED") {
    const actions = element("div", "diagnostic-incident-actions");
    if (incident.status === "OPEN") addStatusAction(actions, incident, "IN_PROGRESS", "Prendre en charge");
    if (incident.status === "IN_PROGRESS") addStatusAction(actions, incident, "OPEN", "Repasser à ouvert");
    const resolutionLabel = element("label", "diagnostic-incident-resolution", "Code de résolution");
    const resolution = document.createElement("select");
    resolution.setAttribute("aria-label", `Code de résolution pour l’incident ${incident.id}`);
    resolution.append(new Option("Choisir…", ""));
    for (const [value, label] of Object.entries(RESOLUTION_LABELS)) resolution.append(new Option(label, value));
    resolutionLabel.append(resolution);
    actions.append(resolutionLabel);
    const closeButton = element("button", "button button--secondary", "Clôturer l’incident");
    closeButton.type = "button";
    closeButton.disabled = true;
    closeButton.addEventListener("click", () => { void updateIncident(incident, "RESOLVED", resolution.value); });
    actions.append(closeButton);
    resolution.addEventListener("change", () => {
      closeButton.disabled = !resolution.value || Boolean(busyIncidentId);
    });
    card.append(actions);
  }
  return card;
}

async function loadIncidents(user, { append = false } = {}) {
  if (!user || loadingIncidents) return false;
  if (!append) {
    cursor = "";
    hasMore = false;
    list.replaceChildren();
    empty.hidden = true;
  }
  const requestCursor = append ? cursor : "";
  const currentGeneration = ++generation;
  loadingIncidents = true;
  panel.setAttribute("aria-busy", "true");
  loading.hidden = false;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticIncidents", "GET", undefined, requestCursor ? { cursor: requestCursor } : undefined);
    if (adminUser !== user || currentGeneration !== generation) return false;
    const incidents = Array.isArray(payload.incidents) ? payload.incidents : [];
    list.append(...incidents.map(renderIncident));
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = payload.hasMore === true && Boolean(cursor);
    moreButton.hidden = !hasMore;
    empty.hidden = list.childElementCount > 0;
    return true;
  } catch (error) {
    if (adminUser === user && currentGeneration === generation) {
      setMessage(error instanceof Error ? error.message : "Les incidents ne sont pas accessibles.", true);
    }
    return false;
  } finally {
    if (currentGeneration === generation) loadingIncidents = false;
    if (adminUser === user && currentGeneration === generation) {
      panel.removeAttribute("aria-busy");
      loading.hidden = true;
      reloadButton.disabled = false;
      moreButton.disabled = !hasMore;
    }
  }
}

async function updateIncident(incident, status, resolutionCode) {
  if (!adminUser || busyIncidentId) return;
  if (status === "RESOLVED" && !resolutionCode) {
    setMessage("Choisissez un code de résolution avant de clôturer l’incident.", true);
    return;
  }
  const user = adminUser;
  busyIncidentId = incident.id;
  setMessage("Mise à jour de l’incident…");
  try {
    await requestNexaAdminFunction(user, "nexaAdminDiagnosticIncidents", "POST", {
      action: "UPDATE", incidentId: incident.id, status, ...(resolutionCode ? { resolutionCode } : {}),
    });
    if (adminUser !== user) return;
    busyIncidentId = "";
    const reloaded = await loadIncidents(user);
    if (reloaded && adminUser === user) setMessage("Le statut de l’incident a été mis à jour.");
  } catch (error) {
    if (adminUser === user) setMessage(error instanceof Error ? error.message : "L’incident n’a pas été mis à jour.", true);
  } finally {
    busyIncidentId = "";
  }
}

export async function loadDiagnosticIncidentsAdmin(user) {
  adminUser = user || null;
  return loadIncidents(adminUser);
}

export function clearDiagnosticIncidentsAdmin() {
  adminUser = null;
  if (form) form.reset();
  generation += 1;
  cursor = "";
  hasMore = false;
  loadingIncidents = false;
  busyIncidentId = "";
  if (list) list.replaceChildren();
  if (empty) empty.hidden = false;
  if (loading) loading.hidden = true;
  if (reloadButton) reloadButton.disabled = false;
  if (moreButton) { moreButton.hidden = true; moreButton.disabled = true; }
  if (createButton) createButton.disabled = false;
  if (panel) panel.removeAttribute("aria-busy");
  if (message) { message.textContent = ""; message.hidden = true; }
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!adminUser || createButton.disabled) return;
  const user = adminUser;
  createButton.disabled = true;
  setMessage("Enregistrement de l’incident…");
  try {
    await requestNexaAdminFunction(user, "nexaAdminDiagnosticIncidents", "POST", {
      action: "CREATE",
      providerType: providerTypeInput.value,
      category: categoryInput.value,
      severity: severityInput.value,
      ...(relatedOrderInput.value.trim() ? { relatedOrderId: relatedOrderInput.value.trim() } : {}),
    });
    if (adminUser !== user) return;
    form.reset();
    const reloaded = await loadIncidents(user);
    if (reloaded && adminUser === user) setMessage("L’incident opérationnel a été enregistré.");
  } catch (error) {
    if (adminUser === user) setMessage(error instanceof Error ? error.message : "L’incident n’a pas été enregistré.", true);
  } finally {
    if (adminUser === user) createButton.disabled = false;
  }
});

reloadButton?.addEventListener("click", () => { if (adminUser) void loadIncidents(adminUser); });
moreButton?.addEventListener("click", () => { if (adminUser && hasMore) void loadIncidents(adminUser, { append: true }); });
