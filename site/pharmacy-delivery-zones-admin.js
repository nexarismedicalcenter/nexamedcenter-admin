import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const form = document.querySelector("#pharmacy-delivery-zone-form");
const zoneIdInput = document.querySelector("#pharmacy-delivery-zone-id");
const list = document.querySelector("#pharmacy-delivery-zones-list");
const loading = document.querySelector("#pharmacy-delivery-zones-loading");
const empty = document.querySelector("#pharmacy-delivery-zones-empty");
const message = document.querySelector("#pharmacy-delivery-zones-message");
const saveButton = document.querySelector("#pharmacy-delivery-zone-save");
const cancelButton = document.querySelector("#pharmacy-delivery-zone-cancel");
const reloadButton = document.querySelector("#pharmacy-delivery-zones-reload");

let activeUser = null;
let requestSequence = 0;
let saving = false;
let zones = [];

function text(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value || "";
  return node;
}

function money(value) {
  return `${new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(Number(value) || 0)} HTG`;
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function resetForm() {
  form.reset();
  zoneIdInput.value = "";
  form.elements.namedItem("department").disabled = false;
  form.elements.namedItem("commune").disabled = false;
  form.elements.namedItem("active").checked = true;
  saveButton.textContent = "Ajouter le tarif";
  cancelButton.hidden = true;
}

function editZone(zone) {
  zoneIdInput.value = zone.id;
  form.elements.namedItem("department").disabled = true;
  form.elements.namedItem("commune").disabled = true;
  form.elements.namedItem("department").value = zone.department;
  form.elements.namedItem("commune").value = zone.commune;
  form.elements.namedItem("deliveryFee").value = String(zone.deliveryFee);
  form.elements.namedItem("additionalUnitFee").value = String(zone.additionalUnitFee);
  form.elements.namedItem("etaLabel").value = zone.etaLabel;
  form.elements.namedItem("active").checked = zone.active;
  saveButton.textContent = "Enregistrer les changements";
  cancelButton.hidden = false;
  setMessage("");
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.elements.namedItem("department").focus({ preventScroll: true });
}

function renderZones() {
  list.replaceChildren();
  empty.hidden = zones.length > 0;
  for (const zone of zones) {
    const card = text("article", "record-card pharmacy-delivery-zone-card", "");
    const head = text("div", "pharmacy-delivery-zone-card__head", "");
    const status = text("span", "pharmacy-delivery-zone-card__status", zone.active ? "Ouverte" : "Suspendue");
    status.dataset.active = String(zone.active);
    head.append(text("h3", "", `${zone.commune}, ${zone.department}`), status);
    card.append(head,
      text("p", "record-card__meta", `${money(zone.deliveryFee)} pour le premier article + ${money(zone.additionalUnitFee)} par article supplémentaire.`),
      text("p", "record-card__meta", `Délai indicatif : ${zone.etaLabel}`),
    );
    const edit = text("button", "button button--secondary", "Modifier le tarif");
    edit.type = "button";
    edit.disabled = saving;
    edit.addEventListener("click", () => editZone(zone));
    card.append(edit);
    list.append(card);
  }
}

async function fetchZones(user, { preserveMessage = false } = {}) {
  const sequence = ++requestSequence;
  loading.hidden = false;
  reloadButton.disabled = true;
  if (!preserveMessage) setMessage("");
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyDeliveryZones");
    if (activeUser !== user || sequence !== requestSequence) return false;
    if (!Array.isArray(response?.zones)) throw new NexaAdminError("invalid-delivery-zones", "La liste des tarifs reçue est incomplète.", 502);
    zones = response.zones.filter((zone) => zone && typeof zone.id === "string" && typeof zone.department === "string" && typeof zone.commune === "string")
      .map((zone) => ({
        id: zone.id,
        department: zone.department,
        commune: zone.commune,
        deliveryFee: Number.isSafeInteger(zone.deliveryFee) ? zone.deliveryFee : 0,
        additionalUnitFee: Number.isSafeInteger(zone.additionalUnitFee) ? zone.additionalUnitFee : 0,
        etaLabel: typeof zone.etaLabel === "string" ? zone.etaLabel : "",
        active: zone.active === true,
      }));
    renderZones();
    return true;
  } catch (error) {
    if (activeUser === user && sequence === requestSequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "Les tarifs de livraison ne peuvent pas être chargés.", true);
    }
    return false;
  } finally {
    if (activeUser === user && sequence === requestSequence) {
      loading.hidden = true;
      reloadButton.disabled = false;
    }
  }
}

async function saveZone(event) {
  event.preventDefault();
  const user = activeUser;
  if (!user || saving) return;
  if (!form.reportValidity()) return;
  const deliveryFee = Number(form.elements.namedItem("deliveryFee").value);
  const additionalUnitFee = Number(form.elements.namedItem("additionalUnitFee").value);
  if (![deliveryFee, additionalUnitFee].every((value) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000)) {
    setMessage("Les deux tarifs doivent être des nombres entiers entre 0 et 100 000 HTG.", true);
    return;
  }
  const zoneId = zoneIdInput.value.trim();
  const body = {
    department: form.elements.namedItem("department").value.trim(),
    commune: form.elements.namedItem("commune").value.trim(),
    deliveryFee,
    additionalUnitFee,
    etaLabel: form.elements.namedItem("etaLabel").value.trim(),
    active: form.elements.namedItem("active").checked,
  };
  if (zoneId) body.zoneId = zoneId;
  saving = true;
  saveButton.disabled = true;
  cancelButton.disabled = true;
  reloadButton.disabled = true;
  setMessage("");
  try {
    await requestNexaAdminFunction(user, "nexaAdminPharmacyDeliveryZones", "POST", body);
    if (activeUser !== user) return;
    resetForm();
    const loaded = await fetchZones(user);
    if (activeUser === user && loaded) setMessage("Tarif enregistré. Il s’applique aux nouvelles commandes de cette commune.");
  } catch (error) {
    if (activeUser === user) setMessage(error instanceof NexaAdminError ? error.message : "Le tarif n’a pas pu être enregistré.", true);
  } finally {
    saving = false;
    if (activeUser === user) {
      saveButton.disabled = false;
      cancelButton.disabled = false;
      reloadButton.disabled = false;
      renderZones();
    }
  }
}

export async function loadPharmacyDeliveryZonesAdmin(user) {
  activeUser = user;
  return fetchZones(user);
}

export function clearPharmacyDeliveryZonesAdmin() {
  activeUser = null;
  requestSequence += 1;
  saving = false;
  zones = [];
  resetForm();
  renderZones();
  loading.hidden = true;
  reloadButton.disabled = false;
  saveButton.disabled = false;
  cancelButton.disabled = false;
  setMessage("");
}

form.addEventListener("submit", saveZone);
cancelButton.addEventListener("click", () => { resetForm(); setMessage(""); });
reloadButton.addEventListener("click", () => { if (activeUser) void fetchZones(activeUser); });
