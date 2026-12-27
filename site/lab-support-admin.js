import { requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#lab-support-admin-panel");
const list = document.querySelector("#lab-support-list");
const loading = document.querySelector("#lab-support-loading");
const empty = document.querySelector("#lab-support-empty");
const message = document.querySelector("#lab-support-message");
const reloadButton = document.querySelector("#lab-support-reload");

const statuses = { OPEN: "Ouvert", IN_PROGRESS: "En cours", RESOLVED: "Résolu", CLOSED: "Fermé" };
const categories = { commande: "Commande", examen: "Examen", resultat: "Résultat", paiement: "Paiement", remboursement: "Remboursement", decaissement: "Décaissement", compte: "Compte", technique: "Technique" };
let adminUser = null;
let tickets = [];
let selectedTicket = null;
let busyId = "";

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function dateLabel(value) {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? "Date indisponible" : new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function renderThread(ticket, container) {
  const thread = element("div", "admin-support-thread");
  if (ticket.messages?.length) {
    const messages = element("ol");
    ticket.messages.forEach((item) => {
      const row = element("li");
      row.append(element("strong", "", "Support NEXA"), element("p", "", item.message), element("small", "", dateLabel(item.createdAt)));
      messages.append(row);
    });
    thread.append(messages);
  } else {
    thread.append(element("p", "", "Aucune réponse envoyée."));
  }

  const replyLabel = element("label", "admin-alert-label", "Réponse au partenaire");
  const replyInput = document.createElement("textarea");
  replyInput.maxLength = 3000;
  replyInput.rows = 4;
  replyInput.disabled = busyId === ticket.id;
  replyInput.setAttribute("aria-label", "Réponse au partenaire");
  replyLabel.append(replyInput);
  const statusLabel = element("label", "admin-alert-label", "Statut du ticket");
  const statusSelect = document.createElement("select");
  statusSelect.setAttribute("aria-label", "Statut du ticket");
  statusSelect.disabled = busyId === ticket.id;
  Object.entries(statuses).forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = value === ticket.status;
    statusSelect.append(option);
  });
  statusLabel.append(statusSelect);

  const actions = element("div", "admin-application-actions");
  const replyButton = element("button", "admin-button", "Envoyer la réponse");
  replyButton.type = "button";
  replyButton.disabled = busyId === ticket.id;
  replyButton.addEventListener("click", () => void reply(ticket, replyInput.value));
  const saveButton = element("button", "admin-button admin-button-light", "Enregistrer le statut");
  saveButton.type = "button";
  saveButton.disabled = busyId === ticket.id || statusSelect.value === ticket.status;
  statusSelect.addEventListener("change", () => { saveButton.disabled = busyId === ticket.id || statusSelect.value === ticket.status; });
  saveButton.addEventListener("click", () => void updateStatus(ticket, statusSelect.value));
  actions.append(replyButton, saveButton);
  thread.append(replyLabel, statusLabel, actions);
  container.append(thread);
}

function renderTicket(ticket) {
  const card = element("article", "record-card lab-support-card");
  const header = element("div", "record-card__head");
  const identity = element("div");
  identity.append(
    element("h3", "", ticket.subject),
    element("p", "record-card__meta", `${categories[ticket.category] || "Technique"} · ${statuses[ticket.status] || ticket.status} · Compte partenaire ${ticket.requesterUid}`),
    element("p", "record-card__meta", `${ticket.messageCount || 0} réponse(s) · ${dateLabel(ticket.updatedAt || ticket.createdAt)}`),
  );
  const open = element("button", "button button--secondary", selectedTicket?.id === ticket.id ? "Actualiser l’échange" : "Ouvrir l’échange");
  open.type = "button";
  open.disabled = Boolean(busyId);
  open.addEventListener("click", () => void openTicket(ticket.id));
  header.append(identity, open);
  card.append(header, element("p", "record-card__meta lab-support-description", ticket.description));
  if (selectedTicket?.id === ticket.id) renderThread(selectedTicket, card);
  return card;
}

function render() {
  list.replaceChildren(...tickets.map(renderTicket));
  empty.hidden = tickets.length > 0;
}

async function load() {
  if (!adminUser || busyId) return;
  loading.hidden = false;
  setMessage("");
  try {
    const response = await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport");
    tickets = Array.isArray(response.tickets) ? response.tickets : [];
    if (selectedTicket) {
      const summary = tickets.find((ticket) => ticket.id === selectedTicket.id);
      selectedTicket = summary ? { ...summary, ...(Array.isArray(selectedTicket.messages) ? { messages: selectedTicket.messages } : {}) } : null;
    }
    render();
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Les tickets ne peuvent pas être chargés.", true);
  } finally { loading.hidden = true; }
}

async function openTicket(ticketId) {
  if (!adminUser || busyId) return;
  busyId = ticketId;
  setMessage("");
  try {
    const response = await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport", "GET", undefined, { ticketId });
    selectedTicket = response.ticket;
    render();
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Le fil ne peut pas être chargé.", true);
  } finally { busyId = ""; render(); }
}

async function reply(ticket, text) {
  const replyText = text.trim();
  if (!adminUser || busyId || replyText.length < 2) {
    if (replyText.length < 2) setMessage("La réponse doit contenir au moins deux caractères.", true);
    return;
  }
  busyId = ticket.id;
  setMessage("");
  render();
  try {
    await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport", "POST", { ticketId: ticket.id, action: "REPLY", message: replyText });
    const response = await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport", "GET", undefined, { ticketId: ticket.id });
    selectedTicket = response.ticket;
    busyId = "";
    await load();
    setMessage("La réponse a été envoyée au partenaire.");
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "La réponse n’a pas été enregistrée.", true);
  } finally { busyId = ""; render(); }
}

async function updateStatus(ticket, status) {
  if (!adminUser || busyId || !Object.hasOwn(statuses, status)) return;
  busyId = ticket.id;
  setMessage("");
  render();
  try {
    await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport", "POST", { ticketId: ticket.id, action: "SET_STATUS", status });
    const response = await requestNexaAdminFunction(adminUser, "nexaAdminLabSupport", "GET", undefined, { ticketId: ticket.id });
    selectedTicket = response.ticket;
    busyId = "";
    await load();
    setMessage("Le statut du ticket a été mis à jour.");
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Le statut n’a pas été enregistré.", true);
  } finally { busyId = ""; render(); }
}

reloadButton.addEventListener("click", () => void load());

export function loadLabSupportAdmin(user) {
  adminUser = user;
  void load();
}

export function clearLabSupportAdmin() {
  adminUser = null;
  tickets = [];
  selectedTicket = null;
  busyId = "";
  list.replaceChildren();
  loading.hidden = true;
  empty.hidden = false;
  setMessage("");
}
