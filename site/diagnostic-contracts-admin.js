import { requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#diagnostic-contracts-admin-panel");
const message = document.querySelector("#diagnostic-contracts-message");
const providerSelect = document.querySelector("#diagnostic-contracts-provider");
const moreProvidersButton = document.querySelector("#diagnostic-contracts-more-providers");
const providerSummary = document.querySelector("#diagnostic-contracts-provider-summary");
const uploadForm = document.querySelector("#diagnostic-contracts-upload-form");
const fileInput = document.querySelector("#diagnostic-contracts-file");
const uploadButton = document.querySelector("#diagnostic-contracts-upload");
const reloadButton = document.querySelector("#diagnostic-contracts-reload");
const loading = document.querySelector("#diagnostic-contracts-loading");
const empty = document.querySelector("#diagnostic-contracts-empty");
const list = document.querySelector("#diagnostic-contracts-list");

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
let adminUser = null;
let providerCursor = "";
let selectedProviderUid = "";
let providerLoadSequence = 0;
let documentLoadSequence = 0;
let busy = false;

function textElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text || "";
  return node;
}

function setMessage(value, error = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", error);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/Port-au-Prince",
    }).format(date)
    : "Date non disponible";
}

function formatSize(value) {
  const size = Number(value);
  if (!Number.isFinite(size) || size < 0) return "Taille non disponible";
  return size >= 1024 * 1024
    ? (size / (1024 * 1024)).toFixed(1) + " Mio"
    : Math.max(1, Math.ceil(size / 1024)) + " Kio";
}

function safeStorageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "storage.googleapis.com" || url.hostname.endsWith(".storage.googleapis.com"))
      ? url.href
      : "";
  } catch {
    return "";
  }
}

function updateUploadControls() {
  const hasProvider = Boolean(providerSelect.value);
  const file = fileInput.files?.[0];
  uploadButton.disabled = busy || !hasProvider || !file ||
    file.size < 1 || file.size > MAX_FILE_BYTES || !ALLOWED_TYPES.has(file.type);
}

function appendProviders(providers) {
  const existing = new Set(Array.from(providerSelect.options).map((option) => option.value).filter(Boolean));
  for (const provider of providers) {
    if (!provider || typeof provider.uid !== "string" || existing.has(provider.uid)) continue;
    const typeLabel = provider.type === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging";
    const option = new Option(
      (provider.name || "Partenaire diagnostic") + " · " + typeLabel + " · " + (provider.status || "statut inconnu"),
      provider.uid,
    );
    providerSelect.add(option);
    existing.add(provider.uid);
  }
}

async function loadContractProviders(user, { reset = false } = {}) {
  if (!user) return;
  const sequence = ++providerLoadSequence;
  if (reset) {
    providerCursor = "";
    providerSelect.replaceChildren(new Option("Chargement des partenaires…", ""));
    moreProvidersButton.hidden = true;
  }
  moreProvidersButton.disabled = true;
  providerSelect.disabled = true;
  try {
    const result = await requestNexaAdminFunction(
      user,
      "nexaAdminDiagnosticPartnerContracts",
      "GET",
      undefined,
      providerCursor ? { cursor: providerCursor } : undefined,
    );
    if (sequence !== providerLoadSequence || adminUser !== user) return;
    const previousSelection = selectedProviderUid;
    if (reset) providerSelect.replaceChildren(new Option("Choisir un partenaire…", ""));
    appendProviders(Array.isArray(result.providers) ? result.providers : []);
    providerCursor = typeof result.nextCursor === "string" ? result.nextCursor : "";
    moreProvidersButton.hidden = !providerCursor;
    moreProvidersButton.disabled = !providerCursor || busy;
    providerSelect.disabled = false;
    const retained = Array.from(providerSelect.options).some((option) => option.value === previousSelection);
    const nextSelection = retained ? previousSelection : providerSelect.options[1]?.value || "";
    providerSelect.value = nextSelection;
    selectedProviderUid = nextSelection;
    if (!nextSelection) {
      providerSelect.replaceChildren(new Option("Aucun partenaire laboratoire ou imagerie trouvé.", ""));
      providerSelect.disabled = true;
      uploadForm.hidden = true;
      providerSummary.textContent = "";
      list.replaceChildren();
      empty.hidden = false;
      return;
    }
    await loadContractDocuments(user, nextSelection);
  } catch (error) {
    if (sequence !== providerLoadSequence) return;
    providerSelect.replaceChildren(new Option("Impossible de charger les partenaires.", ""));
    providerSelect.disabled = true;
    setMessage(error instanceof Error ? error.message : "La liste des partenaires n’est pas disponible.", true);
  } finally {
    if (sequence === providerLoadSequence) {
      moreProvidersButton.disabled = !providerCursor || busy;
    }
  }
}

