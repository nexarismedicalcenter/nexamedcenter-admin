import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const list = document.querySelector("#pharmacy-product-list");
const count = document.querySelector("#pharmacy-product-count");
const loading = document.querySelector("#pharmacy-product-loading");
const empty = document.querySelector("#pharmacy-product-empty");
const message = document.querySelector("#pharmacy-product-message");
const productMoreStatus = document.querySelector("#pharmacy-product-more-status");
const productMoreButton = document.querySelector("#pharmacy-product-more");
const inventoryList = document.querySelector("#pharmacy-inventory-list");
const inventoryCount = document.querySelector("#pharmacy-inventory-count");
const inventoryLoading = document.querySelector("#pharmacy-inventory-loading");
const inventoryEmpty = document.querySelector("#pharmacy-inventory-empty");
const inventoryMessage = document.querySelector("#pharmacy-inventory-message");
const inventoryMoreButton = document.querySelector("#pharmacy-inventory-more");
const stockSettingsForm = document.querySelector("#pharmacy-stock-settings-form");
const stockSettingsInput = document.querySelector("#pharmacy-stock-low-default");
const stockSettingsSaveButton = document.querySelector("#pharmacy-stock-settings-save");
const stockSettingsMessage = document.querySelector("#pharmacy-stock-settings-message");
const alertList = document.querySelector("#pharmacy-alert-list");
const alertSummary = document.querySelector("#pharmacy-alert-summary");
const alertsEmpty = document.querySelector("#pharmacy-alerts-empty");
const alertScanButton = document.querySelector("#pharmacy-alerts-scan");
const alertScanStatus = document.querySelector("#pharmacy-alert-scan-status");
const persistentAlertList = document.querySelector("#pharmacy-persistent-alert-list");
const persistentAlertCount = document.querySelector("#pharmacy-persistent-alert-count");
const persistentAlertStatus = document.querySelector("#pharmacy-persistent-alert-status");
const persistentAlertLoading = document.querySelector("#pharmacy-persistent-alert-loading");
const persistentAlertEmpty = document.querySelector("#pharmacy-persistent-alert-empty");
const persistentAlertMessage = document.querySelector("#pharmacy-persistent-alert-message");
const persistentAlertMoreButton = document.querySelector("#pharmacy-persistent-alert-more");
const movementsList = document.querySelector("#pharmacy-movements-list");
const movementsCount = document.querySelector("#pharmacy-movements-count");
const movementsLoading = document.querySelector("#pharmacy-movements-loading");
const movementsEmpty = document.querySelector("#pharmacy-movements-empty");
const movementsMessage = document.querySelector("#pharmacy-movements-message");
const movementsMoreButton = document.querySelector("#pharmacy-movements-more");
const quarantinedReturnList = document.querySelector("#pharmacy-quarantined-returns-list");
const quarantinedReturnCount = document.querySelector("#pharmacy-quarantined-returns-count");
const quarantinedReturnLoading = document.querySelector("#pharmacy-quarantined-returns-loading");
const quarantinedReturnEmpty = document.querySelector("#pharmacy-quarantined-returns-empty");
const quarantinedReturnMessage = document.querySelector("#pharmacy-quarantined-returns-message");
const quarantinedReturnMoreButton = document.querySelector("#pharmacy-quarantined-returns-more");

let activeUser = null;
let busy = false;
let products = [];
let productsCursor = "";
let productsHasMore = false;
let productsLoadingMore = false;
let productsRequestSequence = 0;
let inventoryProducts = [];
let inventoryAlerts = [];
let globalAlertCounts = null;
let globalAlertCount = 0;
let inventoryCursor = "";
let inventoryHasMore = false;
let inventoryTotal = 0;
let stockMovements = [];
let movementsCursor = "";
let movementsHaveMore = false;
let inventoryRequestSequence = 0;
let movementsRequestSequence = 0;
let quarantinedReturns = [];
let quarantinedReturnsCursor = "";
let quarantinedReturnsHaveMore = false;
let quarantinedReturnsRequestSequence = 0;
let quarantinedReturnsBusy = false;
let inventoryBusy = false;
let stockSettingsBusy = false;
let alertScanBusy = false;
let alertScanSequence = 0;
let persistedAlerts = [];
let persistedAlertCursor = "";
let persistedAlertsHaveMore = false;
let persistentAlertRequestSequence = 0;
let persistentAlertBusy = false;

function text(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value || "";
  return element;
}

function money(value) {
  return `${new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(Number(value) || 0)} HTG`;
}

function statusCopy(status) {
  return ({ PUBLISHED: "Publié", NEEDS_CORRECTION: "Correction demandée", SUSPENDED: "Suspendu", REJECTED: "Refusé", ARCHIVED: "Archivé" })[status] || "En revue";
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function setInventoryMessage(value, isError = false) {
  inventoryMessage.textContent = value || "";
  inventoryMessage.hidden = !value;
  inventoryMessage.classList.toggle("message--error", isError);
}

function setStockSettingsMessage(value, isError = false) {
  stockSettingsMessage.textContent = value || "";
  stockSettingsMessage.hidden = !value;
  stockSettingsMessage.classList.toggle("message--error", isError);
}

async function loadPharmacyStockSettings(user) {
  if (!user) return;
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacySettings");
    if (activeUser !== user) return;
    const value = response?.settings?.lowStockDefault;
    if (!Number.isSafeInteger(value) || value < 0 || value > 100_000) {
      throw new NexaAdminError("invalid-pharmacy-settings", "Le seuil global reçu n’est pas valide.", 502);
    }
    stockSettingsInput.value = String(value);
    setStockSettingsMessage("");
  } catch (error) {
    if (activeUser === user) setStockSettingsMessage(error instanceof NexaAdminError ? error.message : "Le seuil global ne peut pas être chargé.", true);
  }
}

