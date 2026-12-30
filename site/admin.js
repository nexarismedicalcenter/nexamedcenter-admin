import { auth, firebaseAuthActions, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";
import { clearNursingAdmin, loadNursingAdmin } from "./nursing-admin.js";
import { clearDoctorAdmin, loadDoctorAdmin } from "./professional-admin.js";
import { clearPartnerAdmin, loadPartnerAdmin } from "./partners-admin.js";
import { clearDiagnosticAdmin, loadDiagnosticAdmin } from "./diagnostic-results-admin.js";
import { clearDiagnosticOrdersAdmin, loadDiagnosticOrdersAdmin } from "./diagnostic-orders-admin.js";
import { clearDiagnosticFinanceAdmin, loadDiagnosticFinanceAdmin } from "./diagnostic-finance-admin.js";
import { clearDiagnosticOffersAdmin, loadDiagnosticOffersAdmin } from "./diagnostic-offers-admin.js";
import { clearDiagnosticSettingsAdmin, loadDiagnosticSettingsAdmin } from "./diagnostic-settings-admin.js";
import { clearDiagnosticContractsAdmin, loadDiagnosticContractsAdmin } from "./diagnostic-contracts-admin.js";
import { clearDiagnosticCatalogAdmin, loadDiagnosticCatalogAdmin } from "./diagnostic-catalog-admin.js";
import { clearDiagnosticIncidentsAdmin, loadDiagnosticIncidentsAdmin } from "./diagnostic-incidents-admin.js";
import { clearPharmacyAdmin, loadPharmacyAdmin } from "./pharmacy-admin.js";
import { clearPharmacyOrdersAdmin, loadPharmacyOrdersAdmin } from "./pharmacy-orders-admin.js";
import { clearPharmacyReportAdmin, loadPharmacyReportAdmin } from "./pharmacy-report-admin.js";
import { clearPharmacyIncidentsAdmin, loadPharmacyIncidentsAdmin } from "./pharmacy-incidents-admin.js";
import { clearPharmacyReferencesAdmin, loadPharmacyReferencesAdmin } from "./pharmacy-references-admin.js";
import { clearPharmacyPromotionsAdmin, loadPharmacyPromotionsAdmin } from "./pharmacy-promotions-admin.js";
import { clearPharmacyDeliveryZonesAdmin, loadPharmacyDeliveryZonesAdmin } from "./pharmacy-delivery-zones-admin.js";
import { clearPharmacyStaffAdmin, loadPharmacyStaffAdmin } from "./pharmacy-staff-admin.js";
import { clearAppointmentsAdmin, loadAppointmentsAdmin } from "./appointments-admin.js";
import { clearAgendaAdmin, loadAgendaAdmin } from "./agenda-admin.js";
import { clearPaymentsAdmin, loadPaymentsAdmin } from "./payments-admin.js";
import { clearNotificationSummaryAdmin, loadNotificationSummaryAdmin } from "./notifications-admin.js";
import { clearAuditAdmin, loadAuditAdmin } from "./audit-admin.js";
import { clearClinicalRecordsAdmin, loadClinicalRecordsAdmin } from "./clinical-records-admin.js";
import { clearOverviewAdmin, loadOverviewAdmin } from "./overview-admin.js";
import { clearAccountsAdmin, loadAccountsAdmin } from "./accounts-admin.js";
import { clearLabSupportAdmin, loadLabSupportAdmin } from "./lab-support-admin.js";
import { clearProfessionalCommissionAdmin, loadProfessionalCommissionAdmin } from "./commission-admin.js";
import { clearPrescriptionValidityAdmin, loadPrescriptionValidityAdmin } from "./prescription-validity-admin.js";

const loginPanel = document.querySelector("#login-panel");
const dashboardPanel = document.querySelector("#dashboard-panel");
const loginHeading = document.querySelector("#login-title");
const dashboardHeading = document.querySelector("#dashboard-title");
const accountActions = document.querySelector("#account-actions");
const accountLabel = document.querySelector("#account-label");
const loginForm = document.querySelector("#login-form");
const loginButton = document.querySelector("#login-submit");
const loginError = document.querySelector("#login-error");
const passwordResetButton = document.querySelector("#password-reset");
const passwordResetNotice = document.querySelector("#login-reset-notice");
const emailInput = document.querySelector("#email");
const dashboardMessage = document.querySelector("#dashboard-message");
const refreshButton = document.querySelector("#refresh-dashboard");
const signOutButton = document.querySelector("#sign-out");
const walletList = document.querySelector("#wallet-list");
const walletCount = document.querySelector("#wallet-count");
const walletLoading = document.querySelector("#wallet-loading");
const walletEmpty = document.querySelector("#wallet-empty");
const walletMoreStatus = document.querySelector("#wallet-more-status");
const walletLoadMoreButton = document.querySelector("#wallet-load-more");
const alertsList = document.querySelector("#alerts-list");
const alertsCount = document.querySelector("#alerts-count");
const alertsLoading = document.querySelector("#alerts-loading");
const alertsEmpty = document.querySelector("#alerts-empty");
const alertsMoreStatus = document.querySelector("#alerts-more-status");
const alertsLoadMoreButton = document.querySelector("#alerts-load-more");
const homeVisitReviewList = document.querySelector("#home-visit-review-list");
const homeVisitReviewCount = document.querySelector("#home-visit-review-count");
const homeVisitReviewLoading = document.querySelector("#home-visit-review-loading");
const homeVisitReviewEmpty = document.querySelector("#home-visit-review-empty");
const homeVisitReviewMessage = document.querySelector("#home-visit-review-message");
const homeVisitReviewPaginationStatus = document.querySelector("#home-visit-review-pagination-status");
const homeVisitReviewLoadMoreButton = document.querySelector("#home-visit-review-more");
const transactionFeeSettings = document.querySelector("#transaction-fee-settings");
const transactionFeeLoading = document.querySelector("#transaction-fee-loading");
const transactionFeeMessage = document.querySelector("#transaction-fee-message");
const saveTransactionFeesButton = document.querySelector("#save-transaction-fees");
const TRANSACTION_FEE_SERVICES = [
  { key: "teleconsultation", label: "Téléconsultation et rendez-vous" },
  { key: "home_visit", label: "Visite médicale à domicile" },
  { key: "nursing_care", label: "Soins infirmiers", note: "Frais appliqués aux nouveaux paiements infirmiers, y compris au Wallet; distincts de toute rémunération professionnelle." },
  { key: "pharmacy", label: "Nexa - Pharma", note: "Appliqué aux commandes payées par MonCash ou Wallet; les frais sont affichés séparément et exclus des remboursements." },
  { key: "laboratory", label: "Nexa - Lab" },
  { key: "imaging", label: "Nexa - Imaging" },
];
let currentUser = null;
let loadSequence = 0;
let walletRefunds = [];
let walletRefundsCursor = null;
let walletRefundsHasMore = false;
let walletRefundsLoadingMore = false;
let paymentAlerts = [];
let paymentAlertsCursor = null;
let paymentAlertsHasMore = false;
let paymentAlertsLoadingMore = false;
let homeVisitReviewCursor = null;
let homeVisitReviewHasMore = false;
let homeVisitReviewLoadingMore = false;
let homeVisitReviewRequestSequence = 0;
let transactionFeeRows = new Map();
let transactionFeeSettingsLoaded = false;
let transactionFeeSettingsSaving = false;

const resourceNames = {
  appointment: "Rendez-vous",
  "nursing-order": "Soins infirmiers",
  "pharmacy-order": "Commande pharmacie",
  "laboratory-order": "Commande laboratoire",
  "imaging-order": "Commande imagerie",
};

function formatMoney(value, currency = "HTG") {
  return new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(Number(value) || 0) + " " + currency;
}

function readFeePercentage(input) {
  if (!input?.value.trim()) return null;
  const percentage = Number(input.value);
  const hundredths = Math.round(percentage * 100);
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100 || Math.abs(percentage * 100 - hundredths) > 1e-7) return null;
  return percentage;
}