async function loadContractDocuments(user, providerUid) {
  if (!user || !providerUid) return;
  const sequence = ++documentLoadSequence;
  selectedProviderUid = providerUid;
  loading.hidden = false;
  empty.hidden = true;
  list.replaceChildren();
  uploadForm.hidden = false;
  uploadForm.querySelectorAll("input,button").forEach((control) => { control.disabled = true; });
  try {
    const result = await requestNexaAdminFunction(
      user,
      "nexaAdminDiagnosticPartnerContracts",
      "GET",
      undefined,
      { providerUid },
    );
    if (sequence !== documentLoadSequence || adminUser !== user || selectedProviderUid !== providerUid) return;
    const provider = result.provider || {};
    providerSummary.textContent = (provider.name || "Partenaire diagnostic") +
      " · " + (provider.type === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging") +
      " · " + Math.max(0, Number(result.remainingSlots) || 0) + " emplacement(s) restant(s)";
    const documents = Array.isArray(result.documents) ? result.documents : [];
    empty.hidden = documents.length > 0;
    for (const document of documents) list.append(renderContractDocument(document, providerUid));
  } catch (error) {
    if (sequence === documentLoadSequence) {
      setMessage(error instanceof Error ? error.message : "Les justificatifs ne peuvent pas être chargés.", true);
    }
  } finally {
    if (sequence === documentLoadSequence) {
      loading.hidden = true;
      uploadForm.querySelectorAll("input,button").forEach((control) => { control.disabled = busy; });
      uploadForm.hidden = !providerUid;
      updateUploadControls();
    }
  }
}

function renderContractDocument(item, providerUid) {
  const card = document.createElement("article");
  card.className = "record-card diagnostic-contract-document";
  const heading = textElement("h3", "", item.name || "Justificatif");
  const details = textElement(
    "p",
    "record-card__meta",
    (item.contentType || "Type inconnu") + " · " + formatSize(item.size) +
      " · Déposé le " + formatDate(item.uploadedAt),
  );
  const status = textElement("p", "record-card__meta diagnostic-contract-document__status",
    item.antivirusStatus === "CLEAN" ? "Analyse antivirus : CLEAN" : "Analyse antivirus non confirmée");
  const action = textElement("button", "button button--secondary", "Préparer le lien de téléchargement");
  action.type = "button";
  action.disabled = busy || item.antivirusStatus !== "CLEAN";
  action.addEventListener("click", () => void prepareContractDownload(item, providerUid, card, action));
  card.append(heading, details, status, action);
  return card;
}

async function prepareContractDownload(document, providerUid, card, button) {
  if (!adminUser || busy) return;
  button.disabled = true;
  button.textContent = "Création du lien temporaire…";
  try {
    const result = await requestNexaAdminFunction(
      adminUser,
      "nexaAdminDiagnosticPartnerContracts",
      "GET",
      undefined,
      { providerUid, documentId: document.id },
    );
    const url = safeStorageUrl(result.downloadUrl);
    if (!url) throw new Error("Le lien temporaire du document n’est pas valide.");
    card.querySelector(".diagnostic-contract-document__download")?.remove();
    const link = textElement("a", "diagnostic-contract-document__download", "Télécharger (lien temporaire · 5 minutes)");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    card.append(link);
    button.textContent = "Créer un nouveau lien";
    button.disabled = false;
  } catch (error) {
    button.textContent = error instanceof Error ? error.message : "Le lien n’a pas pu être créé.";
    button.disabled = false;
  }
}

async function uploadContract(event) {
  event.preventDefault();
  if (!adminUser || busy || !selectedProviderUid) return;
  const file = fileInput.files?.[0];
  if (!file || file.size < 1 || file.size > MAX_FILE_BYTES || !ALLOWED_TYPES.has(file.type)) {
    setMessage("Choisissez un PDF, JPG ou PNG valide de 10 Mio maximum.", true);
    return;
  }

  busy = true;
  setMessage("Préparation du téléversement sécurisé…");
  updateUploadControls();
  moreProvidersButton.disabled = true;
  providerSelect.disabled = true;
  reloadButton.disabled = true;
  const uploadUser = adminUser;
  const providerUid = selectedProviderUid;
  try {
    const start = await requestNexaAdminFunction(uploadUser, "nexaAdminDiagnosticPartnerContracts", "POST", {
      action: "start",
      providerUid,
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    });
    const uploadUrl = safeStorageUrl(start.uploadUrl);
    if (!uploadUrl || !start.fields || typeof start.fields !== "object") {
      throw new Error("La politique de téléversement sécurisée n’est pas valide.");
    }
    const formData = new FormData();
    for (const [key, value] of Object.entries(start.fields)) {
      if (typeof value !== "string") throw new Error("La politique de téléversement n’est pas valide.");
      formData.append(key, value);
    }
    formData.append("file", file, file.name);
    setMessage("Téléversement du justificatif…");
    const uploaded = await fetch(uploadUrl, { method: "POST", body: formData, cache: "no-store" });
    if (!uploaded.ok) throw new Error("Le fichier n’a pas pu être envoyé dans la quarantaine privée.");
    setMessage("Analyse antivirus et enregistrement…");
    await requestNexaAdminFunction(uploadUser, "nexaAdminDiagnosticPartnerContracts", "POST", {
      action: "finalize",
      uploadId: start.uploadId,
    });
    fileInput.value = "";
    setMessage("Le justificatif est enregistré après confirmation CLEAN de l’analyse antivirus.");
    await loadContractDocuments(uploadUser, providerUid);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Le justificatif n’a pas pu être enregistré.", true);
  } finally {
    busy = false;
    providerSelect.disabled = !adminUser;
    reloadButton.disabled = !adminUser;
    updateUploadControls();
    moreProvidersButton.disabled = !providerCursor;
  }
}

export function loadDiagnosticContractsAdmin(user) {
  adminUser = user;
  if (!panel || !user) return;
  setMessage("");
  void loadContractProviders(user, { reset: true });
}

export function clearDiagnosticContractsAdmin() {
  adminUser = null;
  providerCursor = "";
  selectedProviderUid = "";
  providerLoadSequence += 1;
  documentLoadSequence += 1;
  busy = false;
  providerSelect.replaceChildren(new Option("Connectez-vous pour charger les partenaires.", ""));
  providerSelect.disabled = true;
  moreProvidersButton.hidden = true;
  moreProvidersButton.disabled = true;
  providerSummary.textContent = "";
  uploadForm.hidden = true;
  uploadForm.reset();
  fileInput.disabled = true;
  uploadButton.disabled = true;
  loading.hidden = true;
  empty.hidden = true;
  list.replaceChildren();
  setMessage("");
}

providerSelect.addEventListener("change", () => {
  selectedProviderUid = providerSelect.value;
  if (adminUser && selectedProviderUid) {
    setMessage("");
    void loadContractDocuments(adminUser, selectedProviderUid);
  }
  updateUploadControls();
});
moreProvidersButton.addEventListener("click", () => {
  if (adminUser && providerCursor && !busy) void loadContractProviders(adminUser);
});
reloadButton.addEventListener("click", () => {
  if (adminUser && !busy) {
    setMessage("");
    void loadContractProviders(adminUser, { reset: true });
  }
});
fileInput.addEventListener("change", updateUploadControls);
uploadForm.addEventListener("submit", (event) => void uploadContract(event));