async function savePharmacyStockSettings(event) {
  event.preventDefault();
  const user = activeUser;
  if (!user || stockSettingsBusy) return;
  const value = Number(stockSettingsInput.value);
  if (!Number.isSafeInteger(value) || value < 0 || value > 100_000) {
    setStockSettingsMessage("Saisissez un nombre entier entre 0 et 100 000.", true);
    stockSettingsInput.focus();
    return;
  }
  stockSettingsBusy = true;
  stockSettingsSaveButton.disabled = true;
  setStockSettingsMessage("");
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacySettings", "POST", { lowStockDefault: value });
    if (activeUser !== user) return;
    if (response?.settings?.lowStockDefault !== value) throw new NexaAdminError("invalid-pharmacy-settings", "Le seuil enregistré n’a pas été confirmé.", 502);
    setStockSettingsMessage("Seuil enregistré. Les alertes persistantes seront recalculées lors de la prochaine analyse complète.");
    await loadInventoryAdmin(user);
  } catch (error) {
    if (activeUser === user) setStockSettingsMessage(error instanceof NexaAdminError ? error.message : "Le seuil global n’a pas pu être enregistré.", true);
  } finally {
    stockSettingsBusy = false;
    stockSettingsSaveButton.disabled = false;
  }
}

function setMovementsMessage(value, isError = false) {
  movementsMessage.textContent = value || "";
  movementsMessage.hidden = !value;
  movementsMessage.classList.toggle("message--error", isError);
}

const stockAlertLabels = {
  OUT_OF_STOCK: "Rupture de stock disponible",
  LOW_STOCK: "Stock bas",
  PUBLISHED_WITHOUT_STOCK: "Produit publié sans stock actif",
  STOCK_MISMATCH: "Écart entre le stock et les lots",
  EXPIRED_LOT: "Lot expiré ou date d’expiration invalide",
};

function stockAlertLabel(type) {
  const expiryLevel = /^EXPIRING_LOT_(\d+)$/.exec(type || "");
  return expiryLevel ? `Lot qui expire dans ${expiryLevel[1]} jours au plus` : stockAlertLabels[type] || "Alerte de stock";
}

function renderInventoryAlert(alert) {
  const card = document.createElement("article");
  card.className = "record-card pharmacy-review-card";
  const title = text("h3", "", stockAlertLabel(alert.type));
  card.append(title, text("p", "record-card__meta", `${alert.productName || "Produit pharmacie"} · ${alert.productId}`));
  const details = alert.lotNumber
    ? `Lot ${alert.lotNumber} · expiration ${alert.expirationDate || "non définie"} · quantité ${alert.quantity}${Number.isSafeInteger(alert.daysUntilExpiration) ? ` · dans ${alert.daysUntilExpiration} jour(s)` : ""}`
    : alert.type === "STOCK_MISMATCH"
      ? `Stock enregistré ${alert.storedStock ?? "invalide"} · stock calculé depuis les lots ${alert.calculatedStock}`
      : alert.type === "PUBLISHED_WITHOUT_STOCK"
        ? "Le produit est visible au catalogue, mais aucun lot actif ne porte de stock."
        : `Disponible ${alert.availableStock} · seuil ${alert.threshold}`;
  card.append(text("p", "record-card__meta", details));
  if (alert.severity) card.append(text("p", "record-card__meta", `Niveau : ${alert.severity}`));
  return card;
}

function renderAlertSummary() {
  const rows = globalAlertCounts
    ? Object.entries(globalAlertCounts).filter(([, countValue]) => countValue > 0).sort(([left], [right]) => left.localeCompare(right, "fr"))
    : [];
  alertSummary.replaceChildren(...rows.map(([type, countValue]) => {
    const card = document.createElement("article");
    card.className = "pharmacy-alert-summary__item";
    card.append(text("span", "", stockAlertLabel(type)), text("strong", "", String(countValue)));
    return card;
  }));
  alertSummary.hidden = rows.length === 0;
}

function lotStateCopy(status) {
  return ({ ACTIVE: "Actif", QUARANTINE: "En quarantaine", BLOCKED: "Bloqué", EXPIRED: "Expiré", EXHAUSTED: "Épuisé" })[status] || status || "Inconnu";
}

