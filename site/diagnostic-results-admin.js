import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#diagnostic-results-admin-panel");
const statusMessage = document.querySelector("#diagnostic-results-admin-message");
const queuesRoot = document.querySelector("#diagnostic-results-queues");
const reloadButton = document.querySelector("#diagnostic-results-reload");

const queues = [
  { status: "RESULT_PENDING_REVIEW", title: "Résultats à vérifier", empty: "Aucun résultat n’attend une revue." },
  { status: "VALIDATED", title: "Résultats validés à transmettre", empty: "Aucun résultat validé n’attend un transfert." },
  { status: "RESULT_AVAILABLE", title: "Résultats déjà transmis", empty: "Aucun résultat n’est visible au patient." },
];

let adminUser = null;
let busyKey = "";
let loadSequence = 0;
let queueStates = new Map(queues.map(({ status }) => [status, { results: [], cursor: "", hasMore: false, loadingMore: false, message: "", messageIsError: false }]));

function textElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text || "";
  return node;
}

function setMessage(message, error = false) {
  statusMessage.textContent = message || "";
  statusMessage.hidden = !message;
  statusMessage.classList.toggle("message--error", error);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince" }).format(date)
    : "Date non disponible";
}

function safeStorageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "storage.googleapis.com" || url.hostname.endsWith(".storage.googleapis.com")) ? url.href : "";
  } catch {
    return "";
  }
}

function allFilesOpened(result, openedFiles) {
  return result.files.length > 0 && result.files.every((file) => openedFiles.has(`${result.id}:${file.id}`));
}

function refreshDecisionButtons(result, card, openedFiles) {
  const reason = card.querySelector("textarea")?.value.trim() || "";
  card.querySelectorAll("button[data-review-action]").forEach((button) => {
    const requiresReason = button.dataset.reviewAction !== "VALIDATE";
    button.disabled = !result.filesClean || !allFilesOpened(result, openedFiles) || (requiresReason && reason.length < 5);
  });
}

async function openResultFile(result, file, card, openedFiles) {
  const key = `${result.id}:${file.id}`;
  const button = card.querySelector(`[data-file-id="${CSS.escape(file.id)}"]`);
  if (!button || !adminUser) return;
  button.disabled = true;
  button.textContent = "Préparation du lien…";
  try {
    const response = await requestNexaAdminFunction(adminUser, "nexaAdminDiagnosticResults", "POST", {
      action: "OPEN_FILE", resultId: result.id, fileId: file.id,
    });
    const url = safeStorageUrl(response.url);
    if (!url) throw new Error("Le lien sécurisé du fichier n’est pas valide.");
    openedFiles.delete(key);
    const link = textElement("a", "admin-result-open", "Ouvrir le fichier (lien temporaire · 5 minutes)");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", () => {
      openedFiles.add(key);
      refreshDecisionButtons(result, card, openedFiles);
    }, { once: true });
    button.parentElement.querySelector("a.admin-result-open")?.remove();
    button.insertAdjacentElement("afterend", link);
    button.textContent = "Préparer un nouveau lien";
    refreshDecisionButtons(result, card, openedFiles);
  } catch (error) {
    button.textContent = error instanceof Error ? error.message : "Le fichier n’a pas pu être préparé.";
    button.disabled = false;
  }
}