function formatDate(value) {
  if (!value) return "Date indisponible";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text || "";
  return element;
}

function setError(element, message) {
  element.textContent = message || "";
  element.hidden = !message;
}

function setDashboardMessage(message, isError = false) {
  dashboardMessage.textContent = message || "";
  dashboardMessage.hidden = !message;
  dashboardMessage.classList.toggle("message--error", isError);
}

function apiErrorMessage(error) {
  return error instanceof NexaAdminError
    ? error.message
    : "La console NEXA n’a pas pu effectuer cette opération. Réessayez.";
}

function setTransactionFeeMessage(message, isError = false) {
  transactionFeeMessage.textContent = message || "";
  transactionFeeMessage.hidden = !message;
  transactionFeeMessage.classList.toggle("message--error", isError);
}

function makeTransactionFeeRow({ key, label, description = "", policy, isDefault = false }) {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "transaction-fee-card";
  fieldset.dataset.feeType = key;
  const legend = document.createElement("legend");
  legend.textContent = label;
  fieldset.append(legend);
  if (description) fieldset.append(textElement("p", "", description));

  let overrideInput = null;
  if (!isDefault) {
    const overrideLabel = document.createElement("label");
    overrideLabel.className = "confirm-row transaction-fee-override";
    overrideInput = document.createElement("input");
    overrideInput.type = "checkbox";
    overrideInput.checked = Boolean(policy.configured);
    const overrideText = document.createElement("span");
    overrideText.textContent = "Définir un taux distinct pour ce service";
    overrideLabel.append(overrideInput, overrideText);
    fieldset.append(overrideLabel);
  }

  const fields = document.createElement("div");
  fields.className = "transaction-fee-fields";
  const rateLabel = document.createElement("label");
  const rateText = document.createElement("span");
  rateText.textContent = "Taux de transaction (%)";
  const rateInput = document.createElement("input");
  rateInput.type = "number";
  rateInput.min = "0";
  rateInput.max = "100";
  rateInput.step = "0.01";
  rateInput.required = isDefault || Boolean(policy.configured);
  rateInput.value = String(policy.percentage);
  rateInput.setAttribute("aria-label", "Taux de transaction pour " + label + " en pourcentage");
  rateLabel.append(rateText, rateInput);

  const activeLabel = document.createElement("label");
  activeLabel.className = "confirm-row";
  const activeInput = document.createElement("input");
  activeInput.type = "checkbox";
  activeInput.checked = Boolean(policy.active);
  const activeText = document.createElement("span");
  activeText.textContent = "Appliquer ce taux aux nouveaux paiements";
  activeLabel.append(activeInput, activeText);
  fields.append(rateLabel, activeLabel);

  if (!isDefault) {
    const updateDisabledState = () => {
      rateInput.disabled = !overrideInput.checked;
      rateInput.required = overrideInput.checked;
      activeInput.disabled = !overrideInput.checked;
    };
    overrideInput.addEventListener("change", updateDisabledState);
    updateDisabledState();
  }
  fieldset.append(fields);
  const stateText = isDefault
    ? `Taux général en vigueur : ${policy.percentage} % · ${policy.active ? "actif" : "suspendu"} · bénéficiaire : NEXARIS${policy.configured ? " · enregistré" : " · valeur de repli actuelle"}`
    : policy.configured
      ? `Taux enregistré : ${policy.percentage} % · ${policy.active ? "actif" : "suspendu"} · bénéficiaire : NEXARIS`
      : `Hérite de la règle générale : ${policy.percentage} % · ${policy.active ? "active" : "suspendue"} · bénéficiaire : NEXARIS`;
  const state = textElement("p", "transaction-fee-state", stateText);
  fieldset.append(state);
  return { fieldset, rateInput, activeInput, overrideInput };
}

function renderTransactionFeeSettings(fees) {
  const defaultPolicy = fees?.default;
  const services = fees?.services;
  if (!defaultPolicy || !services) throw new Error("Les paramètres de frais retournés sont incomplets.");
  transactionFeeRows = new Map();
  const defaultRow = makeTransactionFeeRow({ key: "allServices", label: "Règle générale de repli", description: "Utilisée pour un service sans taux propre. Les autres lignes héritent de cette règle si aucun taux distinct n’est défini.", policy: defaultPolicy, isDefault: true });
  transactionFeeRows.set("allServices", defaultRow);
  const rows = [defaultRow.fieldset];
  for (const service of TRANSACTION_FEE_SERVICES) {
    const policy = services[service.key];
    if (!policy) throw new Error("Le taux du service « " + service.label + " » manque dans la réponse du backend.");
    const row = makeTransactionFeeRow({ key: service.key, label: service.label, description: service.note, policy });
    transactionFeeRows.set(service.key, row);
    rows.push(row.fieldset);
  }
  transactionFeeSettings.replaceChildren(...rows);
  transactionFeeSettingsLoaded = true;
  saveTransactionFeesButton.disabled = transactionFeeSettingsSaving;
}