function renderInventoryProduct(product) {
  const card = document.createElement("article");
  card.className = "record-card pharmacy-review-card";
  const heading = document.createElement("div");
  heading.className = "record-card__head";
  const title = document.createElement("div");
  title.append(text("h3", "", `${product.name || "Produit sans nom"}${product.dosage ? ` · ${product.dosage}` : ""}`));
  title.append(text("p", "record-card__meta", [product.dci, product.route, product.pharmaceuticalForm].filter(Boolean).join(" · ") || "Fiche produit incomplète"));
  heading.append(title, text("span", "record-card__status", product.publicationStatus));
  card.append(heading);
  card.append(text("p", "record-card__meta", `Pharmacie : ${product.providerUid || "Non liée"} · Stock ${product.stock} · Réservé ${product.reservedStock} · Disponible ${product.availableStock} · Seuil d’alerte ${product.lowStockThreshold}`));

  const lots = document.createElement("div");
  lots.className = "record-list";
  for (const lot of Array.isArray(product.lots) ? product.lots : []) {
    const lotCard = document.createElement("article");
    lotCard.className = "record-card";
    const lotNumber = lot.lotNumber || "Sans numéro";
    lotCard.append(text("strong", "", `Lot ${lotNumber} · ${lotStateCopy(lot.status)}`));
    lotCard.append(text("p", "record-card__meta", `Expiration ${lot.expirationDate || "non définie"} · reçu ${lot.quantityReceived} · disponible ${lot.quantityAvailable} · réservé ${lot.reservedQuantity}`));
    if (lot.adminStockReason) lotCard.append(text("p", "record-card__meta", `Motif précédent : ${lot.adminStockReason}`));
    const canQuarantine = lot.status === "ACTIVE" && lot.reservedQuantity === 0;
    const canRestore = ["QUARANTINE", "BLOCKED"].includes(lot.status) && lot.reservedQuantity === 0 && lot.quantityAvailable > 0;
    if (canQuarantine || canRestore) {
      const reason = document.createElement("textarea");
      reason.rows = 2;
      reason.maxLength = 500;
      reason.minLength = 5;
      reason.placeholder = "Motif obligatoire (5 caractères minimum)";
      reason.setAttribute("aria-label", `Motif de ${canQuarantine ? "mise en quarantaine" : "rétablissement"} du lot ${lotNumber}`);
      const action = text("button", canQuarantine ? "button button--danger" : "button button--secondary", canQuarantine ? "Mettre en quarantaine" : "Rétablir le lot");
      action.type = "button";
      action.disabled = inventoryBusy || alertScanBusy;
      action.addEventListener("click", () => {
        const note = reason.value.trim();
        if (note.length < 5) { setInventoryMessage("Indiquez un motif d’au moins cinq caractères.", true); reason.focus(); return; }
        const verb = canQuarantine ? "mettre ce lot en quarantaine" : "rétablir ce lot";
        if (!window.confirm(`Confirmer la décision de ${verb} ? Le stock réservé ne peut pas être modifié.`)) return;
        void setPharmacyLotStatus(product, lot, canQuarantine ? "quarantine" : "restore", note);
      });
      lotCard.append(reason, action);
    } else if (lot.reservedQuantity > 0 && ["ACTIVE", "QUARANTINE", "BLOCKED"].includes(lot.status)) {
      lotCard.append(text("p", "record-card__meta", "Décision indisponible : le lot contient des quantités réservées par des commandes ouvertes."));
    }
    lots.append(lotCard);
  }
  if (!lots.childElementCount) lots.append(text("p", "record-card__meta", "Aucun lot enregistré."));
  card.append(lots);
  return card;
}

function renderInventory() {
  inventoryCount.textContent = inventoryTotal ? `${inventoryProducts.length} / ${inventoryTotal}` : String(inventoryProducts.length);
  inventoryList.replaceChildren(...inventoryProducts.map(renderInventoryProduct));
  inventoryEmpty.hidden = inventoryProducts.length > 0 || inventoryHasMore;
  inventoryMoreButton.hidden = !inventoryHasMore;
  inventoryMoreButton.disabled = inventoryBusy || alertScanBusy;
  alertScanButton.disabled = inventoryBusy || alertScanBusy;
  renderAlertSummary();
  alertList.replaceChildren(...inventoryAlerts.map(renderInventoryAlert));
  alertsEmpty.hidden = inventoryAlerts.length > 0 || inventoryProducts.length === 0;
  renderPersistentAlerts();
}

function setPersistentAlertMessage(value, isError = false) {
  persistentAlertMessage.textContent = value || "";
  persistentAlertMessage.hidden = !value;
  persistentAlertMessage.classList.toggle("message--error", isError);
}

function formatAlertTime(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleString("fr-HT", { dateStyle: "medium", timeStyle: "short" })
    : "Date inconnue";
}

function renderPersistentAlert(alert) {
  const card = document.createElement("article");
  card.className = "record-card pharmacy-review-card";
  const statusLabel = ({ OPEN: "À traiter", ACKNOWLEDGED: "Acquittée", RESOLVED: "Résolue" })[alert.status] || "État inconnu";
  const severityLabel = ({ CRITICAL: "Critique", ERROR: "Élevée", WARNING: "À surveiller" })[alert.severity] || alert.severity || "—";
  card.append(text("h3", "", stockAlertLabel(alert.type)));
  card.append(text("p", "record-card__meta", `${alert.productName || "Produit pharmacie"} · ${alert.productId || "Identifiant absent"}`));
  const details = alert.details || {};
  const detailCopy = details.lotNumber
    ? `Lot ${details.lotNumber} · expiration ${details.expirationDate || "non définie"} · quantité ${details.quantity ?? 0}${Number.isSafeInteger(details.daysUntilExpiration) ? ` · dans ${details.daysUntilExpiration} jour(s)` : ""}`
    : alert.type === "STOCK_MISMATCH"
      ? `Stock enregistré ${details.storedStock ?? "invalide"} · stock calculé depuis les lots ${details.calculatedStock}`
      : alert.type === "PUBLISHED_WITHOUT_STOCK"
        ? "Le produit est publié mais ne possède aucun stock actif."
        : `Disponible ${details.availableStock ?? "—"} · seuil ${details.threshold ?? "—"}`;
  card.append(text("p", "record-card__meta", detailCopy));
  card.append(text("p", "record-card__meta", `Niveau : ${severityLabel} · ${statusLabel} · détectée ${formatAlertTime(alert.createdAt)}`));
  if (alert.status === "ACKNOWLEDGED") card.append(text("p", "record-card__meta", `Acquittée le ${formatAlertTime(alert.acknowledgedAt)}`));
  if (alert.status === "RESOLVED") card.append(text("p", "record-card__meta", `Résolue le ${formatAlertTime(alert.resolvedAt)}`));
  if (alert.status === "OPEN") {
    const acknowledge = text("button", "button button--secondary", "Acquitter l’alerte");
    acknowledge.type = "button";
    acknowledge.disabled = persistentAlertBusy || alertScanBusy;
    acknowledge.addEventListener("click", () => { void acknowledgePersistentAlert(alert); });
    card.append(acknowledge);
  }
  return card;
}

