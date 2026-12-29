import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const root = document.querySelector("#notification-summary-admin-panel");
const form = document.querySelector("#notification-summary-admin-period");
const fromInput = document.querySelector("#notification-summary-admin-from");
const toInput = document.querySelector("#notification-summary-admin-to");
const list = document.querySelector("#notification-summary-admin-list");
const loading = document.querySelector("#notification-summary-admin-loading");
const empty = document.querySelector("#notification-summary-admin-empty");
const message = document.querySelector("#notification-summary-admin-message");
const count = document.querySelector("#notification-summary-admin-count");
const readCount = document.querySelector("#notification-summary-admin-read");
const unreadCount = document.querySelector("#notification-summary-admin-unread");
const reloadButton = document.querySelector("#notification-summary-admin-reload");
const moreButton = document.querySelector("#notification-summary-admin-more");

let adminUser = null;
let activePeriod = null;
let cursor = "";
let generation = 0;
let loadingPage = false;
let totals = { totalCount: 0, readCount: 0, unreadCount: 0, typeCounts: {} };

function dateValue(date) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en", {
    timeZone: "America/Port-au-Prince", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function shiftDate(value, amount) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return date.toISOString().slice(0, 10);
}

function initializePeriod() {
  if (fromInput.value && toInput.value) return;
  const today = dateValue(new Date());
  fromInput.value = shiftDate(today, -6);
  toInput.value = today;
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

function periodIsValid(period) {
  if (!period?.from || !period?.to || !/^\d{4}-\d{2}-\d{2}$/.test(period.from) || !/^\d{4}-\d{2}-\d{2}$/.test(period.to)) return false;
  const from = Date.parse(`${period.from}T00:00:00.000Z`);
  const to = Date.parse(`${period.to}T00:00:00.000Z`);
  const days = (to - from) / 86_400_000 + 1;
  return Number.isFinite(days) && days >= 1 && days <= 31;
}

function periodChanged() {
  return !activePeriod || activePeriod.from !== fromInput.value || activePeriod.to !== toInput.value;
}

function render() {
  count.textContent = String(totals.totalCount);
  readCount.textContent = String(totals.readCount);
  unreadCount.textContent = String(totals.unreadCount);
  const rows = Object.entries(totals.typeCounts).sort(([a], [b]) => a.localeCompare(b, "fr-HT"));
  list.replaceChildren(...rows.map(([type, amount]) => {
    const card = element("article", "record-card notification-summary-card");
    const label = type === "other" ? "Autre type" : type.replace(/[_-]+/g, " ");
    card.append(element("h3", "", label), element("p", "record-card__amount", `${amount} notification(s)`));
    return card;
  }));
  empty.hidden = totals.totalCount > 0 || Boolean(cursor);
  moreButton.hidden = !cursor;
  moreButton.disabled = loadingPage || !cursor || periodChanged();
}

async function loadPage(reset = false) {
  if (!adminUser || loadingPage) return;
  const requestedPeriod = reset ? { from: fromInput.value, to: toInput.value } : activePeriod;
  if (!periodIsValid(requestedPeriod)) {
    setMessage("Choisissez une période inclusive comprise entre 1 et 31 jours.", true);
    return;
  }
  if (!reset && (!cursor || periodChanged())) return;
  if (reset) {
    generation += 1;
    activePeriod = requestedPeriod;
    cursor = "";
    totals = { totalCount: 0, readCount: 0, unreadCount: 0, typeCounts: {} };
    render();
    empty.hidden = true;
    setMessage("");
  }

  const requestGeneration = generation;
  const user = adminUser;
  const requestCursor = reset ? "" : cursor;
  loadingPage = true;
  root.setAttribute("aria-busy", "true");
  loading.hidden = false;
  for (const control of form.querySelectorAll("input, button")) control.disabled = true;
  reloadButton.disabled = true;
  moreButton.disabled = true;
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminNotificationSummary", "GET", undefined, {
      ...requestedPeriod,
      ...(requestCursor ? { cursor: requestCursor } : {}),
    });
    if (adminUser !== user || requestGeneration !== generation) return;
    const page = payload.summary && typeof payload.summary === "object" ? payload.summary : {};
    totals.totalCount += Number.isSafeInteger(page.totalCount) && page.totalCount >= 0 ? page.totalCount : 0;
    totals.readCount += Number.isSafeInteger(page.readCount) && page.readCount >= 0 ? page.readCount : 0;
    totals.unreadCount += Number.isSafeInteger(page.unreadCount) && page.unreadCount >= 0 ? page.unreadCount : 0;
    if (page.typeCounts && typeof page.typeCounts === "object" && !Array.isArray(page.typeCounts)) {
      for (const [type, amount] of Object.entries(page.typeCounts)) {
        if (/^[a-z0-9_-]{1,80}$/.test(type) && Number.isSafeInteger(amount) && amount >= 0) {
          totals.typeCounts[type] = (totals.typeCounts[type] || 0) + amount;
        }
      }
    }
    cursor = typeof payload.nextCursor === "string" ? payload.nextCursor : "";
    render();
    setMessage(cursor
      ? `${totals.totalCount} notification(s) agrégée(s) chargée(s). Chargez la suite pour compléter la période.`
      : `${totals.totalCount} notification(s) agrégée(s) sur la période.`);
  } catch (error) {
    if (adminUser === user && requestGeneration === generation) {
      setMessage(error instanceof NexaAdminError ? error.message : "Les compteurs de notifications ne sont pas accessibles.", true);
    }
  } finally {
    if (adminUser === user && requestGeneration === generation) {
      loadingPage = false;
      root.setAttribute("aria-busy", "false");
      loading.hidden = true;
      for (const control of form.querySelectorAll("input, button")) control.disabled = false;
      reloadButton.disabled = false;
      moreButton.disabled = !cursor || periodChanged();
    }
  }
}

export function loadNotificationSummaryAdmin(user) {
  const nextUser = user || null;
  if (adminUser !== nextUser) {
    generation += 1;
    loadingPage = false;
    activePeriod = null;
    cursor = "";
    adminUser = nextUser;
  }
  if (!adminUser) return;
  initializePeriod();
  return loadPage(true);
}

export function clearNotificationSummaryAdmin() {
  generation += 1;
  adminUser = null;
  activePeriod = null;
  cursor = "";
  loadingPage = false;
  totals = { totalCount: 0, readCount: 0, unreadCount: 0, typeCounts: {} };
  root.setAttribute("aria-busy", "false");
  loading.hidden = true;
  reloadButton.disabled = false;
  for (const control of form.querySelectorAll("input, button")) control.disabled = false;
  setMessage("");
  render();
}

form.addEventListener("submit", (event) => { event.preventDefault(); void loadPage(true); });
reloadButton.addEventListener("click", () => { void loadPage(true); });
moreButton.addEventListener("click", () => { if (cursor) void loadPage(false); });
for (const control of form.querySelectorAll("input")) {
  control.addEventListener("input", render);
  control.addEventListener("change", render);
}