async function submitReview(result, action, reason, card, openedFiles) {
  if (!adminUser || busyKey || (action !== "VALIDATE" && reason.trim().length < 5) || !allFilesOpened(result, openedFiles)) return;
  busyKey = result.id;
  setMessage("");
  card.querySelectorAll("button[data-review-action]").forEach((button) => { button.disabled = true; });
  try {
    await requestNexaAdminFunction(adminUser, "nexaAdminDiagnosticResults", "POST", {
      action: "REVIEW", resultId: result.id, decision: action, ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
    setMessage(action === "VALIDATE" ? "Résultat validé. Il reste à le transférer au patient." : action === "NOT_PERFORMED" ? "L’examen a été marqué comme non réalisé; un incident financier a été créé si la commande était payée." : "Correction demandée au centre.");
    await loadDiagnosticAdmin(adminUser);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "La décision de revue n’a pas abouti.", true);
    card.querySelectorAll("button[data-review-action]").forEach((button) => { button.disabled = false; });
  } finally {
    busyKey = "";
  }
}

async function transferResult(result, card) {
  if (!adminUser || busyKey) return;
  busyKey = result.id;
  setMessage("");
  const button = card.querySelector("button[data-transfer]");
  if (button) { button.disabled = true; button.textContent = "Transfert au patient…"; }
  try {
    await requestNexaAdminFunction(adminUser, "nexaAdminDiagnosticResults", "POST", { action: "TRANSFER", resultId: result.id });
    setMessage("Le résultat validé est maintenant disponible dans l’espace du patient.");
    await loadDiagnosticAdmin(adminUser);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Le résultat n’a pas pu être transféré.", true);
    if (button) { button.disabled = false; button.textContent = "Transférer au patient"; }
  } finally {
    busyKey = "";
  }
}

function renderResult(result, status) {
  const card = document.createElement("article");
  card.className = "record-card admin-diagnostic-result";
  const openedFiles = new Set();
  const header = document.createElement("div");
  header.className = "record-card__head";
  const facts = document.createElement("div");
  facts.append(
    textElement("h3", "", result.examName || "Examen médical"),
    textElement("p", "record-card__meta", `${result.providerName || "Centre NEXA"} · ${result.providerType === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging"}`),
    textElement("p", "record-card__meta", `Patient ${result.patientNumber || "NMC indisponible"} · Commande ${result.orderNumber || "—"} · Version ${result.version || 1}`),
    textElement("p", "record-card__meta", `Examen réalisé le ${result.performedAt || "date non fournie"}${result.createdAt ? " · Déposé le " + formatDate(result.createdAt) : ""}`),
  );
  if (result.comment) facts.append(textElement("p", "record-card__meta", "Note du centre : " + result.comment));
  header.append(facts);
  card.append(header);
  card.append(textElement("p", "record-card__warning", "Revue clinique confidentielle. Ouvrez tous les fichiers avant de décider. Ne consignez pas de données médicales dans les notes d’administration."));

  if (!result.filesClean) card.append(textElement("p", "message message--error", "Un fichier n’a pas un verdict antivirus CLEAN; aucune décision n’est possible."));
  const fileList = document.createElement("div");
  fileList.className = "admin-result-files";
  fileList.setAttribute("aria-label", "Fichiers médicaux privés");
  for (const file of result.files) {
    const row = document.createElement("div");
    row.className = "admin-result-file";
    const metadata = document.createElement("div");
    metadata.append(textElement("strong", "", file.category || "Document"), textElement("span", "", `${file.fileName || "Fichier"} · ${Math.ceil((Number(file.size) || 0) / 1024)} Ko`));
    const openButton = textElement("button", "button button--secondary", "Préparer le fichier");
    openButton.type = "button";
    openButton.dataset.fileId = file.id;
    openButton.disabled = !result.filesClean;
    openButton.addEventListener("click", () => void openResultFile(result, file, card, openedFiles));
    row.append(metadata, openButton);
    fileList.append(row);
  }
  card.append(fileList);

  if (status === "RESULT_PENDING_REVIEW" || status === "RESULT_AVAILABLE") {
    const label = document.createElement("label");
    label.className = "admin-alert-label";
    label.append(document.createTextNode(status === "RESULT_PENDING_REVIEW" ? "Motif de correction ou de non-réalisation" : "Motif de suspension et de correction"));
    const reason = document.createElement("textarea");
    reason.maxLength = 1_000;
    reason.rows = 2;
    label.append(reason);
    card.append(label, textElement("small", "section-note", "Motif administratif seulement; n’inscrivez ni nom, ni NMC, ni détail clinique."));
    const actions = document.createElement("div");
    actions.className = "form-actions";
    const correction = textElement("button", "button button--secondary", status === "RESULT_AVAILABLE" ? "Suspendre et demander une correction" : "Demander une correction");
    correction.type = "button";
    correction.dataset.reviewAction = "REQUEST_CORRECTION";
    correction.disabled = true;
    correction.addEventListener("click", () => void submitReview(result, "REQUEST_CORRECTION", reason.value, card, openedFiles));
    reason.addEventListener("input", () => refreshDecisionButtons(result, card, openedFiles));
    actions.append(correction);
    if (status === "RESULT_PENDING_REVIEW") {
      const validate = textElement("button", "button button--primary", "Valider le résultat");
      validate.type = "button";
      validate.dataset.reviewAction = "VALIDATE";
      validate.disabled = true;
      validate.addEventListener("click", () => void submitReview(result, "VALIDATE", reason.value, card, openedFiles));
      const notPerformed = textElement("button", "button button--danger", "Marquer comme non réalisé");
      notPerformed.type = "button";
      notPerformed.dataset.reviewAction = "NOT_PERFORMED";
      notPerformed.disabled = true;
      notPerformed.addEventListener("click", () => void submitReview(result, "NOT_PERFORMED", reason.value, card, openedFiles));
      actions.prepend(validate);
      actions.append(notPerformed);
    }
    refreshDecisionButtons(result, card, openedFiles);
    card.append(actions, textElement("small", "section-note", "Tous les fichiers doivent être ouverts dans cette session avant de pouvoir prendre une décision."));
  } else if (status === "VALIDATED") {
    const transfer = textElement("button", "button button--primary", "Transférer au patient");
    transfer.type = "button";
    transfer.dataset.transfer = "true";
    transfer.addEventListener("click", () => void transferResult(result, card));
    card.append(transfer);
  }
  return card;
}

function renderQueues() {
  const fragments = queues.map(({ status, title, empty }) => {
    const section = document.createElement("section");
    section.className = "admin-diagnostic-queue";
    section.dataset.diagnosticQueue = status;
    section.setAttribute("aria-labelledby", `diagnostic-queue-${status}`);
    const heading = textElement("h3", "", title);
    heading.id = `diagnostic-queue-${status}`;
    const state = queueStates.get(status);
    const headingRow = document.createElement("div");
    headingRow.className = "section-heading";
    const count = textElement("span", "count-badge", String(state.results.length));
    count.dataset.diagnosticQueueCount = status;
    count.setAttribute("aria-label", state.hasMore
      ? state.results.length + " résultats chargés; d’autres résultats restent à parcourir"
      : state.results.length + " résultats dans cette file");
    headingRow.append(heading, count);
    const list = document.createElement("div");
    list.className = "record-list";
    list.dataset.diagnosticQueueList = status;
    for (const result of state.results) {
      const card = renderResult(result, status);
      card.dataset.resultId = result.id;
      list.append(card);
    }
    const emptyState = textElement("p", "empty-state", state.hasMore ? "Aucun résultat chargé. Chargez la suite de cette file." : empty);
    emptyState.dataset.diagnosticQueueEmpty = status;
    emptyState.hidden = state.results.length > 0;
    const moreStatus = textElement("p", "message", state.message);
    moreStatus.dataset.diagnosticQueueStatus = status;
    moreStatus.setAttribute("role", "status");
    moreStatus.setAttribute("aria-live", "polite");
    moreStatus.hidden = !state.message;
    moreStatus.classList.toggle("message--error", state.messageIsError);
    const moreButton = textElement("button", "button button--secondary", "Charger les résultats suivants");
    moreButton.type = "button";
    moreButton.dataset.diagnosticQueueMore = status;
    moreButton.hidden = !state.hasMore;
    moreButton.disabled = state.loadingMore;
    moreButton.addEventListener("click", () => { void loadMoreDiagnosticResults(status); });
    section.append(headingRow, list, emptyState, moreStatus, moreButton);
    return section;
  });
  queuesRoot.replaceChildren(...fragments);
}

async function loadMoreDiagnosticResults(status) {
  const user = adminUser;
  const state = queueStates.get(status);
  const cursor = state?.cursor || "";
  const sequence = loadSequence;
  if (!user || !state || !cursor || !state.hasMore || state.loadingMore) return;

  state.loadingMore = true;
  state.message = "Chargement des résultats suivants…";
  state.messageIsError = false;
  const section = queuesRoot.querySelector(`[data-diagnostic-queue="${CSS.escape(status)}"]`);
  const button = section?.querySelector(`[data-diagnostic-queue-more="${CSS.escape(status)}"]`);
  const message = section?.querySelector(`[data-diagnostic-queue-status="${CSS.escape(status)}"]`);
  if (button) button.disabled = true;
  if (message) { message.textContent = state.message; message.hidden = false; message.classList.remove("message--error"); }
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminDiagnosticResults", "POST", { action: "LIST", status, cursor });
    if (adminUser !== user || loadSequence !== sequence || queueStates.get(status) !== state || state.cursor !== cursor) return;
    const page = Array.isArray(response.results) ? response.results : [];
    const unique = new Map(state.results.map((result) => [result.id, result]));
    for (const result of page) unique.set(result.id, result);
    state.results = [...unique.values()];
    state.cursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    state.hasMore = response.hasMore === true && Boolean(state.cursor);
    state.message = state.hasMore
      ? page.length + " résultats supplémentaires chargés."
      : "Tous les résultats de cette file ont été chargés.";
    const list = section?.querySelector(`[data-diagnostic-queue-list="${CSS.escape(status)}"]`);
    const existingIds = new Set(Array.from(list?.children || []).map((card) => card.dataset.resultId).filter(Boolean));
    for (const result of page) {
      if (existingIds.has(result.id)) continue;
      const card = renderResult(result, status);
      card.dataset.resultId = result.id;
      list?.append(card);
    }
    const count = section?.querySelector(`[data-diagnostic-queue-count="${CSS.escape(status)}"]`);
    if (count) {
      count.textContent = String(state.results.length);
      count.setAttribute("aria-label", state.hasMore
        ? state.results.length + " résultats chargés; d’autres résultats restent à parcourir"
        : state.results.length + " résultats dans cette file");
    }
    const emptyState = section?.querySelector(`[data-diagnostic-queue-empty="${CSS.escape(status)}"]`);
    if (emptyState) emptyState.hidden = state.results.length > 0;
    if (message) message.textContent = state.message;
    if (button) button.hidden = !state.hasMore;
  } catch (error) {
    if (adminUser === user && loadSequence === sequence && queueStates.get(status) === state) {
      state.message = error instanceof Error ? error.message : "La suite des résultats n’est pas accessible.";
      state.messageIsError = true;
      if (message) {
        message.textContent = state.message;
        message.hidden = false;
        message.classList.add("message--error");
      }
    }
  } finally {
    if (adminUser === user && loadSequence === sequence && queueStates.get(status) === state) {
      state.loadingMore = false;
      if (button) button.disabled = !state.hasMore;
    }
  }
}

