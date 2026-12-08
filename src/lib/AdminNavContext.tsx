import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useAuth } from "./AuthContext";
import { useToast } from "../components/ToastContext";
import {
  MAX_PINNED_ADMIN_MODULES,
  findCanonicalAdminItemByPath,
  getDefaultAdminSidebarConfig,
  resolveAdminNavGroups,
  resolveMostUsedAdminItems,
  resolvePinnedAdminItems,
  resolveTopBarAdminShortcuts,
  sanitizeAdminSidebarConfig,
  type AdminSidebarConfig,
  type ResolvedAdminNavGroup,
  type ResolvedAdminNavItem,
} from "./adminSidebarConfig";

const SIDEBAR_CACHE_KEY = "pawshield_admin_sidebar_config_v2";

function readCachedConfig(): AdminSidebarConfig {
  try {
    const raw = localStorage.getItem(SIDEBAR_CACHE_KEY) || localStorage.getItem("pawshield_admin_sidebar_config_v1");
    if (!raw) return getDefaultAdminSidebarConfig();
    return sanitizeAdminSidebarConfig(JSON.parse(raw));
  } catch {
    return getDefaultAdminSidebarConfig();
  }
}

function writeCachedConfig(config: AdminSidebarConfig) {
  try {
    localStorage.setItem(SIDEBAR_CACHE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

interface AdminNavContextValue {
  isAdmin: boolean;
  config: AdminSidebarConfig;
  hydrated: boolean;
  resolvedGroups: ResolvedAdminNavGroup[];
  allItems: ResolvedAdminNavItem[];
  pinnedItems: ResolvedAdminNavItem[];
  mostUsedUnpinnedItems: ResolvedAdminNavItem[];
  mostUsedAllItems: ResolvedAdminNavItem[];
  topBarShortcuts: ResolvedAdminNavItem[];
  launcherOpen: boolean;
  setLauncherOpen: (open: boolean) => void;
  openLauncher: () => void;
  closeLauncher: () => void;
  togglePin: (itemId: string, forcePinned?: boolean) => Promise<void>;
  movePin: (itemId: string, direction: -1 | 1) => Promise<void>;
  resetUsage: () => Promise<void>;
  saveFullConfig: (nextConfig: AdminSidebarConfig) => Promise<AdminSidebarConfig | null>;
  resetFullConfig: () => Promise<AdminSidebarConfig | null>;
}

const AdminNavContext = createContext<AdminNavContextValue | null>(null);

export function AdminNavProvider({ children }: { children: React.ReactNode }) {
  const { user, dbUser } = useAuth();
  const { toast } = useToast();
  const location = useLocation();

  const isAdmin = Boolean(user && dbUser?.role === "ADMIN");
  const [config, setConfig] = useState<AdminSidebarConfig>(() => readCachedConfig());
  const [hydrated, setHydrated] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);

  const lastTrackedItemRef = useRef<string | null>(null);

  const getAuthToken = useCallback(async (): Promise<string> => {
    let token = localStorage.getItem("pawshield_token") || "";
    if (user && typeof user.getIdToken === "function") {
      try {
        const fresh = await user.getIdToken();
        if (fresh) token = fresh;
      } catch {
        // fallback to stored token
      }
    }
    return token;
  }, [user]);

  // Hydrate from PostgreSQL once Admin session is authenticated
  useEffect(() => {
    if (!isAdmin) {
      setLauncherOpen(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch("/api/v1/admin/sidebar-config", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.config) {
          const clean = sanitizeAdminSidebarConfig(json.config);
          setConfig(clean);
          writeCachedConfig(clean);
          setHydrated(true);
        }
      } catch {
        // retain cached config on transient errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, getAuthToken]);

  // Global keyboard shortcut Ctrl+K / Cmd+K for Admin All-Modules Launcher
  useEffect(() => {
    if (!isAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setLauncherOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAdmin]);

  // Automatic visit frequency tracker for /admin/* modules (deduplicated per route transition)
  useEffect(() => {
    if (!isAdmin) return;
    if (!location.pathname.startsWith("/admin")) {
      lastTrackedItemRef.current = null;
      return;
    }

    const matched = findCanonicalAdminItemByPath(location.pathname);
    if (!matched) return;
    if (lastTrackedItemRef.current === matched.id) return;
    lastTrackedItemRef.current = matched.id;

    // Optimistic local increment for immediate Most-Used responsiveness
    const nowIso = new Date().toISOString();
    setConfig((prev) => {
      const prevStat = prev.usageStats[matched.id];
      const next = sanitizeAdminSidebarConfig({
        ...prev,
        usageStats: {
          ...prev.usageStats,
          [matched.id]: {
            count: Math.min(999999, (prevStat?.count || 0) + 1),
            lastVisitedAt: nowIso,
          },
        },
      });
      writeCachedConfig(next);
      return next;
    });

    // Persist asynchronously to PostgreSQL
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch("/api/v1/admin/sidebar-config/visit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ itemId: matched.id }),
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json?.config) {
          const clean = sanitizeAdminSidebarConfig(json.config);
          setConfig(clean);
          writeCachedConfig(clean);
        }
      } catch {
        // non-blocking visit telemetry
      }
    })();
  }, [isAdmin, location.pathname, getAuthToken]);

  const togglePin = useCallback(
    async (itemId: string, forcePinned?: boolean) => {
      if (!isAdmin) return;
      const previous = config;
      const alreadyPinned = previous.pinnedItemIds.includes(itemId);
      const shouldPin = typeof forcePinned === "boolean" ? forcePinned : !alreadyPinned;

      if (shouldPin && !alreadyPinned && previous.pinnedItemIds.length >= MAX_PINNED_ADMIN_MODULES) {
        toast({
          title: `Pin limit reached (${MAX_PINNED_ADMIN_MODULES})`,
          description: "Unpin an existing module first to pin a new one.",
          type: "info",
        });
        return;
      }

      const nextPinned = shouldPin
        ? alreadyPinned
          ? previous.pinnedItemIds
          : [...previous.pinnedItemIds, itemId]
        : previous.pinnedItemIds.filter((id) => id !== itemId);

      const optimistic = sanitizeAdminSidebarConfig({ ...previous, pinnedItemIds: nextPinned });
      setConfig(optimistic);
      writeCachedConfig(optimistic);

      try {
        const token = await getAuthToken();
        const res = await fetch("/api/v1/admin/sidebar-config/pin", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ itemId, pinned: shouldPin }),
        });
        const json = await res.json();
        if (!res.ok) {
          setConfig(previous);
          writeCachedConfig(previous);
          toast({
            title: "Could not update pin",
            description: json?.error || "Please try again.",
            type: "error",
          });
          return;
        }
        if (json?.config) {
          const persisted = sanitizeAdminSidebarConfig(json.config);
          setConfig(persisted);
          writeCachedConfig(persisted);
        }
      } catch {
        setConfig(previous);
        writeCachedConfig(previous);
        toast({
          title: "Network error",
          description: "Failed to sync pinned module.",
          type: "error",
        });
      }
    },
    [isAdmin, config, getAuthToken, toast]
  );

  const movePin = useCallback(
    async (itemId: string, direction: -1 | 1) => {
      if (!isAdmin) return;
      const previous = config;
      const list = [...previous.pinnedItemIds];
      const idx = list.indexOf(itemId);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= list.length) return;

      const [moved] = list.splice(idx, 1);
      list.splice(targetIdx, 0, moved);

      const optimistic = sanitizeAdminSidebarConfig({ ...previous, pinnedItemIds: list });
      setConfig(optimistic);
      writeCachedConfig(optimistic);

      try {
        const token = await getAuthToken();
        const res = await fetch("/api/v1/admin/sidebar-config/pin", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ pinnedItemIds: list }),
        });
        if (!res.ok) {
          setConfig(previous);
          writeCachedConfig(previous);
          return;
        }
        const json = await res.json();
        if (json?.config) {
          const persisted = sanitizeAdminSidebarConfig(json.config);
          setConfig(persisted);
          writeCachedConfig(persisted);
        }
      } catch {
        setConfig(previous);
        writeCachedConfig(previous);
      }
    },
    [isAdmin, config, getAuthToken]
  );

  const resetUsage = useCallback(async () => {
    if (!isAdmin) return;
    const previous = config;
    const optimistic = sanitizeAdminSidebarConfig({ ...previous, usageStats: {} });
    setConfig(optimistic);
    writeCachedConfig(optimistic);

    try {
      const token = await getAuthToken();
      const res = await fetch("/api/v1/admin/sidebar-config/usage", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setConfig(previous);
        writeCachedConfig(previous);
        return;
      }
      const json = await res.json();
      if (json?.config) {
        const persisted = sanitizeAdminSidebarConfig(json.config);
        setConfig(persisted);
        writeCachedConfig(persisted);
      }
      toast({
        title: "Usage history cleared",
        description: "Most-used rankings have been reset while keeping your pinned modules.",
        type: "info",
      });
    } catch {
      setConfig(previous);
      writeCachedConfig(previous);
    }
  }, [isAdmin, config, getAuthToken, toast]);

  const saveFullConfig = useCallback(
    async (nextConfig: AdminSidebarConfig): Promise<AdminSidebarConfig | null> => {
      if (!isAdmin) return null;
      try {
        const token = await getAuthToken();
        const res = await fetch("/api/v1/admin/sidebar-config", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ config: nextConfig }),
        });
        const json = await res.json();
        if (!res.ok) {
          toast({
            title: "Save Failed",
            description: json?.error || "Could not save your sidebar layout.",
            type: "error",
          });
          return null;
        }
        const persisted = sanitizeAdminSidebarConfig(json?.config || nextConfig);
        setConfig(persisted);
        writeCachedConfig(persisted);
        toast({
          title: "Sidebar Layout Saved",
          description: "Your menu order, pins, labels, and visibility preferences are synced across devices.",
          type: "success",
        });
        return persisted;
      } catch (err: any) {
        toast({
          title: "Network Error",
          description: err?.message || "Failed to save sidebar layout.",
          type: "error",
        });
        return null;
      }
    },
    [isAdmin, getAuthToken, toast]
  );

  const resetFullConfig = useCallback(async (): Promise<AdminSidebarConfig | null> => {
    if (!isAdmin) return null;
    try {
      const token = await getAuthToken();
      const res = await fetch("/api/v1/admin/sidebar-config", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      const defaults = sanitizeAdminSidebarConfig(json?.config || getDefaultAdminSidebarConfig());
      setConfig(defaults);
      writeCachedConfig(defaults);
      toast({
        title: "Navigation Reset to Default",
        description: "Default groups, starter pins, labels, and visibility were restored.",
        type: "info",
      });
      return defaults;
    } catch (err: any) {
      toast({
        title: "Reset Failed",
        description: err?.message || "Could not reset sidebar layout.",
        type: "error",
      });
      return null;
    }
  }, [isAdmin, getAuthToken, toast]);

  const resolvedGroups = useMemo(() => resolveAdminNavGroups(config), [config]);
  const allItems = useMemo(() => resolvedGroups.flatMap((g) => g.items), [resolvedGroups]);
  const pinnedItems = useMemo(
    () => resolvePinnedAdminItems(config, resolvedGroups),
    [config, resolvedGroups]
  );
  const mostUsedUnpinnedItems = useMemo(
    () => resolveMostUsedAdminItems(config, { excludePinned: true, limit: 5, resolvedGroups }),
    [config, resolvedGroups]
  );
  const mostUsedAllItems = useMemo(
    () => resolveMostUsedAdminItems(config, { excludePinned: false, limit: 12, resolvedGroups }),
    [config, resolvedGroups]
  );
  const topBarShortcuts = useMemo(
    () => resolveTopBarAdminShortcuts(config, 5, resolvedGroups),
    [config, resolvedGroups]
  );

  const openLauncher = useCallback(() => setLauncherOpen(true), []);
  const closeLauncher = useCallback(() => setLauncherOpen(false), []);

  const value = useMemo<AdminNavContextValue>(
    () => ({
      isAdmin,
      config,
      hydrated,
      resolvedGroups,
      allItems,
      pinnedItems,
      mostUsedUnpinnedItems,
      mostUsedAllItems,
      topBarShortcuts,
      launcherOpen,
      setLauncherOpen,
      openLauncher,
      closeLauncher,
      togglePin,
      movePin,
      resetUsage,
      saveFullConfig,
      resetFullConfig,
    }),
    [
      isAdmin,
      config,
      hydrated,
      resolvedGroups,
      allItems,
      pinnedItems,
      mostUsedUnpinnedItems,
      mostUsedAllItems,
      topBarShortcuts,
      launcherOpen,
      openLauncher,
      closeLauncher,
      togglePin,
      movePin,
      resetUsage,
      saveFullConfig,
      resetFullConfig,
    ]
  );

  return <AdminNavContext.Provider value={value}>{children}</AdminNavContext.Provider>;
}

export function useAdminNav() {
  const ctx = useContext(AdminNavContext);
  if (!ctx) {
    throw new Error("useAdminNav must be used within AdminNavProvider");
  }
  return ctx;
}
