import React, { useState, useEffect } from "react";
import {
  Key, CheckCircle2, AlertTriangle, ExternalLink,
  Copy, Check, RefreshCw, Lock, Terminal, Edit3, Info, Search, Filter,
  Database, Shield, ChevronDown, ChevronUp, Play
} from "lucide-react";
import { useToast } from "../components/ToastContext";
import { useAuth } from "../lib/AuthContext";

interface EnvItem {
  key: string;
  name: string;
  category: string;
  description: string;
  required: boolean;
  setupGuideUrl: string;
  isConfigured: boolean;
  maskedValue: string | null;
  runtimeOverride: string | null;
  targetFile: string;
  hint: string;
}

interface DeploymentReadiness {
  runtime: string;
  isVercel: boolean;
  isDatabaseConfigured: boolean;
  databaseMode: "remote-postgres" | "local-pglite" | "unconfigured";
  activeDbEnvKey: string | null;
  usesPooler: boolean;
  supabasePackageInstalled: boolean;
  supabaseSdkReady: boolean;
  jwtSecretConfigured: boolean;
  canonicalOrigin: string | null;
}

interface DbTestResult {
  connected: boolean;
  latencyMs: number;
  mode?: string;
  databaseName?: string;
  postgresVersion?: string;
  tableCount?: number;
  missingCoreTables?: string[];
  supabaseSdkReady?: boolean;
  error?: string;
}

