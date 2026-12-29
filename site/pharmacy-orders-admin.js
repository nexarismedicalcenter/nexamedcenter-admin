import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#pharmacy-orders-admin-panel");
const list = document.querySelector("#pharmacy-orders-list");
const count = document.querySelector("#pharmacy-orders-count");
const message = document.querySelector("#pharmacy-orders-message");
const loading = document.querySelector("#pharmacy-orders-loading");
const empty = document.querySelector("#pharmacy-orders-empty");
const reloadButton = document.querySelector("#pharmacy-orders-reload");
const moreButton = document.querySelector("#pharmacy-orders-more");
const filterForm = document.querySelector("#pharmacy-orders-filter");
const fromInput = document.querySelector("#pharmacy-orders-from");
const toInput = document.querySelector("#pharmacy-orders-to");
const clearFilterButton = document.querySelector("#pharmacy-orders-clear-filter");

let adminUser = null;
let cursor = "";
let hasMore = false;
let loadingPage = false;
let loadedCount = 0;
let generation = 0;
let allowPartialRefunds = false;
let activePeriod = { from: "", to: "" };
const detailCache = new Map();

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function setMessage(value, isError = false) {
  message.textContent = value || "";
  message.hidden = !value;
  message.classList.toggle("message--error", isError);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince" }).format(date)
    : "Date non disponible";
}

function formatCalendarDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeZone: "America/Port-au-Prince" }).format(date)
    : value;
}

function formatMoney(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) return "Montant indisponible";
  return `${new Intl.NumberFormat("fr-HT", { maximumFractionDigits: 0 }).format(amount)} HTG`;
}

function readable(value) {
  return String(value || "INCONNU").replace(/[_-]+/g, " ").toLocaleLowerCase("fr-HT");
}

function paymentMethod(value) {
  if (value === "MONCASH") return "MonCash";
  if (value === "SMART_WALLET") return "Wallet NEXA";
  if (value === "FREE") return "Gratuit";
  return readable(value);
}

function refundStatus(order) {
  const parts = [order.refundStatus, order.refundMethod, order.requestedRefundMethod].filter(Boolean).map(readable);
  return parts.length ? ` · Remboursement : ${parts.join(" / ")}` : "";
}

function refundLink(order) {
  if (order.refundRequired !== true) return null;
  const cashRequested = order.requestedRefundMethod === "CASH_MANUAL";
  const link = element("a", "button button--secondary pharmacy-admin-order__refund-link", cashRequested
    ? "Examiner l’incident de remboursement manuel"
    : "Examiner le crédit Wallet demandé");
  link.href = cashRequested ? "#alerts-title" : "#wallet-title";
  return link;
}

