import { requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#diagnostic-offers-admin-panel");
const list = document.querySelector("#diagnostic-offer-list");
const count = document.querySelector("#diagnostic-offer-count");
const loading = document.querySelector("#diagnostic-offer-loading");
const empty = document.querySelector("#diagnostic-offer-empty");
const statusMessage = document.querySelector("#diagnostic-offer-message");
const reloadButton = document.querySelector("#diagnostic-offer-reload");
const moreButton = document.querySelector("#diagnostic-offer-more");

const MAX_RESULT_FILES = 20;
const MAX_RESULT_FILE_BYTES = 15 * 1024 * 1024;
const MIN_RESULT_FILE_BYTES = 1024 * 1024;
const ALLOWED_MIME_TYPES = [
  { type: "application/pdf", label: "PDF" },
  { type: "image/jpeg", label: "JPEG" },
  { type: "image/png", label: "PNG" },
];

let adminUser = null;
let offers = [];
let catalogEntries = [];
let catalogUnavailable = false;
let busyOfferId = "";
let reviewReasons = new Map();
let nextCursor = null;
let loadingOffers = false;
let loadSequence = 0;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function setMessage(value, isError = false) {
  statusMessage.textContent = value || "";
  statusMessage.hidden = !value;
  statusMessage.classList.toggle("message--error", isError);
}

function allowedCategories(providerType) {
  return providerType === "laboratory" ? ["LAB_RESULT", "SUPPLEMENTAL"]
    : providerType === "imaging" ? ["IMAGING", "RADIOLOGY_REPORT", "SUPPLEMENTAL"] : [];
}

function requirementsArePublishable(offer) {
  const requirements = offer.resultRequirements;
  if (!requirements || !allowedCategories(offer.providerType).length) return false;
  const categories = Array.isArray(requirements.requiredCategories) ? requirements.requiredCategories : [];
  const primaryPresent = offer.providerType === "laboratory"
    ? categories.includes("LAB_RESULT")
    : categories.includes("IMAGING") || categories.includes("RADIOLOGY_REPORT");
  const mimeTypes = Array.isArray(requirements.allowedMimeTypes) ? requirements.allowedMimeTypes : [];
  return primaryPresent && categories.length > 0 && categories.every((category) => allowedCategories(offer.providerType).includes(category)) &&
    typeof requirements.allowSupplemental === "boolean" && typeof requirements.allowMultiplePerCategory === "boolean" &&
    (requirements.allowSupplemental || !categories.includes("SUPPLEMENTAL")) &&
    mimeTypes.length > 0 && mimeTypes.every((type) => ALLOWED_MIME_TYPES.some((item) => item.type === type)) &&
    Number.isInteger(requirements.maxFiles) && requirements.maxFiles >= 1 && requirements.maxFiles <= MAX_RESULT_FILES &&
    Number.isInteger(requirements.maxFileBytes) && requirements.maxFileBytes >= MIN_RESULT_FILE_BYTES && requirements.maxFileBytes <= MAX_RESULT_FILE_BYTES;
}

function updateActionState(offer, card) {
  const publishable = requirementsArePublishable(offer);
  const catalogSelect = card.querySelector("select[data-catalog-link]");
  card.querySelectorAll("button[data-offer-action]").forEach((button) => {
    const action = button.dataset.offerAction;
    const reason = card.querySelector("textarea")?.value.trim() || "";
    button.disabled = busyOfferId === offer.id ||
      ((action === "PUBLISH" || action === "UPDATE_REQUIREMENTS") && !publishable) ||
      (action === "SET_CATALOG" && (!catalogSelect?.value || catalogUnavailable)) ||
      ((action === "REQUEST_CORRECTION" || action === "REJECT") && !reason);
  });
  card.querySelectorAll("input,textarea,select").forEach((input) => { input.disabled = busyOfferId === offer.id || (input === catalogSelect && catalogUnavailable); });
}

function addCheckbox(container, labelText, checked, onChange) {
  const label = element("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  label.append(input, document.createTextNode(labelText));
  container.append(label);
  return input;
}

function updateRequirements(offer, update) {
  Object.assign(offer.resultRequirements, update);
  const card = list.querySelector(`[data-offer-id="${CSS.escape(offer.id)}"]`);
  if (card) updateActionState(offer, card);
}

function renderRequirements(offer, card) {
  const requirements = offer.resultRequirements;
  const fieldset = element("fieldset", "diagnostic-offer-requirements");
  const legend = element("legend", "", "Documents exigés avec le résultat");
  fieldset.append(legend);

  const categoryOptions = element("div", "diagnostic-offer-requirement-options");
  const categoryLabels = {
    LAB_RESULT: "Résultat de laboratoire",
    IMAGING: "Images d’imagerie",
    RADIOLOGY_REPORT: "Rapport radiologique",
    SUPPLEMENTAL: "Document complémentaire",
  };
  for (const category of allowedCategories(offer.providerType)) {
    addCheckbox(categoryOptions, categoryLabels[category], requirements.requiredCategories.includes(category), (checked) => {
      const next = checked
        ? [...new Set([...requirements.requiredCategories, category])]
        : requirements.requiredCategories.filter((value) => value !== category);
      updateRequirements(offer, { requiredCategories: next });
    });
  }
  addCheckbox(categoryOptions, "Autoriser les documents complémentaires", requirements.allowSupplemental, (checked) => {
    updateRequirements(offer, {
      allowSupplemental: checked,
      ...(checked ? {} : { requiredCategories: requirements.requiredCategories.filter((category) => category !== "SUPPLEMENTAL") }),
    });
  });
  addCheckbox(categoryOptions, "Autoriser plusieurs fichiers par catégorie", requirements.allowMultiplePerCategory, (checked) => {
    updateRequirements(offer, { allowMultiplePerCategory: checked });
  });
  fieldset.append(categoryOptions);

  const mimeOptions = element("div", "diagnostic-offer-requirement-options");
  mimeOptions.setAttribute("aria-label", "Formats de fichiers acceptés");
  for (const mime of ALLOWED_MIME_TYPES) {
    addCheckbox(mimeOptions, mime.label, requirements.allowedMimeTypes.includes(mime.type), (checked) => {
      const next = checked
        ? [...new Set([...requirements.allowedMimeTypes, mime.type])]
        : requirements.allowedMimeTypes.filter((value) => value !== mime.type);
      updateRequirements(offer, { allowedMimeTypes: next });
    });
  }
  fieldset.append(element("strong", "", "Formats de fichiers acceptés"), mimeOptions);

  const limits = element("div", "diagnostic-offer-file-limits");
  const maxFilesLabel = element("label", "", "Nombre maximal de fichiers");
  const maxFiles = document.createElement("input");
  maxFiles.type = "number";
  maxFiles.min = "1";
  maxFiles.max = String(MAX_RESULT_FILES);
  maxFiles.step = "1";
  maxFiles.value = String(requirements.maxFiles);
  maxFiles.addEventListener("input", () => updateRequirements(offer, { maxFiles: Number(maxFiles.value) }));
  maxFilesLabel.append(maxFiles);

  const maxSizeLabel = element("label", "", "Taille maximale par fichier (Mio)");
  const maxSize = document.createElement("input");
  maxSize.type = "number";
  maxSize.min = "1";
  maxSize.max = "15";
  maxSize.step = "1";
  maxSize.value = String(Math.round(requirements.maxFileBytes / (1024 * 1024)));
  maxSize.addEventListener("input", () => updateRequirements(offer, { maxFileBytes: Number(maxSize.value) * 1024 * 1024 }));
  maxSizeLabel.append(maxSize);
  limits.append(maxFilesLabel, maxSizeLabel);
  fieldset.append(limits, element("small", "section-note", "Ces exigences sont copiées dans chaque nouvelle commande."));
  card.append(fieldset);
}

function renderCatalogLink(offer, card) {
  const section = element("div", "diagnostic-offer-catalog-link");
  const label = element("label", "", "Référence du catalogue maître NEXA");
  const select = document.createElement("select");
  select.dataset.catalogLink = "true";
  select.setAttribute("aria-label", `Référence de catalogue pour ${offer.name || "cette offre"}`);
  const emptyOption = document.createElement("option");
  emptyOption.value = "";
  emptyOption.textContent = catalogUnavailable ? "Catalogue indisponible" : "Aucune référence sélectionnée";
  select.append(emptyOption);
  const matches = catalogEntries.filter((entry) => entry.active === true && Array.isArray(entry.providerTypes) && entry.providerTypes.includes(offer.providerType));
  if (offer.catalogExamId && !matches.some((entry) => entry.id === offer.catalogExamId)) {
    const current = document.createElement("option");
    current.value = offer.catalogExamId;
    current.textContent = `${offer.catalogCategoryName || "Référence actuelle"} · à vérifier`;
    current.disabled = true;
    select.append(current);
  }
  for (const entry of matches) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = `${entry.name}${entry.category ? ` · ${entry.category}` : ""}`;
    select.append(option);
  }
  select.value = matches.some((entry) => entry.id === offer.catalogExamId) ? offer.catalogExamId : "";
  select.addEventListener("change", () => updateActionState(offer, card));
  label.append(select);
  section.append(label);
  section.append(element("small", "section-note", catalogUnavailable
    ? "Le catalogue n’a pas pu être chargé; la revue de l’offre reste accessible."
    : "Le rattachement classe l’offre sans changer son prix ni les commandes existantes."));
  card.append(section);
  return select;
}

function renderOffer(offer) {
  const card = element("article", "record-card diagnostic-offer-review-card");
  card.dataset.offerId = offer.id;
  const head = element("div", "record-card__head");
  const title = element("h3", "", offer.name || "Offre sans nom");
  const state = offer.publicationStatus === "PUBLISHED" ? "Publiée" : "En attente de revue";
  head.append(title, element("span", "count-badge", state));
  card.append(head);

  const providerType = offer.providerType === "laboratory" ? "Laboratoire"
    : offer.providerType === "imaging" ? "Centre d’imagerie" : "Type de partenaire à vérifier";
  const details = element("div", "diagnostic-offer-review-card__details");
  const flags = [offer.requiresPrescription ? "Ordonnance requise" : "", offer.appointmentRequired ? "Rendez-vous requis" : "", offer.homeSampling ? "Prélèvement à domicile proposé" : ""].filter(Boolean);
  details.append(
    element("p", "", `${providerType} · ${offer.category || "Sans catégorie"} · ${offer.price} HTG`),
    element("p", "", `UID partenaire : ${offer.providerUid || "Non renseigné"}${flags.length ? " · " + flags.join(" · ") : ""}`),
  );
  for (const [label, value] of [
    ["Description", offer.description], ["Prélèvement", offer.specimenType], ["Technique", offer.technique],
    ["Préparation", offer.preparation], ["Précautions", offer.precautions], ["Consignes", offer.instructions], ["Délai indicatif", offer.resultDelay],
  ]) if (value) details.append(element("p", "", `${label} : ${value}`));
  card.append(details);

  const reasonLabel = element("label", "diagnostic-offer-review-card__reason", "Motif de correction ou de refus");
  const reason = document.createElement("textarea");
  reason.maxLength = 500;
  reason.value = reviewReasons.get(offer.id) || "";
  reason.setAttribute("aria-label", `Motif pour ${offer.name || "l’offre"}`);
  reason.addEventListener("input", () => {
    reviewReasons.set(offer.id, reason.value);
    updateActionState(offer, card);
  });
  reasonLabel.append(reason);
  if (offer.publicationStatus === "PENDING_REVIEW") card.append(reasonLabel);

  if (allowedCategories(offer.providerType).length) renderRequirements(offer, card);
  else card.append(element("p", "record-card__warning", "Le type du partenaire ne permet pas de configurer ni publier cette offre."));

  const catalogSelect = renderCatalogLink(offer, card);

  const actions = element("div", "diagnostic-offer-review-card__actions");
  const addAction = (action, label, className) => {
    const button = element("button", `button ${className}`, label);
    button.type = "button";
    button.dataset.offerAction = action;
    button.addEventListener("click", () => { void submitOfferReview(offer, action, reason.value.trim(), card, catalogSelect.value); });
    actions.append(button);
  };
  if (offer.publicationStatus === "PENDING_REVIEW") {
    addAction("PUBLISH", "Approuver et publier", "button--primary");
    addAction("REQUEST_CORRECTION", "Demander une correction", "button--secondary");
    addAction("REJECT", "Refuser", "button--danger");
  } else {
    addAction("SET_CATALOG", "Enregistrer le rattachement au catalogue", "button--secondary");
    addAction("UPDATE_REQUIREMENTS", "Enregistrer les exigences", "button--primary");
  }
  card.append(actions, element("small", "section-note", "Une commande déjà créée conserve les exigences enregistrées lors de son paiement."));
  updateActionState(offer, card);
  return card;
}

function renderOffers() {
  count.textContent = String(offers.length);
  empty.hidden = offers.length > 0;
  list.replaceChildren(...offers.map(renderOffer));
  moreButton.hidden = !nextCursor;
}

async function submitOfferReview(offer, action, reason, card, catalogExamId = "") {
  if (!adminUser || busyOfferId) return;
  if (["REQUEST_CORRECTION", "REJECT"].includes(action) && !reason) {
    setMessage("Ajoutez un motif avant de demander une correction ou de refuser l’offre.", true);
    return;
  }
  if (action === "SET_CATALOG" && !catalogExamId) {
    setMessage("Choisissez une référence active avant d’enregistrer le rattachement.", true);
    return;
  }
  if (["PUBLISH", "UPDATE_REQUIREMENTS"].includes(action) && !requirementsArePublishable(offer)) {
    setMessage("Les catégories, formats ou limites de fichiers ne respectent pas les exigences autorisées.", true);
    return;
  }

  busyOfferId = offer.id;
  setMessage("");
  updateActionState(offer, card);
  try {
    await requestNexaAdminFunction(adminUser, "nexaAdminDiagnosticOffers", "POST", {
      offerId: offer.id,
      action,
      reason,
      ...((action === "SET_CATALOG" || (action === "PUBLISH" && catalogExamId)) ? { catalogExamId } : {}),
      ...(action === "PUBLISH" || action === "UPDATE_REQUIREMENTS" ? { resultRequirements: offer.resultRequirements } : {}),
    });
    reviewReasons.delete(offer.id);
    if (action === "PUBLISH") offer.publicationStatus = "PUBLISHED";
    if (action === "SET_CATALOG" || (action === "PUBLISH" && catalogExamId)) {
      const linked = catalogEntries.find((entry) => entry.id === catalogExamId);
      offer.catalogExamId = catalogExamId;
      offer.catalogCategoryName = linked?.category || "";
    }
    else if (action !== "UPDATE_REQUIREMENTS") offers = offers.filter((item) => item.id !== offer.id);
    renderOffers();
    const success = action === "PUBLISH" ? "L’offre a été publiée."
      : action === "UPDATE_REQUIREMENTS" ? "Les exigences ont été mises à jour pour les nouvelles commandes."
        : action === "SET_CATALOG" ? "Le rattachement au catalogue NEXA a été enregistré."
        : action === "REQUEST_CORRECTION" ? "La correction a été demandée au partenaire."
          : "L’offre a été refusée.";
    setMessage(success);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "La revue de l’offre n’a pas été enregistrée.", true);
  } finally {
    busyOfferId = "";
    const updatedCard = list.querySelector(`[data-offer-id="${CSS.escape(offer.id)}"]`);
    if (updatedCard) updateActionState(offer, updatedCard);
  }
}

