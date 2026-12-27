const localHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);

export const USE_FIREBASE_EMULATORS = localHost;
// GitHub Pages injects the production site key into its build artifact.
export const APPCHECK_SITE_KEY = "";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC-f-9NRF6aIR4lMi2nhtl45SuYMq17QOo",
  authDomain: localHost ? "demo-nexaris.firebaseapp.com" : "nexaris-1339d.firebaseapp.com",
  projectId: localHost ? "demo-nexaris" : "nexaris-1339d",
  appId: "1:150995776114:web:a0818d137049a74d5a88eb",
};

export const AUTH_EMULATOR_URL = "http://127.0.0.1:9099";
export const FUNCTIONS_BASE_URL = localHost
  ? "http://127.0.0.1:5001/demo-nexaris/us-east4"
  : "https://us-east4-nexaris-1339d.cloudfunctions.net";