function renderPersistentAlerts() {
  persistentAlertCount.textContent = String(persistedAlerts.length);
  persistentAlertLoading.hidden = !persistentAlertBusy;
  persistentAlertList.replaceChildren(...persistedAlerts.map(renderPersistentAlert));
  persistentAlertEmpty.hidden = persistentAlertBusy || persistedAlerts.length > 0 || persistedAlertsHaveMore;
  persistentAlertMoreButton.hidden = !persistedAlertsHaveMore;
  persistentAlertMoreButton.disabled = persistentAlertBusy || alertScanBusy;
  persistentAlertStatus.disabled = persistentAlertBusy || alertScanBusy;
}

async function loadPersistentAlerts(user, append = false) {
  if (!user || persistentAlertBusy) return;
  const sequence = ++persistentAlertRequestSequence;
  persistentAlertBusy = true;
  setPersistentAlertMessage("");
  if (!append) {
    persistedAlerts = [];
    persistedAlertCursor = "";
    persistedAlertsHaveMore = false;
    renderPersistentAlerts();
  }
  try {
    const query = {
      status: persistentAlertStatus.value || "OPEN",
      ...(append && persistedAlertCursor ? { cursor: persistedAlertCursor } : {}),
    };
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyAlerts", "GET", undefined, query);
    if (sequence !== persistentAlertRequestSequence || activeUser !== user) return;
    if (!Array.isArray(response.alerts)) throw new NexaAdminError("invalid-pharmacy-alert-response", "La liste des alertes n’est pas valide.", 502);
    const page = response.alerts.filter((alert) => alert && /^[a-f0-9]{64}$/.test(alert.id) && typeof alert.type === "string" && typeof alert.status === "string");
    persistedAlerts = append ? persistedAlerts.concat(page) : page;
    persistedAlertCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    persistedAlertsHaveMore = response.hasMore === true && Boolean(persistedAlertCursor);
    renderPersistentAlerts();
  } catch (error) {
    if (sequence === persistentAlertRequestSequence && activeUser === user) {
      setPersistentAlertMessage(error instanceof NexaAdminError ? error.message : "Les alertes persistantes ne sont pas accessibles.", true);
    }
  } finally {
    if (sequence === persistentAlertRequestSequence) {
      persistentAlertBusy = false;
      renderPersistentAlerts();
    }
  }
}

async function acknowledgePersistentAlert(alert) {
  if (!activeUser || persistentAlertBusy || alert.status !== "OPEN") return;
  const user = activeUser;
  persistentAlertBusy = true;
  setPersistentAlertMessage("");
  renderPersistentAlerts();
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminPharmacyAlerts", "POST", { action: "ACKNOWLEDGE", alertId: alert.id });
    persistentAlertBusy = false;
    await loadPersistentAlerts(user);
    setPersistentAlertMessage(result.alreadyAcknowledged ? "Cette alerte était déjà acquittée." : "Alerte acquittée et décision journalisée.");
  } catch (error) {
    setPersistentAlertMessage(error instanceof NexaAdminError ? error.message : "L’acquittement de l’alerte n’a pas été enregistré.", true);
  } finally {
    persistentAlertBusy = false;
    renderPersistentAlerts();
  }
}

const movementLabels = {
  RECEIPT: "Réception de lot",
  RESERVATION: "Réservation de commande",
  SALE: "Vente confirmée",
  RELEASE: "Stock libéré",
  ADMIN_LOT_QUARANTINE: "Lot mis en quarantaine",
  ADMIN_LOT_RESTORED: "Lot rétabli",
  CUSTOMER_RETURN_QUARANTINE: "Retour client placé en quarantaine (non vendable)",
};

function renderQuarantinedReturns() {
  quarantinedReturnCount.textContent = String(quarantinedReturns.length);
  quarantinedReturnList.replaceChildren(...quarantinedReturns.map((item) => {
    const card = document.createElement("article");
    card.className = "record-card pharmacy-review-card";
    card.append(text("div", "record-card__head", `${item.productName || "Produit pharmacie"} · quarantaine`));
    card.append(text("p", "record-card__meta", `Commande ${item.orderNumber || item.orderId || "référence indisponible"} · ${item.quantity} unité(s) isolée(s)`));
    card.append(text("p", "record-card__meta", `Produit ${item.productId || "référence indisponible"} · ${formatAlertTime(item.createdAt)}`));
    card.append(text("p", "record-card__meta", `Motif : ${item.reason || "non enregistré"}`));
    card.append(text("p", "record-card__meta", "État : non vendable; aucun bouton de réintégration au stock n’est disponible."));
    return card;
  }));
  quarantinedReturnEmpty.hidden = quarantinedReturns.length > 0 || quarantinedReturnsHaveMore;
  quarantinedReturnMoreButton.hidden = !quarantinedReturnsHaveMore;
  quarantinedReturnMoreButton.disabled = quarantinedReturnsBusy;
}

