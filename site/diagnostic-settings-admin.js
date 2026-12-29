import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#diagnostic-service-settings-form");
const laboratoryInput = document.querySelector("#diagnostic-laboratory-enabled");
const imagingInput = document.querySelector("#diagnostic-imaging-enabled");
const laboratoryPrescriptionInput = document.querySelector("#diagnostic-laboratory-requires-prescription");
const imagingPrescriptionInput = document.querySelector("#diagnostic-imaging-requires-prescription");
const laboratoryInstructionsInput = document.querySelector("#diagnostic-laboratory-patient-instructions");
const imagingInstructionsInput = document.querySelector("#diagnostic-imaging-patient-instructions");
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
  return {
    laboratoryEnabled: laboratoryInput.checked,
    imagingEnabled: imagingInput.checked,
    laboratoryRequiresPrescription: laboratoryPrescriptionInput.checked,
    imagingRequiresPrescription: imagingPrescriptionInput.checked,
    laboratoryPatientInstructions: laboratoryInstructionsInput.value.trim(),
    imagingPatientInstructions: imagingInstructionsInput.value.trim(),
  };
}

function updateSaveButton() {
  const current = values();
  const changed = baseline && Object.keys(current).some((key) => current[key] !== baseline[key]);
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
  laboratoryPrescriptionInput.disabled = true;
  imagingPrescriptionInput.disabled = true;
  laboratoryInstructionsInput.disabled = true;
  imagingInstructionsInput.disabled = true;
  saveButton.disabled = true;
  loading.hidden = false;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(currentUser, "nexaAdminDiagnosticSettings");
    if (activeUser !== currentUser || generation !== requestGeneration) return;
    const settings = payload.settings || {};
    baseline = {
      laboratoryEnabled: settings.laboratoryEnabled !== false,
      imagingEnabled: settings.imagingEnabled !== false,
      laboratoryRequiresPrescription: settings.laboratoryRequiresPrescription === true,
      imagingRequiresPrescription: settings.imagingRequiresPrescription === true,
      laboratoryPatientInstructions: typeof settings.laboratoryPatientInstructions === "string" ? settings.laboratoryPatientInstructions : "",
      imagingPatientInstructions: typeof settings.imagingPatientInstructions === "string" ? settings.imagingPatientInstructions : "",
    };
    laboratoryInput.checked = baseline.laboratoryEnabled;
    imagingInput.checked = baseline.imagingEnabled;
    laboratoryPrescriptionInput.checked = baseline.laboratoryRequiresPrescription;
    imagingPrescriptionInput.checked = baseline.imagingRequiresPrescription;
    laboratoryInstructionsInput.value = baseline.laboratoryPatientInstructions;
    imagingInstructionsInput.value = baseline.imagingPatientInstructions;
    laboratoryInput.disabled = false;
    imagingInput.disabled = false;
    laboratoryPrescriptionInput.disabled = false;
    imagingPrescriptionInput.disabled = false;
    laboratoryInstructionsInput.disabled = false;
    imagingInstructionsInput.disabled = false;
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
  laboratoryPrescriptionInput.checked = false;
  imagingPrescriptionInput.checked = false;
  laboratoryInstructionsInput.value = "";
  imagingInstructionsInput.value = "";
  laboratoryInput.disabled = true;
  imagingInput.disabled = true;
  laboratoryPrescriptionInput.disabled = true;
  imagingPrescriptionInput.disabled = true;
  laboratoryInstructionsInput.disabled = true;
  imagingInstructionsInput.disabled = true;
  saveButton.disabled = true;
  loading.hidden = true;
  setMessage("");
}

form.addEventListener("input", updateSaveButton);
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
    baseline = {
      laboratoryEnabled: payload.settings?.laboratoryEnabled === true,
      imagingEnabled: payload.settings?.imagingEnabled === true,
      laboratoryRequiresPrescription: payload.settings?.laboratoryRequiresPrescription === true,
      imagingRequiresPrescription: payload.settings?.imagingRequiresPrescription === true,
      laboratoryPatientInstructions: payload.settings?.laboratoryPatientInstructions || "",
      imagingPatientInstructions: payload.settings?.imagingPatientInstructions || "",
    };
    laboratoryInput.checked = baseline.laboratoryEnabled;
    imagingInput.checked = baseline.imagingEnabled;
    laboratoryPrescriptionInput.checked = baseline.laboratoryRequiresPrescription;
    imagingPrescriptionInput.checked = baseline.imagingRequiresPrescription;
    laboratoryInstructionsInput.value = baseline.laboratoryPatientInstructions;
    imagingInstructionsInput.value = baseline.imagingPatientInstructions;
    setMessage("Les réglages des services ont été enregistrés et journalisés.");
  } catch (error) {
    if (activeUser === user) setMessage(error instanceof NexaAdminError ? error.message : "Les réglages n’ont pas pu être enregistrés.", true);
  } finally {
    saving = false;
    saveButton.textContent = "Enregistrer la disponibilité";
    updateSaveButton();
  }
});