function attachPartialRefundControls(card, order) {
  const serviceAmount = Number(order.amount);
  const refundedAmount = Number(order.refundedAmount) || 0;
  const remainingAmount = serviceAmount - refundedAmount;
  if (order.paymentStatus !== "PAID" || order.settlementStatus !== "CONFIRMED" || order.refundRequired === true ||
    !Number.isSafeInteger(serviceAmount) || serviceAmount <= 0 || !Number.isSafeInteger(refundedAmount) || refundedAmount < 0 || remainingAmount <= 0) return;
  const section = element("section", "diagnostic-admin-refund");
  section.append(element("h4", "", "Remboursement partiel du prix du service"));
  section.append(element("p", "record-card__meta", `Solde remboursable : ${formatMoney(remainingAmount)}. Les frais de transaction restent à NEXARIS.`));
  const amountLabel = element("label", "", "Montant à rembourser (HTG)");
  const amountInput = document.createElement("input");
  amountInput.type = "number"; amountInput.min = "1"; amountInput.max = String(remainingAmount); amountInput.step = "1"; amountInput.inputMode = "numeric"; amountInput.required = true;
  amountInput.setAttribute("aria-label", "Montant du remboursement partiel en HTG");
  amountLabel.append(amountInput);
  const methodLabel = element("label", "", "Mode de remboursement");
  const method = document.createElement("select");
  method.innerHTML = '<option value="NEXA_WALLET">Créditer le Wallet NEXA</option><option value="CASH_MANUAL">Espèces remises manuellement</option>';
  methodLabel.append(method);
  const receiptLabel = element("label", "", "Référence du reçu obligatoire");
  const receipt = document.createElement("input"); receipt.type = "text"; receipt.minLength = 4; receipt.maxLength = 120; receipt.required = true;
  receiptLabel.append(receipt); receiptLabel.hidden = true;
  const reasonLabel = element("label", "", "Motif obligatoire (8 caractères minimum)");
  const reason = document.createElement("textarea"); reason.rows = 2; reason.minLength = 8; reason.maxLength = 500; reason.required = true;
  reasonLabel.append(reason);
  const confirmLabel = element("label", "diagnostic-admin-refund__confirm");
  const confirm = document.createElement("input"); confirm.type = "checkbox";
  const confirmText = element("span", "", "Je confirme qu’aucun remboursement externe n’a déjà été effectué.");
  confirmLabel.append(confirm, confirmText);
  const status = element("p", "message"); status.hidden = true;
  const submit = element("button", "button button--secondary", "Enregistrer le remboursement"); submit.type = "button";
  const historyButton = element("button", "button", "Afficher l’historique des remboursements partiels"); historyButton.type = "button";
  const history = element("div", "diagnostic-admin-refund__history"); history.hidden = true;
  section.append(amountLabel, methodLabel, receiptLabel, reasonLabel, confirmLabel, submit, historyButton, status, history);
  historyButton.addEventListener("click", async () => {
    if (!adminUser || historyButton.disabled) return;
    const user = adminUser; const currentGeneration = generation;
    historyButton.disabled = true; history.hidden = false; history.replaceChildren(element("p", "loading", "Chargement de l’historique…"));
    try {
      const payload = await requestNexaAdminFunction(user, "nexaAdminPartialServiceRefunds", "GET", undefined, { resourceType: "pharmacy-order", resourceId: order.id });
      if (adminUser !== user || currentGeneration !== generation) return;
      const entries = Array.isArray(payload.refunds) ? payload.refunds : [];
      history.replaceChildren(...(entries.length ? entries.map((refund) => {
        const row = element("article", "record-card");
        row.append(element("strong", "", `${formatMoney(refund.amount)} · ${refund.refundMethod === "CASH_MANUAL" ? "Espèces remises" : "Wallet NEXA"}`));
        row.append(element("p", "record-card__meta", `${formatDate(refund.createdAt)} · ${refund.reason || "Motif non enregistré"}${refund.receiptReference ? ` · Reçu ${refund.receiptReference}` : ""}`));
        return row;
      }) : [element("p", "record-card__meta", "Aucun remboursement partiel consigné pour cette commande.")]));
    } catch (error) {
      if (adminUser === user && currentGeneration === generation) history.replaceChildren(element("p", "message message--error", error instanceof Error ? error.message : "L’historique n’est pas accessible."));
    } finally {
      if (adminUser === user && currentGeneration === generation) historyButton.disabled = false;
    }
  });
  method.addEventListener("change", () => {
    const cash = method.value === "CASH_MANUAL";
    receiptLabel.hidden = !cash; receipt.required = cash;
    confirmText.textContent = cash ? "Je confirme que les espèces ont déjà été remises et que le reçu indiqué est exact." : "Je confirme qu’aucun remboursement externe n’a déjà été effectué.";
  });
  submit.addEventListener("click", async () => {
    if (!adminUser || submit.disabled) return;
    const amount = Number(amountInput.value);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > remainingAmount || reason.value.trim().length < 8 || !confirm.checked ||
      (method.value === "CASH_MANUAL" && receipt.value.trim().length < 4)) {
      status.textContent = "Vérifiez le montant, le motif, la confirmation et le reçu en espèces."; status.hidden = false; status.classList.add("message--error"); return;
    }
    const user = adminUser; const currentGeneration = generation;
    if (!section.dataset.requestId) section.dataset.requestId = crypto.randomUUID();
    submit.disabled = true; status.textContent = "Enregistrement du remboursement…"; status.hidden = false; status.classList.remove("message--error");
    try {
      const result = await requestNexaAdminFunction(user, "nexaAdminPartialServiceRefunds", "POST", {
        resourceType: "pharmacy-order", resourceId: order.id, amount, reason: reason.value.trim(), refundMethod: method.value,
        ...(method.value === "CASH_MANUAL" ? { receiptReference: receipt.value.trim() } : {}), requestId: section.dataset.requestId, confirmAction: true,
      });
      if (adminUser !== user || currentGeneration !== generation) return;
      section.dataset.requestId = "";
      status.textContent = result.alreadyProcessed ? "Cette demande était déjà enregistrée." : `Remboursement consigné. Solde restant : ${formatMoney(Number(result.remainingAmount) || 0)}.`;
      void loadPage(true);
    } catch (error) {
      if (adminUser === user && currentGeneration === generation) { status.textContent = error instanceof Error ? error.message : "Le remboursement n’a pas pu être enregistré."; status.hidden = false; status.classList.add("message--error"); }
    } finally {
      if (adminUser === user && currentGeneration === generation) submit.disabled = false;
    }
  });
  card.append(section);
}

