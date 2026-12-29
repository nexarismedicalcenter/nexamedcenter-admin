import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-incident-create-form");
const createButton = document.querySelector("#pharmacy-incident-create");
const list = document.querySelector("#pharmacy-incidents-list");
const count = document.querySelector("#pharmacy-incidents-count");
const loading = document.querySelector("#pharmacy-incidents-loading");
const empty = document.querySelector("#pharmacy-incidents-empty");
const message = document.querySelector("#pharmacy-incidents-message");
const moreButton = document.querySelector("#pharmacy-incidents-more");

const types = {
  order_dispute: "Litige de commande",
  payment_dispute: "Litige de paiement",
  missing_product: "Produit manquant",
  order_error: "Erreur de commande",
  refund_error: "Problème de remboursement",
  other: "Autre problème opérationnel",
};
const statuses = { open: "À traiter", in_analysis: "En analyse", resolved: "Résolu", closed: "Clos" };
let activeUser = null;
let incidents = [];
let cursor = "";
let hasMore = false;
let busy = false;
let requestSequence = 0;

function setMessage(value = "", isError = false) {
  message.textContent = value;
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function dateLabel(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "Date indisponible";
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}

function renderIncident(incident) {
  const card = element("article", "record-card pharmacy-incident-card");
  card.append(element("h3", "", incident.title || "Incident sans titre"));
  const meta = element("p", "pharmacy-incident-card__meta", `${types[incident.type] || "Autre problème opérationnel"} · ${statuses[incident.status] || incident.status} · ${dateLabel(incident.createdAt)}`);
  card.append(meta);
  if (incident.orderId) card.append(element("p", "pharmacy-incident-card__meta", `Commande : ${incident.orderNumber || incident.orderId}`));
  card.append(element("p", "", incident.description));
  if (Array.isArray(incident.notes) && incident.notes.length) {
    const heading = element("strong", "", "Suivi");
    const notes = element("ul", "pharmacy-incident-card__notes");
    for (const note of incident.notes) notes.append(element("li", "", `${dateLabel(note.createdAt)} — ${note.text}`));
    card.append(heading, notes);
  }

  const update = element("form", "pharmacy-incident-update");
  update.dataset.incidentId = incident.id;
  const statusLabel = element("label", "", "Statut");
  const statusSelect = element("select");
  statusSelect.name = "status";
  for (const [value, label] of Object.entries(statuses)) {
    const option = element("option", "", label);
    option.value = value;
    option.selected = value === incident.status;
    statusSelect.append(option);
  }
  statusLabel.append(statusSelect);
  const noteLabel = element("label", "", "Note de suivi");
  const note = element("textarea");
  note.name = "note";
  note.required = true;
  note.minLength = 5;
  note.maxLength = 800;
  note.rows = 2;
  noteLabel.append(note);
  const submit = element("button", "button button--secondary", "Enregistrer le suivi");
  submit.type = "submit";
  update.append(statusLabel, noteLabel, submit);
  card.append(update);
  update.addEventListener("submit", (event) => {
    event.preventDefault();
    void updateIncident(update, submit);
  });
  return card;
}

function render() {
  list.replaceChildren(...incidents.map(renderIncident));
  count.textContent = String(incidents.length);
  empty.hidden = incidents.length > 0 || hasMore;
  moreButton.hidden = !hasMore;
  moreButton.disabled = busy;
}

async function updateIncident(updateForm, button) {
  if (!activeUser) return;
  const data = new FormData(updateForm);
  button.disabled = true;
  try {
    await requestNexaAdminFunction(activeUser, "nexaAdminPharmacyIncidents", "POST", {
      action: "UPDATE",
      incidentId: updateForm.dataset.incidentId,
      status: String(data.get("status") || ""),
      note: String(data.get("note") || "").trim(),
    });
    setMessage("Le suivi de l’incident a été enregistré.");
    await loadPharmacyIncidentsAdmin(activeUser);
  } catch (error) {
    setMessage(error instanceof NexaAdminError ? error.message : "Le suivi n’a pas pu être enregistré.", true);
  } finally {
    button.disabled = false;
  }
}

export async function loadPharmacyIncidentsAdmin(user, append = false) {
  if (!user || busy) return;
  activeUser = user;
  const sequence = ++requestSequence;
  const requestedCursor = append ? cursor : "";
  busy = true;
  loading.hidden = false;
  moreButton.disabled = true;
  setMessage("");
  if (!append) {
    incidents = [];
    cursor = "";
    hasMore = false;
    render();
  }
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPharmacyIncidents", "GET", undefined, requestedCursor ? { cursor: requestedCursor } : undefined);
    if (activeUser !== user || requestSequence !== sequence) return;
    const page = Array.isArray(payload.incidents) ? payload.incidents : [];
    incidents = append ? incidents.concat(page) : page;
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = payload.hasMore === true && Boolean(cursor);
    render();
  } catch (error) {
    if (activeUser === user && requestSequence === sequence) setMessage(error instanceof NexaAdminError ? error.message : "Les incidents pharmacie ne sont pas accessibles.", true);
  } finally {
    if (requestSequence === sequence) {
      busy = false;
      loading.hidden = true;
      moreButton.disabled = false;
      render();
    }
  }
}

export function clearPharmacyIncidentsAdmin() {
  requestSequence += 1;
  activeUser = null;
  incidents = [];
  cursor = "";
  hasMore = false;
  busy = false;
  form.reset();
  list.replaceChildren();
  count.textContent = "0";
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = false;
  createButton.disabled = false;
  setMessage("");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeUser) return;
  const data = new FormData(form);
  createButton.disabled = true;
  try {
    await requestNexaAdminFunction(activeUser, "nexaAdminPharmacyIncidents", "POST", {
      action: "CREATE",
      title: String(data.get("title") || "").trim(),
      type: String(data.get("type") || ""),
      description: String(data.get("description") || "").trim(),
      orderId: String(data.get("orderId") || "").trim(),
    });
    form.reset();
    setMessage("L’incident a été créé et inscrit dans le journal NEXA.");
    await loadPharmacyIncidentsAdmin(activeUser);
  } catch (error) {
    setMessage(error instanceof NexaAdminError ? error.message : "L’incident n’a pas pu être créé.", true);
  } finally {
    createButton.disabled = false;
  }
});

moreButton.addEventListener("click", () => { if (activeUser) void loadPharmacyIncidentsAdmin(activeUser, true); });