async function loadQuarantinedReturns(user, append = false) {
  if (!user || quarantinedReturnsBusy) return;
  const sequence = ++quarantinedReturnsRequestSequence;
  const cursor = append ? quarantinedReturnsCursor : "";
  quarantinedReturnsBusy = true;
  quarantinedReturnLoading.hidden = false;
  quarantinedReturnMessage.hidden = true;
  if (!append) { quarantinedReturns = []; quarantinedReturnsCursor = ""; quarantinedReturnsHaveMore = false; renderQuarantinedReturns(); }
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyQuarantinedReturns", "GET", undefined, cursor ? { cursor } : undefined);
    if (activeUser !== user || quarantinedReturnsRequestSequence !== sequence) return;
    const page = Array.isArray(response.returns) ? response.returns : [];
    quarantinedReturns = append ? quarantinedReturns.concat(page) : page;
    quarantinedReturnsCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    quarantinedReturnsHaveMore = response.hasMore === true && Boolean(quarantinedReturnsCursor);
    renderQuarantinedReturns();
  } catch (error) {
    if (activeUser === user && quarantinedReturnsRequestSequence === sequence) {
      quarantinedReturnMessage.textContent = error instanceof NexaAdminError ? error.message : "Les retours en quarantaine ne sont pas accessibles.";
      quarantinedReturnMessage.hidden = false;
      quarantinedReturnMessage.classList.add("message--error");
    }
  } finally {
    if (quarantinedReturnsRequestSequence === sequence) {
      quarantinedReturnsBusy = false;
      quarantinedReturnLoading.hidden = true;
      renderQuarantinedReturns();
    }
  }
}

function renderMovements() {
  movementsCount.textContent = String(stockMovements.length);
  movementsList.replaceChildren(...stockMovements.map((movement) => {
    const card = document.createElement("article");
    card.className = "record-card";
    const timestamp = movement.createdAt ? new Date(movement.createdAt).toLocaleString("fr-HT", { dateStyle: "medium", timeStyle: "short" }) : "Date inconnue";
    card.append(text("strong", "", movementLabels[movement.movementType] || movement.movementType || "Mouvement de stock"));
    card.append(text("p", "record-card__meta", `Produit ${movement.productId || "inconnu"}${movement.lotNumber ? ` · Lot ${movement.lotNumber}` : ""}${movement.orderId ? ` · Commande ${movement.orderId}` : ""}`));
    card.append(text("p", "record-card__meta", `${movement.direction || "—"} ${movement.quantity} · ${timestamp}${movement.actorUid ? ` · Acteur ${movement.actorUid}` : ""}`));
    if (movement.reason) card.append(text("p", "record-card__meta", `Motif : ${movement.reason}`));
    return card;
  }));
  movementsEmpty.hidden = stockMovements.length > 0 || movementsHaveMore;
  movementsMoreButton.hidden = !movementsHaveMore;
}

async function loadInventoryAdmin(user, append = false) {
  if (!user || inventoryBusy) return;
  const sequence = ++inventoryRequestSequence;
  inventoryBusy = true;
  inventoryLoading.hidden = false;
  setInventoryMessage("");
  renderInventory();
  if (!append) {
    inventoryProducts = [];
    inventoryAlerts = [];
    globalAlertCounts = null;
    globalAlertCount = 0;
    alertScanStatus.textContent = "";
    alertScanStatus.classList.remove("message--error");
    inventoryCursor = "";
    inventoryHasMore = false;
    inventoryTotal = 0;
    renderInventory();
  }
  try {
    const query = append && inventoryCursor ? { cursor: inventoryCursor } : undefined;
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyInventory", "GET", undefined, query);
    if (sequence !== inventoryRequestSequence || activeUser !== user) return;
    const pageProducts = Array.isArray(response.products) ? response.products : [];
    const pageAlerts = Array.isArray(response.alerts) ? response.alerts : [];
    inventoryProducts = append ? inventoryProducts.concat(pageProducts) : pageProducts;
    inventoryAlerts = append ? inventoryAlerts.concat(pageAlerts) : pageAlerts;
    inventoryCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    inventoryHasMore = response.hasMore === true && Boolean(inventoryCursor);
    inventoryTotal = Number.isSafeInteger(response.totalProducts) && response.totalProducts >= 0 ? response.totalProducts : inventoryProducts.length;
    renderInventory();
  } catch (error) {
    if (sequence === inventoryRequestSequence && activeUser === user) setInventoryMessage(error instanceof NexaAdminError ? error.message : "L’inventaire et les alertes ne sont pas accessibles.", true);
  } finally {
    if (sequence === inventoryRequestSequence) {
      inventoryBusy = false;
      inventoryLoading.hidden = true;
      renderInventory();
    }
  }
}