export function AdminEnvironmentPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<{
    environment: string;
    totalVariables: number;
    configuredCount: number;
    variables: EnvItem[];
    deploymentReadiness?: DeploymentReadiness;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showDeployGuide, setShowDeployGuide] = useState(false);
  const [testingDb, setTestingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<DbTestResult | null>(null);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState<EnvItem | null>(null);
  const [newVal, setNewVal] = useState("");
  const [saving, setSaving] = useState(false);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    let token = localStorage.getItem("pawshield_token") || "";
    if (user && typeof user.getIdToken === "function") {
      try {
        token = await user.getIdToken();
      } catch {
        // Fallback to stored token
      }
    }
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchEnv = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment", { headers });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      } else {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Fetch Failed",
          description: err.error || "Could not load environment variables",
          type: "error",
        });
      }
    } catch (err) {
      console.error("Error fetching environment variables", err);
      toast({ title: "Fetch Failed", description: "Could not load environment variables", type: "error" });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchEnv();
  }, [user]);

  const handleCopy = (text: string, keyName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(keyName);
    toast({ title: "Copied to Clipboard", description: `Copied value for ${keyName}`, type: "success" });
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleGenerateJwtSecret = () => {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    handleCopy(secret, "JWT_SECRET");
  };

  const handleTestDbConnection = async () => {
    setTestingDb(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment/test-db", {
        method: "POST",
        headers,
      });
      const json = await res.json();
      setDbTestResult(json);
      if (json.connected) {
        toast({
          title: "Database Verified",
          description: `Connected in ${json.latencyMs}ms with ${json.tableCount} tables ready.`,
          type: "success",
        });
      } else {
        toast({
          title: "Database Connection Failed",
          description: json.error || "Could not reach PostgreSQL.",
          type: "error",
        });
      }
    } catch (err: any) {
      setDbTestResult({ connected: false, latencyMs: 0, error: err.message });
      toast({ title: "Test Failed", description: err.message, type: "error" });
    } finally {
      setTestingDb(false);
    }
  };

  const handleSaveRuntimeConfig = async () => {
    if (!editingItem) return;
    setSaving(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          configKey: editingItem.key,
          configValue: newVal.trim(),
          category: editingItem.category,
          description: editingItem.description,
        }),
      });
      if (res.ok) {
        toast({
          title: "Configuration Saved",
          description: `Successfully updated runtime value for ${editingItem.key}.`,
          type: "success",
        });
        setEditingItem(null);
        setNewVal("");
        fetchEnv();
      } else {
        const err = await res.json();
        toast({ title: "Save Failed", description: err.error || "Could not save configuration", type: "error" });
      }
    } catch (e: any) {
      toast({ title: "Network Error", description: e.message, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const categories = [
    "ALL",
    "Database & Storage",
    "Authentication & Security",
    "AI & Intelligence",
    "Payments & Financial Escrow",
    "Monetization & Ad Networks",
    "Platform Ingress & Hosting",
    "Community & Server Fund",
    "Threat Intelligence & Cyber Defense",
  ];

  const filteredVariables =
    data?.variables.filter((v) => {
      const matchesSearch =
        v.key.toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCat = selectedCategory === "ALL" || v.category === selectedCategory;
      return matchesSearch && matchesCat;
    }) || [];

  const readiness = data?.deploymentReadiness;

  const envTemplateText = `# PawShield Environment Configuration Template (Vercel + Supabase Free Tier)
# Note: POSTGRES_URL, SUPABASE_URL, and SUPABASE keys are auto-injected when adding Supabase via Vercel Marketplace.
DATABASE_URL="postgresql://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
JWT_SECRET="replace_with_a_random_32_plus_char_secret"
GEMINI_API_KEY="YOUR_GEMINI_KEY"
APP_URL="https://your-app.vercel.app"
VITE_GOOGLE_ADSENSE_CLIENT_ID="ca-pub-1234567890123456"
STRIPE_SECRET_KEY=""
STRIPE_PUBLISHABLE_KEY=""
STRIPE_WEBHOOK_SECRET=""
BUY_ME_COFFEE_URL="https://buymeacoffee.com/ronelmol"`;

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
            <span>Environment & API Secrets</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{readiness?.runtime || data?.environment || "runtime"}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Environment & Deployment Hub
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl mt-1 leading-relaxed">
            Centralized registry for Vercel serverless variables, Supabase Marketplace database credentials, AI endpoints, and payment keys.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => {
              setRefreshing(true);
              fetchEnv();
            }}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh Status
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-1">
            Total Integrations
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {data?.totalVariables || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Platform microservices & keys</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-emerald-700 mb-1">
            Configured & Active
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-emerald-600">
            {data?.configuredCount || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Ready for production runtime</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-amber-700 mb-1">
            Pending Setup / Optional
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-amber-600">
            {(data?.totalVariables || 0) - (data?.configuredCount || 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Additional or optional keys</div>
        </div>
      </div>

      {/* Vercel + Supabase Free-Tier Deployment Checklist */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Database className="w-3.5 h-3.5 text-slate-600" />
              <span>Vercel Hobby + Supabase Free Tier</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {readiness?.databaseMode === "remote-postgres"
                  ? `Connected (${readiness.activeDbEnvKey})`
                  : readiness?.databaseMode === "local-pglite"
                  ? "Local Dev Database"
                  : "Awaiting Database"}
              </span>
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Vercel & Supabase Deployment Checklist
            </h3>
            <p className="text-xs text-slate-600">
              Verify package auto-detection, pooled database connectivity, and production auth secrets before going live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleTestDbConnection}
              disabled={testingDb}
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
            >
              {testingDb ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {testingDb ? "Testing Connection..." : "Test Database & Schema"}
            </button>

            <button
              type="button"
              onClick={() => setShowDeployGuide((prev) => !prev)}
              className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
            >
              <span>{showDeployGuide ? "Hide Setup Guide" : "Deployment Guide"}</span>
              {showDeployGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Live DB Test Banner */}
        {dbTestResult && (
          <div
            className={`px-6 py-4 border-b border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              dbTestResult.connected ? "bg-emerald-50/70 text-emerald-900" : "bg-red-50/70 text-red-900"
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {dbTestResult.connected ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              {dbTestResult.connected ? (
                <span>
                  Connected to <strong>{dbTestResult.mode}</strong> · {dbTestResult.postgresVersion} ·{" "}
                  <span className="font-mono tabular-nums">{dbTestResult.tableCount}</span> tables verified
                  {dbTestResult.missingCoreTables && dbTestResult.missingCoreTables.length > 0
                    ? ` (missing: ${dbTestResult.missingCoreTables.join(", ")})`
                    : ""}
                </span>
              ) : (
                <span>{dbTestResult.error}</span>
              )}
            </div>
            <span className="font-mono tabular-nums text-[11px] opacity-80 shrink-0">
              Latency: {dbTestResult.latencyMs}ms
            </span>
          </div>
        )}

        {/* Checklist Rows */}
        <div className="divide-y divide-slate-200">
          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>1. Supabase SDK Auto-Detection (@supabase/supabase-js)</span>
              </div>
              <p className="text-xs text-slate-600 pl-6">
                Installed in package dependencies so Vercel's GitHub Import screen surfaces Supabase under Optional Integrations once pushed to your <span className="font-mono">main</span> branch.
              </p>
            </div>
            <span className="text-xs font-mono text-emerald-700 shrink-0 pl-6 sm:pl-0">Ready in Repo</span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {readiness?.databaseMode === "remote-postgres" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>2. Pooled PostgreSQL Database (POSTGRES_URL / DATABASE_URL)</span>
              </div>
              <p className="text-xs text-slate-600 pl-6">
                {readiness?.databaseMode === "remote-postgres"
                  ? `Using ${readiness.activeDbEnvKey}${readiness.usesPooler ? " via IPv4 pooler" : ""}. All enums and tables auto-bootstrap on startup.`
                  : "Currently running on local PGlite. On Vercel, link Supabase via Marketplace Storage (auto-injects POSTGRES_URL) or paste the port 6543 Transaction Pooler URI."}
              </p>
            </div>
            <span
              className={`text-xs font-mono shrink-0 pl-6 sm:pl-0 ${
                readiness?.databaseMode === "remote-postgres" ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {readiness?.databaseMode === "remote-postgres" ? "Remote Active" : "Local Dev Mode"}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {readiness?.jwtSecretConfigured ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>3. Production Session Signing Secret (JWT_SECRET)</span>
              </div>
              <p className="text-xs text-slate-600 pl-6">
                {readiness?.jwtSecretConfigured
                  ? "Custom JWT_SECRET is configured for production session tokens."
                  : "Using development fallback secret. Generate a unique 64-hex secret and add it to Vercel Environment Variables."}
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateJwtSecret}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors shrink-0 self-start sm:self-center ml-6 sm:ml-0 whitespace-nowrap"
            >
              {copiedKey === "JWT_SECRET" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied Secret
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5 text-slate-600" /> Generate & Copy JWT_SECRET
                </>
              )}
            </button>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Info className="w-4 h-4 text-slate-500 shrink-0" />
                <span>4. Firebase Google Sign-In Authorized Domains</span>
              </div>
              <p className="text-xs text-slate-600 pl-6">
                If you enable Google Sign-In on your Vercel URL, add your <span className="font-mono">*.vercel.app</span> domain under Firebase Console → Authentication → Settings → Authorized domains.
              </p>
            </div>
            <a
              href="https://console.firebase.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors shrink-0 self-start sm:self-center ml-6 sm:ml-0 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
              Open Firebase
            </a>
          </div>
        </div>

        {/* Expandable Step-by-Step Guide */}
        {showDeployGuide && (
          <div className="p-6 bg-slate-50 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-700 leading-relaxed">
            <div className="space-y-2">
              <h4 className="text-sm font-bold text-slate-900">
                Path A: Fresh Import (Shows Supabase in Optional Integrations)
              </h4>
              <ol className="list-decimal pl-4 space-y-1.5">
                <li>Commit and push these latest changes from AI Studio to your GitHub <span className="font-mono">main</span> branch.</li>
                <li>Open Vercel → <strong>Add New → Project</strong> and import your repository.</li>
                <li>Under <strong>Optional Integrations</strong>, click <strong>Add</strong> next to <strong>Supabase</strong> and create a free database.</li>
                <li>Add <span className="font-mono">JWT_SECRET</span> (and optional <span className="font-mono">GEMINI_API_KEY</span>) under Environment Variables, then click <strong>Deploy</strong>.</li>
              </ol>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-bold text-slate-900">
                Path B: Existing Project (Already Created on Vercel)
              </h4>
              <ol className="list-decimal pl-4 space-y-1.5">
                <li>Push these updates to GitHub <span className="font-mono">main</span> and click <strong>Deploy</strong> on your existing Vercel project.</li>
                <li>Inside your Vercel project dashboard, open the <strong>Storage</strong> tab → <strong>Create Database → Supabase</strong>.</li>
                <li>Link the database to <strong>Production</strong> and <strong>Preview</strong> (Vercel injects <span className="font-mono">POSTGRES_URL</span> and <span className="font-mono">SUPABASE_URL</span> automatically).</li>
                <li>Add <span className="font-mono">JWT_SECRET</span> in <strong>Settings → Environment Variables</strong> and trigger a <strong>Redeploy</strong>.</li>
              </ol>
            </div>
          </div>
        )}
      </section>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search API keys, services, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "ALL" ? "All Categories" : cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Keys List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 flex flex-col items-center justify-center">
          <div className="animate-spin h-8 w-8 border-4 border-slate-900 border-t-transparent rounded-full mb-3" />
          <p className="text-xs font-medium text-slate-500">Scanning environment configurations...</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
          {filteredVariables.map((item) => (
            <div
              key={item.key}
              className="p-5 hover:bg-slate-50/60 transition-colors"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {item.key}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">{item.name}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-500">{item.category}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    {item.isConfigured ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Not Set
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                    <span className="flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-400" />
                      Current Value: <strong className="font-mono text-slate-700">{item.maskedValue || "None"}</strong>
                    </span>
                    {item.runtimeOverride && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-indigo-600 font-medium font-mono">
                          {item.runtimeOverride}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>Source: {item.targetFile}</span>
                  </div>

                  {item.hint && (
                    <div className="text-[11px] text-slate-500 pt-0.5">
                      Tip: {item.hint}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  <a
                    href={item.setupGuideUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    Setup Guide
                  </a>

                  <button
                    onClick={() => handleCopy(`${item.key}=""`, item.key)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    {copiedKey === item.key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-500" /> Copy Variable
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setEditingItem(item);
                      setNewVal("");
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                    Set Value
                  </button>
                </div>
              </div>
            </div>
          ))}

          {filteredVariables.length === 0 && (
            <div className="p-12 text-center">
              <Key className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">No environment keys match your search</p>
              <p className="text-xs text-slate-500 mt-1">Try selecting "All Categories" or changing your keyword.</p>
            </div>
          )}
        </div>
      )}

      {/* .env.example Reference Box */}
      <div className="bg-slate-900 text-slate-100 rounded-2xl p-6 border border-slate-800">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-300">
              .env.example Vercel + Supabase Reference
            </h3>
          </div>
          <button
            onClick={() => handleCopy(envTemplateText, "env_template")}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-mono rounded-lg transition-colors whitespace-nowrap"
          >
            {copiedKey === "env_template" ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            Copy Template
          </button>
        </div>
        <pre className="font-mono text-xs text-slate-300 bg-slate-950 p-4 rounded-xl overflow-x-auto leading-relaxed border border-slate-800">
          {envTemplateText}
        </pre>
      </div>

      {/* Edit Runtime Config Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-slate-200">
            <div className="mb-4">
              <span className="text-xs font-medium text-slate-500">
                {editingItem.category}
              </span>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                Configure {editingItem.name}
              </h3>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Set or update the runtime value for <span className="font-mono font-bold">{editingItem.key}</span>.
              This is stored in your PostgreSQL database for non-secret runtime overrides.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Value for {editingItem.key}
                </label>
                <input
                  type={editingItem.key.toLowerCase().includes("secret") ? "password" : "text"}
                  value={newVal}
                  onChange={(e) => setNewVal(e.target.value)}
                  placeholder={`Enter ${editingItem.name}...`}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-start gap-2 text-xs text-amber-900">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  For production secrets like <strong>DATABASE_URL</strong>, <strong>JWT_SECRET</strong>, or <strong>GEMINI_API_KEY</strong>, configure them in Vercel Project Settings → Environment Variables.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveRuntimeConfig}
                disabled={saving || !newVal.trim()}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs rounded-xl transition-colors"
              >
                {saving ? "Saving Config..." : "Save Configuration"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
