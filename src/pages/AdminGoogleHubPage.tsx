import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  Search,
  TrendingUp,
  RefreshCw,
  Settings,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Globe,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import { useGoogleConnect } from "../lib/GoogleConnectContext";
import { GoogleSignInConnectPanel } from "../components/GoogleSignInConnectPanel";
import type {
  CentralizedIntegrationSettings,
  GoogleTrendsSnapshot,
} from "../lib/liveCrmIntegrationsTypes";

import type { PureGa4HubSummary } from "../lib/googleAnalyticsTypes";
import type { PureSearchConsoleResponse } from "../lib/googleConnectTypes";

interface GoogleHubOverview {
  days: number;
  geo: string;
  brandName: string;
  settings: CentralizedIntegrationSettings;
  pureGa4?: PureGa4HubSummary;
  liveSearchConsole?: PureSearchConsoleResponse;
  analytics: {
    pageViews: number;
    uniqueSessions: number;
    crmLeadsCount: number;
    liveChatsCount: number;
    socialLinkClicks: number;
    ga4Connected: boolean;
    dailyTraffic: Array<{ date: string; pageViews: number; sessions: number }>;
    topPages: Array<{ path: string; views: number }>;
    channelBreakdown: Array<{ channel: string; visits: number }>;
    deviceBreakdown: Array<{ device: string; visits: number }>;
  };
  searchConsole: {
    propertyUrl: string;
    verificationConfigured: boolean;
    sitemapUrl: string;
    targetCountry: string;
    indexableCorePagesCount: number;
    publishedGuidesCount: number;
    indexedPagesInventory: Array<{
      route: string;
      label: string;
      seoTitle: string;
      titleLen: number;
      descLen: number;
      schemaType: string;
    }>;
  };
  trends: GoogleTrendsSnapshot;
}

