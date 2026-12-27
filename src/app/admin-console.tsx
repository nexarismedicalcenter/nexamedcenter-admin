"use client";

import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { FormEvent, useEffect, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import DiagnosticResultReview from "./diagnostic-result-review";
import DiagnosticPartnerContracts from "./diagnostic-partner-contracts";
import LabSupportQueue from "./lab-support-queue";
import HomeVisitRequestQueue from "./home-visit-request-queue";
import HomeVisitProviderSettings from "./home-visit-provider-settings";
import HomeVisitMissionReview from "./home-visit-mission-review";
import NursingServicePanel from "./nursing-service-panel";
import { creditWalletRefund, ensureAccountPatientNumber, getDiagnosticPartnerReport, getOverview, getTeleconsultationShareSettings, getTransactionFeeSettings, listAccounts, listApplications, listAppointments, listAuditEvents, listClinicalAuditEvents, listDiagnosticOffersForReview, listPaymentSettlementAlerts, listPendingWalletRefunds, listPharmacyProductsForReview, listPharmacyStockMovements, reviewApplication, reviewDiagnosticOffer, reviewPaymentSettlementAlert, reviewPharmacyProduct, saveTeleconsultationShareSettings, saveTransactionFeeSettings, type AdminAccount, type AdminAppointment, type AdminAuditEvent, type AdminClinicalAuditEvent, type AdminOverview, type DiagnosticOfferReview, type DiagnosticPartnerReport, type PaymentSettlementAlert, type PendingWalletRefund, type PharmacyProductReview, type PharmacyStockMovement, type ProfessionalApplication, type TeleconsultationShareSettings, type TransactionFeeSettings } from "@/lib/nexa-api";

const labels: Record<string, string> = {
  patientProfiles: "Comptes patients",
  providerProfiles: "Profils professionnels",
  professionalApplications: "Candidatures",
  appointments: "Rendez-vous",
  nexaOrders: "Commandes NEXA",
  diagnosticOffers: "Offres laboratoire et imagerie",
  homeVisitRequests: "Demandes de visite à domicile",
  paymentSettlementAlerts: "Incidents de paiement à examiner",
};

const appointmentStatuses: Record<string, string> = {
  PENDING_PAYMENT: "Paiement attendu",
  CONFIRMED: "Confirmé",
  DOCTOR_ACCEPTED: "Accepté par le médecin",
  IN_PROGRESS: "En cours",
  COMPLETED: "Terminé",
  CANCELLED: "Annulé",
  PAYMENT_EXPIRED: "Paiement expiré",
  PAYMENT_CONFLICT_REFUND_REQUIRED: "Remboursement à rapprocher",
  PROVIDER_NO_SHOW_REFUND_REQUIRED: "Absence du médecin · remboursement en cours",
  PATIENT_NO_SHOW_RETAINED: "Absence du patient",
  REFUNDED: "Remboursé",
};

const appointmentTypeLabels: Record<string, string> = {
  teleconsultation: "Téléconsultation",
  doctor_proposed_appointment: "Rendez-vous proposé par le médecin",
  home_visit: "Visite médicale à domicile",
};

const homeVisitServiceLabels: Record<string, string> = {
  CONSULTATION_EXAMINATION: "Consultation et examen",
  EVALUATION_ORIENTATION: "Évaluation et orientation",
  CHRONIC_DISEASE_FOLLOW_UP: "Suivi des maladies chroniques",
  GERIATRIC_CARE: "Soins gériatriques",
  PEDIATRIC_CARE: "Soins pédiatriques",
  PALLIATIVE_CARE: "Soins palliatifs",
  NON_LIFE_THREATENING_URGENT_CARE: "Urgence non vitale",
  PRESCRIPTION_RENEWAL: "Renouvellement d’ordonnance",
  CERTIFICATE: "Certificat médical",
  PREVENTION_COUNSELING: "Conseils de prévention",
};

const paymentStatuses: Record<string, string> = {
  PENDING: "En attente",
  PAID: "Payé",
  CANCELLED: "Annulé",
  EXPIRED: "Expiré",
  FAILED: "Échoué",
  REFUNDED: "Remboursé",
};

const nursingQualificationLabels: Record<string, string> = {
  general_nursing: "Infirmier·ère généraliste",
  intensive_care: "Soins intensifs",
  geriatrics: "Gériatrie",
  pediatrics: "Pédiatrie",
  palliative_care: "Soins palliatifs",
  community_health: "Santé communautaire",
  anesthesia: "Anesthésie",
  instrumentation: "Instrumentation",
};

function applicationProviderLabel(application: ProfessionalApplication) {
  if (application.providerType === "doctor") return `Médecin · ${application.specialty}`;
  if (application.providerType === "nurse") return "Personnel infirmier à domicile";
  if (application.providerType === "laboratory") return "Laboratoire";
  if (application.providerType === "imaging") return "Centre d’imagerie";
  return "Pharmacie";
}

const pharmacyMovementLabels: Record<string, string> = {
  RECEIPT: "Réception de stock",
  RESERVATION: "Réservation de commande",
  RELEASE: "Libération de réservation",
  SALE: "Stock délivré",
};

const refundResourceLabels: Record<PendingWalletRefund["resourceType"], string> = {
  appointment: "Rendez-vous",
  "pharmacy-order": "Commande pharmacie",
  "laboratory-order": "Commande laboratoire",
  "imaging-order": "Commande imagerie",
};

function refundKey(refund: PendingWalletRefund) {
  return `${refund.resourceType}:${refund.resourceId}`;
}

function formatDate(value: string | null) {
  if (!value) return "Date non renseignée";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date non renseignée" : new Intl.DateTimeFormat("fr-HT", {
    timeZone: "America/Port-au-Prince", dateStyle: "medium", timeStyle: "short",
  }).format(date);
}

