import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const panel = document.querySelector("#pharmacy-promotions-panel");
const list = document.querySelector("#pharmacy-promotions-list");
const selectedCount = document.querySelector("#pharmacy-promotions-selected-count");
const loading = document.querySelector("#pharmacy-promotions-loading");
const empty = document.querySelector("#pharmacy-promotions-empty");
const message = document.querySelector("#pharmacy-promotions-message");
const moreButton = document.querySelector("#pharmacy-promotions-more");
const form = document.querySelector("#pharmacy-promotions-form");
const saveButton = document.querySelector("#pharmacy-promotions-save");
const clearButton = document.querySelector("#pharmacy-promotions-clear");

let activeUser = null;
let requestSequence = 0;
let productsCursor = "";
let productsHasMore = false;
let productsLoadingMore = false;
let saving = false;
const selectedProducts = new Set();

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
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

function updateControls() {
  selectedCount.textContent = String(selectedProducts.size);
  selectedCount.setAttribute("aria-label", `${selectedProducts.size} produit${selectedProducts.size === 1 ? "" : "s"} sélectionné${selectedProducts.size === 1 ? "" : "s"}`);
  saveButton.disabled = !activeUser || saving || selectedProducts.size === 0;
  clearButton.disabled = !activeUser || saving || selectedProducts.size === 0;
  moreButton.disabled = productsLoadingMore || !productsHasMore;
}

function syncAmountConstraints() {
  if (!form) return;
  const typeInput = form.elements.namedItem("type");
  const amountInput = form.elements.namedItem("amount");
  if (!typeInput || !amountInput) return;
  if (typeInput.value === "FIXED") {
    amountInput.step = "1";
    amountInput.max = "10000000";
    amountInput.min = "1";
  } else {
    amountInput.step = "0.01";
    amountInput.max = "99.99";
    amountInput.min = "0.01";
  }
}

function promotionSummary(product) {
  const promotion = product.promotion;
  if (!promotion) return "Aucune promotion configurée.";
  const discount = promotion.type === "FIXED"
    ? `Prix fixe ${money(promotion.amount)}`
    : `Remise ${Number(promotion.amount)} %`;
  const details = [
    discount,
    `${promotion.startDate || "?"} au ${promotion.endDate || "?"}`,
    promotion.code ? `Code ${promotion.code}` : "automatique",
    promotion.quantityLimit ? `limite ${promotion.quantityLimit} unité(s)/commande` : "sans limite de quantité",
    promotion.exclusions?.length ? `${promotion.exclusions.length} exclusion(s)` : "",
  ].filter(Boolean).join(" · ");
  return `Promotion actuelle : ${details}`;
}

function renderProduct(product) {
  const card = element("article", "record-card pharmacy-promotion-card");
  const head = element("div", "record-card__head");
  const copy = document.createElement("div");
  copy.append(
    element("h3", "", product.name || "Produit pharmacie"),
    element("p", "record-card__meta", [product.dci, product.dosage].filter(Boolean).join(" · ")),
    element("p", "record-card__amount", `Prix actuel : ${money(product.price)}`),
    element("p", "record-card__meta", promotionSummary(product)),
  );
  const label = element("label", "pharmacy-promotion-card__select");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = product.id;
  checkbox.checked = selectedProducts.has(product.id);
  checkbox.setAttribute("aria-label", `Sélectionner ${product.name || "ce produit"}`);
  checkbox.addEventListener("change", () => {
    if (checkbox.checked && selectedProducts.size >= 100 && !selectedProducts.has(product.id)) {
      checkbox.checked = false;
      setMessage("La sélection est limitée à 100 produits par enregistrement.", true);
      return;
    }
    if (checkbox.checked) selectedProducts.add(product.id);
    else selectedProducts.delete(product.id);
    setMessage("");
    updateControls();
  });
  label.append(checkbox, element("span", "", "Sélectionner"));
  head.append(copy, label);
  card.append(head);
  return card;
}

async function loadProducts({ append = false, preserveMessage = false } = {}) {
  const user = activeUser;
  if (!user || !panel || (append && (!productsHasMore || !productsCursor || productsLoadingMore))) return;
  const sequence = ++requestSequence;
  const cursor = append ? productsCursor : "";
  if (!append) {
    productsCursor = "";
    productsHasMore = false;
    list.replaceChildren();
    empty.hidden = true;
    moreButton.hidden = true;
  }
  productsLoadingMore = append;
  loading.hidden = append;
  if (!preserveMessage) setMessage("");
  updateControls();
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminPharmacyPromotions", "GET", undefined, cursor ? { cursor } : undefined);
    if (activeUser !== user || sequence !== requestSequence) return;
    const products = Array.isArray(payload.products) ? payload.products : [];
    productsCursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    productsHasMore = payload.hasMore === true && Boolean(productsCursor);
    list.append(...products.map(renderProduct));
    empty.hidden = list.children.length > 0;
    moreButton.hidden = !productsHasMore;
    if (!products.length && !append) setMessage("Aucun produit publié ne peut recevoir de promotion.");
  } catch (error) {
    if (activeUser === user && sequence === requestSequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "Les produits publiés ne sont pas accessibles.", true);
    }
  } finally {
    if (activeUser === user && sequence === requestSequence) {
      productsLoadingMore = false;
      loading.hidden = true;
      updateControls();
    }
  }
}