export async function loadDiagnosticAdmin(user) {
  if (!user || !root) return;
  adminUser = user;
  const sequence = ++loadSequence;
  queueStates = new Map(queues.map(({ status }) => [status, { results: [], cursor: "", hasMore: false, loadingMore: false, message: "", messageIsError: false }]));
  reloadButton.disabled = true;
  statusMessage.hidden = true;
  root.setAttribute("aria-busy", "true");
  try {
    const payloads = await Promise.all(queues.map(({ status }) => requestNexaAdminFunction(user, "nexaAdminDiagnosticResults", "POST", { action: "LIST", status })));
    if (adminUser !== user || loadSequence !== sequence) return;
    for (let index = 0; index < queues.length; index += 1) {
      const status = queues[index].status;
      const payload = payloads[index];
      const state = queueStates.get(status);
      state.results = Array.isArray(payload.results) ? payload.results : [];
      state.cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
      state.hasMore = payload.hasMore === true && Boolean(state.cursor);
    }
    renderQueues();
  } catch (error) {
    if (adminUser === user && loadSequence === sequence) {
      setMessage(error instanceof Error ? error.message : "Les files de résultats ne peuvent pas être chargées.", true);
      queuesRoot.replaceChildren();
    }
  } finally {
    if (adminUser === user && loadSequence === sequence) {
      root.removeAttribute("aria-busy");
      reloadButton.disabled = false;
    }
  }
}

export function clearDiagnosticAdmin() {
  loadSequence += 1;
  adminUser = null;
  queueStates = new Map(queues.map(({ status }) => [status, { results: [], cursor: "", hasMore: false, loadingMore: false, message: "", messageIsError: false }]));
  if (queuesRoot) queuesRoot.replaceChildren();
  if (statusMessage) { statusMessage.textContent = ""; statusMessage.hidden = true; }
}

reloadButton?.addEventListener("click", () => { if (adminUser) void loadDiagnosticAdmin(adminUser); });
