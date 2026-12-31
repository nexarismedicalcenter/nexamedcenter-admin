import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const typeSelect = document.querySelector("#account-admin-type");
const list = document.querySelector("#account-admin-list");
const loading = document.querySelector("#account-admin-loading");
const empty = document.querySelector("#account-admin-empty");
const message = document.querySelector("#account-admin-message");
const count = document.querySelector("#account-admin-count");
const moreButton = document.querySelector("#account-admin-more");
let activeUser = null;
let nextCursor = null;
let loadSequence = 0;
let isLoading = false;
let editorSequence = 0;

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

function readable(value) {
  return String(value || "—").replaceAll("_", " ").toLocaleLowerCase("fr-HT");
}

function formatMoney(value) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0
    ? `${new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(amount)} HTG`
    : "Montant indisponible";
}

function renderPharmacyPatientSummary(account) {
  const section = document.createElement("section");
  section.className = "partner-report";
  section.setAttribute("aria-label", "Résumé des commandes pharmacie du patient");
  const panelId = `pharmacy-patient-summary-${account.uid}`;
  const button = textElement("button", "button button--secondary", "Afficher le résumé pharmacie");
  button.type = "button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", panelId);
  const panel = document.createElement("div");
  panel.id = panelId;
  panel.hidden = true;
  const message = textElement("p", "section-note", "");
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  const metrics = document.createElement("div");
  metrics.className = "partner-report__grid";
  const note = textElement("p", "section-note", "Montants des services hors frais de transaction. Aucune ligne de médicament, ordonnance, adresse ou commande individuelle n’est affichée.");
  let loaded = false;
  let loading = false;

  button.addEventListener("click", async () => {
    if (!panel.hidden) {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      button.textContent = "Afficher le résumé pharmacie";
      return;
    }
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    if (loaded || loading) return;
    const user = activeUser;
    if (!user) return;

    loading = true;
    button.disabled = true;
    button.textContent = "Chargement du résumé…";
    message.classList.remove("message--error");
    message.textContent = "Calcul de la synthèse des commandes et remboursements…";
    metrics.replaceChildren();
    try {
      const payload = await requestNexaAdminFunction(user, "nexaAdminPharmacyPatientSummary", "GET", undefined, { patientUid: account.uid });
      if (activeUser !== user || !section.isConnected) return;
      const summary = payload.summary;
      if (!summary || !Number.isSafeInteger(summary.orderCount) || !Number.isSafeInteger(summary.totalSpent) || !Number.isSafeInteger(summary.refundedAmount)) {
        throw new Error("La synthèse pharmacie reçue est incomplète.");
      }
      const values = [
        ["Commandes", new Intl.NumberFormat("fr-HT").format(summary.orderCount)],
        ["Services payés avant remboursements", formatMoney(summary.totalSpent)],
        ["Remboursé au Wallet NEXA", formatMoney(summary.refundedAmount)],
        ["Dernière commande", summary.lastOrderAt ? formatDate(summary.lastOrderAt) : "Aucune commande"],
      ];
      metrics.replaceChildren(...values.map(([label, value]) => {
        const item = document.createElement("article");
        item.className = "partner-report__metric";
        item.append(textElement("span", "", label), textElement("strong", "", value));
        return item;
      }));
      message.textContent = summary.orderCount ? "Synthèse calculée pour les commandes pharmacie NEXA de ce compte." : "Aucune commande pharmacie NEXA pour ce compte.";
      loaded = true;
    } catch (error) {
      if (activeUser !== user || !section.isConnected) return;
      message.textContent = error instanceof NexaAdminError ? error.message : "Le résumé des commandes pharmacie n’est pas accessible.";
      message.classList.add("message--error");
      metrics.replaceChildren();
    } finally {
      loading = false;
      if (activeUser === user && section.isConnected) {
        button.disabled = false;
        button.textContent = "Actualiser le résumé pharmacie";
      }
    }
  });

  panel.append(message, metrics, note);
  section.append(button, panel);
  return section;
}

function renderPartnerReport(report, target) {
  const metrics = [
    ["Commandes affectées", report.ordersAssigned],
    ["Examens réalisés", report.examsPerformed],
    ["Examens non réalisés", report.examsNotPerformed],
    ["Corrections en attente", report.correctionsPending],
    ["Résultats en revue NEXA", report.resultsPendingReview],
    ["Résultats validés", report.examsValidated],
    ["Résultats remis au patient", report.resultsAvailable],
  ];
  target.replaceChildren(...metrics.map(([label, value]) => {
    const item = document.createElement("article");
    item.className = "partner-report__metric";
    item.append(textElement("span", "", label), textElement("strong", "", new Intl.NumberFormat("fr-HT").format(Number(value) || 0)));
    return item;
  }));
}

