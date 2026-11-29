import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { useToast } from "../components/ToastContext";
import {
  AI_CRAWLERS,
  buildDefaultAiVisibilitySettings,
  buildDefaultCrawlerPolicies,
  isSafeHttpUrl,
  type AiCrawlerKey,
  type AiVisibilityProbeRecord,
  type AiVisibilitySettings,
  type TrackedSearchQuery,
  type VisibilityAuditCheck,
  type VisibilityAuditReport,
  type VisibilityStatus,
} from "../lib/aiVisibilityTypes";

type ActiveTab = "inspector" | "profile" | "checklist";
type PreviewFileTab = "llms" | "robots" | "sitemap";
type HistoryStatusFilter = "ALL" | VisibilityStatus;
type AuditStatusFilter = "ALL" | "ISSUES" | "PASS";
type AuditCategoryFilter = "ALL" | "crawlers" | "llms" | "indexing" | "metadata";

interface SettingsApiResponse {
  settings: AiVisibilitySettings;
  brandName: string;
  tagline: string;
  effectiveOrigin: string;
  requestOrigin: string;
  publishedGuidesCount: number;
  homeSeo: {
    title: string;
    description: string;
  };
  previews: {
    robotsTxt: string;
    llmsTxt: string;
    sitemapXml: string;
  };
}

interface ProbeStats {
  total: number;
  citedCount: number;
  mentionedCount: number;
  notFoundCount: number;
  lastCheckedAt: string | null;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function renderStatusLabel(status: VisibilityStatus) {
  if (status === "CITED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        Domain Cited
      </span>
    );
  }
  if (status === "MENTIONED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        Brand Mentioned
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0">
      <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      Not Yet Found
    </span>
  );
}

function renderAuditStatus(status: VisibilityAuditCheck["status"]) {
  if (status === "pass") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        Passed
      </span>
    );
  }
  if (status === "warn") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        Needs Tuning
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0">
      <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      Action Needed
    </span>
  );
}

