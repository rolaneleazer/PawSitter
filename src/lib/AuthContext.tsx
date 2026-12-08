import React, { createContext, useContext, useEffect, useState, useMemo, useRef, useCallback } from "react";
import { auth, googleAuthProvider } from "./firebase";
import {
  signInWithPopup,
  signOut,
  User,
  signInWithCustomToken,
  onIdTokenChanged,
} from "firebase/auth";
import { useToast } from "../components/ToastContext";

interface AuthContextType {
  user: any | null;
  dbUser: any | null;
  loading: boolean;
  isSuspended: boolean;
  suspensionReason: string | null;
  login: (role?: string) => Promise<void>;
  loginWithGoogle: (role?: string) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, name: string, role?: string, phone?: string) => Promise<void>;
  changePassword: (newPassword: string, currentPassword?: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateUserDbState: (partialOrFull: any) => void;
  updateMyRole: (role: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

const STORAGE_TOKEN_KEY = "pawshield_token";

// Check whether a JWT looks like a durable PawShield session token (30-day exp)
// vs a short-lived 1-hour Firebase ID token (which has `iss: https://securetoken.google.com/...`)
function isDurableSessionJwt(token: string | null | undefined): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payloadJson = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(payloadJson);
    // Firebase ID tokens include `iss` pointing to securetoken.google.com
    if (typeof payload.iss === "string" && payload.iss.includes("securetoken.google.com")) {
      return false;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === "number" && payload.exp <= nowSec + 60) {
      return false;
    }
    return Boolean(payload.uid && payload.email);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<any | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_TOKEN_KEY)
  );
  const [loading, setLoading] = useState(true);

  const sessionTokenRef = useRef<string | null>(sessionToken);
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  const lastActivityRefreshRef = useRef<number>(Date.now());
  const manualLogoutInProgressRef = useRef<boolean>(false);

  useEffect(() => {
    sessionTokenRef.current = sessionToken;
  }, [sessionToken]);

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  const persistSessionToken = useCallback((token: string | null) => {
    if (token) {
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
      sessionTokenRef.current = token;
      setSessionToken(token);
    } else {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
      sessionTokenRef.current = null;
      setSessionToken(null);
    }
  }, []);

  // Exchange a valid Firebase or existing session token for a fresh 30-day durable session token
  const exchangeForDurableSession = useCallback(
    async (bearerToken: string): Promise<{ token: string; user: any } | null> => {
      try {
        const res = await fetch("/api/auth/refresh-session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${bearerToken}`,
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.token && data?.user) {
          persistSessionToken(data.token);
          setDbUser(data.user);
          return { token: data.token, user: data.user };
        }
        return null;
      } catch {
        return null;
      }
    },
    [persistSessionToken]
  );

  const fetchDbUser = useCallback(
    async (token: string, options?: { allowFirebaseRecovery?: boolean }): Promise<boolean> => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setDbUser(data);
          // If the caller only had a 1-hour Firebase token, quietly upgrade it to a 30-day session token
          if (!isDurableSessionJwt(token)) {
            exchangeForDurableSession(token).catch(() => {});
          }
          return true;
        }

        if (res.status === 401) {
          // Before clearing the session, try to recover with a force-refreshed Firebase ID token if available
          if (options?.allowFirebaseRecovery !== false && firebaseUserRef.current) {
            try {
              const freshFbToken = await firebaseUserRef.current.getIdToken(true);
              if (freshFbToken) {
                const exchanged = await exchangeForDurableSession(freshFbToken);
                if (exchanged) return true;
              }
            } catch {
              // Recovery unavailable, proceed to clear expired session
            }
          }

          const hadActiveSession = Boolean(sessionTokenRef.current || dbUser);
          persistSessionToken(null);
          setDbUser(null);
          if (hadActiveSession && !manualLogoutInProgressRef.current) {
            toast({
              title: "Session expired",
              description: "Please sign in again to continue.",
              type: "info",
            });
          }
          return false;
        }

        // For 500 / 503 / network glitches, keep the existing session intact — never log out!
        return false;
      } catch (e) {
        console.warn("Temporary network error fetching user profile (keeping session active):", e);
        return false;
      }
    },
    [dbUser, exchangeForDurableSession, persistSessionToken, toast]
  );

  // Listen to Firebase auth & token rotations without clobbering durable 30-day session tokens
  useEffect(() => {
    let active = true;

    const initLocalToken = async () => {
      const localTok = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (localTok) {
        await fetchDbUser(localTok, { allowFirebaseRecovery: false });
      }
      if (active) setLoading(false);
    };

    initLocalToken();

    const unsub = onIdTokenChanged(auth, async (u) => {
      if (!active) return;
      setFirebaseUser(u);
      firebaseUserRef.current = u;

      if (u) {
        try {
          const existingTok = sessionTokenRef.current || localStorage.getItem(STORAGE_TOKEN_KEY);
          // If we already hold a valid durable 30-day session JWT, do NOT overwrite it with a 1-hour Firebase token!
          if (existingTok && isDurableSessionJwt(existingTok)) {
            if (!dbUser) {
              await fetchDbUser(existingTok, { allowFirebaseRecovery: true });
            }
          } else {
            const fbToken = await u.getIdToken();
            const exchanged = await exchangeForDurableSession(fbToken);
            if (!exchanged) {
              persistSessionToken(fbToken);
              await fetchDbUser(fbToken, { allowFirebaseRecovery: false });
            }
          }
        } catch (err) {
          console.warn("Firebase token sync note:", err);
        }
      } else {
        // User may still be logged in via durable email/password session token
        const localTok = localStorage.getItem(STORAGE_TOKEN_KEY);
        if (localTok && isDurableSessionJwt(localTok)) {
          if (!dbUser) {
            await fetchDbUser(localTok, { allowFirebaseRecovery: false });
          }
        } else if (!localTok) {
          setDbUser(null);
        }
      }
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Silently keep session fresh when user returns to the tab after stepping away
  useEffect(() => {
    const handleVisibilityOrFocus = async () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      const now = Date.now();
      // Throttle silent refresh checks to once every 2 minutes
      if (now - lastActivityRefreshRef.current < 2 * 60 * 1000) return;

      const currentTok = sessionTokenRef.current || localStorage.getItem(STORAGE_TOKEN_KEY);
      if (!currentTok && !firebaseUserRef.current) return;

      lastActivityRefreshRef.current = now;
      try {
        if (currentTok && isDurableSessionJwt(currentTok)) {
          await exchangeForDurableSession(currentTok);
        } else if (firebaseUserRef.current) {
          const freshFbToken = await firebaseUserRef.current.getIdToken(true);
          await exchangeForDurableSession(freshFbToken);
        }
      } catch {
        // Silent best-effort refresh; never disrupt user on network blip
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [exchangeForDurableSession]);

  const getActiveToken = useCallback(async (): Promise<string | null> => {
    const durable = sessionTokenRef.current || localStorage.getItem(STORAGE_TOKEN_KEY);
    if (durable && isDurableSessionJwt(durable)) {
      return durable;
    }
    if (firebaseUserRef.current) {
      try {
        return await firebaseUserRef.current.getIdToken();
      } catch {
        return durable;
      }
    }
    return durable;
  }, []);

  const refreshUser = useCallback(async () => {
    const tok = await getActiveToken();
    if (tok) {
      await fetchDbUser(tok, { allowFirebaseRecovery: true });
    }
  }, [fetchDbUser, getActiveToken]);

  const updateUserDbState = useCallback((partialOrFull: any) => {
    if (!partialOrFull) return;
    setDbUser((prev: any) => {
      if (!prev) return partialOrFull;
      return { ...prev, ...partialOrFull };
    });
  }, []);

  const updateMyRole = useCallback(
    async (newRole: string) => {
      const tok = await getActiveToken();
      if (!tok) return false;
      try {
        const res = await fetch("/api/auth/me/role", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tok}`,
          },
          body: JSON.stringify({ role: newRole }),
        });
        if (res.ok) {
          const updated = await res.json();
          setDbUser(updated);
          return true;
        }
        return false;
      } catch (e) {
        console.error("Failed to update role", e);
        return false;
      }
    },
    [getActiveToken]
  );

  const syncBackend = useCallback(
    async (u: User, role = "PET_OWNER") => {
      const fbToken = await u.getIdToken();
      const res = await fetch("/api/auth/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fbToken}`,
        },
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        const data = await res.json();
        const syncedUser = data.user || data;
        // Prefer the durable 30-day session token returned by /api/auth/sync
        persistSessionToken(data.token || fbToken);
        setDbUser(syncedUser);
        return syncedUser;
      } else {
        persistSessionToken(fbToken);
        return null;
      }
    },
    [persistSessionToken]
  );

  const loginWithGoogle = useCallback(
    async (role = "PET_OWNER") => {
      try {
        const result = await signInWithPopup(auth, googleAuthProvider);
        const syncedUser = await syncBackend(result.user, role);
        const displayName =
          syncedUser?.name || result.user.displayName || result.user.email || "back";
        toast({
          title: "Signed in successfully",
          description: `Welcome, ${displayName}!`,
          type: "success",
        });
      } catch (err: any) {
        if (
          err?.code === "auth/popup-closed-by-user" ||
          err?.code === "auth/cancelled-popup-request" ||
          err?.message?.includes("popup-closed-by-user")
        ) {
          return;
        }
        throw err;
      }
    },
    [syncBackend, toast]
  );

  const loginWithEmail = useCallback(
    async (email: string, pass: string) => {
      const res = await fetch("/api/auth/login-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: pass }),
      });

      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = { error: `Server returned HTTP ${res.status}. Please check your connection.` };
      }

      if (!res.ok) {
        if (data.isSuspended) {
          setDbUser(data.user || { isSuspended: true, suspensionReason: data.suspensionReason });
        }
        const errMsg = data.cause
          ? `${data.error}: ${data.cause}`
          : data.error || "Authentication failed. Please verify credentials.";
        throw new Error(errMsg);
      }

      // Persist durable 30-day session token first (protected from Firebase overwrite)
      persistSessionToken(data.token);
      setDbUser(data.user);

      // Optional Firebase custom token sign-in (will NOT overwrite durable session token)
      if (data.customToken) {
        signInWithCustomToken(auth, data.customToken).catch((fbErr) => {
          console.warn("Custom token client sync note:", fbErr);
        });
      }

      const displayName = data.user?.name || data.user?.email || email.trim();
      toast({
        title: "Signed in successfully",
        description: `Welcome back, ${displayName}!`,
        type: "success",
      });
    },
    [persistSessionToken, toast]
  );

  const registerWithEmail = useCallback(
    async (email: string, pass: string, name: string, role = "PET_OWNER", phone?: string) => {
      const res = await fetch("/api/auth/register-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: pass, name, role, phone }),
      });

      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = { error: `Server returned HTTP ${res.status}. Please check your connection.` };
      }
      if (!res.ok) {
        throw new Error(
          data.cause ? `${data.error}: ${data.cause}` : data.error || "Registration failed."
        );
      }

      persistSessionToken(data.token);
      setDbUser(data.user);

      if (data.customToken) {
        signInWithCustomToken(auth, data.customToken).catch((fbErr) => {
          console.warn("Custom token registration note:", fbErr);
        });
      }

      const displayName = data.user?.name || name || email.trim();
      toast({
        title: "Account created & signed in",
        description: `Welcome to The Pet Sitters, ${displayName}!`,
        type: "success",
      });
    },
    [persistSessionToken, toast]
  );

  const changePassword = useCallback(
    async (newPassword: string, currentPassword?: string) => {
      const tok = await getActiveToken();
      if (!tok) throw new Error("You must be signed in to change your password.");

      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ newPassword, currentPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update password.");
      }
      return data;
    },
    [getActiveToken]
  );

  const logout = useCallback(async () => {
    manualLogoutInProgressRef.current = true;
    const departingName = dbUser?.name || firebaseUserRef.current?.displayName || dbUser?.email || "";
    try {
      persistSessionToken(null);
      setDbUser(null);
      setFirebaseUser(null);
      firebaseUserRef.current = null;
      await signOut(auth).catch(() => {});
      toast({
        title: "Signed out successfully",
        description: departingName
          ? `See you next time, ${departingName}.`
          : "You have been safely signed out of your account.",
        type: "success",
      });
    } finally {
      setTimeout(() => {
        manualLogoutInProgressRef.current = false;
      }, 500);
    }
  }, [dbUser, persistSessionToken, toast]);

  // Unified user object: always prefer our durable 30-day sessionToken via getIdToken()
  // so API calls never break on Firebase 1-hour expiry or serverless cold starts.
  const user = useMemo(() => {
    if (sessionToken && dbUser) {
      return {
        uid: dbUser.uid || firebaseUser?.uid,
        email: dbUser.email || firebaseUser?.email,
        displayName: dbUser.name || firebaseUser?.displayName,
        photoURL: dbUser.profilePicture || firebaseUser?.photoURL || null,
        getIdToken: async (forceRefresh?: boolean) => {
          const latest = sessionTokenRef.current || localStorage.getItem(STORAGE_TOKEN_KEY);
          if (!forceRefresh && latest && isDurableSessionJwt(latest)) {
            return latest;
          }
          if (firebaseUserRef.current) {
            try {
              const fbTok = await firebaseUserRef.current.getIdToken(Boolean(forceRefresh));
              const exchanged = await exchangeForDurableSession(fbTok);
              return exchanged?.token || fbTok;
            } catch {
              return latest || sessionToken;
            }
          }
          return latest || sessionToken;
        },
      };
    }
    if (firebaseUser) return firebaseUser;
    return null;
  }, [firebaseUser, sessionToken, dbUser, exchangeForDurableSession]);

  const isSuspended = Boolean(dbUser?.isSuspended);
  const suspensionReason = dbUser?.suspensionReason || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        dbUser,
        loading,
        isSuspended,
        suspensionReason,
        login: loginWithGoogle,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        changePassword,
        logout,
        refreshUser,
        updateUserDbState,
        updateMyRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