async function loadPartnerReport(account, button, messageNode, metricsNode, reportPanel, card) {
  const user = activeUser;
  if (!user) return;
  button.disabled = true;
  button.textContent = "Calcul du rapport…";
  reportPanel.hidden = false;
  messageNode.textContent = "Calcul des indicateurs d’activité…";
  metricsNode.replaceChildren();
  try {
    const payload = await requestNexaAdminFunction(
      user,
      "nexaAdminDiagnosticPartnerReport",
      "GET",
      undefined,
      { providerUid: account.uid },
    );
    if (activeUser !== user || !card.isConnected) return;
    const report = payload.report || {};
    const providerType = report.providerType === "laboratory" ? "Laboratoire" : "Centre d’imagerie";
    messageNode.textContent = `${report.providerName || "Partenaire NEXA"} · ${providerType} · ${readable(report.providerStatus)}. Rapport opérationnel uniquement; aucune commission ni somme due n’est calculée.`;
    renderPartnerReport(report, metricsNode);
  } catch (error) {
    if (activeUser === user && card.isConnected) {
      messageNode.textContent = error instanceof NexaAdminError ? error.message : "Le rapport d’activité n’est pas disponible.";
      metricsNode.replaceChildren();
    }
  } finally {
    if (activeUser === user && card.isConnected) {
      button.disabled = false;
      button.textContent = "Actualiser le rapport d’activité";
    }
  }
}

function renderAccount(account) {
  const card = document.createElement("article");
  card.className = "record-card account-admin-card";
  card.append(textElement("h3", "", account.name || "Compte sans nom affiché"));
  if (account.type === "patient") {
    card.append(
      textElement("p", "record-card__meta", "Numéro NMC : " + (account.patientNumber || "non attribué") + " · UID : " + (account.uid || "—")),
      textElement("p", "record-card__meta", "E-mail : " + (account.email || "non renseigné") + " · Téléphone : " + (account.phone || "non renseigné")),
      textElement("p", "record-card__meta", "Profil : " + (account.profileComplete ? "complet" : "à compléter") + " · Créé le : " + formatDate(account.createdAt)),
    );
    card.append(renderPharmacyPatientSummary(account));
  } else {
    const location = [account.commune, account.department].filter(Boolean).join(", ") || "Zone non renseignée";
    card.append(
      textElement("p", "record-card__meta", readable(account.type) + " · " + (account.specialty || "Spécialité non renseignée") + " · UID : " + (account.uid || "—")),
      textElement("p", "record-card__meta", "Téléphone public : " + (account.phone || "non renseigné") + " · " + location),
      textElement("p", "record-card__meta", "Statut : " + readable(account.status) + " · " + (account.publiclyListed ? "publié" : "non publié") + " · Créé le : " + formatDate(account.createdAt)),
    );
    if (["laboratory", "imaging"].includes(account.type)) {
      const reportPanel = document.createElement("section");
      reportPanel.className = "partner-report";
      reportPanel.hidden = true;
      reportPanel.setAttribute("aria-label", "Rapport d’activité du partenaire");
      const reportButton = textElement("button", "button button--secondary", "Rapport d’activité");
      reportButton.type = "button";
      const reportMessage = textElement("p", "section-note", "");
      reportMessage.setAttribute("role", "status");
      const reportMetrics = document.createElement("div");
      reportMetrics.className = "partner-report__grid";
      reportButton.addEventListener("click", () => {
        void loadPartnerReport(account, reportButton, reportMessage, reportMetrics, reportPanel, card);
      });
      reportPanel.append(reportButton, reportMessage, reportMetrics);
      card.append(reportPanel);
      card.append(renderDiagnosticProfileEditor(account));
    }
  }
  return card;
}