function attachQuarantineReturnControls(row, detail, item) {
  const order = detail.order || {};
  const returned = Number(item.returnedQuantity) || 0;
  const returnable = Number(item.returnableQuantity) || 0;
  if (returned > 0) row.append(element("p", "record-card__meta", `${returned} unité(s) déjà placée(s) en quarantaine; elles ne reviennent pas au stock vendable.`));
  if (order.status !== "COMPLETED" || order.paymentStatus !== "PAID" || order.settlementStatus !== "CONFIRMED" || returnable <= 0) return;
  const controls = element("div", "pharmacy-admin-order__return");
  controls.append(element("p", "record-card__meta", `Retour possible : jusqu’à ${returnable} unité(s). Toute unité retournée sera isolée en quarantaine et ne sera pas remise en vente.`));
  const quantityLabel = element("label", "", "Quantité retournée");
  const quantity = document.createElement("input"); quantity.type = "number"; quantity.min = "1"; quantity.max = String(returnable); quantity.step = "1"; quantity.required = true;
  quantityLabel.append(quantity);
  const reasonLabel = element("label", "", "Motif du retour (8 caractères minimum)");
  const reason = document.createElement("textarea"); reason.rows = 2; reason.minLength = 8; reason.maxLength = 500; reason.required = true;
  reasonLabel.append(reason);
  const status = element("p", "message"); status.hidden = true;
  const submit = element("button", "button button--danger", "Enregistrer le retour en quarantaine"); submit.type = "button";
  controls.append(quantityLabel, reasonLabel, submit, status);
  submit.addEventListener("click", async () => {
    if (!adminUser || submit.disabled) return;
    const amount = Number(quantity.value);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > returnable || reason.value.trim().length < 8) {
      status.textContent = "Vérifiez la quantité et le motif du retour."; status.hidden = false; status.classList.add("message--error"); return;
    }
    const user = adminUser; const currentGeneration = generation;
    if (!controls.dataset.requestId) controls.dataset.requestId = crypto.randomUUID();
    submit.disabled = true; status.textContent = "Enregistrement du retour en quarantaine…"; status.hidden = false; status.classList.remove("message--error");
    try {
      await requestNexaAdminFunction(user, "nexaAdminPharmacyOrders", "POST", {
        action: "RETURN_QUARANTINE", orderId: order.id, itemIndex: item.lineIndex, quantity: amount, reason: reason.value.trim(), requestId: controls.dataset.requestId,
      });
      if (adminUser !== user || currentGeneration !== generation) return;
      controls.dataset.requestId = "";
      status.textContent = "Retour enregistré en quarantaine. La quantité vendable n’a pas été augmentée.";
      void loadPage(true);
    } catch (error) {
      if (adminUser === user && currentGeneration === generation) { status.textContent = error instanceof Error ? error.message : "Le retour n’a pas pu être enregistré."; status.hidden = false; status.classList.add("message--error"); }
    } finally {
      if (adminUser === user && currentGeneration === generation) submit.disabled = false;
    }
  });
  row.append(controls);
}

function renderHistory(events) {
  const section = document.createElement("section");
  section.className = "pharmacy-admin-order__history";
  section.append(element("h4", "", "Historique des changements"));
  const history = document.createElement("ol");
  history.className = "pharmacy-admin-order__event-list";
  for (const event of Array.isArray(events) ? events : []) {
    const row = document.createElement("li");
    row.className = "record-card";
    const transition = [event.fromStatus, event.toStatus].filter(Boolean).map(readable).join(" → ");
    row.append(element("strong", "", readable(event.action) || "Mise à jour"));
    row.append(element("p", "record-card__meta", `${transition || "État non précisé"} · ${event.actorType || "NEXA"} · ${formatDate(event.createdAt)}`));
    history.append(row);
  }
  if (!history.childElementCount) history.append(element("li", "record-card__meta", "Aucun événement enregistré."));
  section.append(history);
  return section;
}

