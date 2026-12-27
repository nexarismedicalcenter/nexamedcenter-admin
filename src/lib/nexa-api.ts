"use client";

import { getToken } from "firebase/app-check";
import type { User } from "firebase/auth";
import { getFirebaseAppCheck } from "./firebase";

export type AdminOverview = { counts: Record<string, number> };
export type AdminAccount = {
  uid: string;
  type: string;
  name: string;
  email: string;
  phone: string;
  patientNumber: string;
  profileComplete?: boolean;
  status?: string;
  publiclyListed?: boolean;
  department?: string;
  commune?: string;
  specialty?: string;
  createdAt: string | null;
};
export type AdminAccountPage = { accounts: AdminAccount[]; nextCursor: string | null };
export type AdminAppointment = {
  appointmentId: string;
  patientUid: string;
  providerUid: string;
  providerName: string;
  startsAt: string | null;
  endsAt: string | null;
  durationMinutes: number;
  amount: number;
  transactionFee: number;
  totalAmount: number;
  currency: string;
  status: string;
  bookingType: string;
  homeVisitServiceId?: string;
  homeVisitMissionStatus?: string;
  paymentStatus: string;
  refundRequired: boolean;
  refundStatus: string;
  refundMethod: string;
  noShowOutcome?: "PROVIDER_UNRESPONSIVE" | "PATIENT_UNRESPONSIVE" | "";
  noShowAt: string | null;
  sessionStatus: string;
  teleconsultationSharePolicy: { doctorRateBps: number; nexarisRateBps: number; basisConfirmed: false } | null;
  createdAt: string | null;
};
export type AdminAppointmentPage = { appointments: AdminAppointment[]; nextCursor: string | null };
export type AdminAuditEvent = { id: string; actorUid: string; action: string; resource: string; status: string; createdAt: string | null };
export type AdminAuditPage = { events: AdminAuditEvent[]; nextCursor: string | null };
export type AdminClinicalAuditEvent = {
  id: string;
  actorUid: string;
  action: string;
  appointmentId: string;
  recordId: string;
  prescriptionId: string;
  orderId: string;
  version: number | null;
  createdAt: string | null;
};
export type AdminClinicalAuditPage = { events: AdminClinicalAuditEvent[]; nextCursor: string | null };
export type PaymentSettlementAlert = {
  alertId: string;
  resourceType: string;
  resourceId: string;
  amount?: number;
  currency?: string;
  transactionFee?: number;
  reason: string;
  status: string;
  requestedRefundMethod?: string;
  createdAt: string | null;
  reviewNote: string;
};
export type PendingWalletRefund = {
  resourceType: "appointment" | "pharmacy-order" | "laboratory-order" | "imaging-order";
  resourceId: string;
  patientUid: string;
  providerName: string;
  amount: number;
  currency: string;
  reason: string;
  createdAt: string | null;
};
export type TransactionFeeSettings = { active: boolean; rateBps: number; percentage: number; recipient: "NEXARIS" };
export type TeleconsultationShareSettings = { doctorRateBps: number; nexarisRateBps: number; doctorPercentage: number; nexarisPercentage: number; basisConfirmed: false };
export type NursingPeriod = "DAY" | "NIGHT" | "WEEKEND";
export type NursingPeriodRule = { daysOfWeek: number[]; startTime: string; endTime: string; endDayOffset: number };
export type NursingPeriodRules = Record<NursingPeriod, NursingPeriodRule>;
export type NursingTariffs = Record<NursingPeriod, number | null>;
export type NursingZone = { id: string; department: string; commune: string; active: boolean; tariffs: NursingTariffs };
export type NursingServiceProfile = { experienceStartYear: number; serviceIds: string[]; zoneIds: string[]; weeklyAvailability: { weekStart: string; periods: NursingPeriod[] }[] };
export type NursingProfileReview = { uid: string; name: string; photoUrl: string; qualifications: string[]; serviceProfile: NursingServiceProfile };
export type NursingServiceSettings = { zones: NursingZone[]; periodRules: NursingPeriodRules; pendingProfiles: NursingProfileReview[] };
export type AdminHomeVisitRequest = {
  requestId: string;
  patientNumber: string;
  patientName: string;
  contactPhone: string;
  department: string;
  commune: string;
  addressLine: string;
  preferredDate: string;
  status: "PENDING_REVIEW" | "CONTACTED" | "CONFIRMED" | "UNAVAILABLE" | "UNKNOWN";
  createdAt: string | null;
  updatedAt: string | null;
};
export type AdminHomeVisitProvider = {
  uid: string;
  name: string;
  specialty: string;
  enabled: boolean;
  serviceTariffs: Record<string, number>;
  zones: { department: string; commune: string }[];
};
export type AdminHomeVisitMissionReview = {
  appointmentId: string;
  patientName: string;
  patientUid: string;
  providerUid: string;
  providerName: string;
  serviceId: string;
  startsAt: string;
  serviceCompletion: string;
  providerPresent: boolean;
  identityMatched: boolean;
  visitStartedAt: string | null;
  visitEndedAt: string | null;
  ratings: Record<string, number | null>;
  submittedAt: string | null;
  paymentStatus: string;
};
export type ProfessionalApplication = {
  uid: string;
  providerType: string;
  name: string;
  specialty: string;
  nursingQualifications: string[];
  indicativeFee: number | null;
  phone: string;
  email: string;
  department: string;
  commune: string;
  publicBio: string;
  submittedAt: string | null;
};
export type PharmacyProductReview = {
  id: string;
  providerUid: string;
  name: string;
  dci: string;
  dosage: string;
  pharmaceuticalForm: string;
  therapeuticClass: string;
  regulatoryCategory: string;
  prescriptionRequired: boolean;
  publicDescription: string;
  manufacturer: string;
  deliveryMode: "pickup" | "delivery" | "both";
  deliveryZones: { department: string; commune: string; feeHTG: number; etaLabel: string; active?: boolean }[];
  coldChainRequired: boolean;
  price: number;
  stock: number;
  reservedStock: number;
  availableStock: number;
  lots: { lotNumber: string; expirationDate: string; quantityAvailable: number; reservedQuantity: number; status: string }[];
  reviewReason: string;
};
export type PharmacyStockMovement = {
  id: string;
  productId: string;
  providerUid: string;
  orderId: string;
  movementType: string;
  direction: string;
  quantity: number;
  lotAllocations: { lotNumber: string; quantity: number }[];
  actorUid: string;
  reason: string;
  createdAt: string | null;
};
export type DiagnosticOfferReview = {
  id: string;
  publicationStatus: "PENDING_REVIEW" | "PUBLISHED";
  providerUid: string;
  providerType: "laboratory" | "imaging";
  name: string;
  category: string;
  description: string;
  specimenType: string;
  preparation: string;
  precautions: string;
  technique: string;
  resultDelay: string;
  instructions: string;
  price: number;
  requiresPrescription: boolean;
  appointmentRequired: boolean;
  homeSampling: boolean;
  requestedAvailability: boolean;
  resultRequirements: {
    requiredCategories: string[];
    allowSupplemental: boolean;
    allowMultiplePerCategory: boolean;
    maxFiles: number;
    maxFileBytes: number;
    allowedMimeTypes: string[];
  };
};
export type DiagnosticPartnerReport = {
  providerUid: string;
  providerName: string;
  providerType: "laboratory" | "imaging";
  providerStatus: string;
  ordersAssigned: number;
  resultsPendingReview: number;
  correctionsPending: number;
  examsValidated: number;
  resultsAvailable: number;
  examsPerformed: number;
  examsNotPerformed: number;
};
export type LabSupportStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type LabSupportMessage = { id: string; authorRole: "admin"; message: string; createdAt: string | null };
export type LabSupportTicket = {
  id: string;
  requesterUid: string;
  category: "commande" | "examen" | "resultat" | "paiement" | "remboursement" | "decaissement" | "compte" | "technique";
  subject: string;
  description: string;
  status: LabSupportStatus;
  messageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  lastReplyAt: string | null;
  messages?: LabSupportMessage[];
};
export type DiagnosticResultReview = {
  id: string;
  orderId: string;
  examLineId: string;
  orderNumber: string;
  patientNumber: string;
  providerName: string;
  providerType: "laboratory" | "imaging";
  examName: string;
  status: "RESULT_PENDING_REVIEW" | "VALIDATED" | "RESULT_AVAILABLE";
  version: number;
  comment: string;
  performedAt: string;
  createdAt: string | null;
  filesClean: boolean;
  files: { id: string; category: string; fileName: string; contentType: string; size: number; antivirusStatus: string }[];
};
export type DiagnosticResultIssue = {
  id: string;
  resultId: string;
  orderId: string;
  examLineId: string;
  partnerUid: string;
  providerType: "laboratory" | "imaging";
  actorUid: string;
  issueReason: string;
  status: "OPEN" | "RESOLVED";
  createdAt: string | null;
  resolutionReason: string;
  resolvedByUid: string;
  resolvedAt: string | null;
};
export type DiagnosticPartnerContractDocument = {
  id: string;
  name: string;
  contentType: string;
  size: number;
  uploadedByUid: string;
  uploadedAt: string | null;
  antivirusStatus: "CLEAN" | "UNVERIFIED";
};
export type DiagnosticPartnerContractUpload = {
  uploadId: string;
  uploadUrl: string;
  fields: Record<string, string>;
  expiresAt: number;
};

