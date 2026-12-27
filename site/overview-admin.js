import { NexaAdminError, requestNexaAdminFunction } from "./firebase-client.js";

const loading = document.querySelector("#overview-loading");
const message = document.querySelector("#overview-message");
const grid = document.querySelector("#overview-grid");
const countNodes = new Map([
  ["patientProfiles", document.querySelector("#overview-patients")],
  ["providerProfiles", document.querySelector("#overview-professionals")],
  ["professionalApplications", document.querySelector("#overview-applications")],
  ["appointments", document.querySelector("#overview-appointments")],
  ["nexaOrders", document.querySelector("#overview-orders")],
  ["diagnosticOffers", document.querySelector("#overview-offers")],
  ["homeVisitRequests", document.querySelector("#overview-home-visits")],
  ["pharmacyProducts", document.querySelector("#overview-pharmacy-products")],
  ["pharmacyPendingProducts", document.querySelector("#overview-pharmacy-pending-products")],
  ["pharmacyOrders", document.querySelector("#overview-pharmacy-orders")],
  ["paymentSettlementAlerts", document.querySelector("#overview-payment-alerts")],
]);
let requestSequence = 0;

function formatCount(value) {
  return Number.isSafeInteger(value) && value >= 0
    ? new Intl.NumberFormat("fr-HT").format(value)
    : "—";
}

function setMessage(text, isError = false) {
  message.textContent = text || "";
  message.hidden = !text;
  message.classList.toggle("message--error", isError);
}

export async function loadOverviewAdmin(user) {
  if (!user) return;
  const sequence = ++requestSequence;
  loading.hidden = false;
  grid.setAttribute("aria-busy", "true");
  setMessage("");
  try {
    const payload = await requestNexaAdminFunction(user, "nexaAdminOverview");
    if (sequence !== requestSequence) return;
    const counts = payload.counts && typeof payload.counts === "object" ? payload.counts : {};
    for (const [key, element] of countNodes) element.textContent = formatCount(counts[key]);
  } catch (error) {
    if (sequence === requestSequence) {
      const text = error instanceof NexaAdminError ? error.message : "Les indicateurs ne sont pas disponibles pour le moment.";
      setMessage(text, true);
    }
  } finally {
    if (sequence === requestSequence) {
      loading.hidden = true;
      grid.setAttribute("aria-busy", "false");
    }
  }
}

export function clearOverviewAdmin() {
  requestSequence += 1;
  loading.hidden = true;
  grid.setAttribute("aria-busy", "false");
  for (const element of countNodes.values()) element.textContent = "0";
  setMessage("");
}