async function loadTransactionFeeSettings() {
  if (!currentUser) return;
  const user = currentUser;
  transactionFeeSettingsLoaded = false;
  saveTransactionFeesButton.disabled = true;
  transactionFeeLoading.hidden = false;
  setTransactionFeeMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminTransactionFeeSettings");
    if (currentUser !== user) return;
    renderTransactionFeeSettings(payload.fees);
  } catch (error) {
    if (currentUser === user) setTransactionFeeMessage(apiErrorMessage(error), true);
  } finally {
    if (currentUser === user) {
      transactionFeeLoading.hidden = true;
      saveTransactionFeesButton.disabled = !transactionFeeSettingsLoaded || transactionFeeSettingsSaving;
    }
  }
}

async function saveTransactionFeeSettings() {
  if (!currentUser || !transactionFeeSettingsLoaded || transactionFeeSettingsSaving) return;
  const user = currentUser;
  const defaultRow = transactionFeeRows.get("allServices");
  const defaultPercentage = readFeePercentage(defaultRow?.rateInput);
  if (defaultPercentage === null) {
    setTransactionFeeMessage("Le taux général doit être entre 0 et 100 %, avec au plus deux décimales.", true);
    defaultRow?.rateInput.focus();
    return;
  }
  const services = {};
  for (const service of TRANSACTION_FEE_SERVICES) {
    const row = transactionFeeRows.get(service.key);
    if (!row) continue;
    if (!row.overrideInput.checked) {
      services[service.key] = null;
      continue;
    }
    const percentage = readFeePercentage(row.rateInput);
    if (percentage === null) {
      setTransactionFeeMessage("Le taux de « " + service.label + " » doit être entre 0 et 100 %, avec au plus deux décimales.", true);
      row.rateInput.focus();
      return;
    }
    services[service.key] = { active: row.activeInput.checked, percentage };
  }

  transactionFeeSettingsSaving = true;
  saveTransactionFeesButton.disabled = true;
  saveTransactionFeesButton.textContent = "Enregistrement…";
  setTransactionFeeMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminTransactionFeeSettings", "POST", {
      default: { active: defaultRow.activeInput.checked, percentage: defaultPercentage },
      services,
    });
    if (currentUser === user) {
      renderTransactionFeeSettings(payload.fees);
      setTransactionFeeMessage("Les taux sont enregistrés. Les nouveaux paiements utiliseront la règle correspondante.");
    }
  } catch (error) {
    if (currentUser === user) setTransactionFeeMessage(apiErrorMessage(error), true);
  } finally {
    transactionFeeSettingsSaving = false;
    if (currentUser === user) {
      saveTransactionFeesButton.disabled = !transactionFeeSettingsLoaded;
      saveTransactionFeesButton.textContent = "Enregistrer les taux";
    }
  }
}

function updateLoadingState(loading) {
  walletLoading.hidden = !loading;
  alertsLoading.hidden = !loading;
  refreshButton.disabled = loading;
}

function makeRecordHeading(item) {
  const head = document.createElement("div");
  head.className = "record-card__head";
  const identity = document.createElement("div");
  identity.append(
    textElement("h3", "", resourceNames[item.resourceType] || "Ressource NEXA"),
    textElement("p", "record-card__meta", "Référence : " + (item.resourceId || "—") + " · Motif : " + (item.reason || "à vérifier")),
    textElement("p", "record-card__meta", (item.providerName || "Professionnel/partenaire NEXA") + " · " + formatDate(item.createdAt)),
  );
  head.append(identity);
  return head;
}

function makeFinancialSummary(item) {
  const serviceAmount = Number(item.amount) || 0;
  const feeAmount = Number(item.transactionFee) || 0;
  const amountLabel = item.resourceType === "nursing-order"
    ? "Prix total de la période infirmière à créditer : "
    : "Prix du service à créditer : ";
  const text = amountLabel + formatMoney(serviceAmount) +
    (feeAmount ? " · frais conservé par NEXARIS : " + formatMoney(feeAmount) : "");
  return textElement("p", "record-card__amount", text);
}

async function processWalletRefund(refund, checkbox, button) {
  setDashboardMessage("");
  if (!checkbox.checked) {
    setDashboardMessage("Confirmez qu’aucun remboursement externe n’a déjà été effectué.", true);
    return;
  }
  button.disabled = true;
  button.textContent = "Crédit Wallet en cours…";
  try {
    await requestNexaAdminFunction(currentUser, "nexaAdminWalletRefunds", "POST", {
      resourceType: refund.resourceType,
      resourceId: refund.resourceId,
      confirmNoExternalRefund: true,
    });
    const creditedAmountLabel = refund.resourceType === "nursing-order"
      ? "Le prix total de la période infirmière"
      : "Le prix du service";
    setDashboardMessage(creditedAmountLabel + " a été crédité dans le portefeuille NEXA. Les frais de transaction restent à NEXARIS.");
    await loadDashboard({ preserveMessage: true });
  } catch (error) {
    setDashboardMessage(apiErrorMessage(error), true);
    button.disabled = false;
    button.textContent = "Créditer le portefeuille NEXA";
  }
}

function renderWalletRefund(refund) {
  const card = document.createElement("article");
  card.className = "record-card";
  card.append(makeRecordHeading(refund), makeFinancialSummary(refund));
  const refundScope = refund.resourceType === "nursing-order"
    ? "le prix total de la période infirmière"
    : "le prix du service";
  const unacceptedTeleconsultation = refund.reason === "Téléconsultation payée non acceptée · examen NEXA requis";
  const warning = textElement("p", "record-card__warning", unacceptedTeleconsultation
    ? `Ce dossier attend votre examen. Si vous validez le remboursement, le bouton créditera ${refundScope} au Wallet NEXA; les frais restent à NEXARIS. Le crédit est idempotent et indisponible si le patient a demandé des espèces.`
    : `Le crédit Wallet porte sur ${refundScope} seulement. Il est idempotent et ne peut pas être effectué si le patient a demandé un remboursement en espèces.`);
  const form = document.createElement("div");
  form.className = "alert-form";
  const confirmLabel = document.createElement("label");
  confirmLabel.className = "confirm-row";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  const confirmText = document.createElement("span");
  confirmText.textContent = "Je confirme qu’aucun remboursement externe n’a déjà été effectué.";
  confirmLabel.append(checkbox, confirmText);
  const actions = document.createElement("div");
  actions.className = "form-actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button--danger";
  button.textContent = unacceptedTeleconsultation ? "Valider et créditer le portefeuille" : "Créditer le portefeuille NEXA";
  button.addEventListener("click", () => { void processWalletRefund(refund, checkbox, button); });
  actions.append(button);
  form.append(confirmLabel, actions);
  card.append(warning, form);
  return card;
}