async function adminRequest<T>(user: User, path: string, init: RequestInit = {}): Promise<T> {
  const configuredBaseUrl = process.env.NEXT_PUBLIC_NEXA_API_BASE_URL;
  if (!configuredBaseUrl) throw new Error("L’adresse de l’API NEXA n’est pas configurée.");
  let apiUrl: URL;
  try { apiUrl = new URL(configuredBaseUrl); } catch { throw new Error("L’adresse de l’API NEXA n’est pas valide."); }
  const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(apiUrl.hostname);
  if (
    apiUrl.username || apiUrl.password || apiUrl.search || apiUrl.hash || apiUrl.pathname !== "/" ||
    (!local && (apiUrl.protocol !== "https:" || apiUrl.hostname !== "nexarishaiti.com"))
  ) {
    throw new Error("L’adresse de l’API d’administration doit être le domaine officiel NEXA.");
  }
  const baseUrl = apiUrl.origin;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  const appCheck = getFirebaseAppCheck();
  if (process.env.NODE_ENV === "production" && !appCheck) {
    throw new Error("La protection App Check du tableau de bord n’est pas configurée.");
  }
  if (appCheck) headers.set("X-Firebase-AppCheck", (await getToken(appCheck)).token);
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers, cache: "no-store" });
  const payload = await response.json() as { ok?: boolean; error?: string } & T;
  if (!response.ok || !payload.ok) throw new Error(payload.error || "La requête administrateur a échoué.");
  return payload;
}

