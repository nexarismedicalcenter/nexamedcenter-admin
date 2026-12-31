import { auth, NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#document-print-admin-panel");
const typeList = document.querySelector("#document-print-types");
const requestList = document.querySelector("#document-print-list");
const typeMessage = document.querySelector("#document-print-settings-message");
const requestMessage = document.querySelector("#document-print-message");
const typeLoading = document.querySelector("#document-print-settings-loading");
const requestLoading = document.querySelector("#document-print-loading");
const requestEmpty = document.querySelector("#document-print-empty");
const count = document.querySelector("#document-print-count");
const reloadButton = document.querySelector("#document-print-reload");
const moreButton = document.querySelector("#document-print-more");
const addTypeButton = document.querySelector("#document-print-add-type");
const saveTypesButton = document.querySelector("#document-print-save-types");

let loadedUser = null;
let typesLoaded = false;
let busy = false;
let requestCursor = "";
let requestHasMore = false;
let printRequests = [];

function text(tag, value, className = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value || "";
  return node;
}

function showMessage(node, value, isError = false) {
  node.textContent = value || "";
  node.hidden = !value;
  node.classList.toggle("message--error", isError);
}

function errorText(error) {
  return error instanceof NexaAdminError ? error.message : "La gestion des demandes d’impression est indisponible.";
}

function makeTypeRow(type = {}) {
  const row = document.createElement("fieldset");
  row.className = "document-print-type-card";
  const legend = document.createElement("legend");
  legend.textContent = type.id ? "Type de document" : "Nouveau type";
  const fields = document.createElement("div");
  fields.className = "document-print-type-fields";

  const idLabel = document.createElement("label");
  idLabel.append(text("span", "Identifiant technique"));
  const id = document.createElement("input");
  id.type = "text";
  id.value = type.id || "";
  id.required = true;
  id.maxLength = 50;
  id.pattern = "[a-z0-9][a-z0-9-]{1,48}";
  id.placeholder = "ex. certificat-medical";
  id.readOnly = Boolean(type.id);
  idLabel.append(id);

  const labelLabel = document.createElement("label");
  labelLabel.append(text("span", "Nom affiché"));
  const label = document.createElement("input");
  label.type = "text";
  label.value = type.label || "";
  label.required = true;
  label.maxLength = 120;
  labelLabel.append(label);

  const priceLabel = document.createElement("label");
  priceLabel.append(text("span", "Tarif (HTG)"));
  const price = document.createElement("input");
  price.type = "number";
  price.min = "1";
  price.max = "10000000";
  price.step = "1";
  price.inputMode = "numeric";
  price.value = Number.isSafeInteger(type.price) ? String(type.price) : "";
  priceLabel.append(price);

  const activeLabel = document.createElement("label");
  activeLabel.className = "document-print-type-active";
  const active = document.createElement("input");
  active.type = "checkbox";
  active.checked = type.active === true;
  const activeText = text("span", "Proposer ce document aux patients");
  activeLabel.append(active, activeText);
  active.addEventListener("change", () => { price.required = active.checked; });
  price.required = active.checked;

  const dateLabel = document.createElement("label");
  dateLabel.className = "document-print-type-active";
  const requiresDateRange = document.createElement("input");
  requiresDateRange.type = "checkbox";
  requiresDateRange.checked = type.requiresDateRange === true;
  dateLabel.append(requiresDateRange, text("span", "Exiger une période de dates (dossier patient)"));
  fields.append(idLabel, labelLabel, priceLabel, activeLabel, dateLabel);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button--quiet document-print-type-remove";
  remove.textContent = "Retirer de la configuration";
  remove.addEventListener("click", () => row.remove());
  row.append(legend, fields, remove);
  return row;
}

function renderTypes(types) {
  typeList.replaceChildren(...types.map((item) => makeTypeRow(item)));
  typesLoaded = true;
  saveTypesButton.disabled = busy;
}

function readTypes() {
  const rows = [...typeList.querySelectorAll(".document-print-type-card")];
  const result = [];
  const ids = new Set();
  for (const row of rows) {
    const [id, label, price] = row.querySelectorAll("input[type='text'],input[type='text'],input[type='number']");
    const inputs = row.querySelectorAll("input");
    const idValue = id.value.trim();
    const labelValue = label.value.trim();
    const active = inputs[3]?.checked === true;
    const requiresDateRange = inputs[4]?.checked === true;
    if (!idValue) {
      const generatedId = labelValue.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 49);
      id.value = generatedId;
    }
    const normalizedId = id.value.trim();
    if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(normalizedId) || !labelValue || ids.has(normalizedId)) {
      throw new Error("Chaque type doit avoir un identifiant valide et unique ainsi qu’un nom affiché.");
    }
    ids.add(normalizedId);
    const amount = price.value.trim() === "" ? null : Number(price.value);
    if (active && (!Number.isSafeInteger(amount) || amount < 1 || amount > 10_000_000)) {
      throw new Error("Tout type proposé doit avoir un tarif entier compris entre 1 et 10 000 000 HTG.");
    }
    result.push({ id: normalizedId, label: labelValue, active, price: amount, requiresDateRange });
  }
  if (!result.length) throw new Error("Conservez au moins un type de document dans la configuration.");
  return result;
}

