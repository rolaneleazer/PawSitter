import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  CorePageKey,
  DEFAULT_SITE_CMS_CONFIG,
  FooterConfig,
  GlobalBrandConfig,
  HeaderConfig,
  PageCmsConfig,
  SiteCmsConfig,
  SiteThemeConfig,
  mergeSiteCmsConfig,
} from "./siteConfigTypes";
import { DEFAULT_MEDIA } from "./defaultMedia";
import { useAuth } from "./AuthContext";

const LOCAL_STORAGE_KEY = "pawshield_site_cms_config_v1";

function withDefaultMedia(cfg: SiteCmsConfig): SiteCmsConfig {
  return {
    ...cfg,
    global: {
      ...cfg.global,
      defaultOgImageUrl: cfg.global.defaultOgImageUrl || DEFAULT_MEDIA.heroPetCaregiver,
    },
    pages: {
      ...cfg.pages,
      home: {
        ...cfg.pages.home,
        heroImageUrl: cfg.pages.home.heroImageUrl || DEFAULT_MEDIA.heroPetCaregiver,
        secondaryImageUrl: cfg.pages.home.secondaryImageUrl || DEFAULT_MEDIA.servicesPetBoarding,
      },
      about: {
        ...cfg.pages.about,
        heroImageUrl: cfg.pages.about.heroImageUrl || DEFAULT_MEDIA.aboutPetSafety,
      },
      search: {
        ...cfg.pages.search,
        heroImageUrl: cfg.pages.search.heroImageUrl || DEFAULT_MEDIA.servicesPetBoarding,
      },
    },
  };
}

export function resolveCorePageKey(pathname: string): CorePageKey {
  if (pathname === "/" || pathname === "") return "home";
  if (pathname.startsWith("/search")) return "search";
  if (pathname.startsWith("/sitters/")) return "sitterProfile";
  if (pathname.startsWith("/become-a-sitter") || pathname.startsWith("/become-sitter")) return "becomeSitter";
  if (pathname.startsWith("/about")) return "about";
  if (pathname.startsWith("/contact")) return "contact";
  if (pathname.startsWith("/guides")) return "guides";
  if (pathname.startsWith("/privacy")) return "privacy";
  if (pathname.startsWith("/terms")) return "terms";
  return "home";
}

interface SiteConfigContextType {
  siteConfig: SiteCmsConfig;
  loading: boolean;
  saving: boolean;
  hasUnsavedChanges: boolean;
  isQuickEditOpen: boolean;
  setIsQuickEditOpen: (open: boolean) => void;
  activeQuickEditPage: CorePageKey;
  setActiveQuickEditPage: (key: CorePageKey) => void;
  openQuickEdit: (pageKey?: CorePageKey) => void;
  updateGlobal: (partial: Partial<GlobalBrandConfig>) => void;
  updateTheme: (partial: Partial<SiteThemeConfig>) => void;
  updateHeader: (partial: Partial<HeaderConfig>) => void;
  updateFooter: (partial: Partial<FooterConfig>) => void;
  updatePageConfig: (key: CorePageKey, partial: Partial<PageCmsConfig>) => void;
  setFullSiteConfig: (next: SiteCmsConfig) => void;
  saveSiteConfig: (overrideConfig?: SiteCmsConfig) => Promise<{ ok: boolean; error?: string }>;
  resetSiteConfig: () => Promise<{ ok: boolean; error?: string }>;
  refreshSiteConfig: () => Promise<void>;
}

const SiteConfigContext = createContext<SiteConfigContextType | undefined>(undefined);