export async function ensureAccountPatientNumber(user: User): Promise<string> {
  const payload = await adminRequest<{ patientNumber?: string }>(user, "/api/patient-profile/initialize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!payload.patientNumber || !/^NMC-\d{7}$/.test(payload.patientNumber)) {
    throw new Error("Le numéro NMC du compte n’a pas pu être confirmé.");
  }
  return payload.patientNumber;
}

export async function getOverview(user: User): Promise<AdminOverview> {
  const payload = await adminRequest<{ counts?: Record<string, number> }>(user, "/api/admin/overview");
  return { counts: payload.counts || {} };
}

export async function listAccounts(user: User, type: "patients" | "providers", cursor?: string): Promise<AdminAccountPage> {
  const query = new URLSearchParams({ type });
  if (cursor) query.set("cursor", cursor);
  const payload = await adminRequest<{ accounts?: AdminAccount[]; nextCursor?: string | null }>(user, `/api/admin/accounts?${query}`);
  return { accounts: payload.accounts || [], nextCursor: payload.nextCursor || null };
}

export async function listAppointments(user: User, cursor?: string): Promise<AdminAppointmentPage> {
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  const queryString = query.toString();
  const payload = await adminRequest<{ appointments?: AdminAppointment[]; nextCursor?: string | null }>(user, `/api/admin/appointments${queryString ? `?${queryString}` : ""}`);
  return { appointments: payload.appointments || [], nextCursor: payload.nextCursor || null };
}

export async function listAuditEvents(user: User, cursor?: string): Promise<AdminAuditPage> {
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  const queryString = query.toString();
  const payload = await adminRequest<{ events?: AdminAuditEvent[]; nextCursor?: string | null }>(user, `/api/admin/audit-logs${queryString ? `?${queryString}` : ""}`);
  return { events: payload.events || [], nextCursor: payload.nextCursor || null };
}

export async function listClinicalAuditEvents(user: User, cursor?: string): Promise<AdminClinicalAuditPage> {
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  const queryString = query.toString();
  const payload = await adminRequest<{ events?: AdminClinicalAuditEvent[]; nextCursor?: string | null }>(user, `/api/admin/clinical-audit-logs${queryString ? `?${queryString}` : ""}`);
  return { events: payload.events || [], nextCursor: payload.nextCursor || null };
}