async function scanAllInventoryAlerts(user) {
  if (!user || inventoryBusy || alertScanBusy) return;
  const sequence = ++alertScanSequence;
  alertScanBusy = true;
  alertScanStatus.textContent = "Analyse et mise à jour des alertes de tout l’inventaire en cours…";
  alertScanStatus.classList.remove("message--error");
  renderInventory();
  render();
  const collectedCounts = {};
  let cursor = "";
  let scannedProducts = 0;
  let totalAlertCount = 0;
  try {
    while (true) {
      if (sequence !== alertScanSequence || activeUser !== user) return;
      const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyAlerts", "POST", { action: "SCAN_PAGE", ...(cursor ? { cursor } : {}) });
      if (sequence !== alertScanSequence || activeUser !== user) return;
      if (!response.alertCounts || typeof response.alertCounts !== "object" || Array.isArray(response.alertCounts) ||
        !Number.isSafeInteger(response.totalAlertCount) || response.totalAlertCount < 0 ||
        !Number.isSafeInteger(response.scannedProducts) || response.scannedProducts < 0) {
        throw new NexaAdminError("invalid-inventory-alert-response", "La réponse d’analyse de stock n’est pas valide.", 502);
      }
      let pageAlertCount = 0;
      for (const [type, countValue] of Object.entries(response.alertCounts)) {
        if (!/^(?:[A-Z_]+|EXPIRING_LOT_\d+)$/.test(type) || !Number.isSafeInteger(countValue) || countValue < 0) {
          throw new NexaAdminError("invalid-inventory-alert-response", "Les totaux d’alertes de stock ne sont pas valides.", 502);
        }
        collectedCounts[type] = (collectedCounts[type] || 0) + countValue;
        pageAlertCount += countValue;
      }
      if (pageAlertCount !== response.totalAlertCount) {
        throw new NexaAdminError("invalid-inventory-alert-response", "Les totaux d’alertes de stock ne concordent pas.", 502);
      }
      totalAlertCount += response.totalAlertCount;
      scannedProducts += response.scannedProducts;
      alertScanStatus.textContent = `Analyse en cours : ${scannedProducts} produit(s) parcouru(s)…`;
      const hasMore = response.hasMore === true;
      const nextCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
      if (!hasMore) break;
      if (!nextCursor || nextCursor === cursor || response.scannedProducts === 0) {
        throw new NexaAdminError("invalid-inventory-alert-cursor", "L’analyse est interrompue car la pagination du stock n’a pas progressé.", 502);
      }
      cursor = nextCursor;
      await new Promise((resolve) => window.setTimeout(resolve, 1_050));
    }
    if (sequence !== alertScanSequence || activeUser !== user) return;
    globalAlertCounts = collectedCounts;
    globalAlertCount = totalAlertCount;
    alertScanStatus.textContent = scannedProducts === 0
      ? "Aucun produit pharmacie à analyser."
      : `Analyse terminée : ${scannedProducts} produit(s), ${globalAlertCount} alerte(s) active(s) synchronisée(s) dans tout l’inventaire.`;
    alertScanStatus.classList.remove("message--error");
    renderInventory();
    await loadPersistentAlerts(user);
  } catch (error) {
    if (sequence === alertScanSequence && activeUser === user) {
      alertScanStatus.textContent = error instanceof NexaAdminError ? error.message : "L’analyse complète des alertes n’a pas abouti.";
      alertScanStatus.classList.add("message--error");
    }
  } finally {
    if (sequence === alertScanSequence) {
      alertScanBusy = false;
      renderInventory();
      render();
    }
  }
}

async function loadStockMovementsAdmin(user, append = false) {
  if (!user) return;
  const sequence = ++movementsRequestSequence;
  movementsLoading.hidden = false;
  setMovementsMessage("");
  if (!append) {
    stockMovements = [];
    movementsCursor = "";
    movementsHaveMore = false;
    renderMovements();
  }
  try {
    const query = append && movementsCursor ? { cursor: movementsCursor } : undefined;
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyStockMovements", "GET", undefined, query);
    if (sequence !== movementsRequestSequence || activeUser !== user) return;
    const page = Array.isArray(response.movements) ? response.movements : [];
    stockMovements = append ? stockMovements.concat(page) : page;
    movementsCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    movementsHaveMore = response.hasMore === true && Boolean(movementsCursor);
    renderMovements();
  } catch (error) {
    if (sequence === movementsRequestSequence && activeUser === user) setMovementsMessage(error instanceof NexaAdminError ? error.message : "Les mouvements de stock ne sont pas accessibles.", true);
  } finally {
    if (sequence === movementsRequestSequence) movementsLoading.hidden = true;
  }
}

async function setPharmacyLotStatus(product, lot, action, reason) {
  if (!activeUser || inventoryBusy || alertScanBusy) return;
  const user = activeUser;
  inventoryBusy = true;
  setInventoryMessage("");
  renderInventory();
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminPharmacyInventory", "POST", {
      productId: product.id,
      lotNumber: lot.lotNumber,
      action,
      reason,
    });
    setInventoryMessage(result.alreadyApplied ? "Cet état était déjà enregistré." : action === "quarantine" ? "Lot mis en quarantaine et mouvement journalisé." : "Lot rétabli et mouvement journalisé.");
    inventoryBusy = false;
    await Promise.all([loadInventoryAdmin(user, false), loadStockMovementsAdmin(user, false)]);
  } catch (error) {
    setInventoryMessage(error instanceof NexaAdminError ? error.message : "La décision sur le lot n’a pas été enregistrée.", true);
  } finally {
    inventoryBusy = false;
    renderInventory();
  }
}

async function decide(product, action, reason = "") {
  if (!activeUser || busy || alertScanBusy) return;
  busy = true;
  setMessage("");
  try {
    const result = await requestNexaAdminFunction(activeUser, "nexaAdminPharmacyProducts", "POST", { productId: product.id, action, reason });
    setMessage(action === "PUBLISH" ? "Produit publié dans le catalogue." : action === "REQUEST_CORRECTION" ? "La correction est demandée au partenaire." : "Produit refusé.");
    products = products.filter((item) => item.id !== product.id);
    render();
    if (result.publicationStatus === "PUBLISHED") await loadPharmacyAdmin(activeUser, true);
  } catch (error) {
    setMessage(error instanceof NexaAdminError ? error.message : "La décision n’a pas pu être enregistrée.", true);
  } finally { busy = false; render(); }
}

