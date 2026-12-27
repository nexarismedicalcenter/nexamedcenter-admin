import { auth, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";

const list = document.querySelector("#partner-application-list");
const count = document.querySelector("#partner-application-count");
const loading = document.querySelector("#partner-application-loading");
const empty = document.querySelector("#partner-application-empty");
const messageBox = document.querySelector("#partner-application-message");
const moreButton = document.querySelector("#partner-application-more");

const labels = { pharmacy: "Nexa - Pharma · Pharmacie", laboratory: "Nexa - Lab · Laboratoire", imaging: "Nexa - Imaging · Centre d’imagerie" };
let pendingApplications = [];
let nextCursor = null;
let requestSequence = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(message, isError = false) {
  messageBox.textContent = message || "";
  messageBox.hidden = !message;
  messageBox.classList.toggle("message--error", isError);
}

function formatDate(value) {
  if (!value) return "Date de dépôt indisponible";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date de dépôt indisponible" : new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function renderApplication(application) {
  const card = element("article", "record-card nursing-review-card");
  const identity = element("div");
  identity.append(
    element("h3", "", application.name || "Candidature partenaire"),
    element("p", "record-card__meta", labels[application.providerType] || "Type de partenaire inconnu"),
    element("p", "record-card__meta", `Soumise le ${formatDate(application.submittedAt)}`),
    element("p", "record-card__meta", `${application.email || "E-mail indisponible"} · ${application.phone || "Téléphone indisponible"}`),
    element("p", "record-card__meta", `${application.commune || "Commune inconnue"}, ${application.department || "Département inconnu"}`),
  );
  if (application.publicBio) identity.append(element("p", "record-card__meta", `Présentation : ${application.publicBio}`));
  identity.append(element("small", "record-card__meta", `UID du compte : ${application.uid}`));
  card.append(identity);

  const noteLabel = element("label", "", "Note de revue (obligatoire pour un refus)");
  const note = document.createElement("textarea");
  note.maxLength = 500;
  note.rows = 2;
  noteLabel.append(note);
  const actions = element("div", "form-actions");
  const approve = document.createElement("button");
  approve.type = "button";
  approve.className = "button button--primary";
  approve.textContent = "Approuver l’affiliation";
  approve.addEventListener("click", () => { void reviewApplication(application, "approved", note, approve, reject); });
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "button button--danger";
  reject.textContent = "Refuser avec motif";
  reject.addEventListener("click", () => { void reviewApplication(application, "rejected", note, approve, reject); });
  actions.append(approve, reject);
  card.append(noteLabel, actions);
  return card;
}

function renderApplications() {
  count.textContent = String(pendingApplications.length);
  list.replaceChildren(...pendingApplications.map(renderApplication));
  empty.hidden = pendingApplications.length > 0;
  moreButton.hidden = !nextCursor;
}

async function loadApplications(user, { append = false } = {}) {
  const sequence = ++requestSequence;
  const cursor = append ? nextCursor : null;
  loading.hidden = false;
  empty.hidden = true;
  moreButton.disabled = true;
  if (!append) nextCursor = null;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminPartnerApplications", "GET", undefined, cursor ? { cursor } : undefined);
    if (sequence !== requestSequence || auth.currentUser?.uid !== user.uid) return;
    const page = Array.isArray(result.applications) ? result.applications : [];
    pendingApplications = append ? [...pendingApplications, ...page] : page;
    nextCursor = typeof result.nextCursor === "string" && result.nextCursor ? result.nextCursor : null;
    renderApplications();
    loading.hidden = true;
  } catch (error) {
    if (sequence !== requestSequence) return;
    if (!append) {
      pendingApplications = [];
      nextCursor = null;
      renderApplications();
    }
    loading.hidden = true;
    showMessage(error instanceof NexaAdminError ? error.message : "Les candidatures partenaires ne sont pas accessibles.", true);
  } finally {
    if (sequence === requestSequence && auth.currentUser?.uid === user.uid) moreButton.disabled = false;
  }
}

async function reviewApplication(application, decision, note, approveButton, rejectButton) {
  showMessage("");
  if (decision === "rejected" && !note.value.trim()) {
    showMessage("Ajoutez le motif communiqué au partenaire.", true);
    note.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminPartnerApplications", "POST", {
      uid: application.uid,
      decision,
      reviewNote: note.value.trim(),
    });
    pendingApplications = pendingApplications.filter((item) => item.uid !== application.uid);
    renderApplications();
    showMessage(decision === "approved"
      ? "Affiliation partenaire approuvée. Le profil est maintenant disponible pour la configuration de son espace."
      : "Candidature partenaire refusée et motif consigné.");
  } catch (error) {
    showMessage(error instanceof NexaAdminError ? error.message : "La décision de revue n’a pas abouti.", true);
    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

export function loadPartnerAdmin(user) {
  if (user) void loadApplications(user);
}

export function clearPartnerAdmin() {
  requestSequence += 1;
  pendingApplications = [];
  nextCursor = null;
  list.replaceChildren();
  count.textContent = "0";
  loading.hidden = true;
  moreButton.hidden = true;
  moreButton.disabled = false;
  empty.hidden = false;
  showMessage("");
}

moreButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadApplications(user, { append: true });
});