async function saveAlertReview(alert, note, button) {
  setDashboardMessage("");
  if (!note.value.trim()) {
    note.focus();
    note.reportValidity();
    return;
  }
  button.disabled = true;
  button.textContent = "Enregistrement…";
  try {
    await requestNexaAdminFunction(currentUser, "nexaAdminPaymentSettlementAlerts", "POST", {
      alertId: alert.alertId,
      note: note.value.trim(),
      resolve: false,
    });
    setDashboardMessage("Le suivi de cet incident a été consigné dans le journal NEXA.");
    await loadDashboard({ preserveMessage: true });
  } catch (error) {
    setDashboardMessage(apiErrorMessage(error), true);
    button.disabled = false;
    button.textContent = "Enregistrer le suivi";
  }
}

async function resolveManualRefund(alert, mode, reference, note, confirm, button) {
  setDashboardMessage("");
  if (!mode.value || !note.value.trim() || !reference.value.trim() || !confirm.checked) {
    setDashboardMessage("Choisissez le mode, ajoutez une note financière et la référence du remboursement, puis confirmez que l’opération externe est déjà terminée.", true);
    return;
  }
  button.disabled = true;
  button.textContent = "Clôture en cours…";
  try {
    await requestNexaAdminFunction(currentUser, "nexaAdminPaymentSettlementAlerts", "POST", {
      alertId: alert.alertId,
      note: note.value.trim(),
      resolve: true,
      refundMethod: mode.value,
      refundReference: reference.value.trim(),
    });
    setDashboardMessage("Le remboursement déjà effectué a été enregistré et l’incident clôturé.");
    await loadDashboard({ preserveMessage: true });
  } catch (error) {
    setDashboardMessage(apiErrorMessage(error), true);
    button.disabled = false;
    button.textContent = "Enregistrer le remboursement déjà effectué";
  }
}

function renderSettlementAlert(alert) {
  const card = document.createElement("article");
  card.className = "record-card";
  card.append(makeRecordHeading(alert), makeFinancialSummary(alert));
  const note = document.createElement("textarea");
  note.maxLength = 500;
  note.required = true;
  note.setAttribute("aria-label", "Note de suivi pour l’incident " + alert.alertId);
  note.placeholder = "Note de suivi financier seulement (aucune donnée de santé)";
  note.setAttribute("aria-label", "Note de suivi financier seulement, sans donnée de santé, pour l’incident " + alert.alertId);
  const modeLabel = document.createElement("label");
  modeLabel.append(textElement("span", "", "Type de remboursement déjà effectué"));
  const mode = document.createElement("select");
  mode.setAttribute("aria-label", "Type de remboursement manuel");
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choisir après avoir effectué le remboursement";
  mode.append(placeholder);
  const moncash = document.createElement("option");
  moncash.value = "MONCASH_EXTERNAL";
  moncash.textContent = "MonCash déjà remboursé manuellement";
  moncash.disabled = alert.requestedRefundMethod === "CASH_MANUAL";
  mode.append(moncash);
  const cash = document.createElement("option");
  cash.value = "CASH_MANUAL";
  cash.textContent = "Espèces déjà remises manuellement";
  cash.disabled = alert.requestedRefundMethod !== "CASH_MANUAL";
  mode.append(cash);
  modeLabel.append(mode);

  const referenceLabel = document.createElement("label");
  referenceLabel.append(textElement("span", "", "Référence ou numéro de reçu"));
  const reference = document.createElement("input");
  reference.maxLength = 120;
  reference.autocomplete = "off";
  referenceLabel.append(reference);

  const confirmLabel = document.createElement("label");
  confirmLabel.className = "confirm-row";
  const confirm = document.createElement("input");
  confirm.type = "checkbox";
  const confirmText = document.createElement("span");
  confirmLabel.append(confirm, confirmText);
  confirmLabel.hidden = true;

  mode.addEventListener("change", () => {
    const isCash = mode.value === "CASH_MANUAL";
    const selected = Boolean(mode.value);
    confirmLabel.hidden = !selected;
    reference.required = selected;
    confirmText.textContent = isCash
      ? "Je confirme que " + formatMoney(alert.amount, alert.currency || "HTG") + " ont déjà été remis au patient en espèces."
      : "Je confirme que le remboursement MonCash a déjà été effectué et qu’il ne s’agit pas d’une nouvelle tentative.";
    referenceLabel.querySelector("span").textContent = isCash ? "Numéro du reçu de remise en espèces" : "Référence MonCash du remboursement";
    confirm.checked = false;
  });

  const actions = document.createElement("div");
  actions.className = "form-actions";
  const reviewButton = document.createElement("button");
  reviewButton.type = "button";
  reviewButton.className = "button button--secondary";
  reviewButton.textContent = "Enregistrer le suivi";
  reviewButton.addEventListener("click", () => { void saveAlertReview(alert, note, reviewButton); });
  const resolveButton = document.createElement("button");
  resolveButton.type = "button";
  resolveButton.className = "button button--danger";
  resolveButton.textContent = "Enregistrer le remboursement déjà effectué";
  resolveButton.addEventListener("click", () => { void resolveManualRefund(alert, mode, reference, note, confirm, resolveButton); });
  actions.append(reviewButton, resolveButton);

  const form = document.createElement("div");
  form.className = "alert-form";
  if (alert.requestedRefundMethod === "CASH_MANUAL") {
    form.append(textElement("p", "record-card__warning", "Le patient a demandé des espèces. Le prix du service doit être remis manuellement avant de consigner le reçu; les frais de transaction ne sont pas remboursés."));
  } else {
    form.append(textElement("p", "record-card__warning", "Le remboursement Wallet par défaut se traite dans la file ci-dessus. N’utilisez une clôture manuelle que si le remboursement externe est déjà terminé."));
  }
  form.append(
    modeLabel,
    referenceLabel,
    textElement("p", "record-card__meta", "Note financière seulement; n’ajoutez aucune donnée de santé."),
    note,
    confirmLabel,
    actions,
  );
  card.append(form);
  return card;
}

function renderWalletRefunds(refunds) {
  const uniqueRefunds = new Map();
  for (const refund of walletRefunds) {
    uniqueRefunds.set(refund.resourceType + ":" + refund.resourceId, refund);
  }
  for (const refund of refunds) {
    uniqueRefunds.set(refund.resourceType + ":" + refund.resourceId, refund);
  }
  walletRefunds = [...uniqueRefunds.values()];
  walletCount.textContent = String(walletRefunds.length);
  walletCount.setAttribute("aria-label", walletRefundsHasMore
    ? walletRefunds.length + " remboursements admissibles affichés; la suite de la file reste à examiner"
    : walletRefunds.length + " remboursements admissibles dans la file");
  walletList.replaceChildren(...walletRefunds.map(renderWalletRefund));
  walletEmpty.textContent = walletRefundsHasMore
    ? "Aucun remboursement admissible dans les dossiers chargés. Chargez la suite pour poursuivre l’examen."
    : "Aucun remboursement Wallet à traiter.";
  walletEmpty.hidden = walletRefunds.length > 0;
  walletLoadMoreButton.hidden = !walletRefundsHasMore;
  walletLoadMoreButton.disabled = walletRefundsLoadingMore;
}

