import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Tag,
} from "lucide-react";
import { useGoogleConnect } from "../lib/GoogleConnectContext";

export function GoogleLogoIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function OfficialGoogleSignInButton({
  label = "Sign in with Google",
  loading = false,
  onClick,
  size = "md",
}: {
  label?: string;
  loading?: boolean;
  onClick: () => void;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`inline-flex items-center justify-center gap-2.5 bg-white hover:bg-slate-50 active:bg-slate-100 text-[#1F1F1F] border border-[#747775]/40 font-semibold rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
        size === "sm" ? "px-3.5 py-2 text-xs" : "px-4 py-2.5 text-sm"
      }`}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
      ) : (
        <GoogleLogoIcon className="w-4 h-4 shrink-0" />
      )}
      <span>{loading ? "Signing in with Google..." : label}</span>
    </button>
  );
}

interface GoogleSignInConnectPanelProps {
  mode?: "full" | "compact" | "vault-banner";
  focusService?: "all" | "ga4" | "search-console";
  title?: string;
  subtitle?: string;
  onSelectionsSaved?: () => void;
}

export function GoogleSignInConnectPanel({
  mode = "full",
  focusService = "all",
  title,
  subtitle,
  onSelectionsSaved,
}: GoogleSignInConnectPanelProps) {
  const {
    isConnected,
    signingIn,
    discovering,
    savingSelections,
    tokenExpired,
    googleEmail,
    discovery,
    selections,
    error,
    unauthorizedDomain,
    firebaseProjectId,
    signInWithGoogle,
    signOutGoogle,
    refreshDiscovery,
    saveSelections,
  } = useGoogleConnect();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState(selections.propertyId);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState(selections.measurementId);
  const [selectedGtmId, setSelectedGtmId] = useState(selections.gtmContainerId);
  const [selectedGscSite, setSelectedGscSite] = useState(selections.searchConsolePropertyUrl);

  // Sync draft dropdowns with saved selections + auto-preselect single discovered resource
  useEffect(() => {
    const nextProp =
      selections.propertyId ||
      (discovery && discovery.ga4Properties.length === 1 ? discovery.ga4Properties[0].propertyId : "");
    const matchedProp = discovery?.ga4Properties.find((p) => p.propertyId === nextProp);

    const nextMeas =
      selections.measurementId || matchedProp?.measurementId || "";
    const nextGsc =
      selections.searchConsolePropertyUrl ||
      (discovery && discovery.searchConsoleSites.length === 1
        ? discovery.searchConsoleSites[0].siteUrl
        : "");
    const nextGtm =
      selections.gtmContainerId ||
      (discovery && discovery.gtmContainers.length === 1 ? discovery.gtmContainers[0].publicId : "");

    setSelectedPropertyId(nextProp);
    setSelectedMeasurementId(nextMeas);
    setSelectedGscSite(nextGsc);
    setSelectedGtmId(nextGtm);
  }, [selections, discovery]);

  // Auto-open picker if signed in but the focused service has no selection saved yet
  const needsSelection =
    isConnected &&
    ((focusService === "ga4" && !selections.propertyId) ||
      (focusService === "search-console" && !selections.searchConsolePropertyUrl) ||
      (focusService === "all" && !selections.propertyId && !selections.searchConsolePropertyUrl));

  const showPicker = isConnected && (mode === "full" || pickerOpen || needsSelection);

  const handlePropertyChange = (newPropId: string) => {
    setSelectedPropertyId(newPropId);
    const found = discovery?.ga4Properties.find((p) => p.propertyId === newPropId);
    if (found?.measurementId) {
      setSelectedMeasurementId(found.measurementId);
    }
  };

  const handleSave = async () => {
    const ok = await saveSelections({
      propertyId: selectedPropertyId,
      measurementId: selectedMeasurementId,
      gtmContainerId: selectedGtmId,
      searchConsolePropertyUrl: selectedGscSite,
      enabled: Boolean(selectedMeasurementId || selectedGtmId || selectedPropertyId),
    });
    if (ok) {
      setPickerOpen(false);
      onSelectionsSaved?.();
    }
  };

  const defaultTitle =
    title ||
    (focusService === "search-console"
      ? "No Manual API Keys Required — Sign in with Google"
      : focusService === "ga4"
      ? "No Manual API Keys Required — Sign in with Google"
      : "One-Click Google Sign-In (GA4 + Search Console + Tag Manager)");

  const defaultSubtitle =
    subtitle ||
    "Sign in once with your Google account to automatically discover your GA4 properties, verified Search Console sites, and Tag Manager containers, then pull 100% live Google data across your Admin Console.";

  // Disconnected or Token Expired view
  if (!isConnected) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <GoogleLogoIcon className="w-4 h-4 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">{defaultTitle}</h3>
              {tokenExpired && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                  Session Expired
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">{defaultSubtitle}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-[11px] text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                GA4 Data & Admin (Read-Only)
              </span>
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                Search Console (Read-Only)
              </span>
              <span className="inline-flex items-center gap-1">
                <Tag className="w-3.5 h-3.5 text-amber-600" />
                Tag Manager Containers (Read-Only)
              </span>
            </div>
          </div>

          <div className="shrink-0">
            <OfficialGoogleSignInButton
              label={tokenExpired ? "Reconnect Google Account" : "Sign in with Google"}
              loading={signingIn}
              onClick={signInWithGoogle}
            />
          </div>
        </div>

        {error && (
          <div className="mt-3 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed font-medium">{error}</span>
            </div>

            {unauthorizedDomain && (
              <div className="pl-6 pt-2 border-t border-rose-200/80 space-y-2">
                <p className="text-[11px] text-rose-800 leading-relaxed">
                  <strong>Quick 10-second fix (no redeploy needed):</strong> Open Firebase
                  Authentication → <strong>Settings</strong> → <strong>Authorized domains</strong>,
                  click <strong>Add domain</strong>, and add{" "}
                  <code className="px-1.5 py-0.5 rounded bg-white border border-rose-200 font-mono text-rose-950">
                    {unauthorizedDomain}
                  </code>
                  {!unauthorizedDomain.startsWith("www.") && unauthorizedDomain.includes(".") && (
                    <>
                      {" "}
                      (and{" "}
                      <code className="px-1.5 py-0.5 rounded bg-white border border-rose-200 font-mono text-rose-950">
                        www.{unauthorizedDomain}
                      </code>
                      )
                    </>
                  )}
                  .
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(unauthorizedDomain);
                        setCopiedDomain(true);
                        setTimeout(() => setCopiedDomain(false), 2000);
                      } catch {
                        // Ignore clipboard fallback
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white hover:bg-rose-100/60 border border-rose-300 text-[11px] font-semibold text-rose-900 cursor-pointer whitespace-nowrap"
                  >
                    {copiedDomain ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedDomain ? "Copied Domain" : `Copy "${unauthorizedDomain}"`}</span>
                  </button>

                  {firebaseProjectId && (
                    <a
                      href={`https://console.firebase.google.com/project/${encodeURIComponent(
                        firebaseProjectId
                      )}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold whitespace-nowrap"
                    >
                      <span>Open Firebase Authorized Domains</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Connected view (Compact bar + collapsible or open auto-discovery dropdowns)
  return (
    <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
      {/* Connected Header Strip */}
      <div className="px-4 py-3 bg-emerald-50/60 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0">
            <GoogleLogoIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Connected with Google
              </span>
              {googleEmail && (
                <span className="text-xs font-mono text-slate-700 truncate">{googleEmail}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 font-mono mt-0.5">
              <span>GA4: {selections.propertyId ? `#${selections.propertyId}` : "Not selected"}</span>
              <span>Tag: {selections.measurementId || "—"}</span>
              <span>GSC: {selections.searchConsolePropertyUrl || "Not selected"}</span>
              <span>GTM: {selections.gtmContainerId || "—"}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {mode !== "full" && (
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showPicker ? "Hide Selectors" : "Switch Properties"}
            </button>
          )}
          <button
            type="button"
            onClick={() => refreshDiscovery()}
            disabled={discovering}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${discovering ? "animate-spin" : ""}`} />
            Re-Discover
          </button>
          <button
            type="button"
            onClick={signOutGoogle}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out Google
          </button>
        </div>
      </div>

      {/* Auto-Discovered Dropdown Selectors */}
      {showPicker && (
        <div className="p-4 space-y-4">
          {discovering && !discovery ? (
            <div className="flex items-center gap-2 text-xs text-slate-600 py-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Discovering your Google Analytics 4 properties, Search Console sites, and Tag Manager containers...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. GA4 Property Dropdown */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    GA4 Property ({discovery?.ga4Properties.length ?? 0} found)
                  </label>
                  <select
                    value={selectedPropertyId}
                    onChange={(e) => handlePropertyChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select GA4 Property --</option>
                    {(discovery?.ga4Properties || []).map((p) => (
                      <option key={p.propertyId} value={p.propertyId}>
                        {p.displayName} (#{p.propertyId})
                        {p.measurementId ? ` · ${p.measurementId}` : ""}
                      </option>
                    ))}
                    {selectedPropertyId &&
                      !(discovery?.ga4Properties || []).some(
                        (p) => p.propertyId === selectedPropertyId
                      ) && (
                        <option value={selectedPropertyId}>
                          Saved Property #{selectedPropertyId}
                        </option>
                      )}
                  </select>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">Measurement ID:</span>
                    <input
                      type="text"
                      value={selectedMeasurementId}
                      onChange={(e) => setSelectedMeasurementId(e.target.value.trim())}
                      placeholder="Auto-filled G-XXXXXXXXXX"
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {/* 2. Search Console Site Dropdown */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Search Console Site ({discovery?.searchConsoleSites.length ?? 0} found)
                  </label>
                  <select
                    value={selectedGscSite}
                    onChange={(e) => setSelectedGscSite(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select Verified Site --</option>
                    {(discovery?.searchConsoleSites || []).map((site) => (
                      <option key={site.siteUrl} value={site.siteUrl}>
                        {site.siteUrl} ({site.permissionLevel.replace("site", "")})
                      </option>
                    ))}
                    {selectedGscSite &&
                      !(discovery?.searchConsoleSites || []).some(
                        (s) => s.siteUrl === selectedGscSite
                      ) && (
                        <option value={selectedGscSite}>Saved: {selectedGscSite}</option>
                      )}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Pulls live organic clicks, impressions, CTR, queries, pages, and sitemaps.
                  </p>
                </div>

                {/* 3. Tag Manager Container Dropdown */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Tag Manager Container ({discovery?.gtmContainers.length ?? 0} found)
                  </label>
                  <select
                    value={selectedGtmId}
                    onChange={(e) => setSelectedGtmId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Optional GTM Container --</option>
                    {(discovery?.gtmContainers || []).map((c) => (
                      <option key={`${c.accountId}-${c.containerId}`} value={c.publicId}>
                        {c.name} ({c.publicId}) · {c.accountName}
                      </option>
                    ))}
                    {selectedGtmId &&
                      !(discovery?.gtmContainers || []).some((c) => c.publicId === selectedGtmId) && (
                        <option value={selectedGtmId}>Saved: {selectedGtmId}</option>
                      )}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Automatically injected on public pages alongside your GA4 Measurement Tag.
                  </p>
                </div>
              </div>

              {discovery && discovery.warnings.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  {discovery.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-500">
                  Access token is kept strictly in browser memory for this session and cleared automatically on sign-out.
                </span>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={savingSelections}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {savingSelections ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {savingSelections ? "Saving & Loading..." : "Save & Load Live Data"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