function renderPrescriptionAudit(audit) {
  const labels = {
    NOT_REQUIRED: "Aucun article de la commande ne requiert d’ordonnance.",
    MISSING_LINK: "Un ou plusieurs articles exigent une ordonnance, mais aucun lien valide n’est enregistré.",
    NOT_FOUND: "L’ordonnance liée est introuvable.",
    OWNER_MISMATCH: "Le lien ne correspond pas au patient de la commande. Une revue est nécessaire.",
    TIME_UNVERIFIABLE: "Les dates enregistrées ne permettent pas de confirmer la situation au moment de la commande.",
    NOT_VALIDATED_AT_ORDER: "La validation de l’ordonnance à la date de commande n’est pas confirmée.",
    EXPIRED_AT_ORDER: "L’ordonnance était expirée à la date de commande.",
    LINE_LINK_MISMATCH: "Une ou plusieurs lignes de commande ne correspondent pas à une ligne disponible dans l’ordonnance.",
    QUANTITY_EXCEEDED: "La quantité commandée dépasse la quantité prescrite.",
    MATCHED_AT_ORDER: "Ordonnance validée à la commande; les références de lignes et les quantités concordent. Toute date d’expiration enregistrée est contrôlée à cette date.",
  };
  const statusLabels = { DRAFT: "brouillon", VALIDATED: "validée", REPLACED: "remplacée", UNKNOWN: "inconnu" };
  const section = document.createElement("section");
  section.className = "pharmacy-admin-order__history";
  section.append(element("h4", "", "Contrôle administratif du lien d’ordonnance"));
  section.append(element("p", "record-card__meta", labels[audit?.assessment] || "Le contrôle du lien d’ordonnance n’est pas disponible."));
  const required = Number.isSafeInteger(audit?.requiredLineCount) ? audit.requiredLineCount : 0;
  if (required > 0) {
    if (audit?.lineLinksChecked === true) {
      const matched = Number.isSafeInteger(audit?.matchedLineCount) ? audit.matchedLineCount : 0;
      section.append(element("p", "record-card__meta", "Références de lignes vérifiées : " + matched + "/" + required + ". Le contenu médical de l’ordonnance n’est pas affiché."));
    }
    const status = statusLabels[audit?.currentStatus];
    if (status && audit?.currentStatus !== "UNKNOWN") section.append(element("p", "record-card__meta", "État actuel de l’ordonnance : " + status + "."));
    if (audit?.replacedAfterOrder === true) {
      section.append(element("p", "record-card__meta", "L’ordonnance a été remplacée après la commande; le contrôle porte sur son état à la date de commande."));
    }
  }
  return section;
}

function renderDetail(detail) {
  const fragment = document.createDocumentFragment();
  const order = detail.order || {};
  fragment.append(element("p", "record-card__meta", `Statut : ${readable(order.status)} · Paiement : ${readable(order.paymentStatus)} · Règlement : ${readable(order.settlementStatus)} · Mode : ${paymentMethod(order.paymentMethod)}${allowPartialRefunds ? refundStatus(order) : ""}`));
  const area = [order.deliveryDepartment, order.deliveryCommune].filter(Boolean).join(" · ");
  fragment.append(element("p", "record-card__meta", `Remise : ${readable(order.deliveryMethod)}${area ? ` · Zone : ${area}` : ""}${order.deliveryFee ? ` · Frais de livraison : ${formatMoney(order.deliveryFee)}` : ""}`));
  fragment.append(element("p", "record-card__amount", `Articles : ${formatMoney(order.subtotal)} · Livraison : ${formatMoney(order.deliveryFee)} · Prix avant frais de transaction : ${formatMoney(order.amount)} · Frais : ${formatMoney(order.transactionFee)} · Total payé : ${formatMoney(order.totalAmount)}`));
  const itemsSection = document.createElement("section");
  itemsSection.className = "pharmacy-admin-order__items";
  itemsSection.append(element("h4", "", "Articles de la commande"));
  const items = document.createElement("ul");
  items.className = "pharmacy-admin-order__item-list";
  for (const item of Array.isArray(order.items) ? order.items : []) {
    const row = document.createElement("li");
    row.className = "record-card";
    const description = [item.dci, item.dosage, item.pharmaceuticalForm].filter(Boolean).join(" · ");
    row.append(element("strong", "", item.name || "Produit pharmacie"));
    if (description) row.append(element("p", "record-card__meta", description));
    row.append(element("p", "record-card__meta", `Quantité : ${item.quantity} · Prix unitaire : ${formatMoney(item.unitPrice)} · Ligne : ${formatMoney(item.lineTotal)}${item.prescriptionRequired ? " · Ordonnance requise" : ""}`));
    attachQuarantineReturnControls(row, detail, item);
    items.append(row);
  }
  if (!items.childElementCount) items.append(element("li", "record-card__meta", "Aucun article disponible dans la projection de commande."));
  itemsSection.append(items);
  fragment.append(renderPrescriptionAudit(detail.prescriptionAudit), itemsSection, renderHistory(detail.history));
  return fragment;
}