function formatDate(value) {
  if (!value) return "Date non disponible";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date non disponible" : new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function roleLabel(value) {
  return ({ PATIENT: "Patient", LEGAL_REPRESENTATIVE: "Représentant légal", AUTHORIZED_PERSON: "Personne mandatée", DOCTOR: "Médecin" })[value] || "Demandeur";
}

async function downloadEvidence(requestId, fileId, label, button) {
  const user = auth.currentUser;
  if (!user) return;
  const tab = window.open("about:blank", "_blank", "noopener,noreferrer");
  button.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDocumentPrintRequests", "POST", { action: "download-evidence", requestId, fileId });
    const url = new URL(String(result.downloadUrl || ""));
    if (url.protocol !== "https:" || !(url.hostname === "storage.googleapis.com" || url.hostname.endsWith(".storage.googleapis.com"))) throw new Error("Le lien du fichier n’est pas valide.");
    if (tab) tab.location.replace(url.href);
    else {
      const link = document.createElement("a");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = label || "document";
      link.click();
    }
  } catch (error) {
    if (tab) tab.close();
    showMessage(requestMessage, errorText(error), true);
  } finally {
    button.disabled = false;
  }
}

async function uploadDeliveryFile(user, requestId, fileKind, file) {
  if (!(file instanceof File) || !["application/pdf", "image/jpeg", "image/png"].includes(file.type) ||
    (fileKind === "SECURE_PDF" && file.type !== "application/pdf") || file.size < 1 || file.size > 15 * 1024 * 1024) {
    throw new Error("Choisissez un PDF, JPEG ou PNG de 15 Mo maximum.");
  }
  const started = await requestNexaAdminFunction(user, "nexaDocumentPrintCreateUpload", "POST", {
    requestId, fileKind, contentType: file.type, fileName: file.name, size: file.size,
  });
  const uploadUrl = new URL(String(started.uploadUrl || ""));
  if (uploadUrl.protocol !== "https:" || !(uploadUrl.hostname === "storage.googleapis.com" || uploadUrl.hostname.endsWith(".storage.googleapis.com")) || !started.fields || typeof started.fields !== "object") {
    throw new Error("La destination de dépôt sécurisé n’est pas valide.");
  }
  const data = new FormData();
  for (const [key, value] of Object.entries(started.fields)) {
    if (typeof value !== "string") throw new Error("La session de dépôt n’est pas valide.");
    data.append(key, value);
  }
  data.append("file", file);
  const response = await fetch(uploadUrl.href, { method: "POST", body: data, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Le dépôt sécurisé du document a échoué. Réessayez.");
  return started.uploadId;
}

function renderRequest(request) {
  const card = document.createElement("article");
  card.className = "record-card document-print-request";
  const head = document.createElement("div");
  head.className = "record-card__head";
  head.append(text("h3", request.documentTypeLabel || "Demande de document"), text("span", request.status || "État indisponible", "status-badge"));
  card.append(head);
  const info = document.createElement("dl");
  info.className = "document-print-request__details";
  const details = [
    ["Référence", request.requestId], ["Patient NMC", request.patientNumber], ["Demandeur", roleLabel(request.requesterRole)],
    ["Reçue", formatDate(request.requestedAt)], ["Remise demandée", request.deliveryPreference === "SECURE_PDF" ? "PDF sécurisé" : "Retrait physique"],
  ];
  if (request.startDate || request.endDate) details.push(["Période du dossier", `${request.startDate || "…"} au ${request.endDate || "…"}`]);
  if (Number.isSafeInteger(request.amount)) details.push(["Tarif service", `${request.amount.toLocaleString("fr-HT")} HTG`]);
  if (Number.isSafeInteger(request.transactionFee) && request.transactionFee > 0) details.push(["Frais de transaction", `${request.transactionFee.toLocaleString("fr-HT")} HTG`]);
  if (Number.isSafeInteger(request.totalAmount)) details.push(["Total dû", `${request.totalAmount.toLocaleString("fr-HT")} HTG`]);
  if (request.readyBy) details.push(["Échéance estimée", formatDate(request.readyBy)]);
  for (const [label, value] of details) {
    const item = document.createElement("div");
    item.append(text("dt", label), text("dd", value || "—"));
    info.append(item);
  }
  card.append(info);

  const files = document.createElement("div");
  files.className = "document-print-request__files";
  for (const file of request.evidenceFiles || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button--secondary";
    button.textContent = `Ouvrir ${file.fileKind === "IDENTITY" ? "la pièce d’identité" : "le justificatif de représentation"}`;
    button.addEventListener("click", () => void downloadEvidence(request.requestId, file.id, file.name, button));
    files.append(button);
  }
  if (request.deliveryProofAvailable) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button--secondary";
    button.textContent = "Ouvrir la preuve de remise";
    button.addEventListener("click", () => void downloadEvidence(request.requestId, request.deliveryProofFileId, "preuve-remise", button));
    files.append(button);
  }
  if (files.childElementCount) card.append(files);

  if (request.status === "PENDING_ADMIN_REVIEW") {
    const actions = document.createElement("div");
    actions.className = "document-print-request__actions";
    const approve = document.createElement("button");
    approve.type = "button";
    approve.className = "button";
    approve.textContent = "Approuver et proposer le tarif";
    approve.addEventListener("click", () => void runAction(request.requestId, { action: "approve" }, approve, "Demande approuvée. Le tarif est envoyé au demandeur."));
    const rejectForm = document.createElement("form");
    rejectForm.className = "document-print-reject-form";
    const reason = document.createElement("textarea");
    reason.required = true;
    reason.minLength = 8;
    reason.maxLength = 500;
    reason.rows = 2;
    reason.placeholder = "Motif à transmettre au demandeur (8 caractères minimum)";
    const reject = document.createElement("button");
    reject.type = "submit";
    reject.className = "button button--quiet";
    reject.textContent = "Refuser la demande";
    rejectForm.append(reason, reject);
    rejectForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void runAction(request.requestId, { action: "reject", reason: reason.value.trim() }, reject, "Demande refusée et motif transmis.");
    });
    actions.append(approve, rejectForm);
    card.append(actions);
  }

  if (request.status === "IN_PRODUCTION") {
    const ready = document.createElement("button");
    ready.type = "button";
    ready.className = "button button--secondary";
    ready.textContent = "Marquer le document prêt";
    ready.addEventListener("click", () => void runAction(request.requestId, { action: "mark-ready", deliveryInstructions: "Le document est prêt pour la remise." }, ready, "Le document est marqué prêt."));
    card.append(ready);
  }

  if (["IN_PRODUCTION", "READY"].includes(request.status)) {
    const deliverForm = document.createElement("form");
    deliverForm.className = "document-print-delivery-form";
    const methodLabel = document.createElement("label");
    methodLabel.append(text("span", "Mode de remise"));
    const method = document.createElement("select");
    method.required = true;
    method.append(new Option("Choisir…", ""), new Option("PDF sécurisé", "SECURE_PDF"), new Option("Remise physique", "PHYSICAL"));
    method.value = request.deliveryPreference === "SECURE_PDF" ? "SECURE_PDF" : request.deliveryPreference === "PHYSICAL" ? "PHYSICAL" : "";
    methodLabel.append(method);
    const instructionsLabel = document.createElement("label");
    instructionsLabel.append(text("span", "Instructions ou référence de remise"));
    const instructions = document.createElement("textarea");
    instructions.required = true;
    instructions.minLength = 4;
    instructions.maxLength = 1000;
    instructions.rows = 2;
    instructionsLabel.append(instructions);
    const fileLabel = document.createElement("label");
    fileLabel.append(text("span", "PDF à remettre ou preuve de remise"));
    const file = document.createElement("input");
    file.type = "file";
    file.accept = method.value === "SECURE_PDF" ? ".pdf,application/pdf" : ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
    file.required = true;
    method.addEventListener("change", () => {
      file.accept = method.value === "SECURE_PDF" ? ".pdf,application/pdf" : ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
      file.value = "";
    });
    fileLabel.append(file);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "button";
    submit.textContent = "Enregistrer la remise";
    const message = text("p", "", "message");
    message.hidden = true;
    deliverForm.append(methodLabel, instructionsLabel, fileLabel, submit, message);
    deliverForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const user = auth.currentUser;
      const selectedFile = file.files?.[0];
      if (!user || !selectedFile) return;
      submit.disabled = true;
      try {
        const fileKind = method.value === "SECURE_PDF" ? "SECURE_PDF" : "DELIVERY_PROOF";
        const uploadId = await uploadDeliveryFile(user, request.requestId, fileKind, selectedFile);
        await requestNexaAdminFunction(user, "nexaAdminDocumentPrintRequests", "POST", {
          action: "deliver", requestId: request.requestId, deliveryMethod: method.value, deliveryInstructions: instructions.value.trim(), uploadId,
        });
        showMessage(message, "Remise enregistrée et demandeur notifié.");
        await loadDocumentPrintAdmin(user);
      } catch (error) {
        showMessage(message, errorText(error), true);
      } finally {
        submit.disabled = false;
      }
    });
    card.append(deliverForm);
  }

  if (["IN_PRODUCTION", "READY"].includes(request.status) && Number.isSafeInteger(request.totalAmount)) {
    const refundForm = document.createElement("form");
    refundForm.className = "document-print-reject-form";
    const reason = document.createElement("textarea");
    reason.required = true;
    reason.minLength = 8;
    reason.maxLength = 500;
    reason.rows = 2;
    reason.placeholder = "Motif pour soumettre un remboursement Wallet (8 caractères minimum)";
    const button = document.createElement("button");
    button.type = "submit";
    button.className = "button button--quiet";
    button.textContent = "Soumettre un remboursement Wallet";
    refundForm.append(reason, button);
    refundForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void runAction(request.requestId, { action: "request-wallet-refund", reason: reason.value.trim() }, button, "La demande a été envoyée à la file de remboursement Wallet.");
    });
    card.append(refundForm);
  }

  if (request.status === "REJECTED" && request.rejectionReason) card.append(text("p", "Motif : " + request.rejectionReason, "section-note"));
  if (request.status === "DELIVERED" && request.deliveryInstructions) card.append(text("p", "Remise : " + request.deliveryInstructions, "section-note"));
  return card;
}

