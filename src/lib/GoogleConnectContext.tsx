import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  createGoogleConnectProvider,
  FIREBASE_PROJECT_ID,
  googleIntegrationsAuth,
} from "./firebase";
import { useAuth } from "./AuthContext";
import { useToast } from "../components/ToastContext";
import type { GoogleDiscoveryResponse } from "./googleConnectTypes";

export interface GoogleResourceSelections {
  propertyId: string;
  measurementId: string;
  gtmContainerId: string;
  searchConsolePropertyUrl: string;
  enabled: boolean;
}

interface GoogleConnectContextValue {
  isConnected: boolean;
  signingIn: boolean;
  discovering: boolean;
  savingSelections: boolean;
  tokenExpired: boolean;
  googleEmail: string | null;
  googleName: string | null;
  googlePhotoUrl: string | null;
  discovery: GoogleDiscoveryResponse | null;
  selections: GoogleResourceSelections;
  error: string | null;
  unauthorizedDomain: string | null;
  firebaseProjectId: string;
  selectionVersion: number;
  signInWithGoogle: () => Promise<boolean>;
  signOutGoogle: () => Promise<void>;
  refreshDiscovery: (overrideToken?: string, overrideEmail?: string | null) => Promise<GoogleDiscoveryResponse | null>;
  saveSelections: (next: Partial<GoogleResourceSelections>) => Promise<boolean>;
  markTokenExpired: (message?: string) => void;
  getGoogleHeaders: () => Record<string, string>;
}

const DEFAULT_SELECTIONS: GoogleResourceSelections = {
  propertyId: "",
  measurementId: "",
  gtmContainerId: "",
  searchConsolePropertyUrl: "",
  enabled: false,
};

const GoogleConnectContext = createContext<GoogleConnectContextValue | null>(null);