async function loadMoreWalletRefunds() {
  const user = currentUser;
  const cursor = walletRefundsCursor;
  const sequence = loadSequence;
  if (!user || !cursor || !walletRefundsHasMore || walletRefundsLoadingMore) return;

  walletRefundsLoadingMore = true;
  walletLoadMoreButton.disabled = true;
  walletMoreStatus.hidden = false;
  walletMoreStatus.textContent = "Chargement des dossiers suivants…";
  walletMoreStatus.classList.remove("message--error");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminWalletRefunds", "GET", undefined, { cursor });
    if (currentUser !== user || loadSequence !== sequence || walletRefundsCursor !== cursor) return;
    const nextRefunds = Array.isArray(payload.refunds) ? payload.refunds : [];
    walletRefundsCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    walletRefundsHasMore = payload.hasMore === true && walletRefundsCursor !== null;
    renderWalletRefunds(nextRefunds);
    walletMoreStatus.textContent = nextRefunds.length > 0
      ? walletRefundsHasMore ? nextRefunds.length + " dossiers supplémentaires chargés." : "Tous les dossiers ont été chargés."
      : walletRefundsHasMore ? "Aucun dossier admissible dans cette page. Chargez la suite pour continuer la revue." : "Tous les dossiers ont été examinés.";
  } catch (error) {
    if (currentUser === user && loadSequence === sequence) {
      walletMoreStatus.textContent = apiErrorMessage(error);
      walletMoreStatus.classList.add("message--error");
    }
  } finally {
    if (currentUser === user && loadSequence === sequence) {
      walletRefundsLoadingMore = false;
      walletLoadMoreButton.disabled = !walletRefundsHasMore;
    }
  }
}

function renderAlerts(alerts) {
  const uniqueAlerts = new Map();
  for (const alert of paymentAlerts) uniqueAlerts.set(alert.alertId, alert);
  for (const alert of alerts) uniqueAlerts.set(alert.alertId, alert);
  paymentAlerts = [...uniqueAlerts.values()];
  alertsCount.textContent = String(paymentAlerts.length);
  alertsCount.setAttribute("aria-label", paymentAlertsHasMore
    ? paymentAlerts.length + " incidents affichés; la suite de la file reste à examiner"
    : paymentAlerts.length + " incidents ouverts dans la file");
  alertsList.replaceChildren(...paymentAlerts.map(renderSettlementAlert));
  alertsEmpty.textContent = paymentAlertsHasMore
    ? "Aucun incident chargé. Chargez la suite de la file pour poursuivre l’examen."
    : "Aucun incident de paiement à suivre.";
  alertsEmpty.hidden = paymentAlerts.length > 0;
  alertsLoadMoreButton.hidden = !paymentAlertsHasMore;
  alertsLoadMoreButton.disabled = paymentAlertsLoadingMore;
}

async function loadMorePaymentAlerts() {
  const user = currentUser;
  const cursor = paymentAlertsCursor;
  const sequence = loadSequence;
  if (!user || !cursor || !paymentAlertsHasMore || paymentAlertsLoadingMore) return;

  paymentAlertsLoadingMore = true;
  alertsLoadMoreButton.disabled = true;
  alertsMoreStatus.hidden = false;
  alertsMoreStatus.textContent = "Chargement des incidents suivants…";
  alertsMoreStatus.classList.remove("message--error");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPaymentSettlementAlerts", "GET", undefined, { cursor });
    if (currentUser !== user || loadSequence !== sequence || paymentAlertsCursor !== cursor) return;
    const nextAlerts = Array.isArray(payload.alerts) ? payload.alerts : [];
    paymentAlertsCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    paymentAlertsHasMore = payload.hasMore === true && paymentAlertsCursor !== null;
    renderAlerts(nextAlerts);
    alertsMoreStatus.textContent = paymentAlertsHasMore
      ? nextAlerts.length + " incidents supplémentaires chargés."
      : "Tous les incidents ouverts ont été chargés.";
  } catch (error) {
    if (currentUser === user && loadSequence === sequence) {
      alertsMoreStatus.textContent = apiErrorMessage(error);
      alertsMoreStatus.classList.add("message--error");
    }
  } finally {
    if (currentUser === user && loadSequence === sequence) {
      paymentAlertsLoadingMore = false;
      alertsLoadMoreButton.disabled = !paymentAlertsHasMore;
    }
  }
}

async function submitHomeVisitDecision(mission, action, reason, confirmNoExternalRefund, button) {
  if (!currentUser) return;
  if (action === "REFUND_WALLET" && !confirmNoExternalRefund) {
    setError(homeVisitReviewMessage, "Confirmez qu’aucun remboursement externe n’a déjà été réalisé.");
    return;
  }
  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = "Enregistrement de la décision…";
  try {
    const payload = await requestNexaAdminFunction(currentUser, "nexaAdminHomeVisitMissions", "POST", {
      appointmentId: mission.appointmentId,
      action,
      reason,
      ...(action === "REFUND_WALLET" ? { confirmNoExternalRefund: true } : {}),
    });
    const user = currentUser;
    await loadHomeVisitMissions(user);
    if (currentUser === user) {
      const amount = payload.amount ? ` (${formatMoney(payload.amount)})` : "";
      homeVisitReviewMessage.textContent = action === "REFUND_WALLET"
        ? `Le prix du service a été crédité au Wallet NEXA${amount}. Les frais de transaction ne sont pas remboursés.`
        : "La clôture par code a été autorisée après revue NEXA.";
      homeVisitReviewMessage.hidden = false;
    }
  } catch (error) {
    if (currentUser) setError(homeVisitReviewMessage, apiErrorMessage(error));
    button.disabled = false;
    button.textContent = originalText;
  }
}