export async function listApplications(user: User): Promise<ProfessionalApplication[]> {
  const payload = await adminRequest<{ applications?: ProfessionalApplication[] }>(user, "/api/admin/applications");
  return payload.applications || [];
}

export async function listPaymentSettlementAlerts(user: User): Promise<PaymentSettlementAlert[]> {
  const payload = await adminRequest<{ alerts?: PaymentSettlementAlert[] }>(user, "/api/admin/payment-settlement-alerts");
  return payload.alerts || [];
}

export async function listPendingWalletRefunds(user: User): Promise<PendingWalletRefund[]> {
  const payload = await adminRequest<{ refunds?: PendingWalletRefund[] }>(user, "/api/admin/refunds");
  return payload.refunds || [];
}

export async function creditWalletRefund(user: User, input: { resourceType: PendingWalletRefund["resourceType"]; resourceId: string; confirmNoExternalRefund: true }) {
  return adminRequest<{ amount: number; currency: string; ledgerId: string; refundLedgerId: string; alreadyProcessed: boolean }>(user, "/api/admin/refunds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function getTransactionFeeSettings(user: User): Promise<TransactionFeeSettings> {
  const payload = await adminRequest<{ fees?: { allServices?: TransactionFeeSettings; teleconsultation?: TransactionFeeSettings } }>(user, "/api/admin/payment-settings");
  return payload.fees?.allServices || payload.fees?.teleconsultation || { active: true, rateBps: 350, percentage: 3.5, recipient: "NEXARIS" };
}

export async function saveTransactionFeeSettings(user: User, input: { active: boolean; percentage: number }) {
  const payload = await adminRequest<{ fees?: { allServices?: TransactionFeeSettings; teleconsultation?: TransactionFeeSettings } }>(user, "/api/admin/payment-settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allServices: input }),
  });
  return payload.fees?.allServices || payload.fees?.teleconsultation;
}

export async function getTeleconsultationShareSettings(user: User): Promise<TeleconsultationShareSettings> {
  const payload = await adminRequest<{ share?: TeleconsultationShareSettings }>(user, "/api/admin/teleconsultation-share");
  return payload.share || { doctorRateBps: 7000, nexarisRateBps: 3000, doctorPercentage: 70, nexarisPercentage: 30, basisConfirmed: false };
}

export async function saveTeleconsultationShareSettings(user: User, input: { doctorPercentage: number; nexarisPercentage: number }) {
  const payload = await adminRequest<{ share?: TeleconsultationShareSettings }>(user, "/api/admin/teleconsultation-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return payload.share;
}

export async function getNursingServiceSettings(user: User): Promise<NursingServiceSettings> {
  const payload = await adminRequest<{ zones?: NursingZone[]; periodRules?: NursingPeriodRules; pendingProfiles?: NursingProfileReview[] }>(user, "/api/admin/nursing-service-settings");
  return { zones: payload.zones || [], periodRules: payload.periodRules || DEFAULT_NURSING_PERIOD_RULES, pendingProfiles: payload.pendingProfiles || [] };
}

export const DEFAULT_NURSING_PERIOD_RULES: NursingPeriodRules = {
  DAY: { daysOfWeek: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "16:00", endDayOffset: 0 },
  NIGHT: { daysOfWeek: [1, 2, 3, 4, 5], startTime: "16:00", endTime: "08:00", endDayOffset: 1 },
  WEEKEND: { daysOfWeek: [6], startTime: "08:00", endTime: "08:00", endDayOffset: 2 },
};

export async function saveNursingServiceSettings(user: User, zones: NursingZone[], periodRules: NursingPeriodRules) {
  const payload = await adminRequest<{ zones?: NursingZone[]; periodRules?: NursingPeriodRules }>(user, "/api/admin/nursing-service-settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "save-settings", zones, periodRules }),
  });
  return { zones: payload.zones || [], periodRules: payload.periodRules || periodRules };
}

export async function reviewNursingServiceProfile(user: User, input: { uid: string; decision: "approve" | "reject"; scopeVerified?: boolean; reason?: string }) {
  return adminRequest<{ uid: string; serviceProfileStatus: string }>(user, "/api/admin/nursing-service-settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "review-profile", ...input }),
  });
}

