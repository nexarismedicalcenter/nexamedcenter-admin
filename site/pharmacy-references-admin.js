import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-references-form");
const loading = document.querySelector("#pharmacy-references-loading");
const message = document.querySelector("#pharmacy-references-message");
const saveButton = document.querySelector("#pharmacy-references-save");

let activeUser = null;
let requestSequence = 0;
let saving = false;

function showMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function clearForm() {
  form?.reset();
  showMessage("");
  if (loading) loading.hidden = true;
  if (saveButton) saveButton.disabled = false;
  saving = false;
}

export function clearPharmacyReferencesAdmin() {
  activeUser = null;
  requestSequence += 1;
  clearForm();
}

export async function loadPharmacyReferencesAdmin(user) {
  if (!user || !form) return;
  activeUser = user;
  const sequence = ++requestSequence;
  loading.hidden = false;
  showMessage("");
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyReferences", "GET");
    if (sequence !== requestSequence || activeUser !== user) return;
    const references = response.references;
    if (!references || !Array.isArray(references.pharmaceuticalForms) || !Array.isArray(references.administrationRoutes) || !Array.isArray(references.therapeuticClasses)) {
      throw new NexaAdminError("invalid-medicine-references", "La réponse du référentiel NEXA n’est pas valide.", 502);
    }
    form.elements.version.value = references.version || "nexa-pharmacy-v1";
    form.elements.pharmaceuticalForms.value = references.pharmaceuticalForms.join("\n");
    form.elements.administrationRoutes.value = references.administrationRoutes.join("\n");
    form.elements.therapeuticClasses.value = references.therapeuticClasses.join("\n");
  } catch (error) {
    if (sequence === requestSequence && activeUser === user) {
      showMessage(error instanceof NexaAdminError ? error.message : "Le référentiel des médicaments n’est pas accessible.", true);
    }
  } finally {
    if (sequence === requestSequence) loading.hidden = true;
  }
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeUser || saving) return;
  const values = (name) => form.elements[name].value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  const body = {
    version: form.elements.version.value.trim(),
    pharmaceuticalForms: values("pharmaceuticalForms"),
    administrationRoutes: values("administrationRoutes"),
    therapeuticClasses: values("therapeuticClasses"),
  };
  if (!body.pharmaceuticalForms.length || !body.administrationRoutes.length || !body.therapeuticClasses.length) {
    showMessage("Chaque liste doit conserver au moins une valeur.", true);
    return;
  }
  saving = true;
  saveButton.disabled = true;
  showMessage("Enregistrement du référentiel…");
  try {
    await requestNexaAdminFunction(activeUser, "nexaAdminPharmacyReferences", "POST", body);
    showMessage("Référentiel enregistré. Les pharmacies verront ces choix à la prochaine actualisation.");
  } catch (error) {
    showMessage(error instanceof NexaAdminError ? error.message : "Le référentiel n’a pas pu être enregistré.", true);
  } finally {
    saving = false;
    saveButton.disabled = false;
  }
});