function makeHomeVisitDecisionForm(mission, action, reasons) {
  const form = document.createElement("form");
  form.className = "alert-form home-visit-decision-form";
  const reasonLabel = document.createElement("label");
  reasonLabel.append(textElement("span", "", action === "REFUND_WALLET" ? "Motif du remboursement Wallet" : "Motif de l’autorisation de clôture"));
  const reasonSelect = document.createElement("select");
  reasonSelect.required = true;
  reasonSelect.setAttribute("aria-label", "Motif de la décision NEXA");
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choisir le motif de la décision";
  reasonSelect.append(placeholder);
  for (const [value, label] of reasons) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    reasonSelect.append(option);
  }
  reasonLabel.append(reasonSelect);
  form.append(reasonLabel);

  let refundConfirmation = null;
  if (action === "REFUND_WALLET") {
    const confirmLabel = document.createElement("label");
    confirmLabel.className = "confirm-row";
    refundConfirmation = document.createElement("input");
    refundConfirmation.type = "checkbox";
    const confirmText = document.createElement("span");
    confirmText.textContent = "Je confirme qu’aucun remboursement externe n’a déjà été réalisé. Seul le prix du service sera crédité au Wallet; les frais de transaction restent à NEXARIS.";
    confirmLabel.append(refundConfirmation, confirmText);
    form.append(confirmLabel);
  }

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = action === "REFUND_WALLET" ? "button button--danger" : "button button--primary";
  submit.textContent = action === "REFUND_WALLET" ? "Rembourser au Wallet" : "Autoriser la clôture par code";
  form.append(submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    void submitHomeVisitDecision(
      mission,
      action,
      reasonSelect.value,
      refundConfirmation?.checked === true,
      submit,
    );
  });
  return form;
}

function renderHomeVisitMissions(missions, { append = false } = {}) {
  const cards = missions.map((mission) => {
    const card = document.createElement("article");
    card.className = "record-card home-visit-review-card";
    const service = String(mission.serviceId || "visite médicale").replaceAll("_", " ").toLocaleLowerCase("fr-HT");
    const ratings = mission.ratings && typeof mission.ratings === "object" ? mission.ratings : {};
    card.append(
      textElement("h3", "", mission.patientName || "Patient NEXA"),
      textElement("p", "record-card__meta", `${mission.providerName || "Médecin NEXA"} · ${service}`),
      textElement("p", "record-card__meta", `Visite prévue : ${formatDate(mission.startsAt)} · Formulaire reçu : ${formatDate(mission.submittedAt)}`),
      textElement("p", "record-card__warning", `Présence : ${mission.providerPresent ? "confirmée" : "non confirmée"} · Identité : ${mission.identityMatched ? "correspondante" : "à contrôler"} · Service : ${mission.serviceCompletion || "à vérifier"}`),
      textElement("p", "record-card__meta", `Début enregistré par NEXA : ${formatDate(mission.providerStartedAt)}`),
      textElement("p", "record-card__meta", `Début déclaré : ${formatDate(mission.visitStartedAt)} · Fin déclarée : ${formatDate(mission.visitEndedAt)}`),
      textElement("p", "record-card__meta", `Évaluations patient · ponctualité ${ratings.punctuality ?? "—"}/5 · professionnalisme ${ratings.professionalism ?? "—"}/5 · écoute ${ratings.listening ?? "—"}/5 · explications ${ratings.explanations ?? "—"}/5 · satisfaction ${ratings.satisfaction ?? "—"}/5`),
      textElement("p", "record-card__meta", `Paiement : ${mission.paymentStatus || "à vérifier"} · Référence interne : ${mission.appointmentId || "—"}`),
      makeHomeVisitDecisionForm(mission, "ALLOW_CODE_CLOSURE", [
        ["IDENTITY_CONFIRMED", "Identité confirmée après examen"],
        ["SERVICE_ACCEPTED", "Service accepté après examen"],
        ["PARTIAL_SERVICE_ACCEPTED", "Service partiel accepté après examen"],
        ["OTHER_REVIEWED", "Autre décision validée après examen"],
      ]),
      makeHomeVisitDecisionForm(mission, "REFUND_WALLET", [
        ["IDENTITY_DISCREPANCY", "Écart d’identité confirmé"],
        ["SERVICE_INCOMPLETE", "Service incomplet"],
        ["SERVICE_NOT_PERFORMED", "Service non réalisé"],
        ["OTHER_REVIEWED", "Autre décision validée après examen"],
      ]),
    );
    return card;
  });
  if (append) homeVisitReviewList.append(...cards);
  else homeVisitReviewList.replaceChildren(...cards);
  homeVisitReviewCount.textContent = String(homeVisitReviewList.children.length);
  homeVisitReviewEmpty.hidden = homeVisitReviewList.children.length > 0;
}

async function loadHomeVisitMissions(user, { append = false } = {}) {
  if (!user || (append && (!homeVisitReviewHasMore || !homeVisitReviewCursor || homeVisitReviewLoadingMore))) return;
  const sequence = ++homeVisitReviewRequestSequence;
  const cursor = append ? homeVisitReviewCursor : null;
  if (!append) {
    homeVisitReviewCursor = null;
    homeVisitReviewHasMore = false;
    homeVisitReviewLoadingMore = false;
    homeVisitReviewList.replaceChildren();
    homeVisitReviewCount.textContent = "0";
    homeVisitReviewLoadMoreButton.hidden = true;
    homeVisitReviewPaginationStatus.hidden = true;
    homeVisitReviewPaginationStatus.textContent = "";
  } else {
    homeVisitReviewLoadingMore = true;
    homeVisitReviewPaginationStatus.hidden = false;
    homeVisitReviewPaginationStatus.textContent = "Chargement des visites suivantes…";
  }
  homeVisitReviewLoading.hidden = append;
  homeVisitReviewLoadMoreButton.disabled = true;
  homeVisitReviewEmpty.hidden = true;
  setError(homeVisitReviewMessage, "");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminHomeVisitMissions", "GET", undefined, cursor ? { cursor } : undefined);
    if (currentUser !== user || sequence !== homeVisitReviewRequestSequence) return;
    renderHomeVisitMissions(Array.isArray(payload.missions) ? payload.missions : [], { append });
    homeVisitReviewCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : null;
    homeVisitReviewHasMore = payload.hasMore === true && homeVisitReviewCursor !== null;
    homeVisitReviewLoadMoreButton.hidden = !homeVisitReviewHasMore;
    homeVisitReviewLoadMoreButton.disabled = !homeVisitReviewHasMore;
    const loadedCount = homeVisitReviewList.children.length;
    homeVisitReviewPaginationStatus.textContent = homeVisitReviewHasMore
      ? `${loadedCount} visites chargées. D’autres dossiers restent à examiner.`
      : `${loadedCount} visite${loadedCount === 1 ? "" : "s"} en attente chargée${loadedCount === 1 ? "" : "s"}.`;
    homeVisitReviewPaginationStatus.hidden = loadedCount === 0 && !homeVisitReviewHasMore;
  } catch (error) {
    if (currentUser === user && sequence === homeVisitReviewRequestSequence) {
      homeVisitReviewPaginationStatus.hidden = true;
      setError(homeVisitReviewMessage, apiErrorMessage(error));
    }
  } finally {
    if (currentUser === user && sequence === homeVisitReviewRequestSequence) {
      homeVisitReviewLoading.hidden = true;
      homeVisitReviewLoadingMore = false;
      homeVisitReviewLoadMoreButton.disabled = !homeVisitReviewHasMore;
    }
  }
}