const GEO_OPTIONS = [
  { code: "PH", label: "Philippines (PH)" },
  { code: "US", label: "United States (US)" },
  { code: "SG", label: "Singapore (SG)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "CA", label: "Canada (CA)" },
];

export function AdminGoogleHubPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const {
    isConnected: googleSignedIn,
    selectionVersion,
    getGoogleHeaders,
    markTokenExpired,
  } = useGoogleConnect();

  const [activeTab, setActiveTab] = useState<"analytics" | "search-console" | "trends">("analytics");
  const [days, setDays] = useState<number>(30);
  const [geo, setGeo] = useState<string>("PH");
  const [overview, setOverview] = useState<GoogleHubOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshingTrends, setRefreshingTrends] = useState(false);

  const getToken = useCallback(async () => {
    return (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const loadOverview = useCallback(
    async (targetDays = days, targetGeo = geo) => {
      setLoading(true);
      setLoadError(null);
      try {
        const token = await getToken();
        const qs = new URLSearchParams({ days: String(targetDays), geo: targetGeo });
        const res = await fetch(`/api/v1/admin/google-hub/overview?${qs.toString()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            ...getGoogleHeaders(),
          },
        });
        if (!res.ok) {
          const errMsg =
            res.status === 401
              ? "Your admin session expired. Please sign in again."
              : "Failed to load Google Analytics, Search Console & Trends data";
          setLoadError(errMsg);
          addToast(errMsg, "error");
          return;
        }
        const data = (await res.json()) as GoogleHubOverview;
        if (data.pureGa4?.tokenExpired || data.liveSearchConsole?.tokenExpired) {
          markTokenExpired();
        }
        setOverview(data);
        if (data.geo && data.geo !== targetGeo) {
          setGeo(data.geo);
        }
      } catch {
        const errMsg = "Network error loading unified Google hub";
        setLoadError(errMsg);
        addToast(errMsg, "error");
      } finally {
        setLoading(false);
      }
    },
    [getToken, getGoogleHeaders, markTokenExpired, days, geo, addToast]
  );

  useEffect(() => {
    loadOverview(days, geo);
  }, [days, geo, googleSignedIn, selectionVersion, loadOverview]);

  const handleRefreshLiveTrends = async () => {
    setRefreshingTrends(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/google-hub/trends/refresh", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ geo }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to refresh live Google Trends", "error");
        return;
      }
      setOverview((prev) => (prev ? { ...prev, trends: data.snapshot } : prev));
      addToast(`Refreshed live Google Trends for ${geo}`, "success");
    } catch {
      addToast("Could not refresh Google Trends right now", "error");
    } finally {
      setRefreshingTrends(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Google Analytics, Search Console &amp; Trends Hub
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Unified traffic telemetry, Search Console index readiness, and live regional pet-care
            search demand.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Date range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>

          <select
            aria-label="Trends region"
            value={geo}
            onChange={(e) => setGeo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            {GEO_OPTIONS.map((g) => (
              <option key={g.code} value={g.code}>
                {g.label}
              </option>
            ))}
          </select>

          <Link
            to="/admin/integrations-setup"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Centralized Setup</span>
          </Link>

          <button
            type="button"
            onClick={() => loadOverview(days, geo)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Shared One-Click Google Sign-In Bar for GA4, Search Console & Tag Manager */}
      <GoogleSignInConnectPanel
        mode="compact"
        focusService="all"
        onSelectionsSaved={() => loadOverview(days, geo)}
      />

      {/* Unified Tab Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex items-center gap-1.5 overflow-x-auto">
        {[
          { id: "analytics", label: "Google Analytics & Traffic", icon: Activity },
          { id: "search-console", label: "Google Search Console", icon: Search },
          { id: "trends", label: "Google Trends", icon: TrendingUp },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-400">
          Loading unified analytics data...
        </div>
      ) : !overview ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-xs font-medium text-rose-600">
            {loadError || "Unable to load dashboard data. Please refresh."}
          </p>
          <button
            type="button"
            onClick={() => loadOverview(days, geo)}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : activeTab === "analytics" ? (
        /* ================= TAB 1: PURE GOOGLE ANALYTICS 4 (SYNCED) ================= */
        <div className="space-y-5">
          {/* Status Strip */}
          <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
              {overview.pureGa4?.connected ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Connected to Pure GA4 Property #{overview.pureGa4.propertyId} (
                  {overview.pureGa4.credentialSource === "GOOGLE_OAUTH"
                    ? "Google Sign-In"
                    : overview.pureGa4.credentialSource === "VAULT"
                    ? "Vault"
                    : "Server Env"}
                  )
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                  <AlertCircle className="w-4 h-4" />
                  Google Analytics 4 Data API not connected yet
                </span>
              )}
              {overview.pureGa4?.measurementId && (
                <>
                  <span className="text-slate-300">·</span>
                  <span>
                    Tag:{" "}
                    <strong className="font-mono text-slate-800">
                      {overview.pureGa4.measurementId}
                    </strong>
                  </span>
                </>
              )}
              {overview.pureGa4?.topCountry && (
                <>
                  <span className="text-slate-300">·</span>
                  <span>
                    Top Country:{" "}
                    <strong className="text-slate-800">{overview.pureGa4.topCountry}</strong>
                  </span>
                </>
              )}
            </div>
            <Link
              to="/admin/google-analytics"
              className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap inline-flex items-center gap-1"
            >
              <span>Open Full GA4, Demographics &amp; Tags Dashboard</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!overview.pureGa4?.connected ? (
            /* Strict GA-Only Disconnected State */
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-bold text-slate-900">
                Pure Google Analytics 4 Data API Not Connected
              </p>
              <p className="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
                {overview.pureGa4?.errorMessage ||
                  "To guarantee 100% pure Google Analytics numbers (visitors, demographics, country, gender, interests, traffic sources, mobile vs web, pages, clicks & tags), connect your GA4 Property ID and Service Account JSON inside the Encrypted Vault."}
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  to="/admin/google-analytics"
                  className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Connect GA4 Service Account
                </Link>
                <Link
                  to="/admin/environment?service=google-analytics"
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold whitespace-nowrap"
                >
                  Open Integrations Vault
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Pure GA4 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-slate-900 text-white rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Realtime (30m)
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                    {overview.pureGa4.realtimeActiveUsers.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Active right now</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Active Visitors ({overview.days}d)
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.pureGa4.activeUsers.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {overview.pureGa4.newUsers.toLocaleString()} new
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Sessions
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                    {overview.pureGa4.sessions.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {overview.pureGa4.engagementRatePct}% engagement
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    GA4 Page Views
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.pureGa4.screenPageViews.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {overview.pureGa4.keyEvents.toLocaleString()} key events
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Mobile Share
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.pureGa4.mobileSharePct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {overview.pureGa4.topCountry || "All regions"}
                  </p>
                </div>
              </div>

              {/* Pure GA4 Traffic Area Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      GA4 Daily Page Views, Sessions &amp; Visitors
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live series from Google Analytics 4 Property #{overview.pureGa4.propertyId}.
                    </p>
                  </div>
                </div>

                {overview.pureGa4.dailyTraffic.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Google Analytics 4 returned 0 daily traffic rows for this date window.
                  </div>
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={overview.pureGa4.dailyTraffic}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748b" }} allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Area
                          type="monotone"
                          dataKey="pageViews"
                          name="Page Views"
                          stroke="#0f766e"
                          fill="#ccfbf1"
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="sessions"
                          name="Sessions"
                          stroke="#0f172a"
                          fill="#e2e8f0"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Pure GA4 Top Pages + Acquisition Channels */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Top GA4 Pages</h3>
                  {overview.pureGa4.topPages.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6">
                      No GA4 page rows returned for this date range.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                          <th className="py-2 font-semibold">Route</th>
                          <th className="py-2 font-semibold text-right">Avg Time</th>
                          <th className="py-2 font-semibold text-right">Views</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.pureGa4.topPages.map((p) => (
                          <tr key={p.path}>
                            <td className="py-2.5 font-mono text-slate-800 truncate max-w-xs">
                              {p.path}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {p.avgTimeSec}s
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {p.views.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    GA4 Traffic Channels
                  </h3>
                  {overview.pureGa4.channelBreakdown.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6">
                      No GA4 acquisition channels returned yet.
                    </p>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.pureGa4.channelBreakdown} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis
                            type="category"
                            dataKey="channel"
                            width={120}
                            tick={{ fontSize: 11, fill: "#334155" }}
                          />
                          <Tooltip />
                          <Bar
                            dataKey="sessions"
                            name="Sessions"
                            fill="#0f766e"
                            radius={[0, 6, 6, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      ) : activeTab === "search-console" ? (
        /* ================= TAB 2: GOOGLE SEARCH CONSOLE ================= */
        <div className="space-y-5">
          {overview.liveSearchConsole?.connected && overview.liveSearchConsole.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 text-white rounded-2xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Live Clicks ({overview.liveSearchConsole.rangeLabel})
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                  {overview.liveSearchConsole.summary.totalClicks.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {overview.liveSearchConsole.siteUrl}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Live Impressions
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {overview.liveSearchConsole.summary.totalImpressions.toLocaleString()}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Avg CTR
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
                  {overview.liveSearchConsole.summary.averageCtr.toFixed(2)}%
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Avg Position
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                  {overview.liveSearchConsole.summary.averagePosition.toFixed(1)}
                </p>
                <Link
                  to="/admin/search-console"
                  className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 mt-0.5"
                >
                  <span>Full Search Console</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Verification Meta Tag
              </p>
              <p
                className={`text-base font-bold mt-1.5 ${
                  overview.searchConsole.verificationConfigured
                    ? "text-emerald-700"
                    : "text-amber-700"
                }`}
              >
                {overview.searchConsole.verificationConfigured ? "Injected Live" : "Not Set"}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Indexable Core Pages
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {overview.searchConsole.indexableCorePagesCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Published Guides
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                {overview.searchConsole.publishedGuidesCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Target Country
              </p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
                {overview.searchConsole.targetCountry}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900">
                Crawl Endpoints &amp; Search Console Links
              </h2>
              <p className="text-xs text-slate-500">
                Property:{" "}
                <span className="font-mono text-slate-800">
                  {overview.searchConsole.propertyUrl || window.location.origin}
                </span>{" "}
                · Sitemap:{" "}
                <span className="font-mono text-slate-800">
                  {overview.searchConsole.sitemapUrl}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>sitemap.xml</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>robots.txt</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="/llms.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>llms.txt</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Open Search Console</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Indexable Pages Metadata Audit</h3>
              <Link
                to="/admin/ai-visibility"
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                Run AI Search Visibility Probe
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Route</th>
                    <th className="py-3 px-3">SEO Title</th>
                    <th className="py-3 px-3">Title Chars</th>
                    <th className="py-3 px-3">Desc Chars</th>
                    <th className="py-3 px-4">Schema.org</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.searchConsole.indexedPagesInventory.map((pg) => (
                    <tr key={pg.route} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-slate-900">{pg.route}</td>
                      <td className="py-3 px-3 text-slate-700 max-w-md truncate">{pg.seoTitle}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                        {pg.titleLen}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                        {pg.descLen}
                      </td>
                      <td className="py-3 px-4 font-mono text-teal-700">{pg.schemaType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ================= TAB 3: GOOGLE TRENDS ================= */
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Regional Pet-Care Demand &amp; Google Trends ({overview.trends.geo})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {overview.trends.sourceLabel} · Updated{" "}
                {new Date(overview.trends.refreshedAt).toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefreshLiveTrends}
              disabled={refreshingTrends}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingTrends ? "animate-spin" : ""}`} />
              <span>{refreshingTrends ? "Refreshing Live Trends..." : "Refresh Live Trends"}</span>
            </button>
          </div>

          {/* Seasonal Demand Curves Chart */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-1">
              Pet-Care Category Search Demand Index (0–100)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Comparative seasonal demand across Pet Boarding, Dog Walking, Cat Care, and Verified
              Pet Sitters.
            </p>
            {overview.trends.series.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl px-6 text-center">
                Click &ldquo;Refresh Live Trends&rdquo; above to fetch real-time Google Search
                grounded demand curves for {overview.trends.geo}.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overview.trends.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#64748b" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748b" }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="petBoarding"
                      name="Pet Boarding"
                      stroke="#0f766e"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="dogWalking"
                      name="Dog Walking"
                      stroke="#2563eb"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="catCare"
                      name="Cat Care"
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="petSitter"
                      name="Pet Sitter"
                      stroke="#0f172a"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Tracked Keywords Table */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Tracked Pet-Care Keywords</h3>
              <div className="divide-y divide-slate-100">
                {overview.trends.keywords.map((kw) => (
                  <div key={kw.keyword} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{kw.keyword}</span>
                      <div className="flex items-center gap-2 shrink-0 text-xs">
                        <span
                          className={`font-semibold ${
                            kw.direction === "RISING"
                              ? "text-emerald-700"
                              : kw.direction === "SEASONAL"
                              ? "text-amber-700"
                              : "text-slate-500"
                          }`}
                        >
                          {kw.direction}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {kw.interestScore}/100
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{kw.summary}</p>
                  </div>
                ))}
              </div>

              {overview.trends.risingQueries.length > 0 && (
                <div className="pt-3 border-t border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Rising Related Queries
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {overview.trends.risingQueries.map((q) => (
                      <span
                        key={q}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                      >
                        {q}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Regional Daily Trends RSS */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-teal-700" />
                  <span>Google Trends Daily ({overview.trends.geo})</span>
                </h3>
                <a
                  href={`https://trends.google.com/trending?geo=${encodeURIComponent(
                    overview.trends.geo
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Explore</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {overview.trends.regionalDailyTrends.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  Regional Google Trends daily RSS feed is temporarily unavailable for this region.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview.trends.regionalDailyTrends.map((item, idx) => (
                    <div key={`${item.title}-${idx}`} className="py-2.5 flex items-center justify-between gap-2">
                      <a
                        href={item.link || "https://trends.google.com"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-slate-800 hover:text-teal-700 truncate"
                      >
                        {item.title}
                      </a>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {item.approxTraffic}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {overview.trends.aiInsightMarkdown && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">
                Live Search-Grounded Pet-Care Demand Brief
              </h3>
              <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                {overview.trends.aiInsightMarkdown}
              </div>
              {overview.trends.sources.length > 0 && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-3">
                  {overview.trends.sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-teal-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
