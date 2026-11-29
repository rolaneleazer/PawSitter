import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileJson,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Tablet,
  Tag,
  TrendingUp,
  Unplug,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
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
  Ga4DateRangeKey,
  Ga4TagConfig,
  PureGa4DashboardResponse,
} from "../lib/googleAnalyticsTypes";

type DashboardTab =
  | "overview"
  | "demographics"
  | "acquisition"
  | "technology"
  | "pages-events"
  | "tags-setup";

const DATE_RANGES: Array<{ key: Ga4DateRangeKey; label: string }> = [
  { key: "7d", label: "Last 7 Days" },
  { key: "14d", label: "Last 14 Days" },
  { key: "28d", label: "Last 28 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "90d", label: "Last 90 Days" },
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

  const [range, setRange] = useState<Ga4DateRangeKey>("30d");
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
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
    async (targetRange: Ga4DateRangeKey = range, silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/v1/admin/google-analytics?range=${encodeURIComponent(targetRange)}`,
          { headers }
        );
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
    [getAuthHeaders, markTokenExpired, range, syncFormFromDashboard, toast]
  );

  useEffect(() => {
    fetchDashboard(range, Boolean(dashboard));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, user, googleSignedIn, selectionVersion]);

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
          range,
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
        body: JSON.stringify({ ...tagForm, range }),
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

  const tabs: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "Overview & Trends", icon: Activity },
    { id: "demographics", label: "Demographics & Interests", icon: Globe },
    { id: "acquisition", label: "Traffic Sources", icon: TrendingUp },
    { id: "technology", label: "Platform & Tech", icon: Monitor },
    { id: "pages-events", label: "Pages, Clicks & Events", icon: MousePointerClick },
    { id: "tags-setup", label: "Google Tags & Setup", icon: Tag },
  ];

  return (
    <div className="space-y-5">
      {/* Top Control Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Google Analytics 4 &amp; Tags
            </h1>
            {conn && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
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
                    ? `Connected · Property #${conn.propertyId} (${
                        conn.credentialSource === "GOOGLE_OAUTH"
                          ? "Google Sign-In"
                          : conn.credentialSource === "VAULT"
                          ? "Encrypted Vault"
                          : "Server Env"
                      })`
                    : conn.configured
                    ? "GA4 Connection Issue"
                    : "Not Connected to GA4"}
                </span>
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>100% pure live data from the official Google Analytics 4 Data API</span>
            {(conn?.googleAccountEmail || conn?.serviceAccountEmail) && (
              <>
                <span className="text-slate-300">·</span>
                <span className="font-mono text-slate-700">
                  {conn.googleAccountEmail || conn.serviceAccountEmail}
                </span>
              </>
            )}
            {conn?.fetchedAt && isConnected && (
              <>
                <span className="text-slate-300">·</span>
                <span>
                  Fetched {formatTimestamp(conn.fetchedAt)} ({conn.latencyMs}ms)
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="GA4 date range"
            value={range}
            onChange={(e) => setRange(e.target.value as Ga4DateRangeKey)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
          >
            {DATE_RANGES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>

          <Link
            to="/admin/environment?service=google-analytics"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Vault Credentials</span>
          </Link>

          <button
            type="button"
            onClick={() => fetchDashboard(range, true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? "animate-spin" : ""}`} />
            <span>Refresh Live GA4</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Google Sign-In Session Bar when connected or on Tags & Setup tab */}
      {(googleSignedIn || activeTab === "tags-setup") && (
        <GoogleSignInConnectPanel
          mode="compact"
          focusService="ga4"
          onSelectionsSaved={() => fetchDashboard(range, true)}
        />
      )}

      {/* Loading Skeleton */}
      {loading && !dashboard ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-500">
          Querying official Google Analytics 4 Data API...
        </div>
      ) : !dashboard ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-rose-600">
          Unable to load Google Analytics 4 status. Click Refresh Live GA4 to retry.
        </div>
      ) : !isConnected && activeTab !== "tags-setup" ? (
        /* =====================================================================
           STRICT GA-ONLY DISCONNECTED STATE: MANUAL SETUP (DEFAULT) + GOOGLE SIGN-IN
           ===================================================================== */
        <div className="space-y-5">
          {/* Mode Switcher: Manual Google Details vs One-Click Google Sign-In */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Choose How to Connect Google Analytics 4
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your GA4 Property ID, Measurement ID, GTM Container ID, and Service Account
                JSON manually (works 24/7 on any domain without OAuth verification), or sign in with
                Google.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setConnectMode("manual")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  connectMode === "manual"
                    ? "bg-slate-900 text-white"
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
                    ? "bg-slate-900 text-white"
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Setup Guide & Live Error Details */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-teal-700" />
                    <h2 className="text-base font-bold">Manual Google Analytics 4 Setup</h2>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    This dashboard displays <strong>100% pure live data from Google Analytics 4</strong>{" "}
                    only—zero mock estimates or blended local database counters. Enter your GA4
                    Property ID, Measurement Tag, GTM ID, and Google Cloud Service Account JSON on
                    the right to connect permanently without OAuth popups.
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
                    In Google Analytics Admin → Property Access Management, add the Service Account{" "}
                    <code className="font-mono text-slate-800">client_email</code> with{" "}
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
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <span>Enable GA4 Data API</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="text-slate-300">·</span>
              <a
                href="https://analytics.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <span>Open Google Analytics</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Right: Inline Encrypted Vault Connection Form */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <form onSubmit={handleConnectVault} className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Connect &amp; Verify Google Analytics 4 (Encrypted Vault)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Service Account JSON is encrypted server-side (AES-256-GCM) and never returned
                    to the browser.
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
                    onChange={(e) => setConnectPropertyId(e.target.value.replace(/[^\d]/g, ""))}
                    placeholder="412345678"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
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
                  Saves encrypted in PostgreSQL Vault and immediately verifies live GA4 API access.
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
           CONNECTED PURE GA4 REPORTS + GOOGLE TAGS & SETUP TAB
           ===================================================================== */
        <div className="space-y-5">
          {/* Live Realtime Strip (Shown across all analytics tabs when connected) */}
          {isConnected && dashboard.realtime && activeTab !== "tags-setup" && (
            <div className="bg-slate-900 text-white rounded-xl px-5 py-4 grid grid-cols-2 md:grid-cols-5 gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Realtime Active (30m)
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-white mt-0.5">
                  {formatNumber(dashboard.realtime.activeUsers)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Realtime Pageviews
                </p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                  {formatNumber(dashboard.realtime.screenPageViews)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Realtime Events
                </p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                  {formatNumber(dashboard.realtime.eventCount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Top Live Country
                </p>
                <p className="text-sm font-semibold text-teal-300 mt-1.5 truncate">
                  {dashboard.realtime.byCountry[0]
                    ? `${dashboard.realtime.byCountry[0].country} (${dashboard.realtime.byCountry[0].activeUsers})`
                    : "No active visitors"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Top Live Page
                </p>
                <p className="text-sm font-mono text-slate-200 mt-1.5 truncate">
                  {dashboard.realtime.byPage[0]?.page || "—"}
                </p>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW & TRENDS */}
          {activeTab === "overview" && dashboard.overview && (
            <div className="space-y-5">
              {/* 8 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Active Visitors
                    </span>
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.activeUsers)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatNumber(dashboard.overview.metrics.totalUsers)} total users
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      New vs Returning
                    </span>
                    <Users className="w-3.5 h-3.5 text-teal-600" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.newUsers)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatNumber(dashboard.overview.metrics.returningUsers)} returning visitors
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Sessions
                    </span>
                    <Activity className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.sessions)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatNumber(dashboard.overview.metrics.engagedSessions)} engaged sessions
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Page Views
                    </span>
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.screenPageViews)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatNumber(dashboard.overview.metrics.eventCount)} total GA4 events
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Engagement Rate
                    </span>
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                    {dashboard.overview.metrics.engagementRatePct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">GA4 engaged session ratio</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Bounce Rate
                    </span>
                    <Activity className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {dashboard.overview.metrics.bounceRatePct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Non-engaged sessions</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Avg Engagement Time
                    </span>
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatDuration(dashboard.overview.metrics.avgEngagementTimePerUserSec)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    Avg session:{" "}
                    {formatDuration(dashboard.overview.metrics.avgSessionDurationSec)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[11px]">
                      Key Events
                    </span>
                    <MousePointerClick className="w-3.5 h-3.5 text-teal-600" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatNumber(dashboard.overview.metrics.keyEvents)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">GA4 marked conversions</p>
                </div>
              </div>

              {/* Daily Traffic Area Chart */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Daily Visitors, Sessions &amp; Page Views ({conn?.rangeLabel})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Direct time-series returned by GA4 Property #{conn?.propertyId}.
                    </p>
                  </div>
                </div>
                {dashboard.overview.dailyTrend.length === 0 ? (
                  <div className="h-64 flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500 px-6 text-center">
                    Google Analytics 4 returned 0 daily traffic rows for {conn?.rangeLabel}. Ensure
                    your GA4 Measurement ID ({dashboard.tagConfig.measurementId || "not set"}) is
                    active on public pages and allow up to 24 hours for standard reports to
                    populate.
                  </div>
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dashboard.overview.dailyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748b" }} allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Area
                          type="monotone"
                          dataKey="screenPageViews"
                          name="Page Views"
                          stroke="#0f766e"
                          fill="#ccfbf1"
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="sessions"
                          name="Sessions"
                          stroke="#2563eb"
                          fill="#dbeafe"
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="activeUsers"
                          name="Active Users"
                          stroke="#0f172a"
                          fill="#e2e8f0"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Realtime Active Events & Devices Quick Row */}
              {dashboard.realtime && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      Realtime Active Pages (Last 30 Mins)
                    </h3>
                    {dashboard.realtime.byPage.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">
                        No visitors currently active in the last 30 minutes.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {dashboard.realtime.byPage.map((row) => (
                          <div
                            key={row.page}
                            className="py-2 flex items-center justify-between gap-3"
                          >
                            <span className="font-mono text-slate-800 truncate">{row.page}</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                              {formatNumber(row.activeUsers)} active · {formatNumber(row.views)}{" "}
                              views
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      Realtime Events Stream (Last 30 Mins)
                    </h3>
                    {dashboard.realtime.byEvent.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">
                        No realtime events recorded by GA4 in the last 30 minutes.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {dashboard.realtime.byEvent.map((row) => (
                          <div
                            key={row.eventName}
                            className="py-2 flex items-center justify-between gap-3"
                          >
                            <span className="font-mono font-semibold text-slate-800">
                              {row.eventName}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-teal-700">
                              {formatNumber(row.eventCount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DEMOGRAPHICS & INTERESTS */}
          {activeTab === "demographics" && dashboard.demographics && (
            <div className="space-y-5">
              {/* Countries & Cities */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-bold text-slate-900">Visitors by Country</h2>
                    <span className="text-[11px] text-slate-500 font-mono">GA4: country</span>
                  </div>
                  {dashboard.demographics.countries.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No country data returned by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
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
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-teal-700 font-semibold">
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
                    <span className="text-[11px] text-slate-500 font-mono">GA4: city</span>
                  </div>
                  {dashboard.demographics.cities.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">
                      No city data returned by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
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
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-teal-700 font-semibold">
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

              {/* Google Signals Thresholding Notice (Honest GA4 disclosure) */}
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

              {/* Gender, Age Brackets, Interests */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Gender */}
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
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-600 rounded-full"
                              style={{ width: `${Math.min(100, g.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Age Brackets */}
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
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-slate-900 rounded-full"
                              style={{ width: `${Math.min(100, a.sharePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Interests */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-slate-900">Visitor Interests</h3>
                    <span className="text-[11px] font-mono text-slate-400">brandingInterest</span>
                  </div>
                  {dashboard.demographics.interests.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      0 rows returned by GA4 (requires Google Signals enabled).
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dashboard.demographics.interests.map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-800 truncate">{item.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                              {formatNumber(item.activeUsers)} ({item.sharePct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full"
                              style={{ width: `${Math.min(100, item.sharePct)}%` }}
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

          {/* TAB 3: TRAFFIC SOURCES & ACQUISITION */}
          {activeTab === "acquisition" && dashboard.acquisition && (
            <div className="space-y-5">
              {/* Channels Chart + Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-bold text-slate-900 mb-3">
                    Sessions by Default Channel Group
                  </h2>
                  {dashboard.acquisition.channels.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8">
                      No acquisition channels recorded by GA4 for {conn?.rangeLabel}.
                    </p>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dashboard.acquisition.channels} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis
                            type="category"
                            dataKey="channel"
                            width={120}
                            tick={{ fontSize: 11, fill: "#334155" }}
                          />
                          <Tooltip />
                          <Bar dataKey="sessions" name="Sessions" fill="#0f766e" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-bold text-slate-900 mb-3">
                    Channel Performance Breakdown
                  </h2>
                  {dashboard.acquisition.channels.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8">No channel rows returned.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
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
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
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

              {/* Source / Medium + Referrers + Campaigns */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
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
                    <h3 className="text-sm font-bold text-slate-900">Referring URLs &amp; Domains</h3>
                    <span className="text-[11px] font-mono text-slate-400">pageReferrer</span>
                  </div>
                  {dashboard.acquisition.referrers.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6">No referrer rows returned.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            <th className="py-2 pr-3">Referrer</th>
                            <th className="py-2 px-2 text-right">Sessions</th>
                            <th className="py-2 pl-2 text-right">Views</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.acquisition.referrers.map((ref) => (
                            <tr key={ref.referrer} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-mono text-slate-700 max-w-xs truncate">
                                {ref.referrer}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNumber(ref.sessions)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-600">
                                {formatNumber(ref.screenPageViews)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* UTM Campaigns */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900">UTM Campaigns</h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    sessionCampaignName
                  </span>
                </div>
                {dashboard.acquisition.campaigns.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    No UTM campaign rows recorded by GA4 in {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-2 pr-3">Campaign</th>
                          <th className="py-2 px-2">Source / Medium</th>
                          <th className="py-2 px-2 text-right">Sessions</th>
                          <th className="py-2 px-2 text-right">Users</th>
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
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(camp.activeUsers)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-teal-700 font-semibold">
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
          )}

          {/* TAB 4: PLATFORM & TECHNOLOGY */}
          {activeTab === "technology" && dashboard.technology && (
            <div className="space-y-5">
              {/* Mobile vs Desktop vs Tablet */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {dashboard.technology.devices.length === 0 ? (
                  <div className="md:col-span-3 bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                    No device category rows returned by GA4 for {conn?.rangeLabel}.
                  </div>
                ) : (
                  dashboard.technology.devices.map((dev) => {
                    const lower = dev.label.toLowerCase();
                    const DeviceIcon =
                      lower === "mobile"
                        ? Smartphone
                        : lower === "tablet"
                        ? Tablet
                        : Monitor;
                    return (
                      <div
                        key={dev.label}
                        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-slate-900">
                            <DeviceIcon className="w-4 h-4 text-teal-700" />
                            <span className="text-sm font-bold capitalize">{dev.label}</span>
                          </div>
                          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {dev.sharePct}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-700 rounded-full"
                            style={{ width: `${Math.min(100, dev.sharePct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                          <span>{formatNumber(dev.activeUsers)} users</span>
                          <span>{formatNumber(dev.sessions)} sessions</span>
                          <span>{dev.engagementRatePct}% eng.</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Platform + OS + Browser + Screen Resolution */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {[
                  {
                    title: "Platform (Web vs App)",
                    dim: "platform",
                    rows: dashboard.technology.platforms,
                  },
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
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              <th className="py-2 pr-3">{section.title}</th>
                              <th className="py-2 px-2 text-right">Users</th>
                              <th className="py-2 px-2 text-right">Sessions</th>
                              <th className="py-2 pl-2 text-right">Share</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {section.rows.map((row) => (
                              <tr key={row.label} className="hover:bg-slate-50">
                                <td className="py-2 pr-3 font-medium text-slate-900 capitalize">
                                  {row.label}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {formatNumber(row.activeUsers)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                                  {formatNumber(row.sessions)}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums text-teal-700 font-semibold">
                                  {row.sharePct}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: PAGES, TIME ON PAGE, CLICKS & KEY EVENTS */}
          {activeTab === "pages-events" && dashboard.contentAndEvents && (
            <div className="space-y-5">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Tracked Pages
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatNumber(dashboard.contentAndEvents.pages.length)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Page Views
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatNumber(dashboard.overview?.metrics.screenPageViews)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Clicks &amp; Interactions
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                    {formatNumber(dashboard.contentAndEvents.totalClicksAndInteractions)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Key Events (Conversions)
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatNumber(dashboard.contentAndEvents.totalKeyEvents)}
                  </p>
                </div>
              </div>

              {/* Top Visited Pages with Engagement Time */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Most Visited Pages &amp; Average Engagement Time
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      GA4 dimensions: pagePath + pageTitle with views, active users, time on page,
                      bounce rate, and event count.
                    </p>
                  </div>
                </div>
                {dashboard.contentAndEvents.pages.length === 0 ? (
                  <p className="text-xs text-slate-500 p-6">
                    No page view rows returned by GA4 for {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-3 px-4">Page Path &amp; Title</th>
                          <th className="py-3 px-3 text-right">Views</th>
                          <th className="py-3 px-3 text-right">Users</th>
                          <th className="py-3 px-3 text-right">Avg Time</th>
                          <th className="py-3 px-3 text-right">Bounce</th>
                          <th className="py-3 px-3 text-right">Events</th>
                          <th className="py-3 px-4 text-right">Share</th>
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
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700 font-semibold">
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

              {/* Clicks, Scrolls & Key Events Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="text-sm font-bold text-slate-900">
                    All GA4 Events, Clicks &amp; Key Events
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Every recorded GA4 event including click, outbound_click, scroll, page_view,
                    and custom conversion events.
                  </p>
                </div>
                {dashboard.contentAndEvents.events.length === 0 ? (
                  <p className="text-xs text-slate-500 p-6">
                    No event rows returned by GA4 for {conn?.rangeLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-3 px-4">Event Name</th>
                          <th className="py-3 px-3">Type</th>
                          <th className="py-3 px-3 text-right">Event Count</th>
                          <th className="py-3 px-3 text-right">Total Users</th>
                          <th className="py-3 px-3 text-right">Events / User</th>
                          <th className="py-3 px-4 text-right">Key Events</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dashboard.contentAndEvents.events.map((ev) => (
                          <tr key={ev.eventName} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                              {ev.eventName}
                            </td>
                            <td className="py-2.5 px-3 text-[11px]">
                              {ev.keyEvents > 0 ? (
                                <span className="font-semibold text-emerald-700">Key Event</span>
                              ) : ev.isClickOrInteraction ? (
                                <span className="font-semibold text-teal-700">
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

          {/* TAB 6: GOOGLE TAGS, GTM DIAGNOSTICS & SERVICE ACCOUNT VAULT */}
          {activeTab === "tags-setup" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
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
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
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
                        className="w-4 h-4 accent-teal-700"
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
                        className="w-4 h-4 accent-teal-700"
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
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={connecting || !serviceAccountJsonDraft.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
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