async function runAction(requestId, payload, button, success) {
  const user = auth.currentUser;
  if (!user || busy) return;
  button.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminDocumentPrintRequests", "POST", { ...payload, requestId });
    showMessage(requestMessage, success);
    await loadDocumentPrintAdmin(user);
  } catch (error) {
    showMessage(requestMessage, errorText(error), true);
  } finally {
    button.disabled = false;
  }
}

export async function loadDocumentPrintAdmin(user, { append = false } = {}) {
  if (!user) return;
  if (append && (!requestHasMore || !requestCursor)) return;
  loadedUser = user;
  typeLoading.hidden = false;
  requestLoading.hidden = append;
  moreButton.disabled = append;
  if (!append) {
    requestCursor = "";
    requestHasMore = false;
    printRequests = [];
    moreButton.hidden = true;
    requestEmpty.hidden = true;
  }
  showMessage(typeMessage, "");
  showMessage(requestMessage, "");
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDocumentPrintRequests", "GET", undefined,
      append ? { cursor: requestCursor } : undefined);
    if (auth.currentUser !== user || loadedUser !== user) return;
    renderTypes(Array.isArray(result.documentTypes) ? result.documentTypes : []);
    const requests = Array.isArray(result.requests) ? result.requests : [];
    printRequests = append ? [...printRequests, ...requests] : requests;
    requestCursor = result.hasMore === true && typeof result.nextCursor === "string" ? result.nextCursor : "";
    requestHasMore = Boolean(requestCursor);
    count.textContent = String(printRequests.length);
    if (append) requestList.append(...requests.map(renderRequest));
    else requestList.replaceChildren(...requests.map(renderRequest));
    requestEmpty.hidden = printRequests.length !== 0;
    moreButton.hidden = !requestHasMore;
  } catch (error) {
    if (auth.currentUser === user) {
      showMessage(typeMessage, errorText(error), true);
      showMessage(requestMessage, errorText(error), true);
      if (!append) {
        requestList.replaceChildren();
        requestEmpty.hidden = true;
      }
    }
  } finally {
    if (auth.currentUser === user) {
      typeLoading.hidden = true;
      requestLoading.hidden = append;
      moreButton.disabled = false;
      saveTypesButton.disabled = !typesLoaded || busy;
    }
  }
}

