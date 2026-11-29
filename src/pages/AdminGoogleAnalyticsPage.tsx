import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  FileJson,
  FlaskConical,
  Globe,
  KeyRound,
  Link2,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  Unplug,
  Upload,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import { useGoogleConnect } from "../lib/GoogleConnectContext";
import { GoogleSignInConnectPanel } from "../components/GoogleSignInConnectPanel";
import type {
  Ga4DailyTrendPoint,
  Ga4DateRangeKey,
  Ga4TagConfig,
  PureGa4DashboardResponse,
} from "../lib/googleAnalyticsTypes";

type DashboardTab =
  | "realtime"
  | "overview"
  | "demographics"
  | "pages-events"
  | "journeys-interests"
  | "retention"
  | "tags-setup";

type TrendMetricKey = "activeUsers" | "sessions" | "screenPageViews" | "keyEvents";

const DATE_PRESETS: Array<{ key: Ga4DateRangeKey; label: string }> = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7d" },
  { key: "14d", label: "14d" },
  { key: "28d", label: "28d" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "this_year", label: "This Year" },
  { key: "custom", label: "Custom" },
];

const TREND_METRIC_OPTIONS: Array<{ key: TrendMetricKey; label: string }> = [
  { key: "activeUsers", label: "Active Users" },
  { key: "sessions", label: "Sessions" },
  { key: "screenPageViews", label: "Pageviews" },
  { key: "keyEvents", label: "Key Events" },
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function formatNumber(n: number | undefined | null): string {
  return (Number(n) || 0).toLocaleString();
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function getDefaultCustomDates(): { start: string; end: string } {
  const end = new Date();
  const start = new Date(end.getTime() - 13 * 86_400_000);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function getRetentionCellStyle(pct: number, weekOffset: number): string {
  if (weekOffset === 0) return "bg-indigo-600 text-white";
  if (pct >= 50) return "bg-indigo-500 text-white";
  if (pct >= 30) return "bg-indigo-400 text-white";
  if (pct >= 15) return "bg-indigo-200 text-indigo-950";
  if (pct > 0) return "bg-indigo-100 text-indigo-900";
  return "bg-slate-50 text-slate-400";
}

function DailyTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: Ga4DailyTrendPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="bg-slate-900 text-white rounded-lg px-3 py-2.5 text-xs shadow-lg border border-slate-800 space-y-1">
      <p className="font-mono font-semibold text-slate-200 border-b border-slate-700 pb-1">
        {pt.isoDate || pt.label}
      </p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono tabular-nums">
        <span className="text-slate-400">Active Users</span>
        <span className="text-right font-semibold">{formatNumber(pt.activeUsers)}</span>
        <span className="text-slate-400">New Users</span>
        <span className="text-right">{formatNumber(pt.newUsers)}</span>
        <span className="text-slate-400">Sessions</span>
        <span className="text-right">{formatNumber(pt.sessions)}</span>
        <span className="text-slate-400">Pageviews</span>
        <span className="text-right">{formatNumber(pt.screenPageViews)}</span>
        <span className="text-slate-400">Key Events</span>
        <span className="text-right text-indigo-300 font-semibold">
          {formatNumber(pt.keyEvents)}
        </span>
      </div>
    </div>
  );
}

export function AdminGoogleAnalyticsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    isConnected: googleSignedIn,
    selectionVersion,
    getGoogleHeaders,
    markTokenExpired,
  } = useGoogleConnect();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultCustom = useMemo(() => getDefaultCustomDates(), []);
  const [range, setRange] = useState<Ga4DateRangeKey>("14d");
  const [customStart, setCustomStart] = useState(defaultCustom.start);
  const [customEnd, setCustomEnd] = useState(defaultCustom.end);
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>("activeUsers");
  const [realtimeAutoRefresh, setRealtimeAutoRefresh] = useState(false);
  const [eventSearchQuery, setEventSearchQuery] = useState("");
  const [testingLiveVisit, setTestingLiveVisit] = useState(false);

  const [dashboard, setDashboard] = useState<PureGa4DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connectMode, setConnectMode] = useState<"manual" | "google-signin">("manual");

  // Tag settings form state
  const [tagForm, setTagForm] = useState<Ga4TagConfig>({
    enabled: true,
    propertyId: "",
    measurementId: "",
    gtmContainerId: "",
    customEventsEnabled: true,
    trackFirstPartyEvents: true,
  });
  const [savingTags, setSavingTags] = useState(false);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);

  // Vault Service Account connect / rotate form state
  const [connectPropertyId, setConnectPropertyId] = useState("");
  const [connectMeasurementId, setConnectMeasurementId] = useState("");
  const [connectGtmId, setConnectGtmId] = useState("");
  const [serviceAccountJsonDraft, setServiceAccountJsonDraft] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...getGoogleHeaders(),
    };
  }, [user, getGoogleHeaders]);

  const syncFormFromDashboard = useCallback((data: PureGa4DashboardResponse) => {
    setTagForm(data.tagConfig);
    setConnectPropertyId(data.tagConfig.propertyId || "");
    setConnectMeasurementId(data.tagConfig.measurementId || "");
    setConnectGtmId(data.tagConfig.gtmContainerId || "");
  }, []);

  const fetchDashboard = useCallback(
    async (
      targetRange: Ga4DateRangeKey = range,
      silent = false,
      overrideStart?: string,
      overrideEnd?: string
    ) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams({ range: targetRange });
        if (targetRange === "custom") {
          const s = overrideStart || customStart;
          const e = overrideEnd || customEnd;
          if (s && e) {
            params.set("startDate", s);
            params.set("endDate", e);
          }
        }
        const res = await fetch(`/api/v1/admin/google-analytics?${params.toString()}`, { headers });
        const data = await res.json();
        if (!res.ok) {
          toast({
            title: "GA4 Fetch Failed",
            description: data?.error || "Could not load Google Analytics 4 data.",
            type: "error",
          });
          return;
        }
        const typed = data as PureGa4DashboardResponse;
        if (typed.connection?.tokenExpired || typed.connection?.errorCode === "TOKEN_EXPIRED") {
          markTokenExpired(typed.connection.errorMessage || undefined);
        }
        setDashboard(typed);
        syncFormFromDashboard(typed);
      } catch (err: any) {
        toast({
          title: "Network Error",
          description: err?.message || "Unable to reach Google Analytics 4 backend.",
          type: "error",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [customEnd, customStart, getAuthHeaders, markTokenExpired, range, syncFormFromDashboard, toast]
  );

  useEffect(() => {
    if (range === "custom") return;
    fetchDashboard(range, Boolean(dashboard));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, user, googleSignedIn, selectionVersion]);

  // Optional 30s auto-refresh while on the Realtime tab
  useEffect(() => {
    if (!realtimeAutoRefresh || activeTab !== "realtime") return;
    const id = window.setInterval(() => {
      fetchDashboard(range, true);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [activeTab, fetchDashboard, range, realtimeAutoRefresh]);

  const handleSelectDatePreset = (presetKey: Ga4DateRangeKey) => {
    if (presetKey === "custom") {
      setShowCustomPicker(true);
      setRange("custom");
      return;
    }
    setShowCustomPicker(false);
    setRange(presetKey);
    if (activeTab === "realtime") {
      setActiveTab("overview");
    }
  };

  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStart || !customEnd) {
      toast({ title: "Select Dates", description: "Choose both a start and end date.", type: "error" });
      return;
    }
    setRange("custom");
    fetchDashboard("custom", Boolean(dashboard), customStart, customEnd);
  };

  const handleSelectRealtimePreset = () => {
    setActiveTab("realtime");
    fetchDashboard(range, true);
  };

  // Fires a genuine GA4 test event via gtag (if configured) + runs live API probe
  const handleTestLiveVisit = async () => {
    if (testingLiveVisit) return;
    setTestingLiveVisit(true);
    try {
      const measurementId = dashboard?.tagConfig?.measurementId?.trim() || "";
      let sentClientHit = false;

      if (measurementId && /^G-[A-Z0-9]{4,20}$/i.test(measurementId)) {
        if (!window.gtag) {
          const existing = document.getElementById("pawshield-ga4-script");
          if (!existing) {
            const script = document.createElement("script");
            script.id = "pawshield-ga4-script";
            script.async = true;
            script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
            document.head.appendChild(script);
          }
          window.dataLayer = window.dataLayer || [];
          window.gtag = function gtag(...args: unknown[]) {
            window.dataLayer?.push(args);
          };
          window.gtag("js", new Date());
          window.gtag("config", measurementId, { send_page_view: false });
        }

        window.gtag("event", "page_view", {
          page_path: "/?ga4_live_test=1",
          page_location: `${window.location.origin}/?ga4_live_test=1`,
          page_title: "Live GA4 Test Visit",
          debug_mode: true,
        });
        window.gtag("event", "admin_live_visit_test", {
          source: "ga4_admin_dashboard",
          debug_mode: true,
        });
        sentClientHit = true;
      }

      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics/test", {
        method: "POST",
        headers,
      });
      const probe = await res.json();

      if (sentClientHit) {
        toast({
          title: "Test Live Visit Sent",
          description: probe.connected
            ? `Dispatched live test hit to ${measurementId} & verified GA4 API (${probe.latencyMs}ms). GA4 Realtime usually reflects new hits within 15–30 seconds.`
            : `Dispatched test hit to ${measurementId}, but GA4 Data API probe reported: ${probe.message || "not connected"}.`,
          type: probe.connected ? "success" : "info",
        });
      } else {
        toast({
          title: probe.connected ? "GA4 API Live (No Web Tag Set)" : "GA4 Tag Not Configured",
          description: measurementId
            ? "Measurement ID format is invalid. Check Connect & Tag Config."
            : "Add your GA4 Measurement ID (G-XXXXXXXXXX) in Connect & Tag Config to dispatch live test visits.",
          type: "info",
        });
      }

      setActiveTab("realtime");
      await fetchDashboard(range, true);
    } catch (err: any) {
      toast({
        title: "Test Live Visit Error",
        description: err?.message || "Unable to complete live visit check.",
        type: "error",
      });
    } finally {
      setTestingLiveVisit(false);
    }
  };

  // Preview parsed client_email & project_id locally when pasting/uploading JSON
  const parsedDraftPreview = useMemo(() => {
    const trimmed = serviceAccountJsonDraft.trim();
    if (!trimmed) return null;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && obj.type === "service_account" && obj.client_email) {
        return {
          valid: true,
          clientEmail: String(obj.client_email),
          projectId: obj.project_id ? String(obj.project_id) : null,
        };
      }
      return { valid: false, error: 'JSON must have "type": "service_account" and "client_email".' };
    } catch {
      return { valid: false, error: "Invalid JSON syntax." };
    }
  }, [serviceAccountJsonDraft]);

  const handleJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 32 * 1024) {
      toast({
        title: "File Too Large",
        description: "Google Service Account JSON key files are typically under 5 KB.",
        type: "error",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setServiceAccountJsonDraft(text);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: "Copied", description: `${label} copied to clipboard.`, type: "success" });
    } catch {
      toast({ title: "Copy Failed", description: "Select and copy manually.", type: "info" });
    }
  };

  const handleConnectVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connecting) return;
    setConnecting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          propertyId: connectPropertyId.trim(),
          measurementId: connectMeasurementId.trim(),
          gtmContainerId: connectGtmId.trim(),
          serviceAccountJson: serviceAccountJsonDraft.trim() || undefined,
          range: range === "custom" ? "14d" : range,
        }),
      });
      const data = await res.json();
      if (data.dashboard) {
        setDashboard(data.dashboard as PureGa4DashboardResponse);
        syncFormFromDashboard(data.dashboard as PureGa4DashboardResponse);
      }
      if (!res.ok || !data.success) {
        toast({
          title: "GA4 Verification Failed",
          description: data.error || "Check your Property ID and GA4 Viewer permission.",
          type: "error",
        });
        return;
      }
      setServiceAccountJsonDraft("");
      setActiveTab("overview");
      toast({
        title: "Connected to Google Analytics 4",
        description: data.probe?.message || "Live GA4 Data API verified and encrypted in Vault.",
        type: "success",
      });
    } catch (err: any) {
      toast({
        title: "Connection Error",
        description: err?.message || "Failed to connect Google Analytics 4.",
        type: "error",
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectVault = async () => {
    if (disconnecting) return;
    setDisconnecting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics/disconnect", {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Disconnect Failed",
          description: data.error || "Could not remove stored GA4 key.",
          type: "error",
        });
        return;
      }
      setConfirmDisconnect(false);
      setServiceAccountJsonDraft("");
      if (data.dashboard) {
        setDashboard(data.dashboard as PureGa4DashboardResponse);
        syncFormFromDashboard(data.dashboard as PureGa4DashboardResponse);
      }
      toast({
        title: "GA4 Disconnected",
        description: "Encrypted Service Account JSON erased from Integrations Vault.",
        type: "info",
      });
    } catch (err: any) {
      toast({ title: "Network Error", description: err?.message || "Disconnect failed.", type: "error" });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleTestLiveApi = async () => {
    if (testingApi) return;
    setTestingApi(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics/test", {
        method: "POST",
        headers,
      });
      const probe = await res.json();
      toast({
        title: probe.connected
          ? `GA4 Verified (${probe.latencyMs}ms)`
          : "GA4 Connection Check Failed",
        description: probe.message || probe.error || "Unable to verify GA4 Data API.",
        type: probe.connected ? "success" : "error",
      });
      await fetchDashboard(range, true);
    } catch (err: any) {
      toast({ title: "Probe Error", description: err?.message || "Network error.", type: "error" });
    } finally {
      setTestingApi(false);
    }
  };

  const handleSaveTagConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTags) return;
    setSavingTags(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ ...tagForm, range: range === "custom" ? "14d" : range }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Save Failed",
          description: data.error || "Invalid GA4 or GTM configuration.",
          type: "error",
        });
        return;
      }
      if (data.dashboard) {
        setDashboard(data.dashboard as PureGa4DashboardResponse);
        syncFormFromDashboard(data.dashboard as PureGa4DashboardResponse);
      }
      toast({
        title: "Tag Settings Saved",
        description: "Google Analytics 4 & Google Tag Manager configuration updated.",
        type: "success",
      });
    } catch (err: any) {
      toast({ title: "Network Error", description: err?.message || "Failed to save tags.", type: "error" });
    } finally {
      setSavingTags(false);
    }
  };

  const handleRunTagDiagnostics = async () => {
    if (runningDiagnostics) return;
    setRunningDiagnostics(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/google-analytics/tag-diagnostics", {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (res.ok && data.tagDiagnostics) {
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                tagConfig: data.tagConfig || prev.tagConfig,
                tagDiagnostics: data.tagDiagnostics,
              }
            : prev
        );
        toast({
          title: "Live Tag Check Complete",
          description: "Verified GA4 Property ID, Measurement ID, GTM Container, and event hooks.",
          type: "success",
        });
      }
    } catch {
      toast({ title: "Error", description: "Failed to run tag diagnostics.", type: "error" });
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const conn = dashboard?.connection;
  const isConnected = Boolean(conn?.connected);
  const realtimeCount = dashboard?.realtime?.activeUsers ?? 0;

  // Derived Overview channel & device lists (with clean fallback if GA4 omitted a sub-report)
  const overviewChannelRows = useMemo(() => {
    const firstUser = dashboard?.acquisition?.firstUserChannels || [];
    if (firstUser.length > 0) return firstUser;
    const fallback = dashboard?.acquisition?.channels || [];
    const totalNew = fallback.reduce((acc, c) => acc + (c.newUsers || c.activeUsers), 0);
    return fallback.map((c) => {
      const val = c.newUsers || c.activeUsers;
      return {
        channel: c.channel,
        newUsers: c.newUsers,
        activeUsers: c.activeUsers,
        sessions: c.sessions,
        sharePct: totalNew > 0 ? Math.round((val / totalNew) * 1000) / 10 : 0,
      };
    });
  }, [dashboard]);

  const overviewPlatformDevices = useMemo(() => {
    const platDev = dashboard?.technology?.platformDevices || [];
    if (platDev.length > 0) return platDev;
    return (dashboard?.technology?.devices || []).map((d) => ({
      platform: "Web",
      deviceCategory: d.label,
      label: `Web · ${d.label.charAt(0).toUpperCase()}${d.label.slice(1).toLowerCase()}`,
      activeUsers: d.activeUsers,
      sessions: d.sessions,
      sharePct: d.sharePct,
    }));
  }, [dashboard]);

  const filteredEvents = useMemo(() => {
    const list = dashboard?.contentAndEvents?.events || [];
    const q = eventSearchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((e) => e.eventName.toLowerCase().includes(q));
  }, [dashboard, eventSearchQuery]);

  const tabs: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "realtime", label: `Realtime (${formatNumber(realtimeCount)})`, icon: Activity },
    { id: "overview", label: "Overview & Acquisition", icon: BarChart3 },
    { id: "demographics", label: "Demographics (Geo & City)", icon: Globe },
    { id: "pages-events", label: "Landing Pages & Events", icon: MousePointerClick },
    { id: "journeys-interests", label: "Visitor Journeys & Interests", icon: Compass },
    { id: "retention", label: "Retention & Cohorts", icon: TrendingUp },
    { id: "tags-setup", label: "Connect & Tag Config", icon: Link2 },
  ];

  const trendData = dashboard?.overview?.dailyTrend || [];
  const firstTrendIso = trendData[0]?.isoDate || conn?.resolvedStartDate || "";
  const lastTrendIso = trendData[trendData.length - 1]?.isoDate || conn?.resolvedEndDate || "";

  return (
    <div className="space-y-4">
      {/* Top Intelligence Header + Date Range Preset Bar + Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Google Analytics (GA4) &amp; Live Audience Intelligence
              </h1>
              {conn && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    isConnected ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {isConnected ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isConnected
                      ? `Property #${conn.propertyId} · ${
                          conn.credentialSource === "GOOGLE_OAUTH"
                            ? "Google Sign-In"
                            : conn.credentialSource === "VAULT"
                            ? "Vault"
                            : "Server Env"
                        }`
                      : conn.configured
                      ? "Connection Issue"
                      : "Not Connected"}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Monitor Realtime visitors (30m), Geo country &amp; city demographics, acquisition
              channels, landing pages, event counts, and 6-week retention cohorts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTestLiveVisit}
              disabled={testingLiveVisit}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
              <span>{testingLiveVisit ? "Testing..." : "Test Live Visit"}</span>
            </button>

            <Link
              to="/admin/environment?service=google-analytics"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 text-slate-500" />
              <span>Vault</span>
            </Link>

            <button
              type="button"
              onClick={() => fetchDashboard(range, true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Row 1: Segmented Date Range Preset Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-50 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={handleSelectRealtimePreset}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === "realtime"
                  ? "bg-white text-emerald-700 shadow-xs border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Activity className="w-3 h-3 text-emerald-600" />
              <span>Realtime</span>
            </button>

            {DATE_PRESETS.map((preset) => {
              const isSelected = activeTab !== "realtime" && range === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectDatePreset(preset.key)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-white text-slate-900 font-semibold shadow-xs border border-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {conn?.fetchedAt && isConnected && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
              <span>{conn.googleAccountEmail || conn.serviceAccountEmail || "GA4 Data API"}</span>
              <span aria-hidden="true">·</span>
              <span>{conn.latencyMs}ms</span>
            </div>
          )}
        </div>

        {/* Optional Custom Date Range Inputs */}
        {showCustomPicker && (
          <form
            onSubmit={handleApplyCustomRange}
            className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Custom Window:</span>
            </span>
            <input
              type="date"
              aria-label="Start date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              aria-label="End date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md font-semibold whitespace-nowrap cursor-pointer"
            >
              Apply Range
            </button>
          </form>
        )}

        {/* Row 2: 7 Module Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-slate-100">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Google Sign-In Session Bar when connected or on Connect & Tag Config tab */}
      {(googleSignedIn || activeTab === "tags-setup") && (
        <GoogleSignInConnectPanel
          mode="compact"
          focusService="ga4"
          onSelectionsSaved={() => fetchDashboard(range, true)}
        />
      )}

      {/* Loading / Error / Disconnected / Connected Views */}
      {loading && !dashboard ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 h-24 animate-pulse" />
            ))}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            Querying official Google Analytics 4 Data API...
          </div>
        </div>
      ) : !dashboard ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-rose-600">
          Unable to load Google Analytics 4 status. Click Refresh to retry.
        </div>
      ) : !isConnected && activeTab !== "tags-setup" ? (
        /* =====================================================================
           STRICT GA-ONLY DISCONNECTED STATE: MANUAL SETUP (DEFAULT) + GOOGLE SIGN-IN
           ===================================================================== */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Choose How to Connect Google Analytics 4
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your GA4 Property ID, Measurement ID, GTM Container ID, and Service Account
                JSON manually (works 24/7 on any domain without OAuth popups), or sign in with
                Google.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setConnectMode("manual")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  connectMode === "manual"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Manual Setup (Vault)
              </button>
              <button
                type="button"
                onClick={() => setConnectMode("google-signin")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  connectMode === "google-signin"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign in with Google
              </button>
            </div>
          </div>

          {connectMode === "google-signin" ? (
            <div className="space-y-4">
              <GoogleSignInConnectPanel
                mode="full"
                focusService="ga4"
                title="Sign in with Google — Auto-Discover GA4 Properties"
                subtitle="Sign in with your Google account to automatically list your GA4 properties, Web Stream Measurement ID (G-...), Search Console sites, and GTM containers."
                onSelectionsSaved={() => fetchDashboard(range, true)}
              />
              {conn?.errorMessage && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>Google Analytics 4 API Returned an Error</span>
                  </div>
                  <p className="leading-relaxed">{conn.errorMessage}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <h2 className="text-base font-bold">Manual Google Analytics 4 Setup</h2>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    This dashboard displays <strong>100% pure live data from Google Analytics 4</strong>{" "}
                    only—zero mock estimates or blended local database counters. Enter your GA4
                    Property ID, Measurement Tag, GTM ID, and Google Cloud Service Account JSON on
                    the right to connect permanently.
                  </p>
                </div>

                {conn?.errorMessage && (
                  <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                    <div className="font-semibold flex items-center gap-1.5">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>Google Analytics 4 API Returned an Error</span>
                    </div>
                    <p className="leading-relaxed">{conn.errorMessage}</p>
                    {conn.serviceAccountEmail && (
                      <div className="pt-1 flex items-center justify-between gap-2 border-t border-rose-200">
                        <span className="font-mono text-[11px] truncate">
                          {conn.serviceAccountEmail}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(conn.serviceAccountEmail!, "Service Account Email")
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-900 hover:underline shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy Email</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <ol className="space-y-3 text-xs text-slate-700">
                  <li className="flex gap-3">
                    <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">
                        Enable Google Analytics Data API
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        In Google Cloud Console → APIs &amp; Services, enable{" "}
                        <strong>Google Analytics Data API</strong>.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">
                        Create a Service Account &amp; Download JSON Key
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        In IAM &amp; Admin → Service Accounts, create a key in <strong>JSON</strong>{" "}
                        format.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">
                        Grant Viewer Role in GA4 Property Access
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        In Google Analytics Admin → Property Access Management, add the Service
                        Account <code className="font-mono text-slate-800">client_email</code> with{" "}
                        <strong>Viewer</strong> access.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      4
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">
                        Paste Your Numeric Property ID &amp; JSON Key
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        Copy your numeric Property ID from GA4 Admin → Property Details (e.g.{" "}
                        <span className="font-mono">412345678</span>) and verify live on the right.
                      </p>
                    </div>
                  </li>
                </ol>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs">
                  <a
                    href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                  >
                    <span>Enable GA4 Data API</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <span className="text-slate-300">·</span>
                  <a
                    href="https://analytics.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                  >
                    <span>Open Google Analytics</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                <form onSubmit={handleConnectVault} className="space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Connect &amp; Verify Google Analytics 4 (Encrypted Vault)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Service Account JSON is encrypted server-side (AES-256-GCM) and never
                        returned to the browser.
                      </p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleJsonFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload .json Key</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        GA4 Property ID <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={connectPropertyId}
                        onChange={(e) =>
                          setConnectPropertyId(e.target.value.replace(/[^\d]/g, ""))
                        }
                        placeholder="412345678"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        Measurement ID (Web Tag)
                      </label>
                      <input
                        type="text"
                        value={connectMeasurementId}
                        onChange={(e) => setConnectMeasurementId(e.target.value)}
                        placeholder="G-XXXXXXXXXX"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        GTM Container ID (Optional)
                      </label>
                      <input
                        type="text"
                        value={connectGtmId}
                        onChange={(e) => setConnectGtmId(e.target.value)}
                        placeholder="GTM-XXXXXXX"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-slate-800">
                        Google Cloud Service Account JSON{" "}
                        {!conn?.serviceAccountEmail && <span className="text-rose-600">*</span>}
                      </label>
                      {conn?.serviceAccountEmail && (
                        <span className="font-mono text-[11px] text-slate-500">
                          Saved in {conn.credentialSource}: {conn.serviceAccountEmail}
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={7}
                      spellCheck={false}
                      autoComplete="off"
                      value={serviceAccountJsonDraft}
                      onChange={(e) => setServiceAccountJsonDraft(e.target.value)}
                      placeholder={
                        conn?.serviceAccountEmail
                          ? `Leave blank to keep ${conn.serviceAccountEmail}, or paste a new Service Account JSON key to rotate...`
                          : '{\n  "type": "service_account",\n  "project_id": "your-gcp-project",\n  "private_key_id": "...",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n",\n  "client_email": "ga4-reader@your-gcp-project.iam.gserviceaccount.com",\n  "token_uri": "https://oauth2.googleapis.com/token"\n}'
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-600"
                    />
                    {parsedDraftPreview && (
                      <div
                        className={`text-xs flex items-center gap-1.5 ${
                          parsedDraftPreview.valid ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {parsedDraftPreview.valid ? (
                          <>
                            <FileJson className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Ready to encrypt:{" "}
                              <strong className="font-mono">{parsedDraftPreview.clientEmail}</strong>
                              {parsedDraftPreview.projectId
                                ? ` (${parsedDraftPreview.projectId})`
                                : ""}
                            </span>
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{parsedDraftPreview.error}</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-500">
                      Saves encrypted in PostgreSQL Vault and immediately verifies live GA4 API
                      access.
                    </span>
                    <div className="flex items-center gap-2">
                      {conn?.credentialSource === "VAULT" &&
                        (confirmDisconnect ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleDisconnectVault}
                              disabled={disconnecting}
                              className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              {disconnecting ? "Removing..." : "Confirm Disconnect"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDisconnect(false)}
                              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnect(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                            <span>Disconnect</span>
                          </button>
                        ))}
                      <button
                        type="submit"
                        disabled={connecting || !connectPropertyId.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {connecting ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="w-3.5 h-3.5" />
                        )}
                        <span>{connecting ? "Verifying Live GA4..." : "Connect & Verify GA4"}</span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* =====================================================================
           CONNECTED PURE GA4 INTELLIGENCE VIEWS + CONNECT & TAG CONFIG TAB
           ===================================================================== */
        <div className="space-y-4">
          {/* =================================================================
              TAB 1: REALTIME (LAST 30 MINUTES)
              ================================================================= */}
          {activeTab === "realtime" && dashboard.realtime && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Realtime Audience Monitor (Last 30 Minutes)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live GA4 <code className="font-mono">runRealtimeReport</code> telemetry from
                    Property #{conn?.propertyId}. Updated {formatTimestamp(conn?.fetchedAt)}.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={realtimeAutoRefresh}
                      onChange={(e) => setRealtimeAutoRefresh(e.target.checked)}
                      className="w-3.5 h-3.5 accent-indigo-600"
                    />
                    <span>Auto-refresh (30s)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Active Users (30m)</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                    {formatNumber(dashboard.realtime.activeUsers)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Visitors active right now</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Realtime Pageviews</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.realtime.screenPageViews)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Views in rolling 30m window</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Realtime Events</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-indigo-600 mt-1.5">
                    {formatNumber(dashboard.realtime.eventCount)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">GA4 events captured</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Top Live Country</p>
                  <p className="text-lg font-bold text-slate-900 mt-2 truncate">
                    {dashboard.realtime.byCountry[0]?.country || "No active traffic"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {dashboard.realtime.byCountry[0]
                      ? `${formatNumber(dashboard.realtime.byCountry[0].activeUsers)} active users`
                      : "Use Test Live Visit to verify tag"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Active Pages &amp; Screens (Last 30m)
                  </h3>
                  {dashboard.realtime.byPage.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No active pageviews recorded in the last 30 minutes.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {dashboard.realtime.byPage.map((row) => (
                        <div
                          key={row.page}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="font-mono text-slate-800 truncate">{row.page}</span>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            <strong className="text-slate-900">{formatNumber(row.activeUsers)}</strong>{" "}
                            active · {formatNumber(row.views)} views
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Live Events Stream (Last 30m)
                  </h3>
                  {dashboard.realtime.byEvent.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No realtime events recorded by GA4 in the last 30 minutes.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {dashboard.realtime.byEvent.map((row) => (
                        <div
                          key={row.eventName}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="font-mono font-medium text-slate-800">
                            {row.eventName}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-indigo-600">
                            {formatNumber(row.eventCount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Live Countries</h3>
                  {dashboard.realtime.byCountry.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No active country traffic.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {dashboard.realtime.byCountry.map((row) => (
                        <div
                          key={row.country}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="font-medium text-slate-800">{row.country}</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatNumber(row.activeUsers)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Live Devices</h3>
                  {dashboard.realtime.byDevice.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No active devices.</p>
                  ) : (
                    <div className="space-y-3">
                      {dashboard.realtime.byDevice.map((dev) => (
                        <div key={dev.device} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800 capitalize">
                              {dev.device}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold">
                              {dev.sharePct}% ({formatNumber(dev.activeUsers)})
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full"
                              style={{ width: `${Math.min(100, dev.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 2: OVERVIEW & ACQUISITION (Executive Intelligence Layout)
              ================================================================= */}
          {activeTab === "overview" && dashboard.overview && (
            <div className="space-y-4">
              {/* 5-Column KPI Summary Strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-slate-500">Active Users</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.activeUsers)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatNumber(dashboard.overview.metrics.screenPageViews)} pageviews
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-slate-500">New / Returning Users</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.newUsers)}
                    <span className="text-slate-400 font-normal text-base mx-1">/</span>
                    <span className="text-slate-500 font-semibold text-base">
                      {formatNumber(dashboard.overview.metrics.returningUsers)}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    First-visit vs returning cohort
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Qualified Leads &amp; Key Events
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-indigo-600 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.keyEvents)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {dashboard.overview.metrics.engagementRatePct}% engaged ·{" "}
                    {formatNumber(dashboard.overview.metrics.eventCount)} events
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Sessions &amp; Key Rate
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.sessions)}{" "}
                    <span className="text-sm font-semibold text-emerald-600">
                      ({dashboard.overview.metrics.keyEventRatePct}%)
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Public routes (excl. /admin)
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 md:col-span-1">
                  <p className="text-[11px] font-semibold text-slate-500">Avg Engagement Time</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatDuration(dashboard.overview.metrics.avgEngagementTimePerUserSec)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono truncate">
                    Tag: {dashboard.tagConfig.measurementId || "Not configured"}
                  </p>
                </div>
              </div>

              {/* Traffic & Conversions Trend Vertical Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Traffic &amp; Conversions Trend ({conn?.rangeLabel}
                      {firstTrendIso && lastTrendIso ? ` (${firstTrendIso} – ${lastTrendIso})` : ""})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Bucketed by day · Hover bars for counts
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                      {TREND_METRIC_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setTrendMetric(opt.key)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                            trendMetric === opt.key
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatNumber(dashboard.overview.metrics.engagedSessions)} engaged sessions
                    </span>
                  </div>
                </div>

                {trendData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500 px-6 text-center">
                    Google Analytics 4 returned 0 daily traffic rows for {conn?.rangeLabel}. Ensure
                    your GA4 Measurement ID ({dashboard.tagConfig.measurementId || "not set"}) is
                    active on public pages and allow up to 24 hours for standard reports to
                    populate.
                  </div>
                ) : (
                  <div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={trendData}
                          margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="label"
                            axisLine={{ stroke: "#e2e8f0" }}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#94a3b8" }}
                            minTickGap={24}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: "#94a3b8" }}
                          />
                          <Tooltip
                            content={<DailyTrendTooltip />}
                            cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
                          />
                          <Bar
                            dataKey={trendMetric}
                            fill="#5b47e0"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={22}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    {firstTrendIso && lastTrendIso && (
                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>{firstTrendIso}</span>
                        <span>{lastTrendIso}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2-Column Mid Row: First User Channel Group + Platform & Device Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: New Users by First User Primary Channel Group */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          New Users by First User Primary Channel Group
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Acquisition attribution across Direct, Search, AI Assistants, Referral
                          &amp; Social
                        </p>
                      </div>
                      <Globe className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    </div>

                    {overviewChannelRows.length === 0 ? (
                      <p className="text-xs text-slate-500 py-8">
                        No acquisition channel rows returned by GA4 for {conn?.rangeLabel}.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {overviewChannelRows.slice(0, 7).map((ch) => (
                          <div key={ch.channel} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900 truncate">
                                {ch.channel}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                                <strong className="text-slate-900">
                                  {formatNumber(ch.newUsers)} new
                                </strong>{" "}
                                · {formatNumber(ch.activeUsers)} active ·{" "}
                                {formatNumber(ch.sessions)} sessions
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-600 rounded-full"
                                style={{ width: `${Math.max(2, Math.min(100, ch.sharePct))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Platform & Device Breakdown + Audience Loyalty */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Platform &amp; Device Breakdown
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Audience share by device class &amp; loyalty
                        </p>
                      </div>
                      <Monitor className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    </div>

                    {overviewPlatformDevices.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6">
                        No platform or device data returned by GA4 for {conn?.rangeLabel}.
                      </p>
                    ) : (
                      <div className="space-y-3.5">
                        {overviewPlatformDevices.slice(0, 5).map((pd) => (
                          <div key={pd.label} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900">{pd.label}</span>
                              <span className="font-mono tabular-nums text-xs font-semibold text-slate-800">
                                {pd.sharePct}% ({formatNumber(pd.activeUsers)})
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-600 rounded-full"
                                style={{ width: `${Math.max(1.5, Math.min(100, pd.sharePct))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Audience Loyalty (New vs Returning) */}
                  <div className="mt-5 pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-semibold text-slate-500 mb-2.5">
                      Audience Loyalty (New vs Returning)
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
                        <p className="text-[11px] text-slate-500">New Users</p>
                        <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                          {formatNumber(dashboard.overview.metrics.newUsers)}
                        </p>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
                        <p className="text-[11px] text-slate-500">Returning Users</p>
                        <p className="text-lg font-bold font-mono tabular-nums text-indigo-600 mt-0.5">
                          {formatNumber(dashboard.overview.metrics.returningUsers)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2-Column Bottom Row: Top Performing Routes + Traffic & AI Search Referrers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Top Performing Routes */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-bold text-slate-900">Top Performing Routes</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab("pages-events")}
                      className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      All pages
                    </button>
                  </div>
                  {(dashboard.contentAndEvents?.pages || []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No page routes recorded by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {(dashboard.contentAndEvents?.pages || []).slice(0, 8).map((pg, idx) => (
                        <div
                          key={`${pg.pagePath}-${idx}`}
                          className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 px-1 rounded"
                        >
                          <span className="font-mono text-slate-700 truncate" title={pg.pageTitle}>
                            {pg.pagePath}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                            {formatNumber(pg.screenPageViews)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Traffic & AI Search Referrers */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      Traffic &amp; AI Search Referrers
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab("journeys-interests")}
                      className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Full sources
                    </button>
                  </div>
                  {(dashboard.acquisition?.referrers || []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No referrer rows recorded by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {(dashboard.acquisition?.referrers || []).slice(0, 8).map((ref, idx) => (
                        <div
                          key={`${ref.referrer}-${idx}`}
                          className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 px-1 rounded"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-slate-700 truncate">
                              {ref.referrer}
                            </span>
                            {ref.isAiSearch && (
                              <span className="text-[11px] font-semibold text-indigo-600 shrink-0">
                                · AI Search
                              </span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                            {formatNumber(ref.screenPageViews || ref.sessions)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 3: DEMOGRAPHICS (GEO & CITY)
              ================================================================= */}
          {activeTab === "demographics" && dashboard.demographics && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-bold text-slate-900">Visitors by Country</h2>
                    <span className="text-[11px] text-slate-400 font-mono">country</span>
                  </div>
                  {dashboard.demographics.countries.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No country data returned by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-3">Country</th>
                            <th className="py-2 px-2 text-right">Users</th>
                            <th className="py-2 px-2 text-right">Sessions</th>
                            <th className="py-2 px-2 text-right">Views</th>
                            <th className="py-2 pl-2 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.demographics.countries.map((c) => (
                            <tr key={c.country} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-medium text-slate-900">{c.country}</td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(c.activeUsers)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                                {formatNumber(c.sessions)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                                {formatNumber(c.screenPageViews)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-indigo-600 font-semibold">
                                {c.sharePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-bold text-slate-900">Top Cities</h2>
                    <span className="text-[11px] text-slate-400 font-mono">city</span>
                  </div>
                  {dashboard.demographics.cities.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No city data returned by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-3">City</th>
                            <th className="py-2 px-2">Country</th>
                            <th className="py-2 px-2 text-right">Users</th>
                            <th className="py-2 pl-2 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.demographics.cities.map((c, i) => (
                            <tr key={`${c.city}-${c.country}-${i}`} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-medium text-slate-900">{c.city}</td>
                              <td className="py-2.5 px-2 text-slate-500">{c.country}</td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(c.activeUsers)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-indigo-600 font-semibold">
                                {c.sharePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {dashboard.demographics.signalsThresholdNotice && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <p className="font-semibold">GA4 Google Signals &amp; Privacy Thresholding</p>
                    <p className="mt-0.5 text-amber-800 leading-relaxed">
                      {dashboard.demographics.signalsThresholdNotice}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-slate-900">Gender</h3>
                    <span className="text-[11px] font-mono text-slate-400">userGender</span>
                  </div>
                  {dashboard.demographics.genders.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      0 rows returned by GA4 (requires Google Signals enabled).
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dashboard.demographics.genders.map((g) => (
                        <div key={g.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800 capitalize">{g.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold">
                              {formatNumber(g.activeUsers)} ({g.sharePct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${Math.min(100, g.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-slate-900">Age Brackets</h3>
                    <span className="text-[11px] font-mono text-slate-400">userAgeBracket</span>
                  </div>
                  {dashboard.demographics.ageBrackets.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      0 rows returned by GA4 (requires Google Signals enabled).
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dashboard.demographics.ageBrackets.map((a) => (
                        <div key={a.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">{a.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold">
                              {formatNumber(a.activeUsers)} ({a.sharePct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full"
                              style={{ width: `${Math.min(100, a.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 4: LANDING PAGES & EVENTS
              ================================================================= */}
          {activeTab === "pages-events" && dashboard.contentAndEvents && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Tracked Pages</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatNumber(dashboard.contentAndEvents.pages.length)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Landing Pages</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatNumber(dashboard.contentAndEvents.landingPages.length)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Clicks &amp; Interactions</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-indigo-600 mt-1">
                    {formatNumber(dashboard.contentAndEvents.totalClicksAndInteractions)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Key Events (Conversions)</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {formatNumber(dashboard.contentAndEvents.totalKeyEvents)}
                  </p>
                </div>
              </div>

              {/* Landing Pages Entry Performance */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Landing Pages (Session Entry Points)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      First page visitors land on with sessions, new users, engagement rate, and
                      conversions.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    landingPagePlusQueryString
                  </span>
                </div>
                {dashboard.contentAndEvents.landingPages.length === 0 ? (
                  <p className="text-xs text-slate-500 p-6">
                    No landing page rows returned by GA4 for {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">Landing Page</th>
                          <th className="py-2.5 px-3 text-right">Sessions</th>
                          <th className="py-2.5 px-3 text-right">Active Users</th>
                          <th className="py-2.5 px-3 text-right">New Users</th>
                          <th className="py-2.5 px-3 text-right">Eng. Rate</th>
                          <th className="py-2.5 px-3 text-right">Avg Session</th>
                          <th className="py-2.5 px-4 text-right">Key Events</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dashboard.contentAndEvents.landingPages.map((lp, idx) => (
                          <tr key={`${lp.landingPage}-${idx}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono font-medium text-slate-900 max-w-md truncate">
                              {lp.landingPage}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatNumber(lp.sessions)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(lp.activeUsers)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {formatNumber(lp.newUsers)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                              {lp.engagementRatePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {formatDuration(lp.avgSessionDurationSec)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-indigo-600">
                              {formatNumber(lp.keyEvents)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Most Visited Pages */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="text-sm font-bold text-slate-900">
                    Most Visited Pages &amp; Average Engagement Time
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Route-level pageviews, active users, average engagement time, bounce rate, and
                    event counts.
                  </p>
                </div>
                {dashboard.contentAndEvents.pages.length === 0 ? (
                  <p className="text-xs text-slate-500 p-6">
                    No page view rows returned by GA4 for {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">Page Path &amp; Title</th>
                          <th className="py-2.5 px-3 text-right">Views</th>
                          <th className="py-2.5 px-3 text-right">Users</th>
                          <th className="py-2.5 px-3 text-right">Avg Time</th>
                          <th className="py-2.5 px-3 text-right">Bounce</th>
                          <th className="py-2.5 px-3 text-right">Events</th>
                          <th className="py-2.5 px-4 text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dashboard.contentAndEvents.pages.map((pg, idx) => (
                          <tr key={`${pg.pagePath}-${idx}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 max-w-md">
                              <div className="font-mono font-semibold text-slate-900 truncate">
                                {pg.pagePath}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {pg.pageTitle}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatNumber(pg.screenPageViews)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(pg.activeUsers)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-600 font-semibold">
                              {formatDuration(pg.avgEngagementTimeSec)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {pg.bounceRatePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {formatNumber(pg.eventCount)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                              {pg.sharePct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* All GA4 Events with Search Filter */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      All GA4 Events, Clicks &amp; Key Events
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Every recorded GA4 event including page_view, scroll, click, outbound_click,
                      and custom conversions.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-60">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={eventSearchQuery}
                      onChange={(e) => setEventSearchQuery(e.target.value)}
                      placeholder="Filter events..."
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                    />
                  </div>
                </div>
                {filteredEvents.length === 0 ? (
                  <p className="text-xs text-slate-500 p-6">
                    No matching GA4 events found for {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">Event Name</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3 text-right">Event Count</th>
                          <th className="py-2.5 px-3 text-right">Total Users</th>
                          <th className="py-2.5 px-3 text-right">Events / User</th>
                          <th className="py-2.5 px-4 text-right">Key Events</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredEvents.map((ev) => (
                          <tr key={ev.eventName} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                              {ev.eventName}
                            </td>
                            <td className="py-2.5 px-3 text-[11px]">
                              {ev.keyEvents > 0 ? (
                                <span className="font-semibold text-emerald-700">Key Event</span>
                              ) : ev.isClickOrInteraction ? (
                                <span className="font-semibold text-indigo-600">
                                  Click / Interaction
                                </span>
                              ) : (
                                <span className="text-slate-500">Standard Event</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatNumber(ev.eventCount)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(ev.totalUsers)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {ev.eventsPerUser}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                              {formatNumber(ev.keyEvents)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 5: VISITOR JOURNEYS & INTERESTS (Sources, Campaigns, Interests & Tech)
              ================================================================= */}
          {activeTab === "journeys-interests" && dashboard.acquisition && dashboard.technology && (
            <div className="space-y-4">
              {/* Visitor Interests + Channel Performance */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      Visitor Interests &amp; Affinity
                    </h2>
                    <span className="text-[11px] font-mono text-slate-400">brandingInterest</span>
                  </div>
                  {(dashboard.demographics?.interests || []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 leading-relaxed">
                      0 interest categories returned by GA4 in {conn?.rangeLabel}. Enable Google
                      Signals in GA4 Admin → Data Collection to unlock affinity &amp; interest
                      segments once volume passes privacy thresholds.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(dashboard.demographics?.interests || []).map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-800 truncate">{item.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                              {formatNumber(item.activeUsers)} ({item.sharePct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${Math.min(100, item.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      Session Channel Performance
                    </h2>
                    <span className="text-[11px] font-mono text-slate-400">
                      sessionDefaultChannelGroup
                    </span>
                  </div>
                  {dashboard.acquisition.channels.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">No channel rows returned.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-3">Channel</th>
                            <th className="py-2 px-2 text-right">Sessions</th>
                            <th className="py-2 px-2 text-right">Users</th>
                            <th className="py-2 px-2 text-right">Engagement</th>
                            <th className="py-2 px-2 text-right">Key Events</th>
                            <th className="py-2 pl-2 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.acquisition.channels.map((ch) => (
                            <tr key={ch.channel} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                {ch.channel}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(ch.sessions)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                                {formatNumber(ch.activeUsers)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                                {ch.engagementRatePct}%
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-indigo-600 font-semibold">
                                {formatNumber(ch.keyEvents)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500">
                                {ch.sharePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Source/Medium + UTM Campaigns */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-900">Source / Medium</h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      sessionSourceMedium
                    </span>
                  </div>
                  {dashboard.acquisition.sourceMediums.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">No source/medium rows returned.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-3">Source / Medium</th>
                            <th className="py-2 px-2 text-right">Sessions</th>
                            <th className="py-2 px-2 text-right">Users</th>
                            <th className="py-2 pl-2 text-right">Eng. Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.acquisition.sourceMediums.map((sm) => (
                            <tr key={sm.sourceMedium} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-mono text-slate-800">
                                {sm.sourceMedium}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(sm.sessions)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                                {formatNumber(sm.activeUsers)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-emerald-700">
                                {sm.engagementRatePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-900">UTM Campaigns</h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      sessionCampaignName
                    </span>
                  </div>
                  {dashboard.acquisition.campaigns.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No UTM campaign rows recorded by GA4 in {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-3">Campaign</th>
                            <th className="py-2 px-2">Source / Medium</th>
                            <th className="py-2 px-2 text-right">Sessions</th>
                            <th className="py-2 pl-2 text-right">Key Events</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.acquisition.campaigns.map((camp, i) => (
                            <tr key={`${camp.campaign}-${i}`} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                {camp.campaign}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-slate-600">
                                {camp.sourceMedium}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(camp.sessions)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-indigo-600 font-semibold">
                                {formatNumber(camp.keyEvents)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Devices Summary + OS / Browser / Screen Resolution */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {dashboard.technology.devices.map((dev) => {
                  const lower = dev.label.toLowerCase();
                  const DeviceIcon =
                    lower === "mobile" ? Smartphone : lower === "tablet" ? Tablet : Monitor;
                  return (
                    <div
                      key={dev.label}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-slate-900">
                          <DeviceIcon className="w-4 h-4 text-indigo-600" />
                          <span className="text-sm font-bold capitalize">{dev.label}</span>
                        </div>
                        <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                          {dev.sharePct}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${Math.min(100, dev.sharePct)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>{formatNumber(dev.activeUsers)} users</span>
                        <span>{formatNumber(dev.sessions)} sessions</span>
                        <span>{dev.engagementRatePct}% eng.</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {[
                  {
                    title: "Operating System",
                    dim: "operatingSystem",
                    rows: dashboard.technology.operatingSystems,
                  },
                  {
                    title: "Browser",
                    dim: "browser",
                    rows: dashboard.technology.browsers,
                  },
                  {
                    title: "Screen Resolution",
                    dim: "screenResolution",
                    rows: dashboard.technology.screenResolutions,
                  },
                ].map((section) => (
                  <div
                    key={section.dim}
                    className="bg-white border border-slate-200 rounded-xl p-5"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                      <span className="text-[11px] font-mono text-slate-400">{section.dim}</span>
                    </div>
                    {section.rows.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">
                        No {section.title.toLowerCase()} data returned by GA4.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {section.rows.slice(0, 8).map((row) => (
                          <div
                            key={row.label}
                            className="py-2 flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-slate-800 truncate">{row.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                              {formatNumber(row.activeUsers)}{" "}
                              <span className="text-slate-400 font-normal">({row.sharePct}%)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 6: RETENTION & 6-WEEK COHORTS
              ================================================================= */}
          {activeTab === "retention" && (
            <div className="space-y-4">
              {dashboard.retention?.retentionNotice && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <p className="leading-relaxed">{dashboard.retention.retentionNotice}</p>
                </div>
              )}

              {/* 6-Week Retention Cohort Heatmap */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      6-Week User Retention Cohorts
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Percentage of first-time visitors returning in Weeks 1–5 after their initial
                      session (GA4 <code className="font-mono">cohortSpec</code>).
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    firstSessionDate · WEEKLY
                  </span>
                </div>

                {(dashboard.retention?.cohorts || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-8">
                    No cohort retention data available yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-separate border-spacing-1">
                      <thead>
                        <tr className="text-[11px] font-semibold text-slate-500">
                          <th className="py-2 px-3">Cohort Week</th>
                          <th className="py-2 px-3 text-right">Users</th>
                          {[0, 1, 2, 3, 4, 5].map((wk) => (
                            <th key={wk} className="py-2 px-2 text-center font-mono">
                              Week {wk}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(dashboard.retention?.cohorts || []).map((cohort) => (
                          <tr key={cohort.cohortName}>
                            <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap bg-slate-50 rounded-md">
                              <div>{cohort.label}</div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {cohort.startDate}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 bg-slate-50 rounded-md">
                              {formatNumber(cohort.initialUsers)}
                            </td>
                            {[0, 1, 2, 3, 4, 5].map((wk) => {
                              const cell = cohort.weeks.find((w) => w.weekOffset === wk);
                              if (!cell) {
                                return (
                                  <td
                                    key={wk}
                                    className="py-2.5 px-2 text-center text-slate-300 font-mono rounded-md bg-slate-50/40"
                                  >
                                    —
                                  </td>
                                );
                              }
                              return (
                                <td
                                  key={wk}
                                  className={`py-2.5 px-2 text-center font-mono tabular-nums rounded-md ${getRetentionCellStyle(
                                    cell.retentionPct,
                                    wk
                                  )}`}
                                  title={`${cohort.label} · Week ${wk}: ${cell.activeUsers} active users (${cell.retentionPct}%)`}
                                >
                                  <div className="font-bold">{cell.retentionPct}%</div>
                                  <div className="text-[10px] opacity-80">
                                    {formatNumber(cell.activeUsers)}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 6-Week New vs Returning Trend */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      6-Week New vs Returning Audience Loyalty
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Weekly split between first-time visitors and returning users across the last 6
                      calendar weeks.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    yearWeek · newVsReturning
                  </span>
                </div>

                {(dashboard.retention?.weeklyLoyalty || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-8">
                    No weekly new vs returning audience rows returned yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                    <div className="lg:col-span-7 h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dashboard.retention?.weeklyLoyalty || []}>
                          <CartesianGrid vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 11, fill: "#64748b" }}
                            axisLine={{ stroke: "#e2e8f0" }}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip />
                          <Legend />
                          <Bar
                            dataKey="newUsers"
                            name="New Users"
                            fill="#2563eb"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={24}
                          />
                          <Bar
                            dataKey="returningUsers"
                            name="Returning Users"
                            fill="#5b47e0"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={24}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="lg:col-span-5 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 pr-2">Week</th>
                            <th className="py-2 px-2 text-right">New</th>
                            <th className="py-2 px-2 text-right">Returning</th>
                            <th className="py-2 pl-2 text-right">Return %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(dashboard.retention?.weeklyLoyalty || []).map((wk) => (
                            <tr key={wk.yearWeek}>
                              <td className="py-2 pr-2 font-mono font-semibold text-slate-800">
                                {wk.label}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                                {formatNumber(wk.newUsers)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-indigo-600">
                                {formatNumber(wk.returningUsers)}
                              </td>
                              <td className="py-2 pl-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                                {wk.returningSharePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 7: CONNECT & TAG CONFIG
              ================================================================= */}
          {activeTab === "tags-setup" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Left: GA4 & GTM Tag Settings */}
                <form
                  onSubmit={handleSaveTagConfig}
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Google Analytics 4 &amp; Google Tag Manager Configuration
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Controls public <code className="font-mono">gtag.js</code> /{" "}
                        <code className="font-mono">gtm.js</code> script injection and active GA4
                        Property ID.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        Numeric GA4 Property ID
                      </label>
                      <input
                        type="text"
                        value={tagForm.propertyId}
                        onChange={(e) =>
                          setTagForm((prev) => ({
                            ...prev,
                            propertyId: e.target.value.replace(/[^\d]/g, ""),
                          }))
                        }
                        placeholder="412345678"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        GA4 Measurement ID
                      </label>
                      <input
                        type="text"
                        value={tagForm.measurementId}
                        onChange={(e) =>
                          setTagForm((prev) => ({ ...prev, measurementId: e.target.value }))
                        }
                        placeholder="G-XXXXXXXXXX"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-800">
                        GTM Container ID
                      </label>
                      <input
                        type="text"
                        value={tagForm.gtmContainerId}
                        onChange={(e) =>
                          setTagForm((prev) => ({ ...prev, gtmContainerId: e.target.value }))
                        }
                        placeholder="GTM-XXXXXXX"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <label className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-lg cursor-pointer">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Inject Public GA4 &amp; GTM Scripts
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Loads official gtag.js and gtm.js on all public storefront routes
                          (excluded on /admin).
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={tagForm.enabled}
                        onChange={(e) =>
                          setTagForm((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-lg cursor-pointer">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Forward Outbound Clicks &amp; Custom Funnel Events
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Automatically emits outbound_click and SPA page_view telemetry to GA4.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={tagForm.customEventsEnabled}
                        onChange={(e) =>
                          setTagForm((prev) => ({
                            ...prev,
                            customEventsEnabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleRunTagDiagnostics}
                      disabled={runningDiagnostics}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${runningDiagnostics ? "animate-spin" : ""}`}
                      />
                      <span>Run Live Tag Check</span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingTags}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingTags ? "Saving..." : "Save Tag Settings"}</span>
                    </button>
                  </div>
                </form>

                {/* Right: Live Tag Diagnostics */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">Live Tag Diagnostics</h3>
                    <span className="text-[11px] text-slate-400">
                      {formatTimestamp(dashboard.tagDiagnostics.checkedAt)}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {dashboard.tagDiagnostics.checks.map((chk) => (
                      <div key={chk.id} className="py-2.5 flex items-start gap-2.5 text-xs">
                        {chk.status === "pass" ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : chk.status === "warn" ? (
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">{chk.label}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                            {chk.detail}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Service Account Vault Management */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      GA4 Service Account Vault Connection
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {conn?.serviceAccountEmail
                        ? `Active Service Account: ${conn.serviceAccountEmail} (${conn.credentialSource})`
                        : "No Service Account JSON key saved yet."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestLiveApi}
                      disabled={testingApi}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingApi ? "animate-spin" : ""}`} />
                      <span>Test Live GA4 API</span>
                    </button>

                    {conn?.credentialSource === "VAULT" &&
                      (confirmDisconnect ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleDisconnectVault}
                            disabled={disconnecting}
                            className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            {disconnecting ? "Removing..." : "Confirm Disconnect"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnect(false)}
                            className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnect(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          <Unplug className="w-3.5 h-3.5" />
                          <span>Disconnect GA4</span>
                        </button>
                      ))}
                  </div>
                </div>

                <form onSubmit={handleConnectVault} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-800">
                      Rotate or Paste Service Account JSON Key
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleJsonFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload .json File</span>
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    spellCheck={false}
                    autoComplete="off"
                    value={serviceAccountJsonDraft}
                    onChange={(e) => setServiceAccountJsonDraft(e.target.value)}
                    placeholder={
                      conn?.serviceAccountEmail
                        ? `Saved (${conn.serviceAccountEmail}) — paste a new Service Account JSON key to rotate`
                        : "Paste Google Cloud Service Account JSON key..."
                    }
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={connecting || !serviceAccountJsonDraft.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{connecting ? "Verifying..." : "Encrypt & Verify Key"}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Active Storefront Custom Events Catalog */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">
                    Storefront GA4 Tag Event Catalog
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Events emitted by your public website tags into Google Analytics 4.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Event Name</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.tagDiagnostics.customEventsCatalog.map((ev) => (
                        <tr key={ev.eventName}>
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                            {ev.eventName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{ev.category}</td>
                          <td className="py-2.5 px-3 text-slate-600">{ev.description}</td>
                          <td className="py-2.5 px-4 text-right font-semibold">
                            <span className={ev.active ? "text-emerald-700" : "text-slate-400"}>
                              {ev.active ? "Active" : "Paused"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Optional partial sub-report warnings (transparent GA4 API feedback) */}
          {isConnected && dashboard.reportWarnings.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-[11px] text-slate-600 space-y-1">
              <p className="font-semibold text-slate-700">GA4 Sub-Report Notes</p>
              {dashboard.reportWarnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
