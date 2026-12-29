import { requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#diagnostic-orders-admin-panel");
const list = document.querySelector("#diagnostic-orders-list");
const message = document.querySelector("#diagnostic-orders-message");
const filter = document.querySelector("#diagnostic-orders-type");
const fromInput = document.querySelector("#diagnostic-orders-from");
const toInput = document.querySelector("#diagnostic-orders-to");
const applyPeriodButton = document.querySelector("#diagnostic-orders-apply-period");
const clearPeriodButton = document.querySelector("#diagnostic-orders-clear-period");
const reloadButton = document.querySelector("#diagnostic-orders-reload");
const moreButton = document.querySelector("#diagnostic-orders-more");

let adminUser = null;
let cursor = "";
let hasMore = false;
let loading = false;
let loadedCount = 0;
let generation = 0;
let activeType = "all";
let activePeriod = { from: "", to: "" };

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
    ? new Intl.DateTimeFormat("fr-HT", {
      dateStyle: "medium", timeStyle: "short", timeZone: "America/Port-au-Prince",
    }).format(date)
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
  try {
    return new Intl.NumberFormat("fr-HT", {
      style: "currency", currency: "HTG", maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return amount.toLocaleString("fr-HT") + " HTG";
  }
}

function readableStatus(value) {
  return String(value || "UNKNOWN").replace(/[_-]+/g, " ").toLocaleLowerCase("fr-HT");
}

function readablePaymentMethod(value) {
  if (value === "MONCASH") return "MonCash";
  if (value === "SMART_WALLET") return "Wallet NEXA";
  if (value === "FREE") return "Gratuit";
  return readableStatus(value);
}

function attachPartialRefundControls(card, order) {
  const serviceAmount = Number(order.amount);
  const refundedAmount = Number(order.refundedAmount) || 0;
  const remainingAmount = serviceAmount - refundedAmount;
  if (order.paymentStatus !== "PAID" || order.settlementStatus !== "CONFIRMED" || order.refundRequired === true ||
    !Number.isSafeInteger(serviceAmount) || serviceAmount <= 0 || !Number.isSafeInteger(refundedAmount) || refundedAmount < 0 || remainingAmount <= 0) return;

  const section = element("section", "diagnostic-admin-refund");
  section.append(element("h4", "", "Remboursement partiel du prix du service"));
  section.append(element("p", "record-card__meta", `Solde remboursable : ${formatMoney(remainingAmount)}. Les frais de transaction NEXARIS restent exclus.`));
  const amountLabel = element("label", "", "Montant à rembourser (HTG)");
  const amountInput = document.createElement("input");
  amountInput.type = "number";
  amountInput.min = "1";
  amountInput.max = String(remainingAmount);
  amountInput.step = "1";
  amountInput.inputMode = "numeric";
  amountInput.required = true;
  amountInput.setAttribute("aria-label", "Montant du remboursement partiel en HTG");
  amountLabel.append(amountInput);
  const methodLabel = element("label", "", "Mode de remboursement");
  const method = document.createElement("select");
  method.innerHTML = '<option value="NEXA_WALLET">Créditer le Wallet NEXA</option><option value="CASH_MANUAL">Espèces remises manuellement</option>';
  methodLabel.append(method);
  const reasonLabel = element("label", "", "Motif obligatoire (8 caractères minimum)");
  const reason = document.createElement("textarea");
  reason.rows = 2;
  reason.maxLength = 500;
  reason.minLength = 8;
  reason.required = true;
  reasonLabel.append(reason);
  const receiptLabel = element("label", "", "Référence du reçu obligatoire");
  const receipt = document.createElement("input");
  receipt.type = "text";
  receipt.maxLength = 120;
  receipt.minLength = 4;
  receipt.required = true;
  receiptLabel.append(receipt);
  receiptLabel.hidden = true;
  const confirmLabel = element("label", "diagnostic-admin-refund__confirm");
  const confirm = document.createElement("input");
  confirm.type = "checkbox";
  const confirmText = element("span", "", "Je confirme qu’aucun remboursement externe n’a déjà été effectué.");
  confirmLabel.append(confirm, confirmText);
  const status = element("p", "message");
  status.hidden = true;
  const submit = element("button", "button button--secondary", "Enregistrer le remboursement");
  submit.type = "button";
  const historyButton = element("button", "button", "Afficher l’historique des remboursements partiels");
  historyButton.type = "button";
  const history = element("div", "diagnostic-admin-refund__history");
  history.hidden = true;
  section.append(amountLabel, methodLabel, receiptLabel, reasonLabel, confirmLabel, submit, historyButton, status, history);
  historyButton.addEventListener("click", async () => {
    if (!adminUser || historyButton.disabled) return;
    const user = adminUser;
    const currentGeneration = generation;
    historyButton.disabled = true;
    history.hidden = false;
    history.replaceChildren(element("p", "loading", "Chargement de l’historique…"));
    try {
      const resourceType = order.kind === "laboratory" ? "laboratory-order" : "imaging-order";
      const payload = await requestNexaAdminFunction(user, "nexaAdminPartialServiceRefunds", "GET", undefined, { resourceType, resourceId: order.id });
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
    receiptLabel.hidden = !cash;
    receipt.required = cash;
    confirmText.textContent = cash
      ? "Je confirme que les espèces ont déjà été remises et que le reçu indiqué est exact."
      : "Je confirme qu’aucun remboursement externe n’a déjà été effectué.";
  });
  submit.addEventListener("click", async () => {
    if (!adminUser || submit.disabled) return;
    const amount = Number(amountInput.value);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > remainingAmount || reason.value.trim().length < 8 || !confirm.checked ||
      (method.value === "CASH_MANUAL" && receipt.value.trim().length < 4)) {
      status.textContent = "Vérifiez le montant, le motif, la confirmation et le reçu en espèces.";
      status.hidden = false;
      status.classList.add("message--error");
      return;
    }
    const user = adminUser;
    const currentGeneration = generation;
    if (!section.dataset.requestId) section.dataset.requestId = crypto.randomUUID();
    submit.disabled = true;
    status.textContent = "Enregistrement du remboursement…";
    status.hidden = false;
    status.classList.remove("message--error");
    try {
      const result = await requestNexaAdminFunction(user, "nexaAdminPartialServiceRefunds", "POST", {
        resourceType: order.kind === "laboratory" ? "laboratory-order" : "imaging-order",
        resourceId: order.id,
        amount,
        reason: reason.value.trim(),
        refundMethod: method.value,
        ...(method.value === "CASH_MANUAL" ? { receiptReference: receipt.value.trim() } : {}),
        requestId: section.dataset.requestId,
        confirmAction: true,
      });
      if (adminUser !== user || currentGeneration !== generation) return;
      section.dataset.requestId = "";
      status.textContent = result.alreadyProcessed
        ? "Cette demande de remboursement était déjà enregistrée."
        : `Remboursement consigné. Solde restant : ${formatMoney(Number(result.remainingAmount) || 0)}.`;
      status.classList.remove("message--error");
      void loadPage(true);
    } catch (error) {
      if (adminUser === user && currentGeneration === generation) {
        status.textContent = error instanceof Error ? error.message : "Le remboursement n’a pas pu être enregistré.";
        status.classList.add("message--error");
      }
    } finally {
      if (adminUser === user && currentGeneration === generation) submit.disabled = false;
    }
  });
  card.append(section);
}

function renderOrder(order) {
  const card = element("article", "record-card diagnostic-admin-order");
  const kind = order.kind === "laboratory" ? "Nexa - Lab" : "Nexa - Imaging";
  card.append(element("h3", "", order.orderNumber || "Commande diagnostic"));
  card.append(element("p", "record-card__meta",
    kind + " · " + (order.providerName || "Partenaire NEXA") + " · " + formatDate(order.createdAt)));
  card.append(element("p", "record-card__meta",
    "État : " + readableStatus(order.status) +
    " · Paiement : " + readableStatus(order.paymentStatus) +
    " · Règlement : " + readableStatus(order.settlementStatus) +
    " · Mode : " + readablePaymentMethod(order.paymentMethod)));
  card.append(element("p", "record-card__amount",
    String(Number(order.itemCount) || 0) + " service(s) · Prix : " + formatMoney(order.amount) +
    " · Frais : " + formatMoney(order.transactionFee) +
    " · Total : " + formatMoney(order.totalAmount)));
  const detailsButton = element("button", "button button--secondary diagnostic-order-details__toggle", "Afficher les examens de la commande");
  detailsButton.type = "button";
  detailsButton.setAttribute("aria-expanded", "false");
  const details = element("div", "diagnostic-order-details");
  details.hidden = true;
  detailsButton.addEventListener("click", async () => {
    if (detailsButton.disabled) return;
    if (details.dataset.loaded === "true") {
      details.hidden = !details.hidden;
      detailsButton.setAttribute("aria-expanded", String(!details.hidden));
      detailsButton.textContent = details.hidden ? "Afficher les examens de la commande" : "Masquer les examens de la commande";
      return;
    }
    if (!adminUser) return;
    const user = adminUser;
    const requestGeneration = generation;
    detailsButton.disabled = true;
    details.hidden = false;
    details.replaceChildren(element("p", "loading", "Chargement des examens…"));
    try {
      const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticOrders", "POST", { action: "DETAILS", orderId: order.id });
      if (adminUser !== user || requestGeneration !== generation) return;
      const items = Array.isArray(payload.items) ? payload.items : [];
      const rows = items.map((item) => {
        const row = element("article", "diagnostic-order-details__item");
        row.append(element("strong", "", `${Number(item.number) || ""}. ${item.name || "Examen sans nom"}`));
        const metadata = [item.category, readableStatus(item.resultStatus), item.hasResult ? "Fichier transmis" : "Aucun fichier transmis"]
          .filter(Boolean).join(" · ");
        row.append(element("p", "record-card__meta", metadata + " · " + formatMoney(item.amount)));
        return row;
      });
      details.dataset.loaded = "true";
      details.replaceChildren(...(rows.length ? rows : [element("p", "record-card__meta", "Aucun examen enregistré dans cette commande.")]));
      detailsButton.setAttribute("aria-expanded", "true");
      detailsButton.textContent = "Masquer les examens de la commande";
    } catch (error) {
      if (adminUser === user && requestGeneration === generation) {
        details.replaceChildren(element("p", "message message--error", error instanceof Error ? error.message : "Les examens ne sont pas accessibles."));
      }
    } finally {
      if (adminUser === user && requestGeneration === generation) detailsButton.disabled = false;
    }
  });
  const timelineButton = element("button", "button button--secondary diagnostic-order-timeline__toggle", "Afficher le suivi des statuts");
  timelineButton.type = "button";
  timelineButton.setAttribute("aria-expanded", "false");
  const timeline = element("div", "diagnostic-order-timeline");
  timeline.hidden = true;
  timelineButton.addEventListener("click", async () => {
    if (timelineButton.disabled) return;
    if (timeline.dataset.loaded === "true") {
      timeline.hidden = !timeline.hidden;
      timelineButton.setAttribute("aria-expanded", String(!timeline.hidden));
      timelineButton.textContent = timeline.hidden ? "Afficher le suivi des statuts" : "Masquer le suivi des statuts";
      return;
    }
    if (!adminUser) return;
    const user = adminUser;
    const requestGeneration = generation;
    timelineButton.disabled = true;
    timeline.hidden = false;
    timeline.replaceChildren(element("p", "loading", "Chargement du suivi…"));
    try {
      const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticOrders", "POST", { action: "STATUS_TIMELINE", orderId: order.id });
      if (adminUser !== user || requestGeneration !== generation) return;
      const events = Array.isArray(payload.timeline) ? payload.timeline : [];
      const entries = element("ol", "diagnostic-order-timeline__list");
      for (const event of events) {
        const transition = event.toStatus
          ? `${event.fromStatus ? readableStatus(event.fromStatus) + " → " : ""}${readableStatus(event.toStatus)}`
          : readableStatus(event.action);
        entries.append(element("li", "", `${formatDate(event.createdAt)} · ${transition}`));
      }
      timeline.dataset.loaded = "true";
      timeline.replaceChildren(...(events.length ? [entries] : [element("p", "record-card__meta", "Aucun changement de statut enregistré.")]));
      timelineButton.setAttribute("aria-expanded", "true");
      timelineButton.textContent = "Masquer le suivi des statuts";
    } catch (error) {
      if (adminUser === user && requestGeneration === generation) timeline.replaceChildren(element("p", "message message--error", error instanceof Error ? error.message : "Le suivi n’est pas accessible."));
    } finally {
      if (adminUser === user && requestGeneration === generation) timelineButton.disabled = false;
    }
  });
  card.append(detailsButton, details, timelineButton, timeline);
  attachPartialRefundControls(card, order);
  return card;
}

async function loadPage(reset) {
  if (!adminUser || loading) return;
  if (reset) {
    activeType = filter.value;
    activePeriod = { from: fromInput?.value || "", to: toInput?.value || "" };
    generation += 1;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
    list.replaceChildren();
    setMessage("");
  }
  const requestGeneration = generation;
  const user = adminUser;
  const requestCursor = reset ? "" : cursor;
  const requestType = activeType;
  const requestPeriod = { ...activePeriod };
  loading = true;
  root.setAttribute("aria-busy", "true");
  filter.disabled = true;
  if (fromInput) fromInput.disabled = true;
  if (toInput) toInput.disabled = true;
  if (applyPeriodButton) applyPeriodButton.disabled = true;
  if (clearPeriodButton) clearPeriodButton.disabled = true;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  try {
    const { from, to } = requestPeriod;
    if (Boolean(from) !== Boolean(to)) throw new Error("Choisissez les deux dates, ou effacez-les pour afficher toutes les dates.");
    const payload = await requestNexaAdminFunction(user, "nexaAdminDiagnosticOrders", "POST", {
      action: "LIST",
      type: requestType,
      ...(from && to ? { from, to } : {}),
      ...(requestCursor ? { cursor: requestCursor } : {}),
    });
    if (adminUser !== user || requestGeneration !== generation) return;
    const orders = Array.isArray(payload.orders) ? payload.orders : [];
    const fragment = document.createDocumentFragment();
    for (const order of orders) fragment.append(renderOrder(order));
    list.append(fragment);
    loadedCount += orders.length;
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    hasMore = payload.hasMore === true && Boolean(cursor);
    moreButton.hidden = !hasMore;
    const periodLabel = from && to ? ` pour la période du ${formatCalendarDate(from)} au ${formatCalendarDate(to)}` : "";
    setMessage(orders.length
      ? loadedCount + " commande(s) affichée(s)" + periodLabel + "."
      : (loadedCount ? loadedCount + " commande(s) affichée(s)" + periodLabel + "." : "Aucune commande pour ce filtre" + periodLabel + "."));
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) {
      setMessage(error instanceof Error ? error.message : "Les commandes ne peuvent pas être chargées.", true);
    }
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loading = false;
      root.removeAttribute("aria-busy");
      filter.disabled = false;
      if (fromInput) fromInput.disabled = false;
      if (toInput) toInput.disabled = false;
      if (applyPeriodButton) applyPeriodButton.disabled = false;
      if (clearPeriodButton) clearPeriodButton.disabled = false;
      reloadButton.disabled = false;
      moreButton.disabled = !hasMore;
    }
  }
}