function selectedIds() {
  return [...selectedProducts];
}

async function savePromotion(event) {
  event.preventDefault();
  if (!activeUser || saving || selectedProducts.size === 0 || !form.reportValidity()) return;
  const data = new FormData(form);
  const amount = Number(data.get("amount"));
  const type = String(data.get("type") || "").toUpperCase();
  if (type === "FIXED" && (!Number.isSafeInteger(amount) || amount < 1)) {
    setMessage("Le prix promotionnel fixe doit être un montant entier en HTG.", true);
    return;
  }
  const exclusions = String(data.get("exclusions") || "").split(/[\r\n,]+/).map((value) => value.trim()).filter(Boolean);
  if (exclusions.length > 20 || exclusions.some((value) => value.length > 80)) {
    setMessage("Saisissez au maximum 20 exclusions de 80 caractères chacune.", true);
    return;
  }
  const quantityText = String(data.get("quantityLimit") || "").trim();
  const body = {
    action: "SAVE",
    productIds: selectedIds(),
    type,
    amount,
    code: String(data.get("code") || "").trim().toUpperCase(),
    startDate: String(data.get("startDate") || ""),
    endDate: String(data.get("endDate") || ""),
    quantityLimit: quantityText ? Number(quantityText) : null,
    exclusions,
  };
  const count = body.productIds.length;
  await submitPromotion(body, `Promotion enregistrée pour ${count} produit${count === 1 ? "" : "s"}.`);
}

async function clearPromotions() {
  if (!activeUser || saving || selectedProducts.size === 0) return;
  const count = selectedProducts.size;
  if (!window.confirm(`Retirer la promotion de ${count} produit${count === 1 ? "" : "s"} sélectionné${count === 1 ? "" : "s"} ?`)) return;
  await submitPromotion({ action: "CLEAR", productIds: selectedIds() }, `Promotion retirée de ${count} produit${count === 1 ? "" : "s"}.`);
}

async function submitPromotion(body, successMessage) {
  const user = activeUser;
  if (!user || saving) return;
  saving = true;
  updateControls();
  setMessage("Enregistrement de la promotion…");
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminPharmacyPromotions", "POST", body);
    if (activeUser !== user) return;
    selectedProducts.clear();
    if (body.action === "SAVE") {
      form.reset();
      syncAmountConstraints();
    }
    setMessage(body.action === "SAVE" ? `${successMessage} NEXA a vérifié le prix de chaque produit publié.` : successMessage);
    await loadProducts({ preserveMessage: true });
    if (activeUser === user && result.productCount !== body.productIds.length) {
      setMessage("La réponse de NEXA ne correspond pas au nombre de produits envoyé. Actualisez la liste.", true);
    }
  } catch (error) {
    if (activeUser === user) setMessage(error instanceof NexaAdminError ? error.message : "La promotion n’a pas pu être enregistrée.", true);
  } finally {
    if (activeUser === user) {
      saving = false;
      updateControls();
    }
  }
}

export function clearPharmacyPromotionsAdmin() {
  activeUser = null;
  requestSequence += 1;
  productsCursor = "";
  productsHasMore = false;
  productsLoadingMore = false;
  saving = false;
  selectedProducts.clear();
  list?.replaceChildren();
  form?.reset();
  syncAmountConstraints();
  if (loading) loading.hidden = true;
  if (empty) empty.hidden = true;
  if (moreButton) moreButton.hidden = true;
  if (moreButton) moreButton.disabled = true;
  setMessage("");
  if (selectedCount) selectedCount.textContent = "0";
  if (saveButton) saveButton.disabled = true;
  if (clearButton) clearButton.disabled = true;
}

export function loadPharmacyPromotionsAdmin(user) {
  if (!user || !panel) return;
  activeUser = user;
  selectedProducts.clear();
  form.reset();
  syncAmountConstraints();
  updateControls();
  void loadProducts();
}

form?.addEventListener("submit", (event) => { void savePromotion(event); });
moreButton?.addEventListener("click", () => { void loadProducts({ append: true }); });
clearButton?.addEventListener("click", () => { void clearPromotions(); });
form?.elements.namedItem("type")?.addEventListener("change", syncAmountConstraints);

