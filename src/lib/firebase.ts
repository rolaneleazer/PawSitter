import { getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().find((a) => a.name === "[DEFAULT]") || initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId || "";

// Secondary named Firebase App for Google Workspace / Analytics / Search Console / GTM OAuth.
// Isolates the Google Integrations sign-in popup from PawShield's primary Admin auth session
// so signing into any Google account never alters or logs out the active Admin user.
const googleIntegrationsApp =
  getApps().find((a) => a.name === "google-integrations") ||
  initializeApp(firebaseConfig, "google-integrations");
export const googleIntegrationsAuth = getAuth(googleIntegrationsApp);

export const GOOGLE_CONNECT_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/tagmanager.readonly",
] as const;

export function createGoogleConnectProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_CONNECT_OAUTH_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: "select_account consent",
  });
  return provider;
}