homeVisitReviewLoadMoreButton.addEventListener("click", () => { void loadHomeVisitMissions(currentUser, { append: true }); });

const PHARMACY_ADMIN_PANEL_LABELS = new Set([
  "pharmacy-products-title",
  "pharmacy-delivery-zones-title",
  "pharmacy-references-title",
  "pharmacy-promotions-title",
  "pharmacy-orders-title",
  "pharmacy-inventory-title",
  "pharmacy-movements-title",
  "pharmacy-quarantined-returns-title",
]);

function applyDashboardScope(scope) {
  const pharmacyOnly = scope === "PHARMACY";
  for (const panel of dashboardPanel.querySelectorAll(".section-panel")) {
    const label = panel.getAttribute("aria-labelledby") || "";
    if (label === "pharmacy-staff-roles-title") {
      panel.hidden = pharmacyOnly;
      continue;
    }
    if (!pharmacyOnly) {
      if (panel.dataset.nexaScopeHidden === "true") {
        panel.hidden = false;
        delete panel.dataset.nexaScopeHidden;
      }
      continue;
    }
    if (PHARMACY_ADMIN_PANEL_LABELS.has(label)) {
      if (panel.dataset.nexaScopeHidden === "true") {
        panel.hidden = false;
        delete panel.dataset.nexaScopeHidden;
      }
    } else if (!panel.hidden) {
      panel.dataset.nexaScopeHidden = "true";
      panel.hidden = true;
    }
  }
  dashboardHeading.textContent = pharmacyOnly ? "Console pharmacie NEXARIS" : "Console administrative";
}

async function loadDashboard({ preserveMessage = false } = {}) {
  if (!currentUser) return;
  const wasDashboardVisible = !dashboardPanel.hidden;
  const sequence = ++loadSequence;
  walletRefunds = [];
  walletRefundsCursor = null;
  walletRefundsHasMore = false;
  walletRefundsLoadingMore = false;
  walletLoadMoreButton.hidden = true;
  walletLoadMoreButton.disabled = true;
  walletMoreStatus.hidden = true;
  walletMoreStatus.textContent = "";
  paymentAlerts = [];
  paymentAlertsCursor = null;
  paymentAlertsHasMore = false;
  paymentAlertsLoadingMore = false;
  alertsLoadMoreButton.hidden = true;
  alertsLoadMoreButton.disabled = true;
  alertsMoreStatus.hidden = true;
  alertsMoreStatus.textContent = "";
  if (!preserveMessage) setDashboardMessage("");
  updateLoadingState(true);
  try {
    const access = await requestNexaAdminFunction(currentUser, "nexaAdminDashboardAccess");
    if (sequence !== loadSequence || !currentUser) return;
    if (access.scope !== "ROOT" && access.scope !== "PHARMACY") throw new NexaAdminError("invalid-admin-scope", "La portée du compte administrateur n’est pas valide.", 502);
    applyDashboardScope(access.scope);
    loginPanel.hidden = true;
    dashboardPanel.hidden = false;
    accountActions.hidden = false;
    accountLabel.textContent = currentUser.email || (access.scope === "PHARMACY" ? "Administrateur pharmacie" : "Administrateur autorisé");
    if (!wasDashboardVisible) dashboardHeading.focus({ preventScroll: true });
    if (access.scope === "PHARMACY") {
      clearClinicalRecordsAdmin();
      clearPrescriptionValidityAdmin();
      setDashboardMessage("Accès limité aux opérations pharmacie NEXARIS.");
      void loadPharmacyAdmin(currentUser);
      void loadPharmacyOrdersAdmin(currentUser, { allowPartialRefunds: false });
      void loadPharmacyReferencesAdmin(currentUser);
      void loadPharmacyPromotionsAdmin(currentUser);
      void loadPharmacyDeliveryZonesAdmin(currentUser);
      return;
    }
    const [refundPayload, alertPayload] = await Promise.all([
      requestNexaAdminFunction(currentUser, "nexaAdminWalletRefunds"),
      requestNexaAdminFunction(currentUser, "nexaAdminPaymentSettlementAlerts"),
    ]);
    if (sequence !== loadSequence || !currentUser) return;
    const refunds = Array.isArray(refundPayload.refunds) ? refundPayload.refunds : [];
    walletRefundsCursor = typeof refundPayload.nextCursor === "string" ? refundPayload.nextCursor : null;
    walletRefundsHasMore = refundPayload.hasMore === true && walletRefundsCursor !== null;
    const alerts = Array.isArray(alertPayload.alerts) ? alertPayload.alerts : [];
    paymentAlertsCursor = typeof alertPayload.nextCursor === "string" ? alertPayload.nextCursor : null;
    paymentAlertsHasMore = alertPayload.hasMore === true && paymentAlertsCursor !== null;
    renderWalletRefunds(refunds);
    renderAlerts(alerts);
    void loadTransactionFeeSettings();
    void loadProfessionalCommissionAdmin(currentUser);
    void loadPrescriptionValidityAdmin(currentUser);
    void loadAppointmentsAdmin(currentUser, { reset: true });
    void loadAgendaAdmin(currentUser);
    void loadPaymentsAdmin(currentUser, { reset: true });
    void loadNotificationSummaryAdmin(currentUser);
    void loadAuditAdmin(currentUser, { reset: true });
    void loadClinicalRecordsAdmin(currentUser);
    void loadOverviewAdmin(currentUser);
    void loadAccountsAdmin(currentUser, { reset: true });
    void loadNursingAdmin(currentUser);
    loadDoctorAdmin(currentUser);
    loadPartnerAdmin(currentUser);
    void loadDiagnosticAdmin(currentUser);
    void loadDiagnosticOrdersAdmin(currentUser);
    void loadDiagnosticFinanceAdmin(currentUser);
    void loadDiagnosticOffersAdmin(currentUser);
    void loadDiagnosticCatalogAdmin(currentUser);
    void loadDiagnosticIncidentsAdmin(currentUser);
    void loadDiagnosticSettingsAdmin(currentUser);
    void loadDiagnosticContractsAdmin(currentUser);
    void loadPharmacyAdmin(currentUser);
    void loadPharmacyOrdersAdmin(currentUser, { allowPartialRefunds: true });
    void loadPharmacyReportAdmin(currentUser);
    void loadPharmacyIncidentsAdmin(currentUser);
    void loadPharmacyReferencesAdmin(currentUser);
    void loadPharmacyPromotionsAdmin(currentUser);
    void loadPharmacyDeliveryZonesAdmin(currentUser);
    void loadPharmacyStaffAdmin(currentUser);
    loadLabSupportAdmin(currentUser);
  } catch (error) {
    if (error instanceof NexaAdminError && error.code === "administrator-required") {
      try { await firebaseAuthActions.signOut(auth); } catch { /* The dashboard stays hidden below if sign-out is unavailable. */ }
    }
    if (sequence !== loadSequence) return;
    dashboardPanel.hidden = true;
    accountActions.hidden = false;
    accountLabel.textContent = currentUser.email || "Session active";
    loginPanel.hidden = false;
    setError(loginError, apiErrorMessage(error));
  } finally {
    if (sequence === loadSequence) updateLoadingState(false);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setError(loginError, "");
  passwordResetNotice.hidden = true;
  passwordResetNotice.textContent = "";
  loginButton.disabled = true;
  loginButton.textContent = "Connexion…";
  try {
    const data = new FormData(loginForm);
    await firebaseAuthActions.signInWithEmailAndPassword(auth, String(data.get("email") || "").trim(), String(data.get("password") || ""));
  } catch (error) {
    setError(loginError, error instanceof NexaAdminError ? error.message : "Connexion impossible. Vérifiez votre adresse et votre mot de passe.");
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Se connecter";
  }
});