export async function loadDiagnosticOffersAdmin(user, { preserveMessage = false, append = false } = {}) {
  if (!user || !panel || loadingOffers) return false;
  adminUser = user;
  loadingOffers = true;
  const sequence = ++loadSequence;
  const cursor = append ? nextCursor : null;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  loading.hidden = false;
  if (!append) {
    empty.hidden = true;
    nextCursor = null;
  }
  panel.setAttribute("aria-busy", "true");
  if (!preserveMessage) setMessage("");
  try {
    try {
      const catalog = await requestNexaAdminFunction(user, "nexaAdminDiagnosticCatalog");
      if (adminUser !== user || sequence !== loadSequence) return false;
      catalogEntries = Array.isArray(catalog.entries) ? catalog.entries : [];
      catalogUnavailable = catalog.truncated === true;
    } catch {
      catalogEntries = [];
      catalogUnavailable = true;
    }
    if (adminUser !== user || sequence !== loadSequence) return false;
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticOffers", "GET", undefined, cursor ? { cursor } : undefined);
    if (adminUser !== user || sequence !== loadSequence) return false;
    offers = append ? [...offers, ...(Array.isArray(payload.offers) ? payload.offers : [])] : (Array.isArray(payload.offers) ? payload.offers : []);
    nextCursor = typeof payload.nextCursor === "string" && payload.nextCursor ? payload.nextCursor : null;
    renderOffers();
    if (catalogUnavailable) setMessage("Le catalogue maître est indisponible ou dépasse sa capacité d’affichage; les décisions de revue restent utilisables.", true);
    return true;
  } catch (error) {
    if (adminUser === user && sequence === loadSequence) {
      if (!append) {
        offers = [];
        nextCursor = null;
        list.replaceChildren();
        count.textContent = "0";
      }
      moreButton.hidden = !nextCursor;
      empty.hidden = offers.length > 0;
      setMessage(error instanceof Error ? error.message : "Les offres ne peuvent pas être chargées.", true);
    }
    return false;
  } finally {
    if (sequence === loadSequence) loadingOffers = false;
    if (adminUser === user && sequence === loadSequence) {
      loading.hidden = true;
      panel.removeAttribute("aria-busy");
      reloadButton.disabled = false;
      moreButton.disabled = false;
    }
  }
}

export function clearDiagnosticOffersAdmin() {
  adminUser = null;
  loadSequence += 1;
  offers = [];
  catalogEntries = [];
  catalogUnavailable = false;
  nextCursor = null;
  loadingOffers = false;
  busyOfferId = "";
  reviewReasons = new Map();
  if (list) list.replaceChildren();
  if (count) count.textContent = "0";
  if (moreButton) { moreButton.hidden = true; moreButton.disabled = false; }
  if (empty) empty.hidden = false;
  if (loading) loading.hidden = true;
  if (reloadButton) reloadButton.disabled = false;
  if (panel) panel.removeAttribute("aria-busy");
  if (statusMessage) { statusMessage.textContent = ""; statusMessage.hidden = true; }
}

reloadButton?.addEventListener("click", () => { if (adminUser) void loadDiagnosticOffersAdmin(adminUser); });
moreButton?.addEventListener("click", () => { if (adminUser) void loadDiagnosticOffersAdmin(adminUser, { append: true }); });