function renderDiagnosticProfileEditor(account) {
  const section = document.createElement("section");
  section.className = "diagnostic-center-editor";
  section.setAttribute("aria-label", "Fiche publique du centre");
  const toggle = textElement("button", "button button--secondary", "Modifier la fiche publique");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  const form = document.createElement("form");
  form.className = "diagnostic-center-editor__form";
  form.hidden = true;
  const grid = document.createElement("div");
  grid.className = "diagnostic-center-editor__grid";
  const formId = "diagnostic-center-editor-" + (++editorSequence);
  const controls = {};

  function addField(labelText, name, value, { multiline = false, maxLength, required = false, rows = 3 } = {}) {
    const wrapper = document.createElement("div");
    wrapper.className = "diagnostic-center-editor__field";
    const control = document.createElement(multiline ? "textarea" : "input");
    control.id = `${formId}-${name}`;
    control.name = name;
    control.maxLength = maxLength;
    control.required = required;
    if (multiline) control.rows = rows;
    else control.type = "text";
    control.value = value || "";
    const label = textElement("label", "", labelText);
    label.htmlFor = control.id;
    wrapper.append(label, control);
    grid.append(wrapper);
    controls[name] = control;
  }

  addField("Nom affiché", "name", account.name, { maxLength: 160, required: true });
  addField("Téléphone public", "phone", account.phone, { maxLength: 30 });
  addField("Adresse", "address", account.address, { maxLength: 200 });
  addField("Département", "department", account.department, { maxLength: 80 });
  addField("Commune", "commune", account.commune, { maxLength: 80 });
  addField("Services (un par ligne, 12 maximum)", "services", Array.isArray(account.services) ? account.services.join("\n") : "", { multiline: true, maxLength: 1_200, rows: 4 });
  addField("Horaires affichés", "openingHours", account.openingHours, { multiline: true, maxLength: 300, rows: 3 });
  const reasonWrapper = document.createElement("div");
  reasonWrapper.className = "diagnostic-center-editor__field";
  const reasonSelect = document.createElement("select");
  reasonSelect.id = `${formId}-reason`;
  reasonSelect.name = "reason";
  reasonSelect.required = true;
  for (const [value, label] of [
    ["", "Choisir un motif"],
    ["PARTNER_REQUEST", "Demande du partenaire"],
    ["VERIFIED_CORRECTION", "Correction vérifiée"],
    ["ADMIN_QUALITY_REVIEW", "Révision de qualité NEXA"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    reasonSelect.append(option);
  }
  const reasonLabel = textElement("label", "", "Motif de la correction");
  reasonLabel.htmlFor = reasonSelect.id;
  reasonWrapper.append(reasonLabel, reasonSelect);
  grid.append(reasonWrapper);
  controls.reason = reasonSelect;

  const status = textElement("p", "message", "");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.hidden = true;
  const actions = document.createElement("div");
  actions.className = "diagnostic-center-editor__actions";
  const save = textElement("button", "button button--primary", "Enregistrer la fiche");
  save.type = "submit";
  const cancel = textElement("button", "button button--quiet", "Annuler");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    form.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    toggle.focus();
  });
  actions.append(save, cancel);
  form.append(grid, status, actions);
  toggle.addEventListener("click", () => {
    form.hidden = !form.hidden;
    toggle.setAttribute("aria-expanded", String(!form.hidden));
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const user = activeUser;
    if (!user || form.dataset.busy === "true") return;
    form.dataset.busy = "true";
    for (const control of form.elements) control.disabled = true;
    status.classList.remove("message--error");
    status.textContent = "Enregistrement de la fiche publique…";
    status.hidden = false;
    try {
      const result = await requestNexaAdminFunction(user, "nexaAdminDiagnosticCenters", "POST", {
        action: "UPDATE_PUBLIC_PROFILE",
        providerUid: account.uid,
        profileRevision: account.profileRevision,
        profile: {
          name: controls.name.value,
          address: controls.address.value,
          department: controls.department.value,
          commune: controls.commune.value,
          publicPhone: controls.phone.value,
          services: controls.services.value.split(/\r?\n/).map((service) => service.trim()).filter(Boolean),
          openingHours: controls.openingHours.value,
        },
        reason: controls.reason.value,
      });
      if (activeUser !== user || !form.isConnected) return;
      status.textContent = result.updated ? "Fiche mise à jour. Actualisation du répertoire…" : "Aucune valeur n’a changé. Actualisation du répertoire…";
      await loadAccountsAdmin(user, { reset: true });
    } catch (error) {
      if (activeUser !== user || !form.isConnected) return;
      status.textContent = error instanceof NexaAdminError ? error.message : "La fiche publique n’a pas pu être mise à jour.";
      status.classList.add("message--error");
      for (const control of form.elements) control.disabled = false;
      form.dataset.busy = "false";
    }
  });

  const listingPanel = document.createElement("div");
  listingPanel.className = "diagnostic-center-listing";
  listingPanel.setAttribute("aria-label", "Publication dans le répertoire public");
  const listingDescription = textElement(
    "p",
    "section-note",
    "Retirer un centre bloque les nouvelles commandes publiques. Un partenaire toujours vérifié garde l’accès aux commandes déjà affectées et peut transmettre leurs résultats.",
  );
  const listingActions = document.createElement("div");
  listingActions.className = "diagnostic-center-editor__actions";
  const listingReason = document.createElement("select");
  listingReason.setAttribute("aria-label", "Motif de modification du répertoire");
  for (const [value, label] of [
    ["", "Choisir un motif"],
    ["PARTNER_REQUEST", "Demande du partenaire"],
    ["ADMIN_QUALITY_REVIEW", "Révision de qualité NEXA"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    listingReason.append(option);
  }
  const listingButton = textElement(
    "button",
    account.publiclyListed ? "button button--secondary" : "button button--primary",
    account.publiclyListed ? "Retirer du répertoire" : "Publier dans le répertoire",
  );
  listingButton.type = "button";
  listingButton.disabled = account.status !== "verified";
  const listingStatus = textElement("p", "message", account.status === "verified" ? "" : "Le compte doit rester vérifié pour être publié dans le répertoire.");
  listingStatus.setAttribute("role", "status");
  listingStatus.setAttribute("aria-live", "polite");
  listingStatus.hidden = account.status === "verified";
  listingButton.addEventListener("click", async () => {
    const user = activeUser;
    if (!user || listingButton.disabled) return;
    if (!listingReason.value) {
      listingStatus.textContent = "Choisissez le motif avant de continuer.";
      listingStatus.classList.add("message--error");
      listingStatus.hidden = false;
      listingReason.focus();
      return;
    }
    listingButton.disabled = true;
    listingReason.disabled = true;
    listingStatus.classList.remove("message--error");
    listingStatus.textContent = account.publiclyListed ? "Retrait du répertoire…" : "Publication dans le répertoire…";
    listingStatus.hidden = false;
    try {
      const result = await requestNexaAdminFunction(user, "nexaAdminDiagnosticCenters", "POST", {
        action: "SET_PUBLIC_LISTING",
        providerUid: account.uid,
        publiclyListed: !account.publiclyListed,
        reason: listingReason.value,
      });
      if (activeUser !== user || !listingPanel.isConnected) return;
      listingStatus.textContent = result.publiclyListed ? "Centre publié. Actualisation du répertoire…" : "Centre retiré. Les commandes déjà affectées restent accessibles au partenaire vérifié. Actualisation…";
      await loadAccountsAdmin(user, { reset: true });
    } catch (error) {
      if (activeUser !== user || !listingPanel.isConnected) return;
      listingStatus.textContent = error instanceof NexaAdminError ? error.message : "Le statut du répertoire n’a pas pu être modifié.";
      listingStatus.classList.add("message--error");
      listingButton.disabled = false;
      listingReason.disabled = false;
    }
  });
  listingActions.append(listingReason, listingButton);
  listingPanel.append(listingDescription, listingActions, listingStatus);
  section.append(toggle, form, listingPanel);
  return section;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

export async function loadAccountsAdmin(user, { reset = false } = {}) {
  if (!user) return;
  if (reset) {
    activeUser = user;
    nextCursor = null;
    loadSequence += 1;
    list.replaceChildren();
    count.textContent = "0";
    empty.hidden = true;
    moreButton.hidden = true;
    setMessage("");
  } else if (isLoading || activeUser !== user || !nextCursor) {
    return;
  }

  const sequence = loadSequence;
  const cursor = reset ? "" : nextCursor;
  const accountType = ["providers", "diagnostic-partners"].includes(typeSelect.value) ? typeSelect.value : "patients";
  isLoading = true;
  loading.hidden = false;
  moreButton.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(
      user,
      "nexaAdminAccounts",
      "GET",
      undefined,
      { type: accountType, ...(cursor ? { cursor } : {}) },
    );
    if (sequence !== loadSequence || activeUser !== user || typeSelect.value !== accountType) return;
    const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    list.append(...accounts.map(renderAccount));
    count.textContent = String(list.childElementCount);
    nextCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    empty.hidden = list.childElementCount > 0;
    moreButton.hidden = !nextCursor;
    setMessage("");
  } catch (error) {
    if (sequence === loadSequence && activeUser === user) {
      const text = error instanceof NexaAdminError ? error.message : "Les comptes ne sont pas disponibles pour le moment.";
      setMessage(text, true);
    }
  } finally {
    if (sequence === loadSequence && activeUser === user) {
      isLoading = false;
      loading.hidden = true;
      moreButton.disabled = false;
    }
  }
}

export function clearAccountsAdmin() {
  loadSequence += 1;
  activeUser = null;
  nextCursor = null;
  isLoading = false;
  typeSelect.value = "patients";
  list.replaceChildren();
  count.textContent = "0";
  loading.hidden = true;
  empty.hidden = false;
  moreButton.hidden = true;
  moreButton.disabled = false;
  setMessage("");
}

typeSelect.addEventListener("change", () => {
  if (activeUser) void loadAccountsAdmin(activeUser, { reset: true });
});
moreButton.addEventListener("click", () => {
  if (activeUser) void loadAccountsAdmin(activeUser);
});
