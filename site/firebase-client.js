import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import {
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import {
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app-check.js";
import {
  APPCHECK_SITE_KEY,
  AUTH_EMULATOR_URL,
  FIREBASE_CONFIG,
  FUNCTIONS_BASE_URL,
  USE_FIREBASE_EMULATORS,
} from "./firebase-config.js";

export class NexaAdminError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = "NexaAdminError";
    this.code = code;
    this.status = status;
  }
}

const existingApp = getApps().find((candidate) => candidate.name === "nexa-admin-static");
export const firebaseApp = existingApp || initializeApp(FIREBASE_CONFIG, "nexa-admin-static");
export const auth = getAuth(firebaseApp);

if (USE_FIREBASE_EMULATORS) {
  connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
}

let appCheck = null;
if (!USE_FIREBASE_EMULATORS && APPCHECK_SITE_KEY) {
  appCheck = initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(APPCHECK_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });
}

export const firebaseAuthActions = { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut };

async function getAppCheckToken() {
  if (USE_FIREBASE_EMULATORS) return "";
  if (!appCheck) throw new NexaAdminError("app-check-configuration-required", "La vérification App Check doit être configurée avant d’ouvrir l’administration.", 503);
  try {
    return (await getToken(appCheck)).token;
  } catch {
    throw new NexaAdminError("app-check-token-unavailable", "La vérification de sécurité n’a pas pu être établie. Réessayez.", 503);
  }
}