export function GoogleConnectProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();

  // Strictly in-memory OAuth access token (never stored in browser storage).
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);

  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleName, setGoogleName] = useState<string | null>(null);
  const [googlePhotoUrl, setGooglePhotoUrl] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<GoogleDiscoveryResponse | null>(null);
  const [selections, setSelections] = useState<GoogleResourceSelections>(DEFAULT_SELECTIONS);

  const [signingIn, setSigningIn] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [savingSelections, setSavingSelections] = useState(false);
  const [tokenExpired, setTokenExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);

  const getAdminToken = useCallback(async (): Promise<string> => {
    try {
      const idTok = await user?.getIdToken?.();
      if (idTok) return idTok;
    } catch {
      // Fallback to active admin JWT
    }
    return localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const clearInMemorySession = useCallback(() => {
    accessTokenRef.current = null;
    setAccessToken(null);
    setGoogleEmail(null);
    setGoogleName(null);
    setGooglePhotoUrl(null);
    setDiscovery(null);
    setTokenExpired(false);
    setError(null);
    setUnauthorizedDomain(null);
  }, []);

  // Clear in-memory Google token whenever the isolated Firebase auth signs out
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(googleIntegrationsAuth, (fbUser) => {
      if (!fbUser) {
        accessTokenRef.current = null;
        setAccessToken(null);
        setGoogleEmail(null);
        setGoogleName(null);
        setGooglePhotoUrl(null);
        setDiscovery(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Also clear in-memory Google token if the PawShield Admin logs out
  useEffect(() => {
    if (!user) {
      clearInMemorySession();
    }
  }, [user, clearInMemorySession]);

  const getGoogleHeaders = useCallback((): Record<string, string> => {
    const tok = accessTokenRef.current || accessToken;
    if (!tok) return {};
    const headers: Record<string, string> = {
      "X-Google-Access-Token": tok,
    };
    if (googleEmail) {
      headers["X-Google-Account-Email"] = googleEmail;
    }
    return headers;
  }, [accessToken, googleEmail]);

  const markTokenExpired = useCallback((message?: string) => {
    accessTokenRef.current = null;
    setAccessToken(null);
    setTokenExpired(true);
    setError(
      message || "Your Google Sign-In session expired. Click Sign in with Google to reconnect."
    );
  }, []);

  const refreshDiscovery = useCallback(
    async (
      overrideToken?: string,
      overrideEmail?: string | null
    ): Promise<GoogleDiscoveryResponse | null> => {
      const tok = overrideToken || accessTokenRef.current || accessToken;
      const adminToken = await getAdminToken();
      if (!tok || !adminToken) return null;

      setDiscovering(true);
      setError(null);
      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
          "X-Google-Access-Token": tok,
        };
        const emailToSend = overrideEmail !== undefined ? overrideEmail : googleEmail;
        if (emailToSend) {
          headers["X-Google-Account-Email"] = emailToSend;
        }

        const resp = await fetch("/api/v1/admin/google-connect/discover", {
          method: "POST",
          headers,
        });
        const json = await resp.json().catch(() => ({}));

        if (resp.status === 401 || json.tokenExpired) {
          markTokenExpired(json.error);
          return null;
        }
        if (!resp.ok) {
          const errMsg = json.error || "Failed to discover Google accounts and properties.";
          setError(errMsg);
          return null;
        }

        const disc = json.discovery as GoogleDiscoveryResponse;
        setDiscovery(disc);
        if (disc.googleAccountEmail) setGoogleEmail(disc.googleAccountEmail);
        if (disc.googleAccountName) setGoogleName(disc.googleAccountName);

        if (json.currentSelections) {
          setSelections({
            propertyId: json.currentSelections.propertyId || "",
            measurementId: json.currentSelections.measurementId || "",
            gtmContainerId: json.currentSelections.gtmContainerId || "",
            searchConsolePropertyUrl: json.currentSelections.searchConsolePropertyUrl || "",
            enabled: Boolean(json.currentSelections.enabled),
          });
        }

        return disc;
      } catch (err: any) {
        setError(err?.message || "Network error while discovering Google properties.");
        return null;
      } finally {
        setDiscovering(false);
      }
    },
    [accessToken, getAdminToken, googleEmail, markTokenExpired]
  );

  const saveSelections = useCallback(
    async (next: Partial<GoogleResourceSelections>): Promise<boolean> => {
      const adminToken = await getAdminToken();
      if (!adminToken) return false;
      setSavingSelections(true);
      setError(null);
      try {
        const payload: GoogleResourceSelections = {
          ...selections,
          ...next,
        };
        const resp = await fetch("/api/v1/admin/google-connect/selections", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
            ...getGoogleHeaders(),
          },
          body: JSON.stringify(payload),
        });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          const msg = json.error || "Failed to save Google property selections.";
          setError(msg);
          toast({ title: "Save Failed", description: msg, type: "error" });
          return false;
        }
        if (json.selections) {
          setSelections(json.selections);
        } else {
          setSelections(payload);
        }
        setSelectionVersion((v) => v + 1);
        toast({
          title: "Google Properties Saved",
          description:
            "Live GA4, Search Console, and Tag Manager selections have been synced across your Admin Console.",
          type: "success",
        });
        return true;
      } catch (err: any) {
        const msg = err?.message || "Network error while saving Google selections.";
        setError(msg);
        toast({ title: "Save Failed", description: msg, type: "error" });
        return false;
      } finally {
        setSavingSelections(false);
      }
    },
    [getAdminToken, selections, getGoogleHeaders, toast]
  );

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    const adminToken = await getAdminToken();
    if (!adminToken) {
      toast({
        title: "Admin Sign-In Required",
        description: "Sign into your Admin account before connecting Google.",
        type: "error",
      });
      return false;
    }

    setSigningIn(true);
    setError(null);
    setUnauthorizedDomain(null);
    setTokenExpired(false);

    try {
      const provider = createGoogleConnectProvider();
      const result = await signInWithPopup(googleIntegrationsAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const oauthToken = credential?.accessToken;

      if (!oauthToken) {
        const msg =
          "Google Sign-In completed, but no OAuth access token was returned. Please grant Analytics, Search Console, and Tag Manager permissions and try again.";
        setError(msg);
        toast({ title: "Google Permissions Missing", description: msg, type: "error" });
        return false;
      }

      const email = result.user?.email || null;
      const name = result.user?.displayName || null;
      const photo = result.user?.photoURL || null;

      accessTokenRef.current = oauthToken;
      setAccessToken(oauthToken);
      setGoogleEmail(email);
      setGoogleName(name);
      setGooglePhotoUrl(photo);
      setTokenExpired(false);

      const disc = await refreshDiscovery(oauthToken, email);
      setSelectionVersion((v) => v + 1);

      if (disc) {
        const counts = [
          `${disc.ga4Properties.length} GA4 ${disc.ga4Properties.length === 1 ? "property" : "properties"}`,
          `${disc.searchConsoleSites.length} Search Console ${disc.searchConsoleSites.length === 1 ? "site" : "sites"}`,
          `${disc.gtmContainers.length} GTM ${disc.gtmContainers.length === 1 ? "container" : "containers"}`,
        ].join(" · ");
        toast({
          title: `Connected ${email || "Google Account"}`,
          description: `Auto-discovered ${counts}.`,
          type: "success",
        });
      } else {
        toast({
          title: "Signed in with Google",
          description: email ? `Connected as ${email}.` : "Google account connected for this session.",
          type: "success",
        });
      }
      return true;
    } catch (err: any) {
      const code = err?.code || "";
      let message = err?.message || "Google Sign-In failed.";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        message = "Google Sign-In popup was closed before completing authorization.";
      } else if (code === "auth/popup-blocked") {
        message =
          "Your browser blocked the Google Sign-In popup. Allow popups for this site and click Sign in with Google again.";
      } else if (code === "auth/unauthorized-domain") {
        const host =
          typeof window !== "undefined" && window.location?.hostname
            ? window.location.hostname
            : "this domain";
        setUnauthorizedDomain(host);
        message = `Domain "${host}" is not yet in Firebase Authentication → Authorized domains for project "${FIREBASE_PROJECT_ID}". Add it once in Firebase Console and click Sign in with Google again.`;
      }
      setError(message);
      toast({ title: "Google Sign-In Blocked", description: message, type: "error" });
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [getAdminToken, refreshDiscovery, toast]);

  const signOutGoogle = useCallback(async () => {
    try {
      await signOut(googleIntegrationsAuth);
    } catch {
      // Ignore Firebase sign-out cleanup errors
    }
    clearInMemorySession();
    setSelectionVersion((v) => v + 1);
    toast({
      title: "Google Disconnected",
      description: "Your in-memory Google session token has been cleared.",
      type: "info",
    });
  }, [clearInMemorySession, toast]);

  const value = useMemo<GoogleConnectContextValue>(
    () => ({
      isConnected: Boolean(accessToken),
      signingIn,
      discovering,
      savingSelections,
      tokenExpired,
      googleEmail,
      googleName,
      googlePhotoUrl,
      discovery,
      selections,
      error,
      unauthorizedDomain,
      firebaseProjectId: FIREBASE_PROJECT_ID,
      selectionVersion,
      signInWithGoogle,
      signOutGoogle,
      refreshDiscovery,
      saveSelections,
      markTokenExpired,
      getGoogleHeaders,
    }),
    [
      accessToken,
      signingIn,
      discovering,
      savingSelections,
      tokenExpired,
      googleEmail,
      googleName,
      googlePhotoUrl,
      discovery,
      selections,
      error,
      unauthorizedDomain,
      selectionVersion,
      signInWithGoogle,
      signOutGoogle,
      refreshDiscovery,
      saveSelections,
      markTokenExpired,
      getGoogleHeaders,
    ]
  );

  return <GoogleConnectContext.Provider value={value}>{children}</GoogleConnectContext.Provider>;
}

export function useGoogleConnect(): GoogleConnectContextValue {
  const ctx = useContext(GoogleConnectContext);
  if (!ctx) {
    throw new Error("useGoogleConnect must be used within a GoogleConnectProvider.");
  }
  return ctx;
}
