import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#diagnostic-service-settings-form");
const laboratoryInput = document.querySelector("#diagnostic-laboratory-enabled");
const imagingInput = document.querySelector("#diagnostic-imaging-enabled");
const saveButton = document.querySelector("#diagnostic-service-settings-save");
const loading = document.querySelector("#diagnostic-service-settings-loading");
const message = document.querySelector("#diagnostic-service-settings-message");
let activeUser = null;
let baseline = null;
let saving = false;
let generation = 0;

function setMessage(value = "", isError = false) {
  message.textContent = value;
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function values() {
  return { laboratoryEnabled: laboratoryInput.checked, imagingEnabled: imagingInput.checked };
}

function updateSaveButton() {
  const current = values();
  const changed = baseline && (current.laboratoryEnabled !== baseline.laboratoryEnabled || current.imagingEnabled !== baseline.imagingEnabled);
  saveButton.disabled = saving || !baseline || !changed;
}

export async function loadDiagnosticSettingsAdmin(user) {
  const currentUser = user || null;
  generation += 1;
  const requestGeneration = generation;
  activeUser = currentUser;
  baseline = null;
  if (!currentUser) return;
  laboratoryInput.disabled = true;
  imagingInput.disabled = true;
  saveButton.disabled = true;
  loading.hidden = false;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(currentUser, "nexaAdminDiagnosticSettings");
    if (activeUser !== currentUser || generation !== requestGeneration) return;
    const settings = payload.settings || {};
    baseline = { laboratoryEnabled: settings.laboratoryEnabled !== false, imagingEnabled: settings.imagingEnabled !== false };
    laboratoryInput.checked = baseline.laboratoryEnabled;
    imagingInput.checked = baseline.imagingEnabled;
    laboratoryInput.disabled = false;
    imagingInput.disabled = false;
    updateSaveButton();
  } catch (error) {
    if (activeUser === currentUser && generation === requestGeneration) setMessage(error instanceof NexaAdminError ? error.message : "Les réglages des services ne sont pas accessibles.", true);
  } finally {
    if (generation === requestGeneration) loading.hidden = true;
  }
}

export function clearDiagnosticSettingsAdmin() {
  generation += 1;
  activeUser = null;
  baseline = null;
  saving = false;
  laboratoryInput.checked = true;
  imagingInput.checked = true;
  laboratoryInput.disabled = true;
  imagingInput.disabled = true;
  saveButton.disabled = true;
  loading.hidden = true;
  setMessage("");
}

form.addEventListener("change", updateSaveButton);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeUser || !baseline || saving || saveButton.disabled) return;
  const user = activeUser;
  const current = values();
  saving = true;
  saveButton.disabled = true;
  saveButton.textContent = "Enregistrement…";
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticSettings", "POST", { action: "SAVE", ...current });
    if (activeUser !== user) return;
    baseline = { laboratoryEnabled: payload.settings?.laboratoryEnabled === true, imagingEnabled: payload.settings?.imagingEnabled === true };
    laboratoryInput.checked = baseline.laboratoryEnabled;
    imagingInput.checked = baseline.imagingEnabled;
    setMessage("La disponibilité des services a été enregistrée et journalisée.");
  } catch (error) {
    if (activeUser === user) setMessage(error instanceof NexaAdminError ? error.message : "Les réglages n’ont pas pu être enregistrés.", true);
  } finally {
    saving = false;
    saveButton.textContent = "Enregistrer la disponibilité";
    updateSaveButton();
  }
});