function renderProduct(product) {
  const card = document.createElement("article");
  card.className = "record-card pharmacy-review-card";
  const heading = document.createElement("div");
  heading.className = "record-card__head";
  const title = document.createElement("div");
  title.append(text("h3", "", `${product.name} · ${product.dosage}`), text("p", "record-card__meta", `${product.dci} · ${product.route || "Voie à préciser"} · ${product.pharmaceuticalForm} · ${product.therapeuticClass}`));
  heading.append(title, text("span", "record-card__status", statusCopy(product.publicationStatus)));
  card.append(heading);
  card.append(text("p", "record-card__meta", `Pharmacie : ${product.providerUid} · Fabricant : ${product.manufacturer || "Non indiqué"} · Prix : ${money(product.price)}`));
  card.append(text("p", "record-card__meta", `Catégorie : ${product.regulatoryCategory} · Ordonnance : ${product.prescriptionRequired ? "requise" : "non requise"} · Froid : ${product.coldChainRequired ? "oui" : "non"}`));
  card.append(text("p", "record-card__meta", `Remise : ${product.deliveryMode === "both" ? "retrait et livraison" : product.deliveryMode === "delivery" ? "livraison" : "retrait"} · Stock total ${product.stock} · Réservé ${product.reservedStock} · Disponible ${product.availableStock}`));
  if (product.publicDescription) card.append(text("p", "record-card__meta", product.publicDescription));
  if (Array.isArray(product.deliveryZones) && product.deliveryZones.length) {
    card.append(text("p", "record-card__meta", `Zones : ${product.deliveryZones.filter((zone) => zone.active).map((zone) => `${zone.department} / ${zone.commune} · ${money(zone.feeHTG)} · ${zone.etaLabel}`).join("; ") || "Aucune zone active"}`));
  }
  const lotList = document.createElement("ul");
  lotList.className = "pharmacy-review-lots";
  (Array.isArray(product.lots) ? product.lots : []).forEach((lot) => lotList.append(text("li", "", `Lot ${lot.lotNumber} · expire ${lot.expirationDate} · stock ${lot.quantityAvailable} · réservé ${lot.reservedQuantity} · ${lot.status}`)));
  if (lotList.childElementCount) card.append(lotList);
  const reason = document.createElement("textarea");
  reason.maxLength = 500;
  reason.minLength = 5;
  reason.rows = 2;
  reason.placeholder = "Motif obligatoire pour demander une correction ou refuser la fiche";
  reason.setAttribute("aria-label", `Motif de revue du produit ${product.name}`);
  card.append(reason);
  const actions = document.createElement("div");
  actions.className = "form-actions";
  const publish = text("button", "button button--primary", "Publier");
  publish.type = "button";
  publish.disabled = busy || alertScanBusy;
  publish.addEventListener("click", () => { void decide(product, "PUBLISH"); });
  const correction = text("button", "button button--secondary", "Demander une correction");
  correction.type = "button";
  correction.disabled = busy || alertScanBusy;
  correction.addEventListener("click", () => {
    if (reason.value.trim().length < 5) { setMessage("Indiquez un motif d’au moins cinq caractères.", true); reason.focus(); return; }
    void decide(product, "REQUEST_CORRECTION", reason.value.trim());
  });
  const reject = text("button", "button button--danger", "Refuser");
  reject.type = "button";
  reject.disabled = busy || alertScanBusy;
  reject.addEventListener("click", () => {
    if (reason.value.trim().length < 5) { setMessage("Indiquez un motif d’au moins cinq caractères.", true); reason.focus(); return; }
    void decide(product, "REJECT", reason.value.trim());
  });
  actions.append(publish, correction, reject);
  card.append(actions);
  return card;
}

function render() {
  count.textContent = String(products.length);
  count.setAttribute("aria-label", productsHasMore
    ? products.length + " produits à examiner affichés; d’autres fiches restent à charger"
    : products.length + " produits à examiner dans la file");
  list.replaceChildren(...products.map(renderProduct));
  empty.textContent = productsHasMore
    ? "Aucun produit chargé. Chargez la suite de la file pour poursuivre l’examen."
    : "Aucun produit à examiner.";
  empty.hidden = products.length > 0;
  productMoreButton.hidden = !productsHasMore;
  productMoreButton.disabled = productsLoadingMore || busy;
}

async function loadMoreProducts() {
  const user = activeUser;
  const cursor = productsCursor;
  const sequence = productsRequestSequence;
  if (!user || !cursor || !productsHasMore || productsLoadingMore || busy) return;

  productsLoadingMore = true;
  productMoreButton.disabled = true;
  productMoreStatus.hidden = false;
  productMoreStatus.textContent = "Chargement des produits suivants…";
  productMoreStatus.classList.remove("message--error");
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyProducts", "GET", undefined, { cursor });
    if (activeUser !== user || productsRequestSequence !== sequence || productsCursor !== cursor) return;
    const page = Array.isArray(response.products) ? response.products : [];
    const uniqueProducts = new Map(products.map((product) => [product.id, product]));
    for (const product of page) uniqueProducts.set(product.id, product);
    products = [...uniqueProducts.values()];
    productsCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    productsHasMore = response.hasMore === true && Boolean(productsCursor);
    render();
    productMoreStatus.textContent = productsHasMore
      ? page.length + " fiches supplémentaires chargées."
      : "Toutes les fiches en attente ont été chargées.";
  } catch (error) {
    if (activeUser === user && productsRequestSequence === sequence) {
      productMoreStatus.textContent = error instanceof NexaAdminError ? error.message : "La suite des fiches pharmacie n’est pas accessible.";
      productMoreStatus.classList.add("message--error");
    }
  } finally {
    if (activeUser === user && productsRequestSequence === sequence) {
      productsLoadingMore = false;
      render();
    }
  }
}

