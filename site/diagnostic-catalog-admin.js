import { requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#diagnostic-catalog-admin-panel");
const form = document.querySelector("#diagnostic-catalog-form");
const idInput = document.querySelector("#diagnostic-catalog-id");
const nameInput = document.querySelector("#diagnostic-catalog-name");
const categoryInput = document.querySelector("#diagnostic-catalog-category");
const aliasesInput = document.querySelector("#diagnostic-catalog-aliases");
const specimenInput = document.querySelector("#diagnostic-catalog-specimen");
const regionInput = document.querySelector("#diagnostic-catalog-region");
const techniqueInput = document.querySelector("#diagnostic-catalog-technique");
const preparationInput = document.querySelector("#diagnostic-catalog-preparation");
const activeInput = document.querySelector("#diagnostic-catalog-active");
const list = document.querySelector("#diagnostic-catalog-list");
const filter = document.querySelector("#diagnostic-catalog-filter");
const message = document.querySelector("#diagnostic-catalog-message");
const loading = document.querySelector("#diagnostic-catalog-loading");
const empty = document.querySelector("#diagnostic-catalog-empty");
const reloadButton = document.querySelector("#diagnostic-catalog-reload");
const resetButton = document.querySelector("#diagnostic-catalog-reset");
const saveButton = document.querySelector("#diagnostic-catalog-save");

let adminUser = null;
let entries = [];
let generation = 0;
let loadingCatalog = false;
let saving = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function resetForm() {
  form.reset();
  idInput.value = "";
  saveButton.textContent = "Ajouter au catalogue";
  nameInput.focus();
}

function render() {
  const selectedType = filter.value;
  const visible = entries.filter((entry) => selectedType === "all" || entry.providerTypes?.includes(selectedType));
  empty.hidden = visible.length > 0;
  list.replaceChildren(...visible.map((entry) => {
    const card = element("article", "record-card diagnostic-catalog-entry");
    const heading = element("div", "record-card__head");
    heading.append(element("h3", "", entry.name || "Référence sans nom"));
    heading.append(element("span", entry.active ? "count-badge" : "count-badge count-badge--muted", entry.active ? "Active" : "Inactive"));
    card.append(heading);
    const details = [
      entry.category ? `Catégorie : ${entry.category}` : "",
      (entry.providerTypes || []).map((type) => type === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging").join(" · "),
      entry.aliases?.length ? `Autres noms : ${entry.aliases.join(", ")}` : "",
      entry.specimenType ? `Prélèvement : ${entry.specimenType}` : "",
      entry.anatomicalRegion ? `Région : ${entry.anatomicalRegion}` : "",
      entry.technique ? `Technique : ${entry.technique}` : "",
      entry.preparation ? `Préparation indicative : ${entry.preparation}` : "",
    ].filter(Boolean);
    details.forEach((value) => card.append(element("p", "record-card__meta", value)));
    const edit = element("button", "button button--secondary", "Modifier la référence");
    edit.type = "button";
    edit.disabled = saving;
    edit.addEventListener("click", () => {
      idInput.value = entry.id;
      nameInput.value = entry.name || "";
      categoryInput.value = entry.category || "";
      aliasesInput.value = (entry.aliases || []).join(", ");
      specimenInput.value = entry.specimenType || "";
      regionInput.value = entry.anatomicalRegion || "";
      techniqueInput.value = entry.technique || "";
      preparationInput.value = entry.preparation || "";
      activeInput.checked = entry.active === true;
      form.querySelectorAll('input[name="providerTypes"]').forEach((input) => {
        input.checked = (entry.providerTypes || []).includes(input.value);
      });
      saveButton.textContent = "Enregistrer les modifications";
      setMessage(`Modification de « ${entry.name} ».`);
      nameInput.focus();
    });
    card.append(edit);
    return card;
  }));
}

export async function loadDiagnosticCatalogAdmin(user) {
  if (!user || !panel || loadingCatalog) return false;
  adminUser = user;
  const currentGeneration = ++generation;
  loadingCatalog = true;
  panel.setAttribute("aria-busy", "true");
  loading.hidden = false;
  reloadButton.disabled = true;
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticCatalog");
    if (adminUser !== user || currentGeneration !== generation) return false;
    entries = Array.isArray(payload.entries) ? payload.entries : [];
    render();
    if (payload.truncated === true) setMessage("Le catalogue atteint la limite affichée. Contactez l’administrateur technique avant d’ajouter davantage de références.", true);
    return true;
  } catch (error) {
    if (adminUser === user && currentGeneration === generation) {
      entries = [];
      list.replaceChildren();
      empty.hidden = false;
      setMessage(error instanceof Error ? error.message : "Le catalogue n’est pas accessible.", true);
    }
    return false;
  } finally {
    if (currentGeneration === generation) loadingCatalog = false;
    if (adminUser === user && currentGeneration === generation) {
      panel.removeAttribute("aria-busy");
      loading.hidden = true;
      reloadButton.disabled = false;
    }
  }
}

export function clearDiagnosticCatalogAdmin() {
  adminUser = null;
  entries = [];
  generation += 1;
  loadingCatalog = false;
  saving = false;
  if (form) form.reset();
  if (idInput) idInput.value = "";
  if (saveButton) { saveButton.disabled = false; saveButton.textContent = "Ajouter au catalogue"; }
  if (reloadButton) reloadButton.disabled = false;
  if (list) list.replaceChildren();
  if (empty) empty.hidden = false;
  if (loading) loading.hidden = true;
  if (panel) panel.removeAttribute("aria-busy");
  if (message) { message.textContent = ""; message.hidden = true; }
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!adminUser || saving) return;
  const providerTypes = [...form.querySelectorAll('input[name="providerTypes"]:checked')].map((input) => input.value);
  if (!providerTypes.length) {
    setMessage("Sélectionnez au moins un service pour cette référence.", true);
    return;
  }
  const user = adminUser;
  const currentGeneration = generation;
  const body = {
    action: "SAVE",
    ...(idInput.value ? { id: idInput.value } : {}),
    name: nameInput.value.trim(),
    category: categoryInput.value.trim(),
    providerTypes,
    aliases: aliasesInput.value.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 30),
    specimenType: specimenInput.value.trim(),
    anatomicalRegion: regionInput.value.trim(),
    technique: techniqueInput.value.trim(),
    preparation: preparationInput.value.trim(),
    active: activeInput.checked,
  };
  saving = true;
  saveButton.disabled = true;
  reloadButton.disabled = true;
  setMessage("Enregistrement de la référence…");
  try {
    await requestNexaAdminFunction(user, "nexaAdminDiagnosticCatalog", "POST", body);
    if (adminUser !== user || currentGeneration !== generation) return;
    const wasEditing = Boolean(body.id);
    resetForm();
    await loadDiagnosticCatalogAdmin(user);
    if (adminUser === user) setMessage(wasEditing ? "La référence a été mise à jour." : "La référence a été ajoutée au catalogue.");
  } catch (error) {
    if (adminUser === user && currentGeneration === generation) setMessage(error instanceof Error ? error.message : "La référence n’a pas été enregistrée.", true);
  } finally {
    saving = false;
    if (adminUser === user) {
      saveButton.disabled = false;
      reloadButton.disabled = false;
      render();
    }
  }
});

filter?.addEventListener("change", render);
reloadButton?.addEventListener("click", () => { if (adminUser) void loadDiagnosticCatalogAdmin(adminUser); });
resetButton?.addEventListener("click", () => { resetForm(); setMessage(""); });