function renderOrder(order) {
  const card = element("article", "record-card pharmacy-admin-order");
  const heading = document.createElement("div");
  heading.className = "record-card__head";
  heading.append(element("h3", "", order.orderNumber || "Commande pharmacie"));
  heading.append(element("span", "record-card__status", readable(order.status)));
  card.append(heading);
  card.append(element("p", "record-card__meta", `${order.providerName || "Pharmacie NEXA"} · ${formatDate(order.createdAt)}`));
  card.append(element("p", "record-card__meta", `Paiement : ${readable(order.paymentStatus)} · Règlement : ${readable(order.settlementStatus)} · Mode : ${paymentMethod(order.paymentMethod)} · Remise : ${readable(order.deliveryMethod)}${allowPartialRefunds ? refundStatus(order) : ""}`));
  card.append(element("p", "record-card__amount", `${order.itemCount} article(s) · Montant avant frais : ${formatMoney(order.amount)} · Frais : ${formatMoney(order.transactionFee)} · Total payé : ${formatMoney(order.totalAmount)}`));
  if (allowPartialRefunds && Number(order.refundedAmount) > 0) card.append(element("p", "record-card__meta", `Remboursements déjà consignés : ${formatMoney(order.refundedAmount)} · ${readable(order.refundStatus)}`));
  if (allowPartialRefunds) attachPartialRefundControls(card, { ...order, kind: "pharmacy" });
  if (order.requiresPrescription) card.append(element("p", "record-card__meta", "Commande liée à une ordonnance NEXA. Le contenu de l’ordonnance n’est pas affiché ici."));
  const refundAction = allowPartialRefunds ? refundLink(order) : null;
  if (refundAction) card.append(refundAction);

  const detailId = `pharmacy-order-detail-${order.id}`;
  const detailButton = element("button", "button button--secondary", "Afficher les articles, le contrôle d’ordonnance et l’historique");
  detailButton.type = "button";
  detailButton.setAttribute("aria-expanded", "false");
  detailButton.setAttribute("aria-controls", detailId);
  const detailPanel = element("div", "pharmacy-admin-order__details");
  detailPanel.id = detailId;
  detailPanel.hidden = true;
  const cached = detailCache.get(order.id);
  if (cached) detailPanel.append(renderDetail(cached));

  detailButton.addEventListener("click", async () => {
    if (!adminUser) return;
    if (!detailPanel.hidden) {
      detailPanel.hidden = true;
      detailButton.setAttribute("aria-expanded", "false");
      detailButton.textContent = "Afficher les articles, le contrôle d’ordonnance et l’historique";
      return;
    }
    detailPanel.hidden = false;
    detailButton.setAttribute("aria-expanded", "true");
    detailButton.disabled = true;
    const user = adminUser;
    const requestGeneration = generation;
    try {
      let detail = detailCache.get(order.id);
      if (!detail) {
        detailPanel.replaceChildren(element("p", "loading", "Chargement des détails de commande…"));
        detail = await requestNexaAdminFunction(user, "nexaAdminPharmacyOrders", "POST", { action: "DETAIL", orderId: order.id });
        if (adminUser !== user || generation !== requestGeneration) return;
        detailCache.set(order.id, detail);
      }
      detailPanel.replaceChildren(renderDetail(detail));
      detailButton.textContent = "Masquer les articles, le contrôle d’ordonnance et l’historique";
    } catch (error) {
      if (adminUser === user && generation === requestGeneration) {
        detailPanel.replaceChildren(element("p", "message message--error", error instanceof Error ? error.message : "Les détails de commande ne sont pas accessibles."));
      }
    } finally {
      if (adminUser === user && generation === requestGeneration) detailButton.disabled = false;
    }
  });
  card.append(detailButton, detailPanel);
  return card;
}