export async function loadPharmacyAdmin(user, preserveMessage = false) {
  if (alertScanBusy) {
    alertScanSequence += 1;
    alertScanBusy = false;
    alertScanStatus.textContent = "Analyse interrompue pendant l’actualisation du dashboard.";
    alertScanStatus.classList.remove("message--error");
    renderInventory();
    render();
  }
  activeUser = user;
  if (!user) return;
  const sequence = ++productsRequestSequence;
  products = [];
  productsCursor = "";
  productsHasMore = false;
  productsLoadingMore = false;
  productMoreButton.hidden = true;
  productMoreButton.disabled = true;
  productMoreStatus.hidden = true;
  productMoreStatus.textContent = "";
  list.replaceChildren();
  count.textContent = "—";
  empty.hidden = true;
  loading.hidden = false;
  if (!preserveMessage) setMessage("");
  try {
    const response = await requestNexaAdminFunction(user, "nexaAdminPharmacyProducts");
    if (activeUser !== user || productsRequestSequence !== sequence) return;
    products = Array.isArray(response.products) ? response.products : [];
    productsCursor = typeof response.nextCursor === "string" ? response.nextCursor : "";
    productsHasMore = response.hasMore === true && Boolean(productsCursor);
    render();
  } catch (error) {
    if (activeUser === user && productsRequestSequence === sequence) {
      setMessage(error instanceof NexaAdminError ? error.message : "Les fiches pharmacie ne peuvent pas être chargées.", true);
    }
  } finally {
    if (productsRequestSequence === sequence) loading.hidden = true;
  }
  if (activeUser !== user) return;
  await Promise.all([loadPharmacyStockSettings(user), loadInventoryAdmin(user), loadStockMovementsAdmin(user), loadPersistentAlerts(user), loadQuarantinedReturns(user)]);
}

export function clearPharmacyAdmin() {
  productsRequestSequence += 1;
  inventoryRequestSequence += 1;
  movementsRequestSequence += 1;
  quarantinedReturnsRequestSequence += 1;
  alertScanSequence += 1;
  persistentAlertRequestSequence += 1;
  activeUser = null;
  busy = false;
  products = [];
  productsCursor = "";
  productsHasMore = false;
  productsLoadingMore = false;
  inventoryProducts = [];
  inventoryAlerts = [];
  globalAlertCounts = null;
  globalAlertCount = 0;
  inventoryCursor = "";
  inventoryHasMore = false;
  inventoryTotal = 0;
  stockMovements = [];
  quarantinedReturns = [];
  quarantinedReturnsCursor = "";
  quarantinedReturnsHaveMore = false;
  quarantinedReturnsBusy = false;
  movementsCursor = "";
  movementsHaveMore = false;
  inventoryBusy = false;
  stockSettingsBusy = false;
  alertScanBusy = false;
  persistedAlerts = [];
  persistedAlertCursor = "";
  persistedAlertsHaveMore = false;
  persistentAlertBusy = false;
  list.replaceChildren();
  count.textContent = "0";
  productMoreButton.hidden = true;
  productMoreButton.disabled = true;
  productMoreStatus.hidden = true;
  productMoreStatus.textContent = "";
  loading.hidden = true;
  empty.hidden = false;
  setMessage("");
  inventoryList.replaceChildren();
  inventoryCount.textContent = "0";
  inventoryLoading.hidden = true;
  inventoryEmpty.hidden = false;
  inventoryMoreButton.hidden = true;
  alertList.replaceChildren();
  alertSummary.replaceChildren();
  alertSummary.hidden = true;
  alertsEmpty.hidden = false;
  alertScanButton.disabled = false;
  alertScanStatus.textContent = "";
  alertScanStatus.classList.remove("message--error");
  setInventoryMessage("");
  stockSettingsInput.value = "";
  stockSettingsSaveButton.disabled = false;
  setStockSettingsMessage("");
  persistentAlertList.replaceChildren();
  persistentAlertCount.textContent = "0";
  persistentAlertLoading.hidden = true;
  persistentAlertEmpty.hidden = false;
  persistentAlertMoreButton.hidden = true;
  persistentAlertMoreButton.disabled = false;
  persistentAlertStatus.disabled = false;
  setPersistentAlertMessage("");
  movementsList.replaceChildren();
  movementsCount.textContent = "0";
  movementsLoading.hidden = true;
  movementsEmpty.hidden = false;
  movementsMoreButton.hidden = true;
  setMovementsMessage("");
  quarantinedReturnList.replaceChildren();
  quarantinedReturnCount.textContent = "0";
  quarantinedReturnLoading.hidden = true;
  quarantinedReturnEmpty.hidden = false;
  quarantinedReturnMoreButton.hidden = true;
  quarantinedReturnMessage.textContent = "";
  quarantinedReturnMessage.hidden = true;
}

inventoryMoreButton.addEventListener("click", () => { if (activeUser) void loadInventoryAdmin(activeUser, true); });
productMoreButton.addEventListener("click", () => { void loadMoreProducts(); });
movementsMoreButton.addEventListener("click", () => { if (activeUser) void loadStockMovementsAdmin(activeUser, true); });
quarantinedReturnMoreButton.addEventListener("click", () => { if (activeUser) void loadQuarantinedReturns(activeUser, true); });
alertScanButton.addEventListener("click", () => { if (activeUser) void scanAllInventoryAlerts(activeUser); });
persistentAlertMoreButton.addEventListener("click", () => { if (activeUser) void loadPersistentAlerts(activeUser, true); });
persistentAlertStatus.addEventListener("change", () => { if (activeUser) void loadPersistentAlerts(activeUser); });
stockSettingsForm.addEventListener("submit", savePharmacyStockSettings);
