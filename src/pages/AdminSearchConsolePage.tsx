import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileJson,
  FileText,
  Globe,
  KeyRound,
  Monitor,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Smartphone,
  Tablet,
  TrendingUp,
  Unplug,
  Upload,
} from "lucide-react";
import {
  Area,
  AreaChart,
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
import type { PureSearchConsoleResponse } from "../lib/googleConnectTypes";

type SearchConsoleTab = "PERFORMANCE" | "SITEMAPS" | "SETTINGS";

const DATE_RANGES = [
  { value: "7d", label: "Last 7 Days" },
  { value: "28d", label: "Last 28 Days" },
  { value: "3m", label: "Last 3 Months" },
  { value: "12m", label: "Last 12 Months" },
];

const SEARCH_TYPES = [
  { value: "WEB", label: "Web Search" },
  { value: "DISCOVER", label: "Discover" },
  { value: "NEWS", label: "Google News" },
  { value: "IMAGE", label: "Image Search" },
];

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function AdminSearchConsolePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    isConnected: googleSignedIn,
    selectionVersion,
    getGoogleHeaders,
    markTokenExpired,
  } = useGoogleConnect();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateRange, setDateRange] = useState("28d");
  const [searchType, setSearchType] = useState("WEB");
  const [activeTab, setActiveTab] = useState<SearchConsoleTab>("PERFORMANCE");
  const [connectMode, setConnectMode] = useState<"manual" | "google-signin">("manual");

  const [data, setData] = useState<PureSearchConsoleResponse | null>(null);

  // Manual setup & settings form state
  const [siteUrl, setSiteUrl] = useState("");
  const [verificationTag, setVerificationTag] = useState("");
  const [sitemapUrl, setSitemapUrl] = useState("/sitemap.xml");
  const [targetCountry, setTargetCountry] = useState("PH");
  const [serviceAccountJsonDraft, setServiceAccountJsonDraft] = useState("");
  const [connectingManual, setConnectingManual] = useState(false);
  const [disconnectingVault, setDisconnectingVault] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...getGoogleHeaders(),
    };
  }, [user, getGoogleHeaders]);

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

  const syncFromResponse = useCallback((typed: PureSearchConsoleResponse) => {
    if (typed.config) {
      setSiteUrl(typed.config.site_url || "");
      setVerificationTag(typed.config.verification_tag || "");
      setSitemapUrl(typed.config.sitemap_url || "/sitemap.xml");
      setTargetCountry(typed.config.target_country || "PH");
    }
  }, []);

  const fetchData = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const headers = await getAuthHeaders();
        const qs = new URLSearchParams({ range: dateRange, type: searchType });
        const res = await fetch(`/api/v1/admin/search-console?${qs.toString()}`, { headers });
        const json = await res.json();
        if (!res.ok) {
          toast({
            title: "Search Console Fetch Failed",
            description: json?.error || "Could not load live Google Search Console data.",
            type: "error",
          });
          return;
        }
        const typed = json as PureSearchConsoleResponse;
        if (typed.tokenExpired || typed.errorCode === "TOKEN_EXPIRED") {
          markTokenExpired(typed.errorMessage || undefined);
        }
        setData(typed);
        syncFromResponse(typed);
      } catch (err: any) {
        toast({
          title: "Network Error",
          description: err?.message || "Unable to reach Search Console backend.",
          type: "error",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dateRange, getAuthHeaders, markTokenExpired, searchType, syncFromResponse, toast]
  );

  useEffect(() => {
    fetchData(Boolean(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange, searchType, user, googleSignedIn, selectionVersion]);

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
      setServiceAccountJsonDraft(typeof reader.result === "string" ? reader.result : "");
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

  const handleManualConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connectingManual) return;
    setConnectingManual(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/search-console/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          siteUrl: siteUrl.trim(),
          verificationTag: verificationTag.trim(),
          sitemapUrl: sitemapUrl.trim(),
          targetCountry: targetCountry.trim(),
          serviceAccountJson: serviceAccountJsonDraft.trim() || undefined,
          range: dateRange,
          searchType,
        }),
      });
      const json = await res.json();
      if (json.data) {
        setData(json.data as PureSearchConsoleResponse);
        syncFromResponse(json.data as PureSearchConsoleResponse);
      }
      if (!res.ok || !json.success) {
        toast({
          title: "Search Console Verification Failed",
          description:
            json.error ||
            "Verify your Property URL and ensure the Service Account email is added in Search Console → Users and permissions.",
          type: "error",
        });
        return;
      }
      setServiceAccountJsonDraft("");
      setActiveTab("PERFORMANCE");
      toast({
        title: "Connected to Google Search Console",
        description: `Live Search Console data verified for ${siteUrl.trim()}.`,
        type: "success",
      });
    } catch (err: any) {
      toast({
        title: "Connection Error",
        description: err?.message || "Failed to connect Google Search Console.",
        type: "error",
      });
    } finally {
      setConnectingManual(false);
    }
  };

  const handleDisconnectVault = async () => {
    if (disconnectingVault) return;
    setDisconnectingVault(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/search-console/disconnect", {
        method: "POST",
        headers,
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Disconnect Failed",
          description: json.error || "Could not remove stored Search Console key.",
          type: "error",
        });
        return;
      }
      setConfirmDisconnect(false);
      setServiceAccountJsonDraft("");
      if (json.data) {
        setData(json.data as PureSearchConsoleResponse);
        syncFromResponse(json.data as PureSearchConsoleResponse);
      }
      toast({
        title: "Search Console Key Removed",
        description: "Dedicated Search Console Service Account JSON erased from Vault.",
        type: "info",
      });
    } catch (err: any) {
      toast({ title: "Network Error", description: err?.message || "Disconnect failed.", type: "error" });
    } finally {
      setDisconnectingVault(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/search-console/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          site_url: siteUrl.trim(),
          verification_tag: verificationTag.trim(),
          sitemap_url: sitemapUrl.trim(),
          target_country: targetCountry.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Save Failed",
          description: json.error || "Could not save Search Console configuration.",
          type: "error",
        });
        return;
      }
      toast({
        title: "Search Console Settings Saved",
        description: "Site URL, verification meta tag, and sitemap settings updated.",
        type: "success",
      });
      await fetchData(true);
    } catch (err: any) {
      toast({ title: "Network Error", description: err?.message || "Save failed.", type: "error" });
    } finally {
      setSavingConfig(false);
    }
  };

  const isLiveConnected = Boolean(data?.connected && data.summary);
  const credentialSourceLabel =
    data?.credentialSource === "GOOGLE_OAUTH"
      ? "Google Sign-In"
      : data?.credentialSource === "VAULT"
      ? data.reusedGa4ServiceAccount
        ? "Encrypted Vault (Shared GA4 Key)"
        : "Encrypted Vault"
      : data?.credentialSource === "ENV"
      ? "Server Env"
      : "";

  const renderManualSetupGrid = () => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Step-by-step Manual Setup Guide */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-bold">Manual Google Search Console Setup</h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Connect directly using your Search Console Property URL and a Google Cloud Service
            Account JSON key stored in the AES-256-GCM Encrypted Vault. Works permanently in
            production with zero OAuth verification popups.
          </p>
        </div>

        {data?.errorMessage && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Google Search Console API Returned an Error</span>
            </div>
            <p className="leading-relaxed">{data.errorMessage}</p>
            {data.serviceAccountEmail && (
              <div className="pt-1.5 flex items-center justify-between gap-2 border-t border-rose-200">
                <span className="font-mono text-[11px] truncate">{data.serviceAccountEmail}</span>
                <button
                  type="button"
                  onClick={() => handleCopyText(data.serviceAccountEmail!, "Service Account Email")}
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
              <p className="font-semibold text-slate-900">Enable Google Search Console API</p>
              <p className="text-slate-500 mt-0.5">
                In Google Cloud Console → APIs &amp; Services, enable{" "}
                <strong>Google Search Console API</strong>.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <div>
              <p className="font-semibold text-slate-900">
                Add Service Account Email to Search Console
              </p>
              <p className="text-slate-500 mt-0.5">
                In Google Search Console → Settings → <strong>Users and permissions</strong>, add
                your Service Account <code className="font-mono text-slate-800">client_email</code>{" "}
                with <strong>Restricted</strong> or <strong>Full</strong> permission.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="w-5 h-5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <div>
              <p className="font-semibold text-slate-900">Enter Your Exact Property URL</p>
              <p className="text-slate-500 mt-0.5">
                Use <code className="font-mono text-slate-800">sc-domain:thepetssitters.com</code>{" "}
                for a Domain property, or{" "}
                <code className="font-mono text-slate-800">https://www.thepetssitters.com/</code>{" "}
                for a URL-prefix property.
              </p>
            </div>
          </li>
        </ol>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs">
          <a
            href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
          >
            <span>Enable Search Console API</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <span className="text-slate-300">·</span>
          <a
            href="https://search.google.com/search-console"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
          >
            <span>Open Search Console</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Right: Manual Property + Encrypted Vault Service Account Form */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
        <form onSubmit={handleManualConnect} className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Connect &amp; Verify Search Console (Manual Vault Setup)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                You can paste a Service Account JSON here or leave it blank to reuse your saved GA4
                Service Account JSON automatically.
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-800">
                Search Console Property URL <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="sc-domain:thepetssitters.com or https://www.thepetssitters.com/"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                HTML Verification Meta Tag (Optional)
              </label>
              <input
                type="text"
                value={verificationTag}
                onChange={(e) => setVerificationTag(e.target.value)}
                placeholder="google-site-verification=..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">Sitemap URL</label>
                <input
                  type="text"
                  value={sitemapUrl}
                  onChange={(e) => setSitemapUrl(e.target.value)}
                  placeholder="/sitemap.xml"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">Country</label>
                <input
                  type="text"
                  value={targetCountry}
                  onChange={(e) => setTargetCountry(e.target.value)}
                  placeholder="PH"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <label className="font-semibold text-slate-800">
                Google Cloud Service Account JSON{" "}
                {!data?.serviceAccountEmail && <span className="text-rose-600">*</span>}
              </label>
              {data?.serviceAccountEmail && (
                <span className="font-mono text-[11px] text-emerald-700 truncate">
                  {data.reusedGa4ServiceAccount ? "Reusing GA4 Key: " : "Saved in Vault: "}
                  {data.serviceAccountEmail}
                </span>
              )}
            </div>
            <textarea
              rows={6}
              spellCheck={false}
              autoComplete="off"
              value={serviceAccountJsonDraft}
              onChange={(e) => setServiceAccountJsonDraft(e.target.value)}
              placeholder={
                data?.serviceAccountEmail
                  ? `Leave blank to use ${data.serviceAccountEmail}, or paste a new Service Account JSON key to override...`
                  : '{\n  "type": "service_account",\n  "project_id": "your-gcp-project",\n  "private_key_id": "...",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n",\n  "client_email": "search-reader@your-gcp-project.iam.gserviceaccount.com",\n  "token_uri": "https://oauth2.googleapis.com/token"\n}'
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
                      {parsedDraftPreview.projectId ? ` (${parsedDraftPreview.projectId})` : ""}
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
              Encrypted with AES-256-GCM server-side and verified live against Search Console API.
            </span>
            <div className="flex items-center gap-2">
              {data?.credentialSource === "VAULT" &&
                !data.reusedGa4ServiceAccount &&
                (confirmDisconnect ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDisconnectVault}
                      disabled={disconnectingVault}
                      className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {disconnectingVault ? "Removing..." : "Confirm Disconnect"}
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
                disabled={connectingManual || !siteUrl.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {connectingManual ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>
                  {connectingManual ? "Verifying Live GSC..." : "Connect & Verify Search Console"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Google Search Console
            </h1>
            {data && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isLiveConnected ? "text-emerald-700" : "text-amber-700"
                }`}
              >
                {isLiveConnected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isLiveConnected
                    ? `Live · ${data.siteUrl}${credentialSourceLabel ? ` (${credentialSourceLabel})` : ""}`
                    : "Not Connected"}
                </span>
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              100% pure live search performance, organic queries, top pages, and sitemaps from
              Google Search Console API
            </span>
            {(data?.googleAccountEmail || data?.serviceAccountEmail) && (
              <>
                <span className="text-slate-300">·</span>
                <span className="font-mono text-slate-700">
                  {data.googleAccountEmail || data.serviceAccountEmail}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Search Console date range"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
          >
            {DATE_RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Search type"
            value={searchType}
            onChange={(e) => setSearchType(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
          >
            {SEARCH_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? "animate-spin" : ""}`} />
            <span>Refresh Live GSC</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: "PERFORMANCE", label: "Search Performance", icon: TrendingUp },
            { id: "SITEMAPS", label: "Submitted Sitemaps", icon: FileText },
            { id: "SETTINGS", label: "Manual Setup & Settings", icon: Sliders },
          ] as const
        ).map((tab) => {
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

      {/* Compact Google Sign-In bar when signed in via OAuth */}
      {googleSignedIn && (
        <GoogleSignInConnectPanel
          mode="compact"
          focusService="search-console"
          onSelectionsSaved={() => fetchData(true)}
        />
      )}

      {/* SETTINGS & MANUAL SETUP TAB */}
      {activeTab === "SETTINGS" ? (
        <div className="space-y-5">
          {renderManualSetupGrid()}

          {/* Quick Config-Only Save (Meta Verification Tag & Sitemap without changing key) */}
          <form
            onSubmit={handleSaveConfig}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 text-xs">
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <span>Open /sitemap.xml</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="text-slate-300">·</span>
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <span>Open /robots.txt</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingConfig ? "Saving..." : "Save Meta Tag & URL Only"}</span>
            </button>
          </form>
        </div>
      ) : loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-500">
          Querying official Google Search Console API...
        </div>
      ) : !isLiveConnected || !data?.summary ? (
        /* DISCONNECTED STATE: MANUAL SETUP (DEFAULT) + GOOGLE SIGN-IN SWITCHER */
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Choose How to Connect Google Search Console
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your Property URL and Service Account JSON manually (works 24/7 on production
                domains without OAuth verification), or sign in with Google.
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
            <GoogleSignInConnectPanel
              mode="full"
              focusService="search-console"
              title="Sign in with Google — Auto-Discover Verified Sites"
              subtitle="Sign in with your Google account to automatically list all your verified Search Console properties and pick your site from a dropdown."
              onSelectionsSaved={() => fetchData(true)}
            />
          ) : (
            renderManualSetupGrid()
          )}
        </div>
      ) : activeTab === "SITEMAPS" ? (
        /* SITEMAPS TAB */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Submitted Sitemaps ({data.sitemaps.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live sitemap feed directly from Google Search Console for{" "}
                <span className="font-mono text-slate-800">{data.siteUrl}</span>.
              </p>
            </div>
            <a
              href="https://search.google.com/search-console/sitemaps"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <span>Manage in Google</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          {data.sitemaps.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Google Search Console returned 0 submitted sitemaps for {data.siteUrl}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Sitemap Path</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Last Downloaded</th>
                    <th className="py-3 px-3 text-right">Submitted URLs</th>
                    <th className="py-3 px-3 text-right">Warnings / Errors</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.sitemaps.map((sm) => (
                    <tr key={sm.path} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-slate-900 break-all">{sm.path}</td>
                      <td className="py-3 px-3 text-slate-600">{sm.type}</td>
                      <td className="py-3 px-3 text-slate-600">{formatDate(sm.lastDownloaded)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                        {sm.submittedUrls.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {sm.warnings} / {sm.errors}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            sm.errors > 0
                              ? "text-rose-700"
                              : sm.isPending
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {sm.errors > 0 ? "Has Errors" : sm.isPending ? "Pending" : "Success"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* PERFORMANCE TAB (100% LIVE GOOGLE SEARCH CONSOLE DATA) */
        <div className="space-y-5">
          {/* 4 Live KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Clicks ({data.rangeLabel})
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {data.summary.totalClicks.toLocaleString()}
              </p>
              {data.summary.prevComparison.clicksGrowthPct !== null && (
                <p
                  className={`mt-1 text-xs font-semibold inline-flex items-center gap-1 ${
                    data.summary.prevComparison.clicksGrowthPct >= 0
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                >
                  {data.summary.prevComparison.clicksGrowthPct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {data.summary.prevComparison.clicksGrowthPct >= 0 ? "+" : ""}
                    {data.summary.prevComparison.clicksGrowthPct}% vs previous period
                  </span>
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Impressions
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {data.summary.totalImpressions.toLocaleString()}
              </p>
              {data.summary.prevComparison.impressionsGrowthPct !== null && (
                <p
                  className={`mt-1 text-xs font-semibold inline-flex items-center gap-1 ${
                    data.summary.prevComparison.impressionsGrowthPct >= 0
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                >
                  {data.summary.prevComparison.impressionsGrowthPct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {data.summary.prevComparison.impressionsGrowthPct >= 0 ? "+" : ""}
                    {data.summary.prevComparison.impressionsGrowthPct}% vs previous period
                  </span>
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Average CTR
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
                {data.summary.averageCtr.toFixed(2)}%
              </p>
              {data.summary.prevComparison.ctrDiff !== null && (
                <p className="mt-1 text-xs text-slate-500 font-mono">
                  {data.summary.prevComparison.ctrDiff >= 0 ? "+" : ""}
                  {data.summary.prevComparison.ctrDiff.toFixed(2)} pts vs prev
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Average Position
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                {data.summary.averagePosition > 0 ? data.summary.averagePosition.toFixed(1) : "—"}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {data.startDate} to {data.endDate} ({data.latencyMs}ms)
              </p>
            </div>
          </div>

          {/* Daily Trend Chart */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daily Organic Clicks &amp; Impressions
                </h2>
                <p className="text-xs text-slate-500">
                  Pure Google Search Console daily series for {data.siteUrl}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {data.timeSeries.length} days returned
              </span>
            </div>

            {data.timeSeries.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Google Search Console returned 0 daily search rows for this date range and search
                type.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.timeSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#64748b" }} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <Tooltip />
                    <Legend />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="clicks"
                      name="Clicks"
                      stroke="#2563eb"
                      fill="#dbeafe"
                      strokeWidth={2}
                    />
                    <Area
                      yAxisId="right"
                      type="monotone"
                      dataKey="impressions"
                      name="Impressions"
                      stroke="#0f766e"
                      fill="#ccfbf1"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Top Queries & Top Pages */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Top Search Queries */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Top Search Queries</h3>
              </div>
              {data.topQueries.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">
                  No search queries returned by Google Search Console for this range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-4">Query</th>
                        <th className="py-2.5 px-3 text-right">Clicks</th>
                        <th className="py-2.5 px-3 text-right">Impr.</th>
                        <th className="py-2.5 px-3 text-right">CTR</th>
                        <th className="py-2.5 px-4 text-right">Pos.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.topQueries.map((q) => (
                        <tr key={q.query} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[220px] truncate">
                            {q.query}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {q.clicks.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {q.impressions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {q.ctr.toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {q.position.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Top Performing Pages */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Top Performing Pages</h3>
              </div>
              {data.topPages.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">
                  No landing pages returned by Google Search Console for this range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-4">Page Path</th>
                        <th className="py-2.5 px-3 text-right">Clicks</th>
                        <th className="py-2.5 px-3 text-right">Impr.</th>
                        <th className="py-2.5 px-3 text-right">CTR</th>
                        <th className="py-2.5 px-4 text-right">Pos.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.topPages.map((pg) => (
                        <tr key={pg.page} className="hover:bg-slate-50">
                          <td
                            className="py-2.5 px-4 font-mono text-slate-900 max-w-[220px] truncate"
                            title={pg.page}
                          >
                            {pg.path}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {pg.clicks.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {pg.impressions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {pg.ctr.toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {pg.position.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Device & Country Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Devices */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Search Traffic by Device</h3>
              {data.deviceBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No device rows returned.</p>
              ) : (
                <div className="space-y-3">
                  {data.deviceBreakdown.map((dev) => {
                    const DevIcon =
                      dev.device.toLowerCase() === "mobile"
                        ? Smartphone
                        : dev.device.toLowerCase() === "tablet"
                        ? Tablet
                        : Monitor;
                    return (
                      <div key={dev.device} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                            <DevIcon className="w-3.5 h-3.5 text-slate-500" />
                            {dev.device}
                          </span>
                          <span className="font-mono tabular-nums text-slate-700">
                            {dev.clicks.toLocaleString()} clicks · {dev.impressions.toLocaleString()}{" "}
                            impr ({dev.share}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(2, dev.share))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Countries */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-slate-500" />
                <span>Top Search Countries</span>
              </h3>
              {data.countryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No country rows returned.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.countryBreakdown.slice(0, 8).map((c) => (
                    <div key={c.code + c.country} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold text-slate-700">
                          {c.code}
                        </span>
                        <span className="font-medium text-slate-800 truncate">{c.country}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 shrink-0">
                        {c.clicks.toLocaleString()} clicks ({c.share}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