export async function listHomeVisitRequests(user: User, cursor?: string | null): Promise<{ requests: AdminHomeVisitRequest[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const payload = await adminRequest<{ requests?: AdminHomeVisitRequest[]; nextCursor?: string | null }>(user, `/api/admin/home-visit-requests${query}`);
  return { requests: payload.requests || [], nextCursor: payload.nextCursor || null };
}

export async function updateHomeVisitRequestStatus(user: User, input: { requestId: string; status: "CONTACTED" | "CONFIRMED" | "UNAVAILABLE" }) {
  return adminRequest<{ requestId: string; status: string; alreadyInStatus: boolean }>(user, "/api/admin/home-visit-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function listHomeVisitProviders(user: User): Promise<AdminHomeVisitProvider[]> {
  const payload = await adminRequest<{ providers?: AdminHomeVisitProvider[] }>(user, "/api/admin/home-visit-providers");
  return payload.providers || [];
}

export async function saveHomeVisitProviderSettings(user: User, input: {
  uid: string;
  enabled: boolean;
  serviceTariffs: Record<string, number>;
  zones: { department: string; commune: string }[];
}) {
  return adminRequest<{ uid: string; enabled: boolean; serviceTariffs: Record<string, number>; zones: { department: string; commune: string }[] }>(user, "/api/admin/home-visit-providers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function listHomeVisitMissionReviews(user: User): Promise<AdminHomeVisitMissionReview[]> {
  const payload = await adminRequest<{ missions?: AdminHomeVisitMissionReview[] }>(user, "/api/admin/home-visit-missions");
  return payload.missions || [];
}

export async function listPharmacyProductsForReview(user: User): Promise<PharmacyProductReview[]> {
  const payload = await adminRequest<{ products?: PharmacyProductReview[] }>(user, "/api/admin/pharmacy-products");
  return payload.products || [];
}

export async function listPharmacyStockMovements(user: User, cursor?: string | null) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return adminRequest<{ movements?: PharmacyStockMovement[]; nextCursor?: string | null }>(user, `/api/admin/pharmacy-stock-movements${query}`);
}

export async function listDiagnosticOffersForReview(user: User): Promise<DiagnosticOfferReview[]> {
  const payload = await adminRequest<{ offers?: DiagnosticOfferReview[] }>(user, "/api/admin/diagnostic-offers");
  return payload.offers || [];
}

export async function getDiagnosticPartnerReport(user: User, providerUid: string): Promise<DiagnosticPartnerReport> {
  const query = new URLSearchParams({ providerUid });
  const payload = await adminRequest<{ report: DiagnosticPartnerReport }>(user, `/api/admin/diagnostic-partner-report?${query}`);
  return payload.report;
}

export async function listDiagnosticResultsForReview(user: User, status: DiagnosticResultReview["status"]): Promise<DiagnosticResultReview[]> {
  const payload = await adminRequest<{ results?: DiagnosticResultReview[] }>(user, `/api/admin/diagnostic-results?status=${encodeURIComponent(status)}`);
  return payload.results || [];
}

export async function listDiagnosticResultIssues(user: User, input: { status: "OPEN" | "RESOLVED" | "ALL"; cursor?: string | null }): Promise<{ issues: DiagnosticResultIssue[]; nextCursor: string | null }> {
  const query = new URLSearchParams({ status: input.status });
  if (input.cursor) query.set("cursor", input.cursor);
  const payload = await adminRequest<{ issues?: DiagnosticResultIssue[]; nextCursor?: string | null }>(user, `/api/admin/diagnostic-result-issues?${query}`);
  return { issues: payload.issues || [], nextCursor: payload.nextCursor || null };
}

export async function createDiagnosticResultIssue(user: User, input: { resultId: string; reason: string }) {
  return adminRequest<{ issueId: string; status: string }>(user, "/api/admin/diagnostic-result-issues", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "CREATE", ...input }),
  });
}

export async function resolveDiagnosticResultIssue(user: User, input: { issueId: string; reason: string }) {
  return adminRequest<{ issueId: string; status: string }>(user, "/api/admin/diagnostic-result-issues", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "RESOLVE", ...input }),
  });
}

export async function listDiagnosticPartnerContractDocuments(user: User, providerUid: string): Promise<{ documents: DiagnosticPartnerContractDocument[]; remainingSlots: number }> {
  const query = new URLSearchParams({ providerUid });
  const payload = await adminRequest<{ documents?: DiagnosticPartnerContractDocument[]; remainingSlots?: number }>(user, `/api/admin/diagnostic-partner-contracts?${query}`);
  return { documents: payload.documents || [], remainingSlots: Number(payload.remainingSlots) || 0 };
}