export async function requestNexaAdminFunction(user, functionName, method = "GET", body = undefined, query = undefined) {
  if (!user) throw new NexaAdminError("authentication-required", "Connectez-vous avec le compte administrateur NEXA.", 401);
  if (!/^(?:nexaAdmin[A-Za-z0-9]{1,56}|nexaNursingAdminVisitReview|nexaDocumentPrintCreateUpload)$/.test(functionName) || !["GET", "POST"].includes(method)) {
    throw new NexaAdminError("invalid-admin-request", "Cette demande d’administration n’est pas valide.", 400);
  }

  const headers = new Headers({ Authorization: "Bearer " + await user.getIdToken() });
  const appCheckToken = await getAppCheckToken();
  if (appCheckToken) headers.set("X-Firebase-AppCheck", appCheckToken);
  const options = { method, headers, cache: "no-store" };
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(body);
  }

  const queryString = new URLSearchParams();
  if (query !== undefined) {
    if (!query || typeof query !== "object" || Array.isArray(query) ||
      Object.keys(query).some((key) => !["cursor", "applicationsCursor", "photosCursor", "type", "providerUid", "documentId", "ticketId", "resourceType", "resourceId", "from", "to", "export", "patientUid", "bookingType", "status", "provider"].includes(key))) {
      throw new NexaAdminError("invalid-admin-query", "Les paramètres de cette demande ne sont pas valides.", 400);
    }
    if (query.cursor !== undefined) {
      if (typeof query.cursor !== "string" || query.cursor.length > 1024) {
        throw new NexaAdminError("invalid-admin-query", "Le repère de pagination n’est pas valide.", 400);
      }
      queryString.set("cursor", query.cursor);
    }
    for (const key of ["applicationsCursor", "photosCursor"]) {
      if (query[key] === undefined) continue;
      if (typeof query[key] !== "string" || !/^[A-Za-z0-9_-]{10,200}$/.test(query[key])) {
        throw new NexaAdminError("invalid-admin-query", "Le repère de pagination n’est pas valide.", 400);
      }
      queryString.set(key, query[key]);
    }
    if (query.type !== undefined) {
      if (typeof query.type !== "string" || !["patients", "providers", "diagnostic-partners"].includes(query.type)) {
        throw new NexaAdminError("invalid-admin-query", "La catégorie de comptes n’est pas valide.", 400);
      }
      queryString.set("type", query.type);
    }
    if (query.patientUid !== undefined) {
      if (!["nexaAdminClinicalRecords", "nexaAdminPharmacyPatientSummary"].includes(functionName) || typeof query.patientUid !== "string" || query.patientUid.length > 128 || (query.patientUid && !/^[A-Za-z0-9:_-]{1,128}$/.test(query.patientUid))) {
        throw new NexaAdminError("invalid-admin-query", "Le numéro du patient recherché n’est pas valide.", 400);
      }
      queryString.set("patientUid", query.patientUid);
    }
    if (query.bookingType !== undefined) {
      if (functionName !== "nexaAdminAgenda" || typeof query.bookingType !== "string" || !["", "teleconsultation", "doctor_proposed_appointment", "home_visit"].includes(query.bookingType)) {
        throw new NexaAdminError("invalid-admin-query", "Le type de rendez-vous n’est pas valide.", 400);
      }
      queryString.set("bookingType", query.bookingType);
    }
    if (query.status !== undefined) {
      if (!["nexaAdminAgenda", "nexaAdminPharmacyAlerts"].includes(functionName) || typeof query.status !== "string" || query.status.length > 48 || (query.status && !/^[A-Z0-9_]+$/i.test(query.status))) {
        throw new NexaAdminError("invalid-admin-query", "L’état recherché n’est pas valide.", 400);
      }
      queryString.set("status", query.status);
    }
    if (query.provider !== undefined) {
      if (functionName !== "nexaAdminAgenda" || typeof query.provider !== "string" || query.provider.length > 120 || /[\u0000-\u001f\u007f]/.test(query.provider)) {
        throw new NexaAdminError("invalid-admin-query", "La recherche du professionnel n’est pas valide.", 400);
      }
      queryString.set("provider", query.provider);
    }
    if (query.providerUid !== undefined) {
      if (typeof query.providerUid !== "string" || !/^[A-Za-z0-9:_-]{1,128}$/.test(query.providerUid)) {
        throw new NexaAdminError("invalid-admin-query", "Le partenaire de cette demande n’est pas valide.", 400);
      }
      queryString.set("providerUid", query.providerUid);
    }
    if (query.documentId !== undefined) {
      if (typeof query.documentId !== "string" || !/^[A-Za-z0-9_-]{10,80}$/.test(query.documentId)) {
        throw new NexaAdminError("invalid-admin-query", "Le document de cette demande n’est pas valide.", 400);
      }
      queryString.set("documentId", query.documentId);
    }
    if (query.ticketId !== undefined) {
      if (typeof query.ticketId !== "string" || !/^[A-Za-z0-9_-]{10,200}$/.test(query.ticketId)) {
        throw new NexaAdminError("invalid-admin-query", "Le numéro du ticket n’est pas valide.", 400);
      }
      queryString.set("ticketId", query.ticketId);
    }
    if (query.resourceType !== undefined) {
      if (typeof query.resourceType !== "string" || !["pharmacy-order", "laboratory-order", "imaging-order"].includes(query.resourceType)) {
        throw new NexaAdminError("invalid-admin-query", "Le type de commande n’est pas valide.", 400);
      }
      queryString.set("resourceType", query.resourceType);
    }
    if (query.resourceId !== undefined) {
      if (typeof query.resourceId !== "string" || !/^[A-Za-z0-9_-]{10,200}$/.test(query.resourceId)) {
        throw new NexaAdminError("invalid-admin-query", "La référence de commande n’est pas valide.", 400);
      }
      queryString.set("resourceId", query.resourceId);
    }
    if (query.export !== undefined) {
      if (functionName !== "nexaAdminPayments" || query.export !== "1") {
        throw new NexaAdminError("invalid-admin-query", "Le mode d’export n’est pas valide.", 400);
      }
      queryString.set("export", query.export);
    }
    for (const key of ["from", "to"]) {
      if (query[key] === undefined) continue;
      const value = query[key];
      const dateOnlyTimestamp = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? Date.parse(`${value}T00:00:00.000Z`)
        : NaN;
      const validDateOnly = Number.isFinite(dateOnlyTimestamp) && new Date(dateOnlyTimestamp).toISOString().slice(0, 10) === value;
      const timestamp = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
        ? Date.parse(value)
        : NaN;
      const validTimestamp = Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
      if (!validDateOnly && !validTimestamp) {
        throw new NexaAdminError("invalid-admin-query", "La période du rapport n’est pas valide.", 400);
      }
      queryString.set(key, value);
    }
  }

  let response;
  try {
    const encodedQuery = queryString.toString();
    const suffix = encodedQuery ? "?" + encodedQuery : "";
    response = await fetch(FUNCTIONS_BASE_URL + "/" + functionName + suffix, options);
  } catch {
    throw new NexaAdminError("admin-network-error", "Le service NEXA est momentanément inaccessible.", 503);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.ok !== true) {
    throw new NexaAdminError(payload?.code || "admin-request-failed", payload?.error || "La demande d’administration n’a pas abouti.", response.status || 502);
  }
  return payload;
}
