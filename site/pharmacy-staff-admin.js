import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-staff-role-form");
const uidInput = document.querySelector("#pharmacy-staff-role-uid");
const grantButton = document.querySelector("#pharmacy-staff-role-grant");
const reloadButton = document.querySelector("#pharmacy-staff-roles-reload");
const list = document.querySelector("#pharmacy-staff-roles-list");
const loading = document.querySelector("#pharmacy-staff-roles-loading");
const empty = document.querySelector("#pharmacy-staff-roles-empty");
const message = document.querySelector("#pharmacy-staff-roles-message");
const moreButton = document.querySelector("#pharmacy-staff-roles-more");

let activeUser = null;
let staff = [];
let cursor = "";
let hasMore = false;
let busy = false;
let sequence = 0;

function setMessage(value = "", isError = false) {
  message.textContent = value;
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}

function dateLabel(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "Date indisponible";
}

function statusLabel(status) {
  if (status === "ACTIVE") return "Actif";
  if (status === "SUSPENDED") return "Suspendu";
  return "Révoqué";
}

function renderRecord(record) {
  const card = element("article", "record-card pharmacy-incident-card");
  card.append(element("h3", "", "Administrateur pharmacie"));
  card.append(element("p", "pharmacy-incident-card__meta", `UID : ${record.uid}`));
  card.append(element("p", "pharmacy-incident-card__meta", `${statusLabel(record.status)} · Modifié le ${dateLabel(record.updatedAt)}`));

  const actions = element("div", "form-actions");
  if (record.status === "ACTIVE") {
    actions.append(actionButton("Suspendre", "SUSPEND", record.uid, "button button--secondary"));
    actions.append(actionButton("Révoquer", "REVOKE", record.uid, "button button--danger"));
  } else if (record.status === "SUSPENDED") {
    actions.append(actionButton("Réactiver", "GRANT", record.uid, "button button--primary"));
    actions.append(actionButton("Révoquer", "REVOKE", record.uid, "button button--danger"));
  } else {
    actions.append(actionButton("Réactiver", "GRANT", record.uid, "button button--primary"));
  }
  card.append(actions);
  return card;
}

function actionButton(label, action, uid, className) {
  const button = element("button", className, label);
  button.type = "button";
  button.addEventListener("click", () => { void updateRole(uid, action, button); });
  return button;
}

function render() {
  list.replaceChildren(...staff.map(renderRecord));
  empty.hidden = staff.length > 0 || hasMore;
  moreButton.hidden = !hasMore;
  moreButton.disabled = busy;
  grantButton.disabled = busy;
  reloadButton.disabled = busy;
}

async function updateRole(uid, action, button) {
  if (!activeUser || busy) return;
  if (action === "REVOKE" && !window.confirm("Révoquer l’accès pharmacie de ce compte ?")) return;
  const requestUser = activeUser;
  const requestSequence = sequence;
  button.disabled = true;
  try {
    await requestNexaAdminFunction(requestUser, "nexaAdminPharmacyStaffRoles", "POST", {
      action,
      uid,
      ...(action === "GRANT" ? { role: "pharmacy_admin" } : {}),
    });
    if (activeUser !== requestUser || sequence !== requestSequence) return;
    setMessage(action === "GRANT" ? "L’accès pharmacie est actif." : action === "SUSPEND" ? "L’accès pharmacie est suspendu." : "L’accès pharmacie est révoqué.");
    await loadPharmacyStaffAdmin(requestUser);
  } catch (error) {
    if (activeUser === requestUser && sequence === requestSequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "L’accès pharmacie n’a pas pu être modifié.", true);
    }
  } finally {
    button.disabled = false;
  }
}

export async function loadPharmacyStaffAdmin(user, append = false) {
  if (!user || busy) return;
  activeUser = user;
  const requestSequence = ++sequence;
  const requestedCursor = append ? cursor : "";
  busy = true;
  loading.hidden = false;
  setMessage("");
  if (!append) {
    staff = [];
    cursor = "";
    hasMore = false;
    render();
  }
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPharmacyStaffRoles", "GET", undefined, requestedCursor ? { cursor: requestedCursor } : undefined);
    if (activeUser !== user || sequence !== requestSequence) return;
    const page = Array.isArray(payload.staff) ? payload.staff : [];
    staff = append ? staff.concat(page) : page;
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = Boolean(cursor);
    render();
  } catch (error) {
    if (activeUser === user && sequence === requestSequence) setMessage(error instanceof NexaAdminError ? error.message : "Les accès pharmacie ne sont pas accessibles.", true);
  } finally {
    if (activeUser === user && sequence === requestSequence) {
      busy = false;
      loading.hidden = true;
      render();
    }
  }
}

export function clearPharmacyStaffAdmin() {
  sequence += 1;
  activeUser = null;
  staff = [];
  cursor = "";
  hasMore = false;
  busy = false;
  form.reset();
  list.replaceChildren();
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = false;
  grantButton.disabled = false;
  reloadButton.disabled = false;
  setMessage("");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeUser || busy) return;
  const uid = uidInput.value.trim();
  if (!uid) {
    uidInput.reportValidity();
    return;
  }
  const requestUser = activeUser;
  const requestSequence = sequence;
  grantButton.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(requestUser, "nexaAdminPharmacyStaffRoles", "POST", {
      action: "GRANT",
      uid,
      role: "pharmacy_admin",
    });
    if (activeUser !== requestUser || sequence !== requestSequence) return;
    uidInput.value = "";
    setMessage(payload.alreadyApplied ? "Cet accès pharmacie était déjà actif." : "L’accès pharmacie a été accordé.");
    await loadPharmacyStaffAdmin(requestUser);
  } catch (error) {
    if (activeUser === requestUser && sequence === requestSequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "L’accès pharmacie n’a pas pu être accordé.", true);
    }
  } finally {
    if (activeUser === requestUser && sequence === requestSequence) grantButton.disabled = false;
  }
});

reloadButton.addEventListener("click", () => { if (activeUser) void loadPharmacyStaffAdmin(activeUser); });
moreButton.addEventListener("click", () => { if (activeUser) void loadPharmacyStaffAdmin(activeUser, true); });
