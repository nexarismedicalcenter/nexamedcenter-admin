"use client";

import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from "firebase/app-check";

const app = getApps().find((existing) => existing.name === "nexa-admin") || initializeApp({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}, "nexa-admin");

let auth: Auth | undefined;
let authEmulatorConnected = false;

let appCheck: AppCheck | null = null;
export function getFirebaseAppCheck(): AppCheck | null {
  const siteKey = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY;
  if (typeof window === "undefined" || !siteKey) return null;
  if (!appCheck) {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  return appCheck;
}

export function getFirebaseAuth() {
  if (typeof window === "undefined") throw new Error("Firebase Auth is available in the browser only.");
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
  const useEmulators = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === "true";
  if (process.env.NODE_ENV === "production" && projectId !== "nexaris-1339d") {
    throw new Error("The production Firebase client must use the NEXA project.");
  }
  if (process.env.NODE_ENV !== "production" && (!useEmulators || !projectId.startsWith("demo-"))) {
    throw new Error("Local Firebase client code must use a demo project with emulators.");
  }
  if (!auth) auth = getAuth(app);
  if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === "true" && !authEmulatorConnected) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    authEmulatorConnected = true;
  }
  return auth;
}