export function AdminAiVisibilityPage() {
  const { user } = useAuth();
  const { siteConfig } = useSiteConfig();
  const { addToast: showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>("inspector");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [settings, setSettings] = useState<AiVisibilitySettings>(() =>
    buildDefaultAiVisibilitySettings(siteConfig.global.siteName, siteConfig.global.tagline)
  );
  const [aliasesInput, setAliasesInput] = useState("");
  const [effectiveOrigin, setEffectiveOrigin] = useState("");
  const [publishedGuidesCount, setPublishedGuidesCount] = useState(0);
  const [homeSeo, setHomeSeo] = useState({
    title: siteConfig.pages.home.seoTitle,
    description: siteConfig.pages.home.seoDescription,
  });
  const [previews, setPreviews] = useState({ robotsTxt: "", llmsTxt: "", sitemapXml: "" });
  const [previewTab, setPreviewTab] = useState<PreviewFileTab>("llms");
  const [savingSettings, setSavingSettings] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Live probe state
  const [queryInput, setQueryInput] = useState("");
  const [newTrackedQuery, setNewTrackedQuery] = useState("");
  const [newTrackedCategory, setNewTrackedCategory] = useState<TrackedSearchQuery["category"]>("custom");
  const [runningProbe, setRunningProbe] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probes, setProbes] = useState<AiVisibilityProbeRecord[]>([]);
  const [probeStats, setProbeStats] = useState<ProbeStats>({
    total: 0,
    citedCount: 0,
    mentionedCount: 0,
    notFoundCount: 0,
    lastCheckedAt: null,
  });
  const [selectedProbeId, setSelectedProbeId] = useState<number | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryStatusFilter>("ALL");
  const [historySearch, setHistorySearch] = useState("");

  // Audit state
  const [auditReport, setAuditReport] = useState<VisibilityAuditReport | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);
  const [auditStatusFilter, setAuditStatusFilter] = useState<AuditStatusFilter>("ALL");
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<AuditCategoryFilter>("ALL");

  const domainInputRef = useRef<HTMLInputElement | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let token: string | null = null;
    if (user && typeof user.getIdToken === "function") {
      try {
        token = await user.getIdToken();
      } catch {
        token = null;
      }
    }
    if (!token) {
      token = localStorage.getItem("pawshield_token");
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [user]);

  const runLiveAudit = useCallback(
    async (silent = false) => {
      setRunningAudit(true);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/v1/admin/ai-visibility/audit", {
          method: "POST",
          headers,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to run live readiness audit");
        }
        setAuditReport(data as VisibilityAuditReport);
        if (data.previews) {
          setPreviews(data.previews);
        }
        if (typeof data.publishedGuidesCount === "number") {
          setPublishedGuidesCount(data.publishedGuidesCount);
        }
        if (!silent) {
          showToast(
            `Audit complete: ${data.summary.passed}/${data.summary.total} checks passed.`,
            "success"
          );
        }
      } catch (err: any) {
        if (!silent) {
          showToast(err?.message || "Could not complete readiness audit", "error");
        }
      } finally {
        setRunningAudit(false);
      }
    },
    [getAuthHeaders, showToast]
  );

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const headers = await getAuthHeaders();
      const [settingsRes, probesRes] = await Promise.all([
        fetch("/api/v1/admin/ai-visibility/settings", { headers }),
        fetch("/api/v1/admin/ai-visibility/probes?limit=50", { headers }),
      ]);

      const settingsData = (await settingsRes.json()) as SettingsApiResponse & { error?: string };
      if (!settingsRes.ok) {
        throw new Error(settingsData.error || "Failed to load visibility settings");
      }

      const probesData = await probesRes.json();
      if (!probesRes.ok) {
        throw new Error(probesData.error || "Failed to load search probe history");
      }

      setSettings(settingsData.settings);
      setAliasesInput((settingsData.settings.brandAliases || []).join(", "));
      setEffectiveOrigin(settingsData.effectiveOrigin || window.location.origin);
      setPublishedGuidesCount(settingsData.publishedGuidesCount || 0);
      if (settingsData.homeSeo) {
        setHomeSeo(settingsData.homeSeo);
      }
      if (settingsData.previews) {
        setPreviews(settingsData.previews);
      }
      if (!queryInput && settingsData.settings.trackedQueries?.[0]?.query) {
        setQueryInput(settingsData.settings.trackedQueries[0].query);
      }

      const fetchedProbes: AiVisibilityProbeRecord[] = Array.isArray(probesData.probes)
        ? probesData.probes
        : [];
      setProbes(fetchedProbes);
      if (probesData.stats) {
        setProbeStats(probesData.stats);
      }
      if (fetchedProbes.length > 0) {
        setSelectedProbeId((prev) => prev ?? fetchedProbes[0].id);
      }

      await runLiveAudit(true);
    } catch (err: any) {
      setLoadError(err?.message || "Failed to initialize AI Search & SEO Visibility workspace.");
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, runLiveAudit]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const recomputeProbeStats = (list: AiVisibilityProbeRecord[]): ProbeStats => ({
    total: list.length,
    citedCount: list.filter((p) => p.visibilityStatus === "CITED").length,
    mentionedCount: list.filter((p) => p.brandMentioned).length,
    notFoundCount: list.filter((p) => p.visibilityStatus === "NOT_FOUND").length,
    lastCheckedAt: list[0]?.createdAt || null,
  });

  const persistSettings = async (
    nextSettings: AiVisibilitySettings,
    successMessage = "AI Visibility settings published to live crawler endpoints."
  ) => {
    setSavingSettings(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/ai-visibility/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify(nextSettings),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not save AI visibility settings");
      }
      setSettings(data.settings);
      setAliasesInput((data.settings.brandAliases || []).join(", "));
      if (data.effectiveOrigin) setEffectiveOrigin(data.effectiveOrigin);
      if (data.previews) setPreviews(data.previews);
      setHasUnsavedChanges(false);
      showToast(successMessage, "success");
      await runLiveAudit(true);
      return true;
    } catch (err: any) {
      showToast(err?.message || "Failed to save settings", "error");
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAliases = aliasesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await persistSettings({
      ...settings,
      brandAliases: parsedAliases,
    });
  };

  const handleRunSingleProbe = async (customQuery?: string) => {
    const q = (customQuery ?? queryInput).trim();
    if (!q) {
      showToast("Enter a search query first to inspect live results.", "error");
      return;
    }
    setQueryInput(q);
    setRunningProbe(true);
    setProbeError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/ai-visibility/probe", {
        method: "POST",
        headers,
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Live Gemini Search probe failed.");
      }
      const created = data.probe as AiVisibilityProbeRecord;
      setProbes((prev) => {
        const next = [created, ...prev];
        setProbeStats(recomputeProbeStats(next));
        return next;
      });
      setSelectedProbeId(created.id);
      showToast(
        created.visibilityStatus === "CITED"
          ? "Live search check finished: your domain was cited."
          : created.visibilityStatus === "MENTIONED"
          ? "Live search check finished: your brand was mentioned."
          : "Live search check finished: brand not yet found for this query.",
        "success"
      );
    } catch (err: any) {
      const msg = err?.message || "Unable to complete live Gemini Search check.";
      setProbeError(msg);
      showToast(msg, "error");
    } finally {
      setRunningProbe(false);
    }
  };

  const handleRunAllTracked = async () => {
    const list = settings.trackedQueries || [];
    if (list.length === 0) {
      showToast("Add at least one tracked query before running a batch check.", "error");
      return;
    }
    setRunningProbe(true);
    setProbeError(null);
    setBatchProgress({ current: 0, total: list.length });

    let succeeded = 0;
    for (let i = 0; i < list.length; i++) {
      setBatchProgress({ current: i + 1, total: list.length });
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/v1/admin/ai-visibility/probe", {
          method: "POST",
          headers,
          body: JSON.stringify({ query: list[i].query }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Query failed at #${i + 1}`);
        }
        const created = data.probe as AiVisibilityProbeRecord;
        succeeded += 1;
        setProbes((prev) => {
          const next = [created, ...prev];
          setProbeStats(recomputeProbeStats(next));
          return next;
        });
        setSelectedProbeId(created.id);
      } catch (err: any) {
        setProbeError(err?.message || "Batch search stopped due to an API error.");
        break;
      }
    }

    setBatchProgress(null);
    setRunningProbe(false);
    if (succeeded > 0) {
      showToast(`Completed ${succeeded} of ${list.length} live search checks.`, "success");
    }
  };

  const handleAddTrackedQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTrackedQuery.trim();
    if (!clean) return;
    if (settings.trackedQueries.some((q) => q.query.toLowerCase() === clean.toLowerCase())) {
      showToast("That query is already in your tracked list.", "error");
      return;
    }
    const nextQueries: TrackedSearchQuery[] = [
      ...settings.trackedQueries,
      {
        id: `q-${Date.now()}`,
        query: clean.slice(0, 220),
        category: newTrackedCategory,
      },
    ];
    const ok = await persistSettings(
      { ...settings, trackedQueries: nextQueries },
      "Tracked search query saved."
    );
    if (ok) {
      setNewTrackedQuery("");
    }
  };

  const handleRemoveTrackedQuery = async (id: string) => {
    const nextQueries = settings.trackedQueries.filter((q) => q.id !== id);
    await persistSettings({ ...settings, trackedQueries: nextQueries }, "Tracked query removed.");
  };

  const handleDeleteProbe = async (id: number) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/ai-visibility/probes/${id}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete probe record");
      }
      setProbes((prev) => {
        const next = prev.filter((p) => p.id !== id);
        setProbeStats(recomputeProbeStats(next));
        if (selectedProbeId === id) {
          setSelectedProbeId(next[0]?.id ?? null);
        }
        return next;
      });
      showToast("Probe record deleted.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not delete probe record", "error");
    }
  };

  const handleAllowAllBots = async () => {
    const allAllowed = buildDefaultCrawlerPolicies();
    await persistSettings(
      { ...settings, crawlerPolicies: allAllowed },
      "All 8 AI and search crawlers are now allowed in /robots.txt."
    );
  };

  const handleAuditQuickAction = async (check: VisibilityAuditCheck) => {
    if (check.actionType === "enable_all_bots") {
      await handleAllowAllBots();
      return;
    }
    if (check.actionType === "set_public_domain") {
      setActiveTab("profile");
      setTimeout(() => domainInputRef.current?.focus(), 80);
      return;
    }
    if (check.actionType === "open_llms_editor") {
      setActiveTab("profile");
      return;
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard.`, "success");
    } catch {
      showToast("Clipboard copy was blocked by the browser.", "error");
    }
  };

  const selectedProbe = useMemo(
    () => probes.find((p) => p.id === selectedProbeId) || probes[0] || null,
    [probes, selectedProbeId]
  );

  const filteredProbes = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    return probes.filter((p) => {
      if (historyFilter !== "ALL" && p.visibilityStatus !== historyFilter) return false;
      if (
        term &&
        !p.query.toLowerCase().includes(term) &&
        !p.answerText.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [probes, historyFilter, historySearch]);

  const filteredAuditChecks = useMemo(() => {
    const list = auditReport?.checks || [];
    return list.filter((c) => {
      if (auditStatusFilter === "PASS" && c.status !== "pass") return false;
      if (auditStatusFilter === "ISSUES" && c.status === "pass") return false;
      if (auditCategoryFilter !== "ALL" && c.category !== auditCategoryFilter) return false;
      return true;
    });
  }, [auditReport, auditStatusFilter, auditCategoryFilter]);

  const allowedBotsCount = useMemo(
    () => AI_CRAWLERS.filter((c) => settings.crawlerPolicies[c.key] !== false).length,
    [settings.crawlerPolicies]
  );

  const activePreviewContent =
    previewTab === "llms"
      ? previews.llmsTxt
      : previewTab === "robots"
      ? previews.robotsTxt
      : previews.sitemapXml;

  const activePreviewPath =
    previewTab === "llms"
      ? "/llms.txt"
      : previewTab === "robots"
      ? "/robots.txt"
      : "/sitemap.xml";

  const activeQueryForExternal = (selectedProbe?.query || queryInput || siteConfig.global.siteName).trim();

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 animate-pulse">
          <div className="h-6 w-72 bg-slate-200 rounded mb-3" />
          <div className="h-4 w-96 bg-slate-100 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-2xl p-5 animate-pulse">
              <div className="h-3 w-24 bg-slate-100 rounded mb-3" />
              <div className="h-7 w-20 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 animate-pulse h-80" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1440px]">
      {/* Page Header */}
      <header className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">Marketing &amp; Search Visibility</span>
            <span aria-hidden="true">·</span>
            <span>Brand: {siteConfig.global.siteName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-600">{effectiveOrigin || window.location.origin}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Search &amp; SEO Visibility
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Inspect live Gemini Google Search results to see what users find when they search your brand or pet care services, edit your live <span className="font-mono text-xs text-slate-800">/llms.txt</span> and AI crawler rules, and verify search engine readiness across all public pages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => runLiveAudit(false)}
            disabled={runningAudit}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningAudit ? "animate-spin" : ""}`} />
            {runningAudit ? "Auditing..." : "Run Live Audit"}
          </button>
          <Link
            to="/admin/pages-studio"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Core Pages Studio
          </Link>
        </div>
      </header>

      {loadError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-rose-800">
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadWorkspaceData}
            className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4-Column Factual Telemetry Strip (Zero Hallucinated Scores) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Live Search Checks Saved</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {probeStats.total}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {probeStats.citedCount} cited · {probeStats.mentionedCount} mentioned
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Last run: <span className="font-mono text-slate-700">{formatDateTime(probeStats.lastCheckedAt)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">AI &amp; Search Bots Allowed</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {allowedBotsCount} / {AI_CRAWLERS.length}
            </span>
            <span className="text-xs font-semibold text-emerald-700">
              {allowedBotsCount === AI_CRAWLERS.length ? "All Open" : `${AI_CRAWLERS.length - allowedBotsCount} Blocked`}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            ChatGPT, Gemini, Perplexity, Claude, Bing
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">SEO &amp; AI Readiness Audit</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {auditReport ? `${auditReport.summary.passed} / ${auditReport.summary.total}` : "—"}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {auditReport
                ? `${auditReport.summary.warnings} warn · ${auditReport.summary.failed} fail`
                : "Pending"}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Audits crawlers, llms.txt, sitemap &amp; 9 pages
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Citation-Ready Guides</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {publishedGuidesCount}
            </span>
            <a
              href="/llms.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              View /llms.txt
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Indexed in /llms.txt &amp; /sitemap.xml
          </div>
        </div>
      </section>

      {/* Segmented Workspace Navigation Tabs */}
      <nav
        aria-label="AI Search Visibility Sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
      >
        <button
          type="button"
          onClick={() => setActiveTab("inspector")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "inspector"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          1. Live Search Result Inspector
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "profile"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          2. AI Profile (llms.txt) &amp; Crawlers
          {hasUnsavedChanges && <span className="text-amber-700 font-bold">*</span>}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("checklist")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "checklist"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          3. SEO &amp; AI Readiness Checklist
          {auditReport && auditReport.summary.failed + auditReport.summary.warnings > 0 && (
            <span className="font-mono text-[11px] text-amber-700">
              ({auditReport.summary.failed + auditReport.summary.warnings})
            </span>
          )}
        </button>
      </nav>

      {/* ===================================================================== */}
      {/* TAB 1: LIVE SEARCH RESULT INSPECTOR                                   */}
      {/* ===================================================================== */}
      {activeTab === "inspector" && (
        <div className="space-y-6">
          {/* Search Probe Control Bar */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  See What Appears When People Search Your App
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Executes a live server-side Gemini query grounded in real Google Search results and checks whether{" "}
                  <span className="font-semibold text-slate-800">{siteConfig.global.siteName}</span> or{" "}
                  <span className="font-mono text-slate-800">{effectiveOrigin}</span> appears in the answer or cited links.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunAllTracked}
                disabled={runningProbe || settings.trackedQueries.length === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 text-teal-700" />
                {batchProgress
                  ? `Running ${batchProgress.current} of ${batchProgress.total}...`
                  : `Run All Saved (${settings.trackedQueries.length})`}
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunSingleProbe();
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder={`Try: "What is ${siteConfig.global.siteName}?" or "Trusted pet sitter with GPS updates"`}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                />
              </div>
              <button
                type="submit"
                disabled={runningProbe || !queryInput.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {runningProbe && !batchProgress ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Searching Live Web...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Run Live Search Check
                  </>
                )}
              </button>
            </form>

            {probeError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Live Search Check Error</div>
                  <p className="mt-0.5">{probeError}</p>
                </div>
              </div>
            )}

            {/* Saved Tracked Queries Manager */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Saved Tracked Search Queries
                </span>
                <form onSubmit={handleAddTrackedQuery} className="flex items-center gap-2">
                  <select
                    aria-label="Query category"
                    value={newTrackedCategory}
                    onChange={(e) =>
                      setNewTrackedCategory(e.target.value as TrackedSearchQuery["category"])
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:border-teal-600"
                  >
                    <option value="brand">Brand</option>
                    <option value="mission">Mission</option>
                    <option value="local">Local</option>
                    <option value="custom">Custom</option>
                  </select>
                  <input
                    type="text"
                    value={newTrackedQuery}
                    onChange={(e) => setNewTrackedQuery(e.target.value)}
                    placeholder="Add custom query to track..."
                    className="w-56 sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="submit"
                    disabled={savingSettings || !newTrackedQuery.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {settings.trackedQueries.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="text-[11px] font-mono uppercase text-slate-400 shrink-0 w-16">
                        {item.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQueryInput(item.query)}
                        className="text-xs font-medium text-slate-800 hover:text-teal-700 truncate text-left cursor-pointer"
                        title={item.query}
                      >
                        {item.query}
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={runningProbe}
                        onClick={() => handleRunSingleProbe(item.query)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        Test Now
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveTrackedQuery(item.id)}
                        aria-label={`Remove query ${item.query}`}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Active Live Result Inspector (2-Column Desktop Split) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Live Grounded AI Answer */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              {selectedProbe ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>Gemini Live Google Search</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{selectedProbe.modelName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateTime(selectedProbe.createdAt)}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 break-words">
                        &ldquo;{selectedProbe.query}&rdquo;
                      </h3>
                    </div>
                    <div className="shrink-0">{renderStatusLabel(selectedProbe.visibilityStatus)}</div>
                  </div>

                  {/* Verdict Facts Row */}
                  <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-500">Brand Mentioned</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {selectedProbe.brandMentioned ? `Yes (${selectedProbe.targetBrand})` : "No"}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Domain Cited</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {selectedProbe.domainCited ? "Yes (Direct Link)" : "Not Yet"}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Web Sources Returned</div>
                      <div className="mt-1 font-semibold font-mono tabular-nums text-slate-900">
                        {selectedProbe.citedSources.length}
                      </div>
                    </div>
                  </div>

                  {/* Real Grounded Response Markdown */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Actual AI Answer Returned
                    </div>
                    <div className="prose prose-sm prose-slate max-w-none text-slate-700 leading-relaxed bg-slate-50/70 border border-slate-200 rounded-xl p-4">
                      <ReactMarkdown>{selectedProbe.answerText}</ReactMarkdown>
                    </div>
                  </div>

                  {/* Search Queries Executed by Google Search Grounding */}
                  {selectedProbe.searchQueriesUsed.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-1.5">
                      <div className="text-xs font-semibold text-slate-700">
                        Live Google Queries Executed by Gemini
                      </div>
                      <div className="text-xs font-mono text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                        {selectedProbe.searchQueriesUsed.map((sq, idx) => (
                          <span key={`${sq}-${idx}`}>
                            {idx > 0 && <span className="text-slate-300 mr-3">/</span>}
                            {sq}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cross-Platform External Verification Links */}
                  <div className="pt-4 border-t border-slate-100 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-700">
                      Verify This Exact Query on Other AI &amp; Search Platforms
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`https://chatgpt.com/?q=${encodeURIComponent(activeQueryForExternal)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        ChatGPT Search
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                      <a
                        href={`https://www.perplexity.ai/search?q=${encodeURIComponent(activeQueryForExternal)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        Perplexity
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(activeQueryForExternal)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        Google Search
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                      <a
                        href={`https://www.bing.com/search?q=${encodeURIComponent(activeQueryForExternal)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        Bing / Copilot
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyText(activeQueryForExternal, "Search prompt")}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                      >
                        <Copy className="w-3 h-3" />
                        Copy Prompt
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-12 text-center space-y-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                    <Search className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    No live search checks recorded yet
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Run your first live Gemini Google Search probe above to see the real answer and web citations people receive when searching for your brand or pet care services.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRunSingleProbe()}
                    disabled={runningProbe || !queryInput.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Run First Live Search Check
                  </button>
                </div>
              )}
            </div>

            {/* Right 5 cols: Cited Web Sources + Search Engine Snippet Preview */}
            <div className="lg:col-span-5 space-y-6">
              {/* Cited Web Sources */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Cited Web Sources Returned
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {selectedProbe ? `${selectedProbe.citedSources.length} link(s)` : "0 links"}
                  </span>
                </div>

                {selectedProbe && selectedProbe.citedSources.length > 0 ? (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {selectedProbe.citedSources.map((src, idx) => {
                      const safeHref = isSafeHttpUrl(src.uri) ? src.uri : undefined;
                      return (
                        <div key={`${src.uri}-${idx}`} className="p-3 bg-white hover:bg-slate-50">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {safeHref ? (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-semibold text-teal-800 hover:underline break-words inline-flex items-center gap-1"
                                >
                                  <span>{src.title}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                                </a>
                              ) : (
                                <span className="text-xs font-semibold text-slate-800">
                                  {src.title}
                                </span>
                              )}
                              <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                                {src.domain}
                              </div>
                            </div>
                            {src.matchesDomain && (
                              <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                                Your Site
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    {selectedProbe
                      ? "Gemini did not return external web citation links for this query."
                      : "Cited source links returned by live Google Search grounding will appear here."}
                  </p>
                )}
              </div>

              {/* Search Engine Result Preview (Google / Bing) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Search Engine Result Preview
                  </h3>
                  <Link
                    to="/admin/pages-studio"
                    className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                  >
                    Edit Meta Tags
                  </Link>
                </div>
                <p className="text-xs text-slate-500">
                  How your homepage metadata currently presents to Google, Bing, and AI snippet cards:
                </p>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-800">{siteConfig.global.siteName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] text-slate-500 truncate">
                      {effectiveOrigin || window.location.origin}
                    </span>
                  </div>
                  <div className="text-base font-semibold text-indigo-800 leading-snug">
                    {homeSeo.title || siteConfig.pages.home.seoTitle}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {homeSeo.description || siteConfig.pages.home.seoDescription}
                  </p>
                  <div className="pt-2 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Title: {(homeSeo.title || "").length} chars</span>
                    <span aria-hidden="true">·</span>
                    <span>Description: {(homeSeo.description || "").length} chars</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Saved Probe History Table */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Live Search Check History
                </h3>
                <p className="text-xs text-slate-500">
                  Click any saved run to inspect its full AI transcript and source citations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  {(
                    [
                      { id: "ALL", label: "All" },
                      { id: "CITED", label: "Cited" },
                      { id: "MENTIONED", label: "Mentioned" },
                      { id: "NOT_FOUND", label: "Not Found" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        historyFilter === f.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter history..."
                  className="w-44 px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            {filteredProbes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                {probes.length === 0
                  ? "No search probes saved yet. Run a live check above to start tracking your visibility."
                  : "No saved checks match the current filter."}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Query Tested</th>
                      <th className="py-2.5 px-4">Visibility Result</th>
                      <th className="py-2.5 px-4 text-right">Sources</th>
                      <th className="py-2.5 px-4 text-right">Checked At</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredProbes.map((row) => {
                      const active = selectedProbe?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedProbeId(row.id)}
                          className={`cursor-pointer transition-colors ${
                            active ? "bg-teal-50/60" : "bg-white hover:bg-slate-50"
                          }`}
                        >
                          <td className="py-3 px-4 font-medium text-slate-900 max-w-md truncate">
                            {row.query}
                          </td>
                          <td className="py-3 px-4">{renderStatusLabel(row.visibilityStatus)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.citedSources.length}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatDateTime(row.createdAt)}
                          </td>
                          <td
                            className="py-3 px-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleDeleteProbe(row.id)}
                              aria-label="Delete probe record"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: AI PROFILE (llms.txt) & CRAWLER POLICY EDITOR                  */}
      {/* ===================================================================== */}
      {activeTab === "profile" && (
        <form
          onSubmit={handleSaveProfileForm}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          {/* Left 7 cols: Brand AI Profile & Bot Access Controls */}
          <div className="xl:col-span-7 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Machine-Readable AI Brand Profile (/llms.txt)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Controls what ChatGPT, Gemini, Perplexity, Claude, and search crawlers read about{" "}
                    <span className="font-semibold text-slate-700">{siteConfig.global.siteName}</span>.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingSettings ? "Publishing..." : "Save & Publish"}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Public Production Website Domain
                  </label>
                  <input
                    ref={domainInputRef}
                    type="text"
                    value={settings.publicDomain}
                    onChange={(e) => {
                      setSettings({ ...settings, publicDomain: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    placeholder="https://your-app.vercel.app"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                  />
                  <p className="text-[11px] text-slate-500">
                    Used for canonical links in /sitemap.xml, /llms.txt, and domain citation matching.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Alternate Brand Names / Aliases
                  </label>
                  <input
                    type="text"
                    value={aliasesInput}
                    onChange={(e) => {
                      setAliasesInput(e.target.value);
                      setHasUnsavedChanges(true);
                    }}
                    placeholder="PawShield PH, Paw-Sitter"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                  />
                  <p className="text-[11px] text-slate-500">
                    Comma-separated names checked alongside &ldquo;{siteConfig.global.siteName}&rdquo; during live probes.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Service Regions &amp; Locations
                </label>
                <input
                  type="text"
                  value={settings.serviceRegions}
                  onChange={(e) => {
                    setSettings({ ...settings, serviceRegions: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  placeholder="Metro Manila, Cebu, Davao, and surrounding communities"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    Concise Brand Mission Summary
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {settings.llmsSummary.length} chars
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={settings.llmsSummary}
                  onChange={(e) => {
                    setSettings({ ...settings, llmsSummary: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600"
                />
              </div>

              {/* Key Trust Facts List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    Key Verified Facts for AI Answer Extraction
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSettings({
                        ...settings,
                        llmsHighlights: [...settings.llmsHighlights, ""],
                      });
                      setHasUnsavedChanges(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Fact
                  </button>
                </div>
                <div className="space-y-2">
                  {settings.llmsHighlights.map((fact, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={fact}
                        onChange={(e) => {
                          const next = [...settings.llmsHighlights];
                          next[index] = e.target.value;
                          setSettings({ ...settings, llmsHighlights: next });
                          setHasUnsavedChanges(true);
                        }}
                        placeholder="Describe a concrete trust feature, pricing rule, or service..."
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = settings.llmsHighlights.filter((_, i) => i !== index);
                          setSettings({ ...settings, llmsHighlights: next });
                          setHasUnsavedChanges(true);
                        }}
                        aria-label="Remove fact"
                        className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Additional FAQ / Markdown Notes (Optional)
                </label>
                <textarea
                  rows={4}
                  value={settings.llmsCustomMarkdown}
                  onChange={(e) => {
                    setSettings({ ...settings, llmsCustomMarkdown: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  placeholder="Optional Q&A pairs, pricing ranges, or city coverage notes in plain Markdown..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>
            </section>

            {/* AI Crawler Access Rules (/robots.txt) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    AI &amp; Search Crawler Permissions (/robots.txt)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Allowing these bots lets ChatGPT, Gemini, Perplexity, Claude, Apple Intelligence, and Bing index and cite your pages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAllowAllBots}
                  disabled={savingSettings}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Allow All AI Bots
                </button>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {AI_CRAWLERS.map((crawler) => {
                  const allowed = settings.crawlerPolicies[crawler.key] !== false;
                  return (
                    <div
                      key={crawler.key}
                      className="px-4 py-3 bg-white flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-slate-900">{crawler.key}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-medium text-slate-600">{crawler.platform}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{crawler.purpose}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={allowed}
                        onClick={() => {
                          const nextPolicies: Record<AiCrawlerKey, boolean> = {
                            ...settings.crawlerPolicies,
                            [crawler.key]: !allowed,
                          };
                          setSettings({ ...settings, crawlerPolicies: nextPolicies });
                          setHasUnsavedChanges(true);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          allowed
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-rose-50 border-rose-200 text-rose-800"
                        }`}
                      >
                        {allowed ? "Allowed" : "Blocked"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right 5 cols: Live Raw Output Preview */}
          <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 xl:sticky xl:top-20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900">Live Crawler Endpoint Preview</h3>
              </div>
              <a
                href={activePreviewPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                Open {activePreviewPath}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                {(
                  [
                    { id: "llms", label: "/llms.txt" },
                    { id: "robots", label: "/robots.txt" },
                    { id: "sitemap", label: "/sitemap.xml" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold cursor-pointer whitespace-nowrap ${
                      previewTab === t.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(activePreviewContent, activePreviewPath)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>

            <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-[11px] font-mono leading-relaxed overflow-auto max-h-[540px] whitespace-pre-wrap break-words">
              {activePreviewContent || "Save settings to refresh live crawler preview."}
            </pre>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                {hasUnsavedChanges
                  ? "Unsaved edits — click Save & Publish to update live files."
                  : `Synced with live endpoints · ${formatDateTime(settings.updatedAt)}`}
              </span>
            </div>
          </aside>
        </form>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: SEO & AI READINESS CHECKLIST                                   */}
      {/* ===================================================================== */}
      {activeTab === "checklist" && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Search Engine &amp; AI Readiness Checklist
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifies live crawler permissions, <span className="font-mono">/llms.txt</span> completeness, XML sitemap coverage, and SEO/Schema metadata across all 9 core public pages.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "ISSUES", label: "Needs Attention" },
                    { id: "PASS", label: "Passed" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAuditStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      auditStatusFilter === f.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter audit category"
                value={auditCategoryFilter}
                onChange={(e) => setAuditCategoryFilter(e.target.value as AuditCategoryFilter)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-teal-600"
              >
                <option value="ALL">All Categories</option>
                <option value="crawlers">AI Crawlers</option>
                <option value="llms">llms.txt Context</option>
                <option value="indexing">Indexing &amp; Sitemap</option>
                <option value="metadata">Page Metadata &amp; Schema</option>
              </select>

              <button
                type="button"
                onClick={() => runLiveAudit(false)}
                disabled={runningAudit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningAudit ? "animate-spin" : ""}`} />
                Re-run Audit
              </button>
            </div>
          </div>

          {filteredAuditChecks.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
              <ShieldCheck className="w-6 h-6 text-emerald-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-800">
                No items match this filter.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {filteredAuditChecks.map((check) => (
                <div
                  key={check.id}
                  className="p-4 bg-white hover:bg-slate-50/70 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {renderAuditStatus(check.status)}
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-xs font-bold text-slate-900">{check.title}</span>
                    </div>
                    <p className="text-xs text-slate-600">{check.detail}</p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {check.actionType === "open_pages_studio" ? (
                      <Link
                        to="/admin/pages-studio"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        {check.actionLabel || "Fix in Pages Studio"}
                      </Link>
                    ) : check.actionType ? (
                      <button
                        type="button"
                        onClick={() => handleAuditQuickAction(check)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        {check.actionLabel}
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
