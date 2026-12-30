import { auth, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";

const daysInput = document.querySelector("#prescription-validity-days");
const loading = document.querySelector("#prescription-validity-loading");
const message = document.querySelector("#prescription-validity-message");
const saveButton = document.querySelector("#save-prescription-validity");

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
    : "La durée de validité des e-prescriptions n’est pas accessible.";
}

function renderSettings(payload) {
  const configured = payload?.configured === true;
  const days = payload?.days;
  if (configured && (!Number.isSafeInteger(days) || days < 1 || days > 3650)) {
    throw new Error("La durée enregistrée ne respecte pas les limites autorisées.");
  }
  daysInput.value = configured ? String(days) : "";
  settingsLoaded = true;
  saveButton.disabled = saveBusy;
  setMessage(configured
    ? `Durée actuelle : ${days} jour${days === 1 ? "" : "s"}.`
    : "Aucune durée n’est enregistrée. La validation et la correction des nouvelles ordonnances restent bloquées.");
}

export async function loadPrescriptionValidityAdmin(user) {
  if (!user) return;
  settingsLoaded = false;
  saveButton.disabled = true;
  loading.hidden = false;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPrescriptionValidity");
    if (auth.currentUser !== user) return;
    renderSettings(payload);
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
  const rawDays = daysInput.value.trim();
  const days = Number(rawDays);
  if (!user || !settingsLoaded || saveBusy) return;
  if (!rawDays || !Number.isSafeInteger(days) || days < 1 || days > 3650) {
    setMessage("Indiquez un nombre entier compris entre 1 et 3 650 jours.", true);
    daysInput.focus();
    return;
  }

  saveBusy = true;
  saveButton.disabled = true;
  saveButton.textContent = "Enregistrement…";
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPrescriptionValidity", "POST", { days });
    if (auth.currentUser === user) {
      renderSettings(payload);
      setMessage(`Durée enregistrée : ${days} jour${days === 1 ? "" : "s"}. Les échéances déjà attribuées restent inchangées.`);
    }
  } catch (error) {
    if (auth.currentUser === user) setMessage(displayError(error), true);
  } finally {
    saveBusy = false;
    if (auth.currentUser === user) {
      saveButton.disabled = !settingsLoaded;
      saveButton.textContent = "Enregistrer la durée";
    }
  }
}

saveButton.addEventListener("click", () => { void saveSettings(); });

export function clearPrescriptionValidityAdmin() {
  settingsLoaded = false;
  saveBusy = false;
  daysInput.value = "";
  loading.hidden = true;
  saveButton.disabled = true;
  saveButton.textContent = "Enregistrer la durée";
  setMessage("");
}