async function loadPage(reset) {
  if (!adminUser || loadingPage) return;
  if (reset) {
    activePeriod = { from: fromInput?.value || "", to: toInput?.value || "" };
    generation += 1;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
    detailCache.clear();
    count.textContent = "0";
    empty.hidden = true;
    moreButton.hidden = true;
    list.replaceChildren();
    setMessage("");
  }
  const requestGeneration = generation;
  const user = adminUser;
  const requestCursor = reset ? "" : cursor;
  const requestPeriod = { ...activePeriod };
  loadingPage = true;
  root.setAttribute("aria-busy", "true");
  loading.hidden = false;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  try {
    const { from, to } = requestPeriod;
    if (Boolean(from) !== Boolean(to)) throw new Error("Choisissez les deux dates, ou effacez-les pour afficher tout l’historique.");
    const payload = await requestNexaAdminFunction(user, "nexaAdminPharmacyOrders", "POST", {
      action: "LIST",
      ...(requestCursor ? { cursor: requestCursor } : {}),
      ...(from && to ? { from, to } : {}),
    });
    if (adminUser !== user || requestGeneration !== generation) return;
    const orders = Array.isArray(payload.orders) ? payload.orders : [];
    const fragment = document.createDocumentFragment();
    for (const order of orders) fragment.append(renderOrder(order));
    list.append(fragment);
    loadedCount += orders.length;
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = payload.hasMore === true && Boolean(cursor);
    count.textContent = String(loadedCount);
    moreButton.hidden = !hasMore;
    empty.hidden = loadedCount > 0;
    const periodLabel = from && to ? ` pour la période du ${formatCalendarDate(from)} au ${formatCalendarDate(to)}` : "";
    setMessage(loadedCount ? `${loadedCount} commande(s) affichée(s)${periodLabel}.` : `Aucune commande pharmacie enregistrée${periodLabel}.`);
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) setMessage(error instanceof Error ? error.message : "Les commandes pharmacie ne sont pas accessibles.", true);
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loadingPage = false;
      root.removeAttribute("aria-busy");
      loading.hidden = true;
      reloadButton.disabled = false;
      moreButton.disabled = !hasMore;
    }
  }
}

export function loadPharmacyOrdersAdmin(user, { allowPartialRefunds: nextRefundPermission = false } = {}) {
  const nextUser = user || null;
  const nextAllowsRefunds = nextRefundPermission === true;
  if (adminUser !== nextUser || allowPartialRefunds !== nextAllowsRefunds) {
    generation += 1;
    loadingPage = false;
    adminUser = nextUser;
    allowPartialRefunds = nextAllowsRefunds;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
    detailCache.clear();
  }
  if (!adminUser || loadingPage) return;
  return loadPage(true);
}

export function clearPharmacyOrdersAdmin() {
  generation += 1;
  adminUser = null;
  allowPartialRefunds = false;
  cursor = "";
  hasMore = false;
  loadingPage = false;
  loadedCount = 0;
  detailCache.clear();
  activePeriod = { from: "", to: "" };
  if (list) list.replaceChildren();
  if (count) count.textContent = "0";
  if (message) { message.textContent = ""; message.hidden = true; }
  if (loading) loading.hidden = true;
  if (empty) empty.hidden = false;
  if (reloadButton) reloadButton.disabled = false;
  if (moreButton) { moreButton.hidden = true; moreButton.disabled = true; }
  if (root) root.removeAttribute("aria-busy");
}

reloadButton?.addEventListener("click", () => { void loadPage(true); });
moreButton?.addEventListener("click", () => { if (hasMore) void loadPage(false); });
filterForm?.addEventListener("submit", (event) => { event.preventDefault(); void loadPage(true); });
clearFilterButton?.addEventListener("click", () => {
  if (fromInput) fromInput.value = "";
  if (toInput) toInput.value = "";
  void loadPage(true);
});