export async function startDiagnosticPartnerContractUpload(user: User, input: { providerUid: string; fileName: string; contentType: string; size: number }): Promise<DiagnosticPartnerContractUpload> {
  return adminRequest<DiagnosticPartnerContractUpload>(user, "/api/admin/diagnostic-partner-contracts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start", ...input }),
  });
}

export async function completeDiagnosticPartnerContractUpload(user: User, uploadId: string): Promise<{ document: DiagnosticPartnerContractDocument }> {
  return adminRequest<{ document: DiagnosticPartnerContractDocument }>(user, "/api/admin/diagnostic-partner-contracts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "finalize", uploadId }),
  });
}

export async function getDiagnosticPartnerContractDownloadUrl(user: User, providerUid: string, documentId: string): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
  const query = new URLSearchParams({ providerUid, documentId });
  return adminRequest<{ downloadUrl: string; expiresInSeconds: number }>(user, `/api/admin/diagnostic-partner-contracts?${query}`);
}

export async function openDiagnosticResultFile(user: User, resultId: string, fileId: string): Promise<{ url: string; expiresInSeconds: number }> {
  return adminRequest<{ url: string; expiresInSeconds: number }>(user, `/api/admin/diagnostic-results/${encodeURIComponent(resultId)}/files/${encodeURIComponent(fileId)}`);
}

export async function reviewDiagnosticResult(user: User, input: { resultId: string; action: "VALIDATE" | "REQUEST_CORRECTION" | "NOT_PERFORMED"; reason?: string }) {
  return adminRequest<{ status: string; patientVisible: boolean }>(user, "/api/admin/diagnostic-results", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function transferDiagnosticResultToPatient(user: User, resultId: string) {
  return adminRequest<{ status: string }>(user, `/api/admin/diagnostic-results/${encodeURIComponent(resultId)}/transfer`, { method: "POST" });
}

export async function reviewDiagnosticOffer(
  user: User,
  offerId: string,
  action: "PUBLISH" | "UPDATE_REQUIREMENTS" | "REQUEST_CORRECTION" | "REJECT",
  reason = "",
  resultRequirements?: DiagnosticOfferReview["resultRequirements"],
) {
  return adminRequest<{ publicationStatus: string }>(user, "/api/admin/diagnostic-offers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ offerId, action, reason, ...(resultRequirements ? { resultRequirements } : {}) }),
  });
}

export async function listLabSupportTickets(user: User): Promise<LabSupportTicket[]> {
  const payload = await adminRequest<{ tickets?: LabSupportTicket[] }>(user, "/api/admin/lab-support");
  return payload.tickets || [];
}

export async function getLabSupportTicket(user: User, ticketId: string): Promise<LabSupportTicket> {
  const payload = await adminRequest<{ ticket: LabSupportTicket }>(user, `/api/admin/lab-support?ticketId=${encodeURIComponent(ticketId)}`);
  return payload.ticket;
}

export async function replyToLabSupportTicket(user: User, ticketId: string, message: string) {
  return adminRequest<{ status: LabSupportStatus }>(user, "/api/admin/lab-support", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticketId, action: "REPLY", message }),
  });
}

export async function setLabSupportTicketStatus(user: User, ticketId: string, status: LabSupportStatus) {
  return adminRequest<{ status: LabSupportStatus }>(user, "/api/admin/lab-support", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticketId, action: "SET_STATUS", status }),
  });
}

export async function reviewPharmacyProduct(user: User, productId: string, action: "PUBLISH" | "REQUEST_CORRECTION" | "REJECT", reason = "") {
  return adminRequest<{ publicationStatus: string }>(user, "/api/admin/pharmacy-products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, action, reason }),
  });
}

export async function reviewPaymentSettlementAlert(user: User, input: { alertId: string; note: string; resolve: boolean; refundMethod?: "MONCASH_EXTERNAL" | "CASH_MANUAL"; refundReference?: string }) {
  return adminRequest<{ status: string }>(user, "/api/admin/payment-settlement-alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function reviewApplication(user: User, uid: string, decision: "approved" | "rejected", indicativeFee?: number, credentialsVerified = false) {
  return adminRequest<{ status: string; alreadyReviewed: boolean }>(user, "/api/admin/applications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uid, decision, credentialsVerified, ...(indicativeFee === undefined ? {} : { indicativeFee }) }),
  });
}