export function loadDiagnosticOrdersAdmin(user) {
  const nextUser = user || null;
  if (adminUser !== nextUser) {
    generation += 1;
    loading = false;
    adminUser = nextUser;
    cursor = "";
    hasMore = false;
    loadedCount = 0;
  }
  if (!adminUser || loading) return;
  cursor = "";
  hasMore = false;
  loadedCount = 0;
  return loadPage(true);
}

export function clearDiagnosticOrdersAdmin() {
  generation += 1;
  adminUser = null;
  cursor = "";
  hasMore = false;
  loadedCount = 0;
  loading = false;
  activeType = "all";
  activePeriod = { from: "", to: "" };
  if (list) list.replaceChildren();
  if (message) { message.textContent = ""; message.hidden = true; }
  if (filter) { filter.value = "all"; filter.disabled = false; }
  if (fromInput) { fromInput.value = ""; fromInput.disabled = false; }
  if (toInput) { toInput.value = ""; toInput.disabled = false; }
  if (applyPeriodButton) applyPeriodButton.disabled = false;
  if (clearPeriodButton) clearPeriodButton.disabled = false;
  if (reloadButton) reloadButton.disabled = false;
  if (moreButton) { moreButton.hidden = true; moreButton.disabled = true; }
  if (root) root.removeAttribute("aria-busy");
}

filter?.addEventListener("change", () => { void loadPage(true); });
reloadButton?.addEventListener("click", () => { void loadPage(true); });
moreButton?.addEventListener("click", () => { if (hasMore) void loadPage(false); });
applyPeriodButton?.addEventListener("click", () => { void loadPage(true); });
clearPeriodButton?.addEventListener("click", () => {
  if (fromInput) fromInput.value = "";
  if (toInput) toInput.value = "";
  void loadPage(true);
});
