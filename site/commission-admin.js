import { auth, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";

const COMMISSION_SERVICES = [
  { key: "teleconsultation", label: "Téléconsultation" },
  { key: "doctor_appointment", label: "Rendez-vous médical proposé" },
  { key: "home_visit", label: "Visite médicale à domicile" },
  { key: "nursing_care", label: "Soins infirmiers" },
  { key: "pharmacy", label: "Nexa - Pharma" },
  { key: "laboratory", label: "Nexa - Lab" },
  { key: "imaging", label: "Nexa - Imaging" },
];

const settingsContainer = document.querySelector("#professional-commission-settings");
const loading = document.querySelector("#professional-commission-loading");
const message = document.querySelector("#professional-commission-message");
const saveButton = document.querySelector("#save-professional-commissions");

let commissionInputs = new Map();
let settingsLoaded = false;
let saveBusy = false;

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function displayError(error) {
  return error instanceof NexaAdminError
    ? error.message
    : "Les taux de commission NEXA ne sont pas accessibles.";
}

function normalizePercentage(value) {
  if (value === "") return null;
  const percentage = Number(value);
  const hundredths = Math.round(percentage * 100);
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100 || Math.abs(percentage * 100 - hundredths) > 1e-7) return undefined;
  return percentage;
}

function makeCommissionCard(service, policy) {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "transaction-fee-card";
  const legend = document.createElement("legend");
  legend.textContent = service.label;
  fieldset.append(legend);

  const fields = document.createElement("div");
  fields.className = "transaction-fee-fields";
  const label = document.createElement("label");
  const caption = document.createElement("span");
  caption.textContent = "Taux de commission (%)";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = "100";
  input.step = "0.01";
  input.inputMode = "decimal";
  input.value = policy?.configured === true && Number.isFinite(Number(policy.percentage)) ? String(policy.percentage) : "";
  input.setAttribute("aria-label", "Taux de commission pour " + service.label + " en pourcentage");
  label.append(caption, input);
  fields.append(label);
  fieldset.append(fields);

  const state = document.createElement("p");
  state.className = "transaction-fee-state";
  state.textContent = input.value
    ? "Taux enregistré : " + input.value + " % · préparatoire, non appliqué"
    : "Aucun taux défini · aucune commission calculée";
  fieldset.append(state);
  return { fieldset, input };
}

function renderSettings(services) {
  if (!services || typeof services !== "object") throw new Error("Les paramètres de commission retournés sont incomplets.");
  const cards = [];
  commissionInputs = new Map();
  for (const service of COMMISSION_SERVICES) {
    const policy = services[service.key];
    if (!policy || typeof policy.configured !== "boolean") throw new Error("Le taux de « " + service.label + " » manque dans la réponse du backend.");
    const card = makeCommissionCard(service, policy);
    commissionInputs.set(service.key, card.input);
    cards.push(card.fieldset);
  }
  settingsContainer.replaceChildren(...cards);
  settingsLoaded = true;
  saveButton.disabled = saveBusy;
}

export async function loadProfessionalCommissionAdmin(user) {
  if (!user) return;
  settingsLoaded = false;
  saveButton.disabled = true;
  loading.hidden = false;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminProfessionalCommissionSettings");
    if (auth.currentUser !== user) return;
    renderSettings(payload.services);
  } catch (error) {
    if (auth.currentUser === user) setMessage(displayError(error), true);
  } finally {
    if (auth.currentUser === user) {
      loading.hidden = true;
      saveButton.disabled = !settingsLoaded || saveBusy;
    }
  }
}

async function saveSettings() {
  const user = auth.currentUser;
  if (!user || !settingsLoaded || saveBusy) return;
  const services = {};
  for (const service of COMMISSION_SERVICES) {
    const input = commissionInputs.get(service.key);
    const percentage = normalizePercentage(input?.value.trim() || "");
    if (percentage === undefined) {
      setMessage("Le taux de « " + service.label + " » doit être compris entre 0 et 100 %, avec au plus deux décimales.", true);
      input?.focus();
      return;
    }
    services[service.key] = percentage;
  }

  saveBusy = true;
  saveButton.disabled = true;
  saveButton.textContent = "Enregistrement…";
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminProfessionalCommissionSettings", "POST", { services });
    if (auth.currentUser === user) {
      renderSettings(payload.services);
      setMessage("Les taux préparatoires sont enregistrés. Ils ne sont appliqués à aucun paiement ni versement.");
    }
  } catch (error) {
    if (auth.currentUser === user) setMessage(displayError(error), true);
  } finally {
    saveBusy = false;
    if (auth.currentUser === user) {
      saveButton.disabled = !settingsLoaded;
      saveButton.textContent = "Enregistrer les taux";
    }
  }
}

saveButton.addEventListener("click", () => { void saveSettings(); });

export function clearProfessionalCommissionAdmin() {
  settingsLoaded = false;
  saveBusy = false;
  commissionInputs = new Map();
  settingsContainer.replaceChildren();
  loading.hidden = true;
  saveButton.disabled = true;
  saveButton.textContent = "Enregistrer les taux";
  setMessage("");
}