export function SiteConfigProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [siteConfig, setSiteConfig] = useState<SiteCmsConfig>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        return withDefaultMedia(mergeSiteCmsConfig(JSON.parse(cached)));
      }
    } catch {
      // ignore storage errors
    }
    return withDefaultMedia(DEFAULT_SITE_CMS_CONFIG);
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isQuickEditOpen, setIsQuickEditOpen] = useState(false);
  const [activeQuickEditPage, setActiveQuickEditPage] = useState<CorePageKey>("home");

  const persistLocal = useCallback((next: SiteCmsConfig) => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const refreshSiteConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/site-config");
      if (res.ok) {
        const remote = await res.json();
        const normalized = withDefaultMedia(mergeSiteCmsConfig(remote));
        setSiteConfig(normalized);
        persistLocal(normalized);
        setHasUnsavedChanges(false);
      }
    } catch {
      // keep cached/default config
    } finally {
      setLoading(false);
    }
  }, [persistLocal]);

  useEffect(() => {
    refreshSiteConfig();
  }, [refreshSiteConfig]);

  const applyDraft = useCallback(
    (updater: (prev: SiteCmsConfig) => SiteCmsConfig) => {
      setSiteConfig((prev) => {
        const next = updater(prev);
        persistLocal(next);
        return next;
      });
      setHasUnsavedChanges(true);
    },
    [persistLocal]
  );

  const updateGlobal = useCallback(
    (partial: Partial<GlobalBrandConfig>) => {
      applyDraft((prev) => ({
        ...prev,
        global: { ...prev.global, ...partial },
      }));
    },
    [applyDraft]
  );

  const updateTheme = useCallback(
    (partial: Partial<SiteThemeConfig>) => {
      applyDraft((prev) => ({
        ...prev,
        theme: { ...prev.theme, ...partial },
      }));
    },
    [applyDraft]
  );

  const updateHeader = useCallback(
    (partial: Partial<HeaderConfig>) => {
      applyDraft((prev) => ({
        ...prev,
        header: { ...prev.header, ...partial },
      }));
    },
    [applyDraft]
  );

  const updateFooter = useCallback(
    (partial: Partial<FooterConfig>) => {
      applyDraft((prev) => ({
        ...prev,
        footer: { ...prev.footer, ...partial },
      }));
    },
    [applyDraft]
  );

  const updatePageConfig = useCallback(
    (key: CorePageKey, partial: Partial<PageCmsConfig>) => {
      applyDraft((prev) => ({
        ...prev,
        pages: {
          ...prev.pages,
          [key]: { ...prev.pages[key], ...partial },
        },
      }));
    },
    [applyDraft]
  );

  const setFullSiteConfig = useCallback(
    (next: SiteCmsConfig) => {
      const normalized = withDefaultMedia(mergeSiteCmsConfig(next));
      setSiteConfig(normalized);
      persistLocal(normalized);
      setHasUnsavedChanges(true);
    },
    [persistLocal]
  );

  const getBearerToken = useCallback(async (): Promise<string | null> => {
    if (user && typeof user.getIdToken === "function") {
      try {
        const tok = await user.getIdToken();
        if (tok) return tok;
      } catch {
        // fallback to localStorage
      }
    }
    return localStorage.getItem("pawshield_token");
  }, [user]);

  const saveSiteConfig = useCallback(
    async (overrideConfig?: SiteCmsConfig): Promise<{ ok: boolean; error?: string }> => {
      setSaving(true);
      try {
        const token = await getBearerToken();
        if (!token) {
          return { ok: false, error: "Administrator sign-in required to publish changes." };
        }
        const payload = overrideConfig || siteConfig;
        const res = await fetch("/api/site-config", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || `Failed to publish (${res.status})` };
        }
        const saved = withDefaultMedia(mergeSiteCmsConfig(data.config || payload));
        setSiteConfig(saved);
        persistLocal(saved);
        setHasUnsavedChanges(false);
        return { ok: true };
      } catch (err: any) {
        return { ok: false, error: err?.message || "Network error saving site configuration" };
      } finally {
        setSaving(false);
      }
    },
    [getBearerToken, persistLocal, siteConfig]
  );

  const resetSiteConfig = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setSaving(true);
    try {
      const token = await getBearerToken();
      if (!token) {
        const fallback = withDefaultMedia(DEFAULT_SITE_CMS_CONFIG);
        setSiteConfig(fallback);
        persistLocal(fallback);
        return { ok: false, error: "Administrator sign-in required to reset server configuration." };
      }
      const res = await fetch("/api/site-config/reset", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || "Failed to reset site configuration" };
      }
      const fresh = withDefaultMedia(mergeSiteCmsConfig(data.config || DEFAULT_SITE_CMS_CONFIG));
      setSiteConfig(fresh);
      persistLocal(fresh);
      setHasUnsavedChanges(false);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Network error resetting site configuration" };
    } finally {
      setSaving(false);
    }
  }, [getBearerToken, persistLocal]);

  const openQuickEdit = useCallback((pageKey?: CorePageKey) => {
    if (pageKey) setActiveQuickEditPage(pageKey);
    setIsQuickEditOpen(true);
  }, []);

  return (
    <SiteConfigContext.Provider
      value={{
        siteConfig,
        loading,
        saving,
        hasUnsavedChanges,
        isQuickEditOpen,
        setIsQuickEditOpen,
        activeQuickEditPage,
        setActiveQuickEditPage,
        openQuickEdit,
        updateGlobal,
        updateTheme,
        updateHeader,
        updateFooter,
        updatePageConfig,
        setFullSiteConfig,
        saveSiteConfig,
        resetSiteConfig,
        refreshSiteConfig,
      }}
    >
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig() {
  const ctx = useContext(SiteConfigContext);
  if (!ctx) {
    throw new Error("useSiteConfig must be used within a SiteConfigProvider");
  }
  return ctx;
}