export function clearDocumentPrintAdmin() {
  loadedUser = null;
  typesLoaded = false;
  typeList.replaceChildren();
  requestList.replaceChildren();
  printRequests = [];
  requestCursor = "";
  requestHasMore = false;
  count.textContent = "0";
  typeLoading.hidden = true;
  requestLoading.hidden = true;
  requestEmpty.hidden = true;
  saveTypesButton.disabled = true;
  showMessage(typeMessage, "");
  showMessage(requestMessage, "");
  moreButton.hidden = true;
  moreButton.disabled = false;
}

saveTypesButton.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user || !typesLoaded || busy) return;
  let documentTypes;
  try { documentTypes = readTypes(); } catch (error) { showMessage(typeMessage, error.message, true); return; }
  busy = true;
  saveTypesButton.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDocumentPrintRequests", "POST", { action: "save-settings", documentTypes });
    renderTypes(result.documentTypes || documentTypes);
    showMessage(typeMessage, "Types et tarifs enregistrés. Les changements s’appliquent aux prochaines demandes.");
  } catch (error) {
    showMessage(typeMessage, errorText(error), true);
  } finally {
    busy = false;
    saveTypesButton.disabled = !typesLoaded;
  }
});

addTypeButton.addEventListener("click", () => {
  const row = makeTypeRow();
  typeList.append(row);
  row.querySelector("input")?.focus();
});

reloadButton.addEventListener("click", () => { if (auth.currentUser) void loadDocumentPrintAdmin(auth.currentUser); });
moreButton.addEventListener("click", () => { if (auth.currentUser) void loadDocumentPrintAdmin(auth.currentUser, { append: true }); });
