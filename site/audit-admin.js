import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const panels = {
  admin: {
    functionName: "nexaAdminAuditLogs",
    list: document.querySelector("#admin-audit-list"),
    loading: document.querySelector("#admin-audit-loading"),
    empty: document.querySelector("#admin-audit-empty"),
    message: document.querySelector("#admin-audit-message"),
    count: document.querySelector("#admin-audit-count"),
    more: document.querySelector("#admin-audit-more"),
  },
  clinical: {
    functionName: "nexaAdminClinicalAuditLogs",
    list: document.querySelector("#clinical-audit-list"),
    loading: document.querySelector("#clinical-audit-loading"),
    empty: document.querySelector("#clinical-audit-empty"),
    message: document.querySelector("#clinical-audit-message"),
    count: document.querySelector("#clinical-audit-count"),
    more: document.querySelector("#clinical-audit-more"),
  },
};

let activeUser = null;
let nextCursors = { admin: null, clinical: null };
let sequences = { admin: 0, clinical: 0 };
let loading = { admin: false, clinical: false };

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

function renderEvent(event, type) {
  const card = document.createElement("article");
  card.className = "record-card audit-admin-card";
  card.append(
    textElement("h3", "", event.action || "Action inconnue"),
    textElement("p", "record-card__meta", "Acteur : " + (event.actorUid || "inconnu") + " · " + formatDate(event.createdAt)),
  );
  if (type === "admin") {
    if (event.resource) card.append(textElement("p", "record-card__meta", "Ressource : " + event.resource));
    if (event.status) card.append(textElement("p", "record-card__meta", "Statut : " + event.status));
  } else {
    const references = [
      ["Rendez-vous", event.appointmentId],
      ["Dossier", event.recordId],
      ["Ordonnance", event.prescriptionId],
      ["Commande", event.orderId],
    ].filter(([, value]) => value);
    if (references.length) {
      card.append(textElement("p", "record-card__meta", references.map(([label, value]) => label + " : " + value).join(" · ")));
    }
    if (Number.isSafeInteger(event.version)) {
      card.append(textElement("p", "record-card__meta", "Version du document : " + event.version));
    }
  }
  return card;
}

function setPanelMessage(panel, text, isError = false) {
  panel.message.textContent = text || "";
  panel.message.hidden = !text;
  panel.message.classList.toggle("message--error", isError);
}

async function loadPanel(user, type, reset = false) {
  const panel = panels[type];
  if (!user) return;
  if (reset) {
    activeUser = user;
    nextCursors[type] = null;
    sequences[type] += 1;
    panel.list.replaceChildren();
    panel.count.textContent = "0";
    panel.empty.hidden = true;
    panel.more.hidden = true;
    setPanelMessage(panel, "");
  } else if (loading[type] || activeUser !== user || !nextCursors[type]) {
    return;
  }

  const sequence = sequences[type];
  const cursor = reset ? "" : nextCursors[type];
  loading[type] = true;
  panel.loading.hidden = false;
  panel.more.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(
      user,
      panel.functionName,
      "GET",
      undefined,
      cursor ? { cursor } : undefined,
    );
    if (sequence !== sequences[type] || activeUser !== user) return;
    const events = Array.isArray(payload.events) ? payload.events : [];
    panel.list.append(...events.map((event) => renderEvent(event, type)));
    panel.count.textContent = String(panel.list.childElementCount);
    nextCursors[type] = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    panel.empty.hidden = panel.list.childElementCount > 0;
    panel.more.hidden = !nextCursors[type];
    setPanelMessage(panel, "");
  } catch (error) {
    if (sequence === sequences[type] && activeUser === user) {
      const message = error instanceof NexaAdminError ? error.message : "Le journal n’est pas disponible pour le moment.";
      setPanelMessage(panel, message, true);
    }
  } finally {
    if (sequence === sequences[type] && activeUser === user) {
      loading[type] = false;
      panel.loading.hidden = true;
      panel.more.disabled = false;
    }
  }
}

export function loadAuditAdmin(user, { reset = false } = {}) {
  if (reset) activeUser = user;
  return Promise.all([loadPanel(user, "admin", reset), loadPanel(user, "clinical", reset)]);
}

export function clearAuditAdmin() {
  activeUser = null;
  for (const type of ["admin", "clinical"]) {
    const panel = panels[type];
    sequences[type] += 1;
    nextCursors[type] = null;
    loading[type] = false;
    panel.list.replaceChildren();
    panel.count.textContent = "0";
    panel.loading.hidden = true;
    panel.empty.hidden = false;
    panel.more.hidden = true;
    panel.more.disabled = false;
    setPanelMessage(panel, "");
  }
}

panels.admin.more.addEventListener("click", () => {
  if (activeUser) void loadPanel(activeUser, "admin");
});
panels.clinical.more.addEventListener("click", () => {
  if (activeUser) void loadPanel(activeUser, "clinical");
});