export default function AdminConsole() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [appointments, setAppointments] = useState<AdminAppointment[]>([]);
  const [appointmentCursor, setAppointmentCursor] = useState<string | null>(null);
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState("all");
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AdminAuditEvent[]>([]);
  const [auditCursor, setAuditCursor] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [clinicalAuditEvents, setClinicalAuditEvents] = useState<AdminClinicalAuditEvent[]>([]);
  const [clinicalAuditCursor, setClinicalAuditCursor] = useState<string | null>(null);
  const [clinicalAuditSearch, setClinicalAuditSearch] = useState("");
  const [clinicalAuditLoading, setClinicalAuditLoading] = useState(false);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [partnerReport, setPartnerReport] = useState<DiagnosticPartnerReport | null>(null);
  const [partnerContractsAccount, setPartnerContractsAccount] = useState<AdminAccount | null>(null);
  const [partnerReportLoadingUid, setPartnerReportLoadingUid] = useState("");
  const [accountType, setAccountType] = useState<"patients" | "providers">("patients");
  const [accountCursor, setAccountCursor] = useState<string | null>(null);
  const [accountSearch, setAccountSearch] = useState("");
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [applications, setApplications] = useState<ProfessionalApplication[]>([]);
  const [settlementAlerts, setSettlementAlerts] = useState<PaymentSettlementAlert[]>([]);
  const [pendingRefunds, setPendingRefunds] = useState<PendingWalletRefund[]>([]);
  const [transactionFee, setTransactionFee] = useState<TransactionFeeSettings | null>(null);
  const [transactionFeeRate, setTransactionFeeRate] = useState("3.5");
  const [transactionFeeActive, setTransactionFeeActive] = useState(true);
  const [savingTransactionFee, setSavingTransactionFee] = useState(false);
  const [teleconsultationShare, setTeleconsultationShare] = useState<TeleconsultationShareSettings | null>(null);
  const [doctorSharePercentage, setDoctorSharePercentage] = useState("70");
  const [nexarisSharePercentage, setNexarisSharePercentage] = useState("30");
  const [savingTeleconsultationShare, setSavingTeleconsultationShare] = useState(false);
  const [pharmacyProducts, setPharmacyProducts] = useState<PharmacyProductReview[]>([]);
  const [pharmacyStockMovements, setPharmacyStockMovements] = useState<PharmacyStockMovement[]>([]);
  const [pharmacyStockCursor, setPharmacyStockCursor] = useState<string | null>(null);
  const [pharmacyStockLoading, setPharmacyStockLoading] = useState(false);
  const [diagnosticOffers, setDiagnosticOffers] = useState<DiagnosticOfferReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [identityError, setIdentityError] = useState("");
  const [reviewingUid, setReviewingUid] = useState("");
  const [reviewFees, setReviewFees] = useState<Record<string, string>>({});
  const [credentialsChecks, setCredentialsChecks] = useState<Record<string, boolean>>({});
  const [alertNotes, setAlertNotes] = useState<Record<string, string>>({});
  const [refundReferences, setRefundReferences] = useState<Record<string, string>>({});
  const [refundModes, setRefundModes] = useState<Record<string, "MONCASH_EXTERNAL" | "CASH_MANUAL" | "">>({});
  const [reviewingAlertId, setReviewingAlertId] = useState("");
  const [refundConfirmations, setRefundConfirmations] = useState<Record<string, boolean>>({});
  const [creditingRefundKey, setCreditingRefundKey] = useState("");
  const [reviewingProductId, setReviewingProductId] = useState("");
  const [productReviewReasons, setProductReviewReasons] = useState<Record<string, string>>({});
  const [reviewingOfferId, setReviewingOfferId] = useState("");
  const [offerReviewReasons, setOfferReviewReasons] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (currentUser) => {
      setUser(currentUser);
      setLoading(Boolean(currentUser));
      setTransactionFee(null);
      setTeleconsultationShare(null);
      setPartnerReport(null);
      setPartnerContractsAccount(null);
      setPartnerReportLoadingUid("");
      if (!currentUser) {
        setOverview(null);
        setIdentityError("");
        setTransactionFeeRate("3.5");
        setTransactionFeeActive(true);
        setDoctorSharePercentage("70");
        setNexarisSharePercentage("30");
        return;
      }
      setIdentityError("");
      void ensureAccountPatientNumber(currentUser).catch((cause: unknown) => {
        setIdentityError(cause instanceof Error ? cause.message : "Le numéro NMC du compte n’a pas pu être confirmé.");
      });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([getOverview(user), listApplications(user), listPaymentSettlementAlerts(user), listPendingWalletRefunds(user), listPharmacyProductsForReview(user), listPharmacyStockMovements(user), listDiagnosticOffersForReview(user), listAccounts(user, "patients"), listAppointments(user), listAuditEvents(user), listClinicalAuditEvents(user)])
      .then(([result, pending, alerts, refunds, products, stockPage, offers, accountPage, appointmentPage, auditPage, clinicalAuditPage]) => { if (active) { setOverview(result); setApplications(pending); setSettlementAlerts(alerts); setPendingRefunds(refunds); setPharmacyProducts(products); setPharmacyStockMovements(stockPage.movements || []); setPharmacyStockCursor(stockPage.nextCursor || null); setDiagnosticOffers(offers); setAccounts(accountPage.accounts); setAccountCursor(accountPage.nextCursor); setAccountType("patients"); setAppointments(appointmentPage.appointments); setAppointmentCursor(appointmentPage.nextCursor); setAuditEvents(auditPage.events); setAuditCursor(auditPage.nextCursor); setClinicalAuditEvents(clinicalAuditPage.events); setClinicalAuditCursor(clinicalAuditPage.nextCursor); setError(""); } })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Le tableau de bord est indisponible.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void getTeleconsultationShareSettings(user).then((share) => {
      if (!active) return;
      setTeleconsultationShare(share);
      setDoctorSharePercentage(String(share.doctorPercentage));
      setNexarisSharePercentage(String(share.nexarisPercentage));
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Le partage des téléconsultations n’est pas accessible.");
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void getTransactionFeeSettings(user).then((settings) => {
      if (!active) return;
      setTransactionFee(settings); setTransactionFeeRate(String(settings.percentage)); setTransactionFeeActive(settings.active);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Les frais de transaction ne sont pas accessibles.");
    });
    return () => { active = false; };
  }, [user]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      setPassword("");
    } catch {
      setError("Connexion impossible. Vérifiez vos identifiants et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try { await signOut(getFirebaseAuth()); } finally { setBusy(false); }
  }

  async function handleReview(application: ProfessionalApplication, decision: "approved" | "rejected") {
    setReviewingUid(application.uid);
    setError("");
    try {
      const enteredFee = reviewFees[application.uid] ?? (application.indicativeFee ? String(application.indicativeFee) : "");
      await reviewApplication(user!, application.uid, decision, application.providerType === "doctor" && decision === "approved" ? Number(enteredFee) : undefined, credentialsChecks[application.uid] === true);
      const [nextOverview, nextApplications] = await Promise.all([getOverview(user!), listApplications(user!)]);
      setOverview(nextOverview);
      setApplications(nextApplications);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "La décision n’a pas été enregistrée.");
    } finally { setReviewingUid(""); }
  }

  function selectedRefundMethod(alert: PaymentSettlementAlert): "MONCASH_EXTERNAL" | "CASH_MANUAL" | "" {
    if (Object.prototype.hasOwnProperty.call(refundModes, alert.alertId)) {
      const selected = refundModes[alert.alertId];
      if (selected === "MONCASH_EXTERNAL" || selected === "CASH_MANUAL") return selected;
    }
    return alert.requestedRefundMethod === "CASH_MANUAL" ? "CASH_MANUAL" : "";
  }

  async function handleSettlementAlert(alert: PaymentSettlementAlert, resolve: boolean) {
    const refundMethod = selectedRefundMethod(alert);
    const refundReference = refundReferences[alert.alertId]?.trim() || "";
    if (resolve && !refundMethod) { setError("Le remboursement par défaut se crédite dans le portefeuille depuis la file au-dessus. Choisissez une méthode manuelle uniquement si elle a déjà été exécutée."); return; }
    if (resolve && !refundReference) { setError("Ajoutez la référence MonCash ou le numéro de reçu du remboursement en espèces."); return; }
    if (resolve && !window.confirm(refundMethod === "CASH_MANUAL"
      ? "Confirmez que les espèces ont été remises au patient et que la référence du reçu est enregistrée. NEXA ne remet pas l’argent automatiquement."
      : "Confirmez que le remboursement MonCash a été exécuté et que sa référence est vérifiable. NEXA ne lance pas le remboursement automatiquement.")) return;
    setReviewingAlertId(alert.alertId); setError("");
    try {
      await reviewPaymentSettlementAlert(user!, {
        alertId: alert.alertId,
        note: alertNotes[alert.alertId] || "",
        resolve,
        ...(resolve && refundMethod !== "" ? { refundMethod, refundReference } : {}),
      });
      const [nextOverview, nextAlerts] = await Promise.all([getOverview(user!), listPaymentSettlementAlerts(user!)]);
      setOverview(nextOverview); setSettlementAlerts(nextAlerts);
      setAlertNotes((current) => ({ ...current, [alert.alertId]: "" }));
      setRefundReferences((current) => ({ ...current, [alert.alertId]: "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le suivi de l’incident n’a pas été enregistré."); }
    finally { setReviewingAlertId(""); }
  }

  async function handleWalletRefund(refund: PendingWalletRefund) {
    const key = refundKey(refund);
    if (!user || !refundConfirmations[key]) return;
    const amount = `${new Intl.NumberFormat("fr-HT").format(refund.amount)} ${refund.currency}`;
    if (!window.confirm(`Créditer ${amount} au portefeuille NEXA du patient ? Cette action ne déclenche aucun remboursement MonCash et ne doit pas être utilisée si un remboursement externe a déjà été fait.`)) return;
    setCreditingRefundKey(key); setError("");
    try {
      await creditWalletRefund(user, { resourceType: refund.resourceType, resourceId: refund.resourceId, confirmNoExternalRefund: true });
      const [nextRefunds, nextAlerts] = await Promise.all([listPendingWalletRefunds(user), listPaymentSettlementAlerts(user)]);
      setPendingRefunds(nextRefunds); setSettlementAlerts(nextAlerts);
      setRefundConfirmations((current) => ({ ...current, [key]: false }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le crédit du portefeuille n’a pas été enregistré."); }
    finally { setCreditingRefundKey(""); }
  }

  async function handleTransactionFeeSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const percentage = Number(transactionFeeRate);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) { setError("Le taux doit être compris entre 0 et 100 %."); return; }
    setSavingTransactionFee(true); setError("");
    try {
      const saved = await saveTransactionFeeSettings(user, { active: transactionFeeActive, percentage });
      if (saved) { setTransactionFee(saved); setTransactionFeeRate(String(saved.percentage)); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le taux de frais n’a pas été enregistré."); }
    finally { setSavingTransactionFee(false); }
  }

  async function handleTeleconsultationShareSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const doctorPercentage = Number(doctorSharePercentage);
    const nexarisPercentage = Number(nexarisSharePercentage);
    if (![doctorPercentage, nexarisPercentage].every((value) => Number.isFinite(value) && value >= 0 && value <= 100 && Math.round(value * 100) === value * 100) || Math.round(doctorPercentage * 100) + Math.round(nexarisPercentage * 100) !== 10_000) {
      setError("Les parts médecin et NEXARIS doivent totaliser exactement 100 %, avec au plus deux décimales.");
      return;
    }
    setSavingTeleconsultationShare(true); setError("");
    try {
      const saved = await saveTeleconsultationShareSettings(user, { doctorPercentage, nexarisPercentage });
      if (saved) {
        setTeleconsultationShare(saved);
        setDoctorSharePercentage(String(saved.doctorPercentage));
        setNexarisSharePercentage(String(saved.nexarisPercentage));
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le partage des téléconsultations n’a pas été enregistré."); }
    finally { setSavingTeleconsultationShare(false); }
  }

  async function handlePharmacyProductReview(product: PharmacyProductReview, action: "PUBLISH" | "REQUEST_CORRECTION" | "REJECT") {
    const reason = productReviewReasons[product.id]?.trim() || "";
    if (action !== "PUBLISH" && !reason) { setError("Ajoutez un motif pour demander une correction ou refuser le produit."); return; }
    setReviewingProductId(product.id); setError("");
    try {
      await reviewPharmacyProduct(user!, product.id, action, reason);
      setPharmacyProducts(await listPharmacyProductsForReview(user!));
      setProductReviewReasons((current) => ({ ...current, [product.id]: "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La revue du produit n’a pas été enregistrée."); }
    finally { setReviewingProductId(""); }
  }

  async function handleDiagnosticOfferReview(offer: DiagnosticOfferReview, action: "PUBLISH" | "UPDATE_REQUIREMENTS" | "REQUEST_CORRECTION" | "REJECT") {
    const reason = offerReviewReasons[offer.id]?.trim() || "";
    if (action !== "PUBLISH" && action !== "UPDATE_REQUIREMENTS" && !reason) { setError("Ajoutez un motif pour demander une correction ou refuser l’offre."); return; }
    setReviewingOfferId(offer.id); setError("");
    try {
      await reviewDiagnosticOffer(user!, offer.id, action, reason, action === "PUBLISH" || action === "UPDATE_REQUIREMENTS" ? offer.resultRequirements : undefined);
      setDiagnosticOffers(await listDiagnosticOffersForReview(user!));
      setOfferReviewReasons((current) => ({ ...current, [offer.id]: "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La revue de l’offre n’a pas été enregistrée."); }
    finally { setReviewingOfferId(""); }
  }

  function updateDiagnosticOfferRequirements(offerId: string, update: Partial<DiagnosticOfferReview["resultRequirements"]>) {
    setDiagnosticOffers((current) => current.map((offer) => offer.id === offerId
      ? { ...offer, resultRequirements: { ...offer.resultRequirements, ...update } }
      : offer));
  }

  function diagnosticRequirementsArePublishable(offer: DiagnosticOfferReview) {
    const categories = offer.resultRequirements.requiredCategories;
    const hasPrimaryCategory = offer.providerType === "laboratory"
      ? categories.includes("LAB_RESULT")
      : categories.some((category) => category === "IMAGING" || category === "RADIOLOGY_REPORT");
    return hasPrimaryCategory && offer.resultRequirements.allowedMimeTypes.length > 0;
  }

  async function changeAccountType(type: "patients" | "providers") {
    if (!user) return;
    setPartnerReport(null);
    setAccountType(type); setAccountsLoading(true); setError("");
    try {
      const page = await listAccounts(user, type);
      setAccounts(page.accounts); setAccountCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La liste des comptes est indisponible."); }
    finally { setAccountsLoading(false); }
  }

  async function loadDiagnosticPartnerReport(account: AdminAccount) {
    if (!user || !["laboratory", "imaging"].includes(account.type)) return;
    setPartnerReportLoadingUid(account.uid); setError("");
    try {
      setPartnerReport(await getDiagnosticPartnerReport(user, account.uid));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le rapport du partenaire n’est pas disponible.");
      setPartnerReport(null);
    } finally { setPartnerReportLoadingUid(""); }
  }

  async function loadMoreAccounts() {
    if (!user || !accountCursor) return;
    setAccountsLoading(true); setError("");
    try {
      const page = await listAccounts(user, accountType, accountCursor);
      setAccounts((current) => [...current, ...page.accounts]); setAccountCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La page suivante est indisponible."); }
    finally { setAccountsLoading(false); }
  }

  async function loadMoreAppointments() {
    if (!user || !appointmentCursor) return;
    setAppointmentsLoading(true); setError("");
    try {
      const page = await listAppointments(user, appointmentCursor);
      setAppointments((current) => [...current, ...page.appointments]); setAppointmentCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La page suivante des rendez-vous est indisponible."); }
    finally { setAppointmentsLoading(false); }
  }

  async function loadMorePharmacyStockMovements() {
    if (!user || !pharmacyStockCursor) return;
    setPharmacyStockLoading(true); setError("");
    try {
      const page = await listPharmacyStockMovements(user, pharmacyStockCursor);
      setPharmacyStockMovements((current) => [...current, ...(page.movements || [])]);
      setPharmacyStockCursor(page.nextCursor || null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le journal pharmacie est indisponible."); }
    finally { setPharmacyStockLoading(false); }
  }

  async function loadMoreAuditEvents() {
    if (!user || !auditCursor) return;
    setAuditLoading(true); setError("");
    try {
      const page = await listAuditEvents(user, auditCursor);
      setAuditEvents((current) => [...current, ...page.events]); setAuditCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La page suivante du journal est indisponible."); }
    finally { setAuditLoading(false); }
  }

  async function loadMoreClinicalAuditEvents() {
    if (!user || !clinicalAuditCursor) return;
    setClinicalAuditLoading(true); setError("");
    try {
      const page = await listClinicalAuditEvents(user, clinicalAuditCursor);
      setClinicalAuditEvents((current) => [...current, ...page.events]); setClinicalAuditCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La page suivante du journal clinique est indisponible."); }
    finally { setClinicalAuditLoading(false); }
  }

  async function refreshDashboard() {
    if (!user) return;
    setLoading(true);
    try {
      const [nextOverview, nextApplications, nextAlerts, nextRefunds, nextProducts, nextOffers, accountPage, appointmentPage, auditPage, clinicalAuditPage] = await Promise.all([getOverview(user), listApplications(user), listPaymentSettlementAlerts(user), listPendingWalletRefunds(user), listPharmacyProductsForReview(user), listDiagnosticOffersForReview(user), listAccounts(user, accountType), listAppointments(user), listAuditEvents(user), listClinicalAuditEvents(user)]);
      setOverview(nextOverview); setApplications(nextApplications); setSettlementAlerts(nextAlerts); setPendingRefunds(nextRefunds); setPharmacyProducts(nextProducts); setDiagnosticOffers(nextOffers); setAccounts(accountPage.accounts); setAccountCursor(accountPage.nextCursor); setAppointments(appointmentPage.appointments); setAppointmentCursor(appointmentPage.nextCursor); setAuditEvents(auditPage.events); setAuditCursor(auditPage.nextCursor); setClinicalAuditEvents(clinicalAuditPage.events); setClinicalAuditCursor(clinicalAuditPage.nextCursor); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Actualisation impossible."); }
    finally { setLoading(false); }
  }

  const normalizedAccountSearch = accountSearch.trim().toLocaleLowerCase("fr");
  const visibleAccounts = accounts.filter((account) => [
    account.uid, account.name, account.email, account.phone, account.patientNumber,
    account.type, account.status, account.specialty, account.department, account.commune,
  ].some((value) => String(value || "").toLocaleLowerCase("fr").includes(normalizedAccountSearch)));
  const normalizedAppointmentSearch = appointmentSearch.trim().toLocaleLowerCase("fr");
  const visibleAppointments = appointments.filter((appointment) =>
    (appointmentStatusFilter === "all" || appointment.status === appointmentStatusFilter) && [
      appointment.appointmentId, appointment.patientUid, appointment.providerUid, appointment.providerName,
      appointment.status, appointment.bookingType, appointment.paymentStatus, appointment.noShowOutcome,
    ].some((value) => String(value || "").toLocaleLowerCase("fr").includes(normalizedAppointmentSearch)),
  );
  const normalizedAuditSearch = auditSearch.trim().toLocaleLowerCase("fr");
  const visibleAuditEvents = auditEvents.filter((event) => [event.actorUid, event.action, event.resource, event.status]
    .some((value) => String(value || "").toLocaleLowerCase("fr").includes(normalizedAuditSearch)));
  const normalizedClinicalAuditSearch = clinicalAuditSearch.trim().toLocaleLowerCase("fr");
  const visibleClinicalAuditEvents = clinicalAuditEvents.filter((event) => [event.actorUid, event.action, event.appointmentId, event.recordId, event.prescriptionId, event.orderId]
    .some((value) => String(value || "").toLocaleLowerCase("fr").includes(normalizedClinicalAuditSearch)));

  if (loading && !user) {
    return <main className="admin-loading" role="status">Ouverture de la console NEXA…</main>;
  }

  if (!user) {
    return (
      <main className="admin-login-page">
        <section className="admin-login-card" aria-labelledby="login-title">
          <div className="admin-brand"><span>N</span><strong>NEXA <small>MEDICAL CENTER</small></strong></div>
          <p className="admin-kicker">Console privée</p>
          <h1 id="login-title">Administration NEXA.</h1>
          <p className="admin-copy">Connectez-vous avec un compte administrateur NEXA autorisé.</p>
          <form className="admin-login-form" onSubmit={handleLogin}>
            <label>Adresse e-mail<input autoComplete="username" autoFocus required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>Mot de passe<input autoComplete="current-password" required type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            {error ? <p className="admin-error" role="alert">{error}</p> : null}
            <button className="admin-button" disabled={busy} type="submit">{busy ? "Connexion…" : "Se connecter"}</button>
          </form>
          <p className="admin-security-note">L’accès est vérifié côté serveur. Cette console n’accède pas directement à Firestore.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div className="admin-brand"><span>N</span><strong>NEXA <small>MEDICAL CENTER</small></strong></div>
        <div className="admin-user"><span>{user.email}</span><button className="admin-button admin-button-light" disabled={busy} onClick={handleLogout} type="button">Se déconnecter</button></div>
      </header>
      <section className="admin-page-heading">
        <div><p className="admin-kicker">Console indépendante</p><h1>Vue d’ensemble</h1><p className="admin-copy">Données agrégées du projet Firebase NEXA.</p></div>
        <button className="admin-button admin-button-light" disabled={loading} onClick={() => void refreshDashboard()} type="button">{loading ? "Actualisation…" : "Actualiser"}</button>
      </section>
      {error ? <div className="admin-error admin-error-banner" role="alert">{error}</div> : null}
      {identityError ? <div className="admin-error admin-error-banner" role="alert">Le compte est connecté, mais son numéro NMC n’a pas pu être vérifié : {identityError}</div> : null}
      <section className="admin-metrics" aria-label="Indicateurs principaux">
        {Object.entries(labels).map(([key, label]) => (
          <article className="admin-metric" key={key}><span>{label}</span><strong>{overview?.counts[key] ?? "—"}</strong><small>Enregistrés dans NEXA</small></article>
        ))}
      </section>
      <section className="admin-panel admin-accounts-panel" aria-labelledby="admin-accounts-title">
        <div className="admin-account-heading"><div><p className="admin-kicker">Répertoire NEXA</p><h2 id="admin-accounts-title">Comptes</h2><p className="admin-copy">Les accès sont journalisés. Les dossiers médicaux ne sont pas affichés dans ce répertoire.</p></div><div className="admin-account-controls"><label>Catégorie<select disabled={accountsLoading} value={accountType} onChange={(event) => void changeAccountType(event.target.value as "patients" | "providers")}><option value="patients">Patients</option><option value="providers">Professionnels</option></select></label><label>Rechercher sur cette page<input value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} placeholder="Nom, numéro, e-mail ou UID" /></label></div></div>
        <div className="admin-account-content">
          {accountsLoading ? <p className="admin-empty" role="status">Chargement des comptes…</p> : visibleAccounts.length ? <div className="admin-account-list">{visibleAccounts.map((account) => <article className="admin-account-card" key={`${account.type}-${account.uid}`}>
            <div><h3>{account.name || "Nom non renseigné"}</h3><p>{account.type === "patient" ? `Patient · ${account.patientNumber || "Numéro non attribué"}` : `${account.type === "doctor" ? "Médecin" : account.type === "pharmacy" ? "Pharmacie" : account.type === "laboratory" ? "Laboratoire" : account.type === "imaging" ? "Imagerie" : "Professionnel"}${account.specialty ? ` · ${account.specialty}` : ""}`}</p><p>{[account.commune, account.department].filter(Boolean).join(" · ") || "Localisation non renseignée"}</p><p>{account.email || "E-mail non disponible"}{account.phone ? ` · ${account.phone}` : ""}</p></div>
            <div className="admin-account-meta"><span>{account.type === "patient" ? account.profileComplete ? "Profil complet" : "Profil à compléter" : account.status === "verified" ? account.publiclyListed ? "Vérifié · visible" : "Vérifié · masqué" : account.status || "État inconnu"}</span><small>{account.createdAt ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium" }).format(new Date(account.createdAt)) : "Date non disponible"}</small><small>UID : {account.uid}</small>{["laboratory", "imaging"].includes(account.type) ? <><button className="admin-button admin-button-light" disabled={Boolean(partnerReportLoadingUid)} onClick={() => void loadDiagnosticPartnerReport(account)} type="button">{partnerReportLoadingUid === account.uid ? "Calcul du rapport…" : "Rapport d’activité"}</button><button className="admin-button admin-button-light" onClick={() => setPartnerContractsAccount(account)} type="button">Documents contractuels</button></> : null}</div>
          </article>)}</div> : <p className="admin-empty">{accounts.length ? "Aucun compte ne correspond à cette recherche sur la page chargée." : "Aucun compte dans cette catégorie."}</p>}
          {accountCursor ? <button className="admin-button admin-button-light admin-account-more" disabled={accountsLoading} onClick={() => void loadMoreAccounts()} type="button">{accountsLoading ? "Chargement…" : "Charger la page suivante"}</button> : null}
          {partnerReport ? <section className="admin-panel" aria-labelledby="diagnostic-partner-report-title" aria-live="polite"><div><p className="admin-kicker">Rapport partenaire</p><h3 id="diagnostic-partner-report-title">{partnerReport.providerName}</h3><p className="admin-copy">{partnerReport.providerType === "laboratory" ? "Laboratoire" : "Centre d’imagerie"} · {partnerReport.providerStatus}</p><p className="admin-copy">Rapport d’activité uniquement. Les commissions, versements et montants dus ne sont pas calculés tant que les règles NEXA ne sont pas définies.</p></div><div className="admin-metrics" aria-label="Indicateurs du partenaire"><article className="admin-metric"><span>Commandes affectées</span><strong>{partnerReport.ordersAssigned}</strong></article><article className="admin-metric"><span>Examens réalisés</span><strong>{partnerReport.examsPerformed}</strong></article><article className="admin-metric"><span>Non réalisés</span><strong>{partnerReport.examsNotPerformed}</strong></article><article className="admin-metric"><span>Corrections en attente</span><strong>{partnerReport.correctionsPending}</strong></article><article className="admin-metric"><span>Résultats en revue NEXA</span><strong>{partnerReport.resultsPendingReview}</strong></article><article className="admin-metric"><span>Résultats validés</span><strong>{partnerReport.examsValidated}</strong></article><article className="admin-metric"><span>Résultats remis au patient</span><strong>{partnerReport.resultsAvailable}</strong></article></div></section> : null}
          {partnerContractsAccount && user ? <DiagnosticPartnerContracts user={user} providerUid={partnerContractsAccount.uid} providerName={partnerContractsAccount.name || (partnerContractsAccount.type === "laboratory" ? "Laboratoire" : "Centre d’imagerie")} onClose={() => setPartnerContractsAccount(null)} /> : null}
        </div>
      </section>
      <section className="admin-panel admin-appointments-panel" aria-labelledby="admin-appointments-title">
        <div className="admin-account-heading"><div><p className="admin-kicker">Opérations</p><h2 id="admin-appointments-title">Rendez-vous</h2><p className="admin-copy">Vue de suivi en lecture seule. Aucun motif médical ni message de consultation n’est affiché.</p></div><div className="admin-account-controls"><label>État du rendez-vous<select value={appointmentStatusFilter} onChange={(event) => setAppointmentStatusFilter(event.target.value)}><option value="all">Tous les états</option>{Object.entries(appointmentStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Rechercher sur les rendez-vous chargés<input value={appointmentSearch} onChange={(event) => setAppointmentSearch(event.target.value)} placeholder="Référence, UID ou nom professionnel" /></label></div></div>
        <div className="admin-account-content">
          {appointmentsLoading ? <p className="admin-empty" role="status">Chargement des rendez-vous…</p> : visibleAppointments.length ? <div className="admin-account-list">{visibleAppointments.map((appointment) => <article className="admin-appointment-card" key={appointment.appointmentId}>
            <div className="admin-appointment-heading">
              <div>
                <h3>{appointment.providerName || "Professionnel NEXA"}</h3>
                <p>{appointmentTypeLabels[appointment.bookingType] || appointment.bookingType} · {appointment.durationMinutes} min · {formatDate(appointment.startsAt)}{appointment.endsAt ? ` · fin ${formatDate(appointment.endsAt)}` : ""}</p>
                {appointment.homeVisitServiceId ? <p>Service demandé : {homeVisitServiceLabels[appointment.homeVisitServiceId] || "Service à domicile"}</p> : null}
                <p>Patient UID : {appointment.patientUid || "Non renseigné"}</p>
                <p>Professionnel UID : {appointment.providerUid || "Non renseigné"}</p>
                <small>Référence : {appointment.appointmentId}</small>
              </div>
              <div className="admin-account-meta">
                <span>{appointmentStatuses[appointment.status] || appointment.status}</span>
                <small>Paiement : {paymentStatuses[appointment.paymentStatus] || appointment.paymentStatus}</small>
                <strong>Service {new Intl.NumberFormat("fr-HT").format(appointment.amount)} {appointment.currency}</strong>
                {appointment.transactionFee > 0 ? <small>Frais {new Intl.NumberFormat("fr-HT").format(appointment.transactionFee)} {appointment.currency} · total {new Intl.NumberFormat("fr-HT").format(appointment.totalAmount)} {appointment.currency}</small> : null}
                {appointment.teleconsultationSharePolicy ? <small>Parts enregistrées : médecin {appointment.teleconsultationSharePolicy.doctorRateBps / 100} % · NEXARIS {appointment.teleconsultationSharePolicy.nexarisRateBps / 100} % · assiette à confirmer</small> : null}
                {appointment.noShowOutcome === "PROVIDER_UNRESPONSIVE" ? <small className="admin-appointment-outcome">Deux appels initiés par le patient sont restés sans réponse du médecin · prix du service crédité au Wallet; frais conservés.</small> : null}
                {appointment.noShowOutcome === "PATIENT_UNRESPONSIVE" ? <small className="admin-appointment-outcome">Deux appels initiés par le médecin sont restés sans réponse du patient · prix du service conservé par NEXA; rien dû au médecin.</small> : null}
                {appointment.noShowAt ? <small>Absence constatée : {formatDate(appointment.noShowAt)}</small> : null}
                {appointment.refundRequired || (appointment.refundStatus && appointment.refundStatus !== "NOT_APPLICABLE") ? <small className="admin-refund-needed">Remboursement · {appointment.refundStatus || "à traiter"}{appointment.refundMethod ? ` · ${appointment.refundMethod === "NEXA_WALLET" ? "portefeuille NEXA" : appointment.refundMethod === "MONCASH_EXTERNAL" ? "MonCash externe" : appointment.refundMethod}` : ""}</small> : null}
                {appointment.sessionStatus ? <small>Séance : {appointment.sessionStatus}</small> : null}
                {appointment.homeVisitMissionStatus ? <small>Mission à domicile : {appointment.homeVisitMissionStatus}</small> : null}
              </div>
            </div>
          </article>)}</div> : <p className="admin-empty">{appointments.length ? "Aucun rendez-vous ne correspond à ces filtres sur les pages chargées." : "Aucun rendez-vous enregistré."}</p>}
          {appointmentCursor ? <button className="admin-button admin-button-light admin-account-more" disabled={appointmentsLoading} onClick={() => void loadMoreAppointments()} type="button">{appointmentsLoading ? "Chargement…" : "Charger les rendez-vous précédents"}</button> : null}
        </div>
      </section>
      <HomeVisitRequestQueue user={user} />
      <HomeVisitProviderSettings user={user} />
      <HomeVisitMissionReview user={user} />
      <section className="admin-panel admin-audit-panel" aria-labelledby="admin-audit-title">
        <div className="admin-account-heading"><div><p className="admin-kicker">Traçabilité</p><h2 id="admin-audit-title">Journal des opérations</h2><p className="admin-copy">Événements consignés dans le journal opérationnel NEXA. Les motifs et contenus médicaux ne sont pas affichés.</p></div><div className="admin-account-controls"><label>Rechercher dans les événements chargés<input value={auditSearch} onChange={(event) => setAuditSearch(event.target.value)} placeholder="Action, ressource ou UID" /></label></div></div>
        <div className="admin-account-content">
          {auditLoading ? <p className="admin-empty" role="status">Chargement du journal…</p> : visibleAuditEvents.length ? <div className="admin-audit-list">{visibleAuditEvents.map((event) => <article className="admin-audit-event" key={event.id}><div><strong>{event.action}</strong>{event.resource ? <span>{event.resource}</span> : null}</div><div className="admin-account-meta"><span>{formatDate(event.createdAt)}</span><small>Acteur UID : {event.actorUid || "Non renseigné"}</small>{event.status ? <small>État : {event.status}</small> : null}</div></article>)}</div> : <p className="admin-empty">{auditEvents.length ? "Aucun événement ne correspond à cette recherche sur les pages chargées." : "Aucun événement enregistré."}</p>}
          {auditCursor ? <button className="admin-button admin-button-light admin-account-more" disabled={auditLoading} onClick={() => void loadMoreAuditEvents()} type="button">{auditLoading ? "Chargement…" : "Charger les événements précédents"}</button> : null}
        </div>
      </section>
      <section className="admin-panel admin-audit-panel" aria-labelledby="admin-clinical-audit-title">
        <div className="admin-account-heading"><div><p className="admin-kicker">Données sensibles</p><h2 id="admin-clinical-audit-title">Accès et actions cliniques</h2><p className="admin-copy">Journal technique sans notes, diagnostics ni contenu de dossier. L’ouverture de ce journal est également consignée.</p></div><div className="admin-account-controls"><label>Rechercher dans les événements chargés<input value={clinicalAuditSearch} onChange={(event) => setClinicalAuditSearch(event.target.value)} placeholder="Action, rendez-vous, dossier ou UID" /></label></div></div>
        <div className="admin-account-content">
          {clinicalAuditLoading ? <p className="admin-empty" role="status">Chargement du journal clinique…</p> : visibleClinicalAuditEvents.length ? <div className="admin-audit-list">{visibleClinicalAuditEvents.map((event) => <article className="admin-audit-event" key={event.id}><div><strong>{event.action}</strong>{event.appointmentId ? <span>Rendez-vous : {event.appointmentId}</span> : null}{event.recordId ? <span>Dossier : {event.recordId}</span> : null}{event.prescriptionId ? <span>Ordonnance : {event.prescriptionId}</span> : null}{event.orderId ? <span>Commande : {event.orderId}</span> : null}{event.version !== null ? <span>Version : {event.version}</span> : null}</div><div className="admin-account-meta"><span>{formatDate(event.createdAt)}</span><small>Acteur UID : {event.actorUid || "Non renseigné"}</small></div></article>)}</div> : <p className="admin-empty">{clinicalAuditEvents.length ? "Aucun événement ne correspond à cette recherche sur les pages chargées." : "Aucun événement clinique enregistré."}</p>}
          {clinicalAuditCursor ? <button className="admin-button admin-button-light admin-account-more" disabled={clinicalAuditLoading} onClick={() => void loadMoreClinicalAuditEvents()} type="button">{clinicalAuditLoading ? "Chargement…" : "Charger les événements précédents"}</button> : null}
        </div>
      </section>
      <section className="admin-panel">
        <div><p className="admin-kicker">Sécurité du catalogue</p><h2>Produits pharmacie</h2><p>{pharmacyProducts.length} fiche{pharmacyProducts.length === 1 ? "" : "s"} en attente de revue.</p><p className="admin-copy">Vérifiez les informations médicament et la catégorie réglementaire avant publication. Une fiche refusée ou à corriger reste hors du catalogue patient.</p></div>
        {pharmacyProducts.length ? <div className="admin-application-list">{pharmacyProducts.map((product) => <article className="admin-application" key={product.id}>
          <div className="admin-application-heading"><div><h3>{product.name}</h3><p>{product.dci} · {product.dosage} · {product.pharmaceuticalForm}</p><p>Classe : {product.therapeuticClass} · Catégorie : {product.regulatoryCategory}{product.prescriptionRequired ? " · Ordonnance obligatoire" : ""}</p><p>Prix : {new Intl.NumberFormat("fr-HT").format(product.price)} HTG · Stock valide : {product.stock} · Réservé : {product.reservedStock} · Vendable : {product.availableStock}</p>{product.lots.length ? <ul aria-label={`Lots de ${product.name}`}>{product.lots.map((lot) => <li key={`${product.id}-${lot.lotNumber}`}>{lot.lotNumber} · expiration {lot.expirationDate} · quantité {lot.quantityAvailable} · {lot.reservedQuantity} réservée(s) · {lot.status}</li>)}</ul> : <p role="alert">Aucun lot enregistré : le produit ne peut pas être publié.</p>}<p>Fabricant : {product.manufacturer || "Non renseigné"}</p><p>Modalité : {product.deliveryMode === "delivery" ? "Livraison" : product.deliveryMode === "both" ? "Retrait et livraison" : "Retrait"}{product.coldChainRequired ? " · Chaîne du froid" : ""}</p>{product.deliveryZones?.length ? <ul>{product.deliveryZones.map((zone, index) => <li key={`${zone.department}-${zone.commune}-${index}`}>{zone.department} · {zone.commune} · {new Intl.NumberFormat("fr-HT").format(zone.feeHTG)} HTG · {zone.etaLabel}{zone.active === false ? " · inactive" : ""}</li>)}</ul> : null}{product.publicDescription ? <p>{product.publicDescription}</p> : null}<p>Pharmacie UID : {product.providerUid}</p></div></div>
          <label className="admin-alert-label">Motif de correction ou de refus<input maxLength={500} value={productReviewReasons[product.id] || ""} onChange={(event) => setProductReviewReasons((current) => ({ ...current, [product.id]: event.target.value }))} /></label>
          <div className="admin-application-actions"><button className="admin-button" disabled={Boolean(reviewingProductId) || product.availableStock < 1} onClick={() => void handlePharmacyProductReview(product, "PUBLISH")} type="button">{reviewingProductId === product.id ? "Traitement…" : "Approuver et publier"}</button><button className="admin-button admin-button-light" disabled={Boolean(reviewingProductId) || !productReviewReasons[product.id]?.trim()} onClick={() => void handlePharmacyProductReview(product, "REQUEST_CORRECTION")} type="button">Demander une correction</button><button className="admin-button admin-button-danger" disabled={Boolean(reviewingProductId) || !productReviewReasons[product.id]?.trim()} onClick={() => void handlePharmacyProductReview(product, "REJECT")} type="button">Refuser</button></div>
        </article>)}</div> : <p className="admin-empty">Aucun produit en attente de revue.</p>}
      </section>
      <section className="admin-panel" aria-labelledby="admin-pharmacy-stock-title">
        <div><p className="admin-kicker">Traçabilité pharmacie</p><h2 id="admin-pharmacy-stock-title">Journal des mouvements de stock</h2><p className="admin-copy">Réceptions, réservations, libérations et délivrances NEXA. L’historique est en lecture seule et ne contient pas d’identité patient.</p></div>
        {pharmacyStockMovements.length ? <div className="admin-audit-list">{pharmacyStockMovements.map((movement) => <article className="admin-audit-event" key={movement.id}>
          <div><strong>{pharmacyMovementLabels[movement.movementType] || movement.movementType}</strong><span>Produit : {movement.productId} · Pharmacie UID : {movement.providerUid}</span><span>Quantité : {movement.quantity}{movement.orderId ? ` · Commande : ${movement.orderId}` : ""}</span>{movement.lotAllocations.length ? <span>{movement.lotAllocations.map((lot) => `${lot.lotNumber} : ${lot.quantity}`).join(" · ")}</span> : null}{movement.reason ? <span>Motif : {movement.reason}</span> : null}</div>
          <div className="admin-account-meta"><span>{formatDate(movement.createdAt)}</span><small>Acteur UID : {movement.actorUid || "Non renseigné"}</small></div>
        </article>)}</div> : <p className="admin-empty">Aucun mouvement de stock NEXA enregistré.</p>}
        {pharmacyStockCursor ? <button className="admin-button admin-button-light admin-account-more" disabled={pharmacyStockLoading} onClick={() => void loadMorePharmacyStockMovements()} type="button">{pharmacyStockLoading ? "Chargement…" : "Charger les mouvements précédents"}</button> : null}
      </section>
      <section className="admin-panel">
        <div><p className="admin-kicker">Sécurité du catalogue</p><h2>Offres laboratoire et imagerie</h2><p>{diagnosticOffers.filter((offer) => offer.publicationStatus === "PENDING_REVIEW").length} en attente · {diagnosticOffers.filter((offer) => offer.publicationStatus === "PUBLISHED").length} publiées</p><p className="admin-copy">Vérifiez les offres en attente et configurez les pièces exigées pour les résultats. Une modification d’offre publiée s’applique aux nouvelles commandes; les exigences des commandes existantes restent inchangées.</p></div>
        {diagnosticOffers.length ? <div className="admin-application-list">{diagnosticOffers.map((offer) => <article className="admin-application" key={offer.id}>
          <div className="admin-application-heading"><div><h3>{offer.name}</h3><p>{offer.providerType === "laboratory" ? "Laboratoire" : "Centre d’imagerie"} · UID partenaire : {offer.providerUid} · {offer.publicationStatus === "PUBLISHED" ? "Publiée" : "En attente de revue"}</p><p>{offer.category || "Sans catégorie"} · {new Intl.NumberFormat("fr-HT").format(offer.price)} HTG{offer.requiresPrescription ? " · Ordonnance requise" : ""}{offer.appointmentRequired ? " · Rendez-vous requis" : ""}{offer.homeSampling ? " · Prélèvement à domicile proposé" : ""}</p>{offer.specimenType ? <p>Prélèvement : {offer.specimenType}</p> : null}{offer.technique ? <p>Technique : {offer.technique}</p> : null}{offer.description ? <p>{offer.description}</p> : null}{offer.preparation ? <p>Préparation : {offer.preparation}</p> : null}{offer.precautions ? <p>Précautions : {offer.precautions}</p> : null}{offer.instructions ? <p>Consignes : {offer.instructions}</p> : null}{offer.resultDelay ? <p>Délai indicatif : {offer.resultDelay}</p> : null}</div></div>
          {offer.publicationStatus === "PENDING_REVIEW" ? <label className="admin-alert-label">Motif de correction ou de refus<input maxLength={500} value={offerReviewReasons[offer.id] || ""} onChange={(event) => setOfferReviewReasons((current) => ({ ...current, [offer.id]: event.target.value }))} /></label> : null}
          <fieldset className="admin-result-requirements"><legend>Documents exigés avec le résultat</legend>
            {(offer.providerType === "laboratory" ? ["LAB_RESULT", "SUPPLEMENTAL"] : ["IMAGING", "RADIOLOGY_REPORT", "SUPPLEMENTAL"]).map((category) => <label className="admin-result-option" key={category}><input checked={offer.resultRequirements.requiredCategories.includes(category)} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { requiredCategories: event.target.checked ? [...new Set([...offer.resultRequirements.requiredCategories, category])] : offer.resultRequirements.requiredCategories.filter((value) => value !== category) })} type="checkbox" />{category === "LAB_RESULT" ? "Résultat de laboratoire" : category === "IMAGING" ? "Images d’imagerie" : category === "RADIOLOGY_REPORT" ? "Rapport radiologique" : "Document complémentaire"}</label>)}
            <label className="admin-result-option"><input checked={offer.resultRequirements.allowSupplemental} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { allowSupplemental: event.target.checked, ...(event.target.checked ? {} : { requiredCategories: offer.resultRequirements.requiredCategories.filter((value) => value !== "SUPPLEMENTAL") }) })} type="checkbox" />Autoriser les documents complémentaires</label>
            <label className="admin-result-option"><input checked={offer.resultRequirements.allowMultiplePerCategory} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { allowMultiplePerCategory: event.target.checked })} type="checkbox" />Autoriser plusieurs fichiers par catégorie</label>
            <div className="admin-result-types"><strong>Formats de fichiers acceptés</strong>
              {[{ type: "application/pdf", label: "PDF" }, { type: "image/jpeg", label: "JPEG" }, { type: "image/png", label: "PNG" }].map(({ type, label }) => <label className="admin-result-option" key={type}><input checked={offer.resultRequirements.allowedMimeTypes.includes(type)} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { allowedMimeTypes: event.target.checked ? [...new Set([...offer.resultRequirements.allowedMimeTypes, type])] : offer.resultRequirements.allowedMimeTypes.filter((value) => value !== type) })} type="checkbox" />{label}</label>)}
            </div>
            <label>Nombre maximal de fichiers<input type="number" min="1" max="20" step="1" value={offer.resultRequirements.maxFiles} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { maxFiles: Number(event.target.value) })} /></label>
            <label>Taille maximale par fichier (Mio)<input type="number" min="1" max="15" step="1" value={Math.round(offer.resultRequirements.maxFileBytes / (1024 * 1024))} disabled={Boolean(reviewingOfferId)} onChange={(event) => updateDiagnosticOfferRequirements(offer.id, { maxFileBytes: Number(event.target.value) * 1024 * 1024 })} /></label>
            <small>Ces règles sont copiées dans chaque commande au moment de l’achat.</small>
          </fieldset>
          <div className="admin-application-actions">{offer.publicationStatus === "PENDING_REVIEW" ? <><button className="admin-button" disabled={Boolean(reviewingOfferId) || !diagnosticRequirementsArePublishable(offer)} onClick={() => void handleDiagnosticOfferReview(offer, "PUBLISH")} type="button">{reviewingOfferId === offer.id ? "Traitement…" : "Approuver et publier"}</button><button className="admin-button admin-button-light" disabled={Boolean(reviewingOfferId) || !offerReviewReasons[offer.id]?.trim()} onClick={() => void handleDiagnosticOfferReview(offer, "REQUEST_CORRECTION")} type="button">Demander une correction</button><button className="admin-button admin-button-danger" disabled={Boolean(reviewingOfferId) || !offerReviewReasons[offer.id]?.trim()} onClick={() => void handleDiagnosticOfferReview(offer, "REJECT")} type="button">Refuser</button></> : <button className="admin-button" disabled={Boolean(reviewingOfferId) || !diagnosticRequirementsArePublishable(offer)} onClick={() => void handleDiagnosticOfferReview(offer, "UPDATE_REQUIREMENTS")} type="button">{reviewingOfferId === offer.id ? "Traitement…" : "Enregistrer les exigences"}</button>}</div>
        </article>)}</div> : <p className="admin-empty">Aucune offre laboratoire ou imagerie en attente de revue.</p>}
      </section>
      <DiagnosticResultReview user={user} />
      <LabSupportQueue user={user} />
      <NursingServicePanel user={user} />
      <section className="admin-panel">
        <div><p className="admin-kicker">Revue des partenaires</p><h2>Candidatures professionnelles</h2><p>{applications.length} en attente d’examen</p></div>
        {applications.length ? <div className="admin-application-list">{applications.map((application) => <article className="admin-application" key={application.uid}>
          <div className="admin-application-heading"><div><h3>{application.name}</h3><p>{applicationProviderLabel(application)}</p>{application.providerType === "doctor" ? <><label>Tarif HTG à publier<input min="1" max="10000000" required type="number" step="1" value={reviewFees[application.uid] ?? (application.indicativeFee ? String(application.indicativeFee) : "")} onChange={(event) => setReviewFees((current) => ({ ...current, [application.uid]: event.target.value }))} /></label><label className="admin-credential-check"><input checked={credentialsChecks[application.uid] === true} onChange={(event) => setCredentialsChecks((current) => ({ ...current, [application.uid]: event.target.checked }))} type="checkbox" />J’atteste avoir vérifié les qualifications professionnelles hors plateforme.</label></> : null}{application.providerType === "nurse" ? <><p>Qualifications déclarées : {application.nursingQualifications.map((qualification) => nursingQualificationLabels[qualification] || qualification).join(" · ") || "Aucune qualification valide"}</p><label className="admin-credential-check"><input checked={credentialsChecks[application.uid] === true} onChange={(event) => setCredentialsChecks((current) => ({ ...current, [application.uid]: event.target.checked }))} type="checkbox" />J’atteste avoir vérifié les qualifications infirmières hors plateforme.</label></> : null}</div><span>{[application.commune, application.department].filter(Boolean).join(" · ")}</span></div>
          <p className="admin-application-contact">{application.email} · {application.phone}</p>
          {application.publicBio ? <p className="admin-application-bio">{application.publicBio}</p> : null}
          <div className="admin-application-actions"><button className="admin-button" disabled={Boolean(reviewingUid) || ((application.providerType === "doctor" || application.providerType === "nurse") && credentialsChecks[application.uid] !== true)} onClick={() => void handleReview(application, "approved")} type="button">{reviewingUid === application.uid ? "Traitement…" : "Approuver"}</button><button className="admin-button admin-button-danger" disabled={Boolean(reviewingUid)} onClick={() => void handleReview(application, "rejected")} type="button">Refuser</button></div>
        </article>)}</div> : <p className="admin-empty">Aucune candidature en attente. Les nouveaux partenaires apparaîtront ici après leur pré-demande.</p>}
      </section>
      <section className="admin-panel" aria-labelledby="admin-transaction-fees-title">
        <div><p className="admin-kicker">Tarification NEXA</p><h2 id="admin-transaction-fees-title">Frais de transaction</h2><p className="admin-copy">Le taux s’applique à tous les paiements NEXA : rendez-vous et téléconsultations, pharmacie, laboratoire et imagerie. Il est ajouté au total facturé, par MonCash comme par le portefeuille NEXA. Les frais sont attribués à NEXARIS. Un remboursement porte uniquement sur le montant du service; les frais restent à NEXARIS.</p><p className="admin-copy">Exemple : 5 000 HTG + 3,5 % (175 HTG) = 5 175 HTG. Une modification s’applique aux nouvelles réservations et commandes; les paiements déjà créés conservent leur montant enregistré.</p></div>
        <form className="admin-application" onSubmit={(event) => void handleTransactionFeeSave(event)}>
          <label>Taux appliqué aux services NEXA (%)<input type="number" min="0" max="100" step="0.01" required value={transactionFeeRate} onChange={(event) => setTransactionFeeRate(event.target.value)} /></label>
          <label className="admin-credential-check"><input checked={transactionFeeActive} onChange={(event) => setTransactionFeeActive(event.target.checked)} type="checkbox" />Appliquer les frais aux nouveaux paiements</label>
          <p>{transactionFee ? `Taux enregistré : ${transactionFee.percentage} % · destinataire : ${transactionFee.recipient}` : "Chargement du taux enregistré…"}</p>
          <div className="admin-application-actions"><button className="admin-button" disabled={!transactionFee || savingTransactionFee} type="submit">{savingTransactionFee ? "Enregistrement…" : "Enregistrer le taux"}</button></div>
        </form>
      </section>
      <section className="admin-panel" aria-labelledby="admin-teleconsultation-share-title">
        <div><p className="admin-kicker">Répartition des téléconsultations</p><h2 id="admin-teleconsultation-share-title">Parts médecin et NEXARIS</h2><p className="admin-copy">La configuration par défaut est de 70 % pour le médecin et 30 % pour NEXARIS. Une modification est enregistrée avec les nouvelles téléconsultations; les anciennes gardent leur instantané.</p><p className="admin-copy">L’assiette du partage n’est pas encore confirmée. Ces taux ne déclenchent ni calcul de montant ni crédit à un compte professionnel. Aucun retrait n’est disponible.</p></div>
        <form className="admin-application" onSubmit={(event) => void handleTeleconsultationShareSave(event)}>
          <label>Part du médecin (%)<input type="number" min="0" max="100" step="0.01" required value={doctorSharePercentage} onChange={(event) => setDoctorSharePercentage(event.target.value)} /></label>
          <label>Part de NEXARIS (%)<input type="number" min="0" max="100" step="0.01" required value={nexarisSharePercentage} onChange={(event) => setNexarisSharePercentage(event.target.value)} /></label>
          <p>{teleconsultationShare ? `Paramètre enregistré : ${teleconsultationShare.doctorPercentage} % médecin · ${teleconsultationShare.nexarisPercentage} % NEXARIS` : "Chargement du partage enregistré…"} · Total requis : 100 %</p>
          <div className="admin-application-actions"><button className="admin-button" disabled={!teleconsultationShare || savingTeleconsultationShare} type="submit">{savingTeleconsultationShare ? "Enregistrement…" : "Enregistrer le partage"}</button></div>
        </form>
      </section>
      <section className="admin-panel" aria-labelledby="admin-wallet-refunds-title">
        <div><p className="admin-kicker">Portefeuille NEXA</p><h2 id="admin-wallet-refunds-title">Remboursements à examiner</h2><p>{pendingRefunds.length} demande{pendingRefunds.length === 1 ? "" : "s"} éligible{pendingRefunds.length === 1 ? "" : "s"}</p><p className="admin-copy">Le bouton crédite le portefeuille interne NEXA. Il ne lance pas de remboursement MonCash. Vérifiez le paiement et confirmez qu’aucun remboursement externe n’a déjà été effectué avant de créditer le solde.</p></div>
        {pendingRefunds.length ? <div className="admin-application-list">{pendingRefunds.map((refund) => {
          const key = refundKey(refund);
          return <article className="admin-application" key={key}>
            <div className="admin-application-heading"><div><h3>{refundResourceLabels[refund.resourceType]}</h3><p>{refund.providerName} · {new Intl.NumberFormat("fr-HT").format(refund.amount)} {refund.currency}</p><p>Patient UID : {refund.patientUid || "Non renseigné"} · Référence : {refund.resourceId}</p><p>Motif source : {refund.reason || "À examiner"} · signalé le {formatDate(refund.createdAt)}</p></div></div>
            <label className="admin-credential-check"><input checked={refundConfirmations[key] === true} onChange={(event) => setRefundConfirmations((current) => ({ ...current, [key]: event.target.checked }))} type="checkbox" />Je confirme qu’aucun remboursement externe MonCash ou autre n’a déjà été effectué.</label>
            <div className="admin-application-actions"><button className="admin-button admin-button-danger" disabled={Boolean(creditingRefundKey) || refundConfirmations[key] !== true} onClick={() => void handleWalletRefund(refund)} type="button">{creditingRefundKey === key ? "Crédit en cours…" : "Créditer le portefeuille NEXA"}</button></div>
          </article>;
        })}</div> : <p className="admin-empty">Aucun remboursement NEXA n’attend une revue.</p>}
      </section>
      <section className="admin-panel">
        <div><p className="admin-kicker">Remboursements manuels</p><h2>Incidents de règlement</h2><p>{settlementAlerts.length} incident{settlementAlerts.length === 1 ? "" : "s"} à suivre</p><p className="admin-copy">Le remboursement par défaut se crédite dans le portefeuille NEXA depuis la file ci-dessus. Cette section sert au rapprochement d’un remboursement MonCash déjà fait et aux remboursements en espèces demandés par le patient. Pour les espèces, remettez d’abord le montant du service, puis consignez le reçu; les frais de transaction restent à Nexaris.</p></div>
        {settlementAlerts.length ? <div className="admin-application-list">{settlementAlerts.map((alert) => { const refundMethod = selectedRefundMethod(alert); return <article className="admin-application" key={alert.alertId}><div className="admin-application-heading"><div><h3>{alert.resourceType === "appointment" ? "Remboursement de rendez-vous" : "Remboursement de commande"}</h3><p>Ressource : {alert.resourceId || "—"} · {alert.reason}</p><p>Montant du service à rembourser : {new Intl.NumberFormat("fr-HT").format(alert.amount || 0)} {alert.currency || "HTG"}{alert.transactionFee ? ` · frais conservé par Nexaris : ${new Intl.NumberFormat("fr-HT").format(alert.transactionFee)} HTG` : ""}</p><p>Créé : {alert.createdAt ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(alert.createdAt)) : "Date indisponible"} · {alert.status === "in_review" ? "En cours de suivi" : "À examiner"}</p>{alert.requestedRefundMethod === "CASH_MANUAL" ? <p className="admin-refund-needed">Le patient demande un remboursement en espèces, à remettre et confirmer manuellement.</p> : null}{alert.reviewNote ? <p>Dernière note : {alert.reviewNote}</p> : null}</div></div><label className="admin-alert-label">Mode de remboursement<select value={refundMethod} onChange={(event) => setRefundModes((current) => ({ ...current, [alert.alertId]: event.target.value as "MONCASH_EXTERNAL" | "CASH_MANUAL" | "" }))}><option value="">Wallet NEXA par défaut (file ci-dessus)</option><option disabled={alert.requestedRefundMethod === "CASH_MANUAL"} value="MONCASH_EXTERNAL">MonCash déjà remboursé manuellement</option><option disabled={alert.requestedRefundMethod !== "CASH_MANUAL"} value="CASH_MANUAL">Espèces remises manuellement</option></select></label><label className="admin-alert-label">{refundMethod === "CASH_MANUAL" ? "Numéro du reçu de remise en espèces" : "Référence MonCash du remboursement"}<input maxLength={120} value={refundReferences[alert.alertId] || ""} onChange={(event) => setRefundReferences((current) => ({ ...current, [alert.alertId]: event.target.value }))} /></label><label className="admin-alert-label">Note de suivi<input maxLength={500} value={alertNotes[alert.alertId] || ""} onChange={(event) => setAlertNotes((current) => ({ ...current, [alert.alertId]: event.target.value }))} /></label><div className="admin-application-actions"><button className="admin-button admin-button-light" disabled={Boolean(reviewingAlertId)} onClick={() => void handleSettlementAlert(alert, false)} type="button">{reviewingAlertId === alert.alertId ? "Enregistrement…" : "Enregistrer le suivi"}</button><button className="admin-button admin-button-danger" disabled={Boolean(reviewingAlertId) || !refundMethod || !refundReferences[alert.alertId]?.trim() || (refundMethod === "CASH_MANUAL" && alert.requestedRefundMethod !== "CASH_MANUAL")} onClick={() => void handleSettlementAlert(alert, true)} type="button">Enregistrer le remboursement et clôturer</button></div></article>;})}</div> : <p className="admin-empty">Aucun incident de paiement à suivre.</p>}
      </section>
      <footer className="admin-footer">NEXA Medical Center · Console privée</footer>
    </main>
  );
}