passwordResetButton.addEventListener("click", async () => {
  setError(loginError, "");
  passwordResetNotice.hidden = true;
  passwordResetNotice.textContent = "";
  if (!emailInput.reportValidity()) {
    emailInput.focus();
    return;
  }
  passwordResetButton.disabled = true;
  try {
    await firebaseAuthActions.sendPasswordResetEmail(auth, emailInput.value.trim());
  } catch {
    // Keep the response identical for registered and unregistered addresses.
  } finally {
    passwordResetButton.disabled = false;
    passwordResetNotice.textContent = "Si cette adresse est associée à un compte administrateur NEXA, un e-mail de réinitialisation a été envoyé. Vérifiez aussi vos courriers indésirables.";
    passwordResetNotice.hidden = false;
  }
});

refreshButton.addEventListener("click", () => { void loadDashboard(); });
walletLoadMoreButton.addEventListener("click", () => { void loadMoreWalletRefunds(); });
alertsLoadMoreButton.addEventListener("click", () => { void loadMorePaymentAlerts(); });
saveTransactionFeesButton.addEventListener("click", () => { void saveTransactionFeeSettings(); });
signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  try {
    await firebaseAuthActions.signOut(auth);
  } catch {
    setDashboardMessage("La déconnexion n’a pas abouti. Réessayez.", true);
    signOutButton.disabled = false;
  }
});

firebaseAuthActions.onAuthStateChanged(auth, (user) => {
  const wasAuthenticated = Boolean(currentUser);
  currentUser = user;
  loginError.hidden = true;
  passwordResetNotice.hidden = true;
  passwordResetNotice.textContent = "";
  if (user) void loadDashboard();
  else {
    loadSequence += 1;
    loginPanel.hidden = false;
    dashboardPanel.hidden = true;
    accountActions.hidden = true;
    if (wasAuthenticated) loginHeading.focus({ preventScroll: true });
    accountLabel.textContent = "";
    walletList.replaceChildren();
    walletRefunds = [];
    walletRefundsCursor = null;
    walletRefundsHasMore = false;
    walletRefundsLoadingMore = false;
    walletLoadMoreButton.hidden = true;
    walletLoadMoreButton.disabled = true;
    walletMoreStatus.hidden = true;
    walletMoreStatus.textContent = "";
    alertsList.replaceChildren();
    paymentAlerts = [];
    paymentAlertsCursor = null;
    paymentAlertsHasMore = false;
    paymentAlertsLoadingMore = false;
    alertsLoadMoreButton.hidden = true;
    alertsLoadMoreButton.disabled = true;
    alertsMoreStatus.hidden = true;
    alertsMoreStatus.textContent = "";
    walletCount.textContent = "0";
    alertsCount.textContent = "0";
    homeVisitReviewCount.textContent = "0";
    homeVisitReviewList.replaceChildren();
    homeVisitReviewRequestSequence += 1;
    homeVisitReviewCursor = null;
    homeVisitReviewHasMore = false;
    homeVisitReviewLoadingMore = false;
    homeVisitReviewLoadMoreButton.hidden = true;
    homeVisitReviewLoadMoreButton.disabled = true;
    homeVisitReviewPaginationStatus.hidden = true;
    homeVisitReviewPaginationStatus.textContent = "";
    homeVisitReviewEmpty.hidden = false;
    homeVisitReviewLoading.hidden = true;
    setError(homeVisitReviewMessage, "");
    clearAppointmentsAdmin();
    clearAgendaAdmin();
    clearPaymentsAdmin();
    clearNotificationSummaryAdmin();
    clearAuditAdmin();
    clearClinicalRecordsAdmin();
    clearOverviewAdmin();
    clearAccountsAdmin();
    clearLabSupportAdmin();
    transactionFeeSettingsLoaded = false;
    transactionFeeSettings.replaceChildren();
    transactionFeeRows = new Map();
    transactionFeeLoading.hidden = true;
    transactionFeeSettingsSaving = false;
    saveTransactionFeesButton.disabled = true;
    setTransactionFeeMessage("");
    clearProfessionalCommissionAdmin();
    clearPrescriptionValidityAdmin();
    clearNursingAdmin();
    clearDoctorAdmin();
    clearPartnerAdmin();
    clearDiagnosticAdmin();
    clearDiagnosticOrdersAdmin();
    clearDiagnosticFinanceAdmin();
    clearDiagnosticOffersAdmin();
    clearDiagnosticCatalogAdmin();
    clearDiagnosticIncidentsAdmin();
    clearDiagnosticSettingsAdmin();
    clearDiagnosticContractsAdmin();
    clearPharmacyAdmin();
    clearPharmacyOrdersAdmin();
    clearPharmacyReportAdmin();
    clearPharmacyIncidentsAdmin();
    clearPharmacyReferencesAdmin();
    clearPharmacyPromotionsAdmin();
    clearPharmacyDeliveryZonesAdmin();
    clearPharmacyStaffAdmin();
    updateLoadingState(false);
  }
});

const currentYear = document.querySelector("#current-year");
if (currentYear) currentYear.textContent = String(new Date().getFullYear());
