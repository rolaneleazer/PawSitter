import React, { useState, useRef, useMemo } from "react";
import {
  ShieldCheck,
  Search,
  Palette,
  LayoutTemplate,
  Sparkles,
  Save,
  RotateCcw,
  Upload,
  Trash2,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Image as ImageIcon,
  Globe,
  Eye,
} from "lucide-react";
import { useSiteConfig } from "../lib/SiteConfigContext";
import {
  CorePageKey,
  THEME_PALETTE_PRESETS,
  getContrastRatio,
  runPublicPagesMissionAudit,
} from "../lib/siteConfigTypes";
import { MEDIA_LIBRARY_PRESETS } from "../lib/defaultMedia";
import { useToast } from "../components/ToastContext";
import { AdminHomepageAgentPage } from "./AdminHomepageAgentPage";

type StudioTab = "audit" | "pages" | "brand" | "colors" | "ai";

export function AdminPagesStudioPage() {
  const {
    siteConfig,
    saving,
    hasUnsavedChanges,
    updateGlobal,
    updateTheme,
    updateHeader,
    updateFooter,
    updatePageConfig,
    saveSiteConfig,
    resetSiteConfig,
  } = useSiteConfig();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>("audit");
  const [selectedPageKey, setSelectedPageKey] = useState<CorePageKey>("home");
  const [pageSubTab, setPageSubTab] = useState<"content" | "media" | "seo">("content");

  const faviconInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const pageHeroInputRef = useRef<HTMLInputElement>(null);
  const pageSecondaryInputRef = useRef<HTMLInputElement>(null);

  const audit = useMemo(() => runPublicPagesMissionAudit(siteConfig), [siteConfig]);
  const currentPage = siteConfig.pages[selectedPageKey];
  const theme = siteConfig.theme;

  const primaryBtnContrast = getContrastRatio(theme.primaryBtnBg, theme.primaryBtnText);
  const headerContrast = getContrastRatio(theme.headerBg, theme.headerText);

  const readFileAsDataUrl = (file: File | undefined, maxMb: number, onLoad: (url: string) => void) => {
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      addToast?.(`File must be smaller than ${maxMb}MB.`, "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      if (result) onLoad(result);
    };
    reader.readAsDataURL(file);
  };

  const handlePublish = async () => {
    const res = await saveSiteConfig();
    if (res.ok) {
      addToast?.("All public page edits, colors, header, and favicon are now live.", "success");
    } else {
      addToast?.(res.error || "Could not publish site configuration.", "error");
    }
  };

  const handleReset = async () => {
    const res = await resetSiteConfig();
    if (res.ok) {
      addToast?.("Restored default pet-care mission copy, colors, and favicon.", "info");
    } else {
      addToast?.(res.error || "Reset failed.", "error");
    }
  };

  const jumpToPageFix = (key: CorePageKey, target: "seo" | "content" | "colors" | "media") => {
    if (target === "colors") {
      setActiveTab("colors");
      return;
    }
    setSelectedPageKey(key);
    setActiveTab("pages");
    setPageSubTab(target === "seo" ? "seo" : target === "media" ? "media" : "content");
  };

  return (
    <div className="space-y-6 pb-16 max-w-7xl mx-auto">
      {/* Studio Top Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            Unified Website CMS & Mission Audit
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Core Pages & Brand Studio
          </h1>
          <p className="text-xs text-slate-600 max-w-2xl">
            Audit public customer pages for clarity and search engine readiness, and customize copy, pictures, colors, buttons, header, footer, and favicon in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={currentPage.route.includes(":") ? "/sitters/1" : currentPage.route}
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview {currentPage.label}</span>
          </a>

          <button
            type="button"
            onClick={handleReset}
            disabled={saving}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={handlePublish}
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? "Publishing..."
                : hasUnsavedChanges
                ? "Publish Draft Changes"
                : "Save & Publish Live"}
            </span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Mission & Search Score
          </p>
          <p className="text-2xl font-extrabold text-teal-700 mt-1 tabular-nums">
            {audit.overallScore}/100
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Public clarity & SEO check</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Core Public Pages Ready
          </p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {audit.missionAlignedCount} / {audit.totalPages}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Understandable pet-care copy</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Button Contrast (WCAG)
          </p>
          <p
            className={`text-2xl font-extrabold mt-1 tabular-nums ${
              primaryBtnContrast >= 4.5 ? "text-emerald-700" : "text-amber-600"
            }`}
          >
            {primaryBtnContrast}:1
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Target 4.5:1 or higher</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Active Favicon & Brand
          </p>
          <div className="flex items-center gap-2.5 mt-1.5">
            <img
              src={siteConfig.global.faviconUrl || "/favicon.svg"}
              alt="Current Favicon"
              className="w-6 h-6 rounded border border-slate-200 object-contain bg-slate-50"
            />
            <span className="text-sm font-bold text-slate-900 truncate">
              {siteConfig.global.siteName}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 truncate">{siteConfig.global.tagline}</p>
        </div>
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 bg-white rounded-t-2xl px-4 pt-2 overflow-x-auto">
        {[
          { id: "audit", label: "1. Public Pages Audit", icon: ShieldCheck },
          { id: "pages", label: "2. Core Pages & SEO Editor", icon: LayoutTemplate },
          { id: "brand", label: "3. Header, Footer & Favicon", icon: Globe },
          { id: "colors", label: "4. Theme Colors & Buttons", icon: Palette },
          { id: "ai", label: "5. AI Copy Assistant", icon: Sparkles },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as StudioTab)}
            className={`px-4 py-3 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === tab.id
                ? "border-teal-700 text-teal-800"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: AUDIT */}
      {activeTab === "audit" && (
        <div className="space-y-6">
          {/* Global Checks */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Site-Wide Customer Clarity & Search Checks
                </h2>
                <p className="text-xs text-slate-500">
                  Verifies your favicon, navigation bar, footer links, and readable button contrast.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {audit.globalChecks.map((check) => (
                <div
                  key={check.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    {check.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="text-xs font-bold text-slate-900">{check.label}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">{check.detail}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveTab(check.fixSection === "colors" ? "colors" : "brand")
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-[11px] font-semibold text-slate-700 shrink-0"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Per-Page Audit Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {audit.pageResults.map((res) => (
              <div
                key={res.key}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{res.label}</h3>
                      <p className="text-[11px] font-mono text-slate-500">{res.route}</p>
                    </div>
                    <span
                      className={`text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full ${
                        res.status === "PASS"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : res.status === "WARN"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-rose-50 text-rose-800 border border-rose-200"
                      }`}
                    >
                      {res.score}%
                    </span>
                  </div>

                  <ul className="space-y-1.5 text-[11px]">
                    {res.checks.map((c) => (
                      <li key={c.id} className="flex items-start justify-between gap-2">
                        <span className="flex items-start gap-1.5 text-slate-700">
                          {c.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          )}
                          <span>{c.label}</span>
                        </span>
                        {!c.passed && (
                          <button
                            type="button"
                            onClick={() => jumpToPageFix(res.key, c.fixTarget)}
                            className="text-teal-700 font-semibold hover:underline shrink-0"
                          >
                            Fix
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <a
                    href={res.route.includes(":") ? "/sitters/1" : res.route}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 flex items-center gap-1"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => jumpToPageFix(res.key, "content")}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    Edit Page
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: CORE PAGES & SEO EDITOR */}
      {activeTab === "pages" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Page List Sidebar */}
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 py-1.5">
              Core Public Pages ({Object.keys(siteConfig.pages).length})
            </p>
            {(Object.keys(siteConfig.pages) as CorePageKey[]).map((key) => {
              const p = siteConfig.pages[key];
              const active = selectedPageKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPageKey(key)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between ${
                    active
                      ? "bg-teal-700 text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{p.label}</p>
                    <p className={`text-[10px] font-mono truncate ${active ? "text-teal-100" : "text-slate-400"}`}>
                      {p.route}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Page Editor Panel */}
          <div className="lg:col-span-9 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">{currentPage.label}</h2>
                <p className="text-xs text-slate-500">Route: {currentPage.route}</p>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                {[
                  { id: "content", label: "Text, Cards & Buttons" },
                  { id: "media", label: "Pictures & Page Colors" },
                  { id: "seo", label: "Search Engine SEO" },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setPageSubTab(sub.id as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      pageSubTab === sub.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {pageSubTab === "content" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Top Kicker Label
                    </label>
                    <input
                      type="text"
                      value={currentPage.kicker}
                      onChange={(e) => updatePageConfig(selectedPageKey, { kicker: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Section Heading
                    </label>
                    <input
                      type="text"
                      value={currentPage.sectionTitle}
                      onChange={(e) =>
                        updatePageConfig(selectedPageKey, { sectionTitle: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Main Page Headline (H1)
                  </label>
                  <input
                    type="text"
                    value={currentPage.headline}
                    onChange={(e) => updatePageConfig(selectedPageKey, { headline: e.target.value })}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subheadline (Clear Customer Summary)
                  </label>
                  <textarea
                    rows={3}
                    value={currentPage.subheadline}
                    onChange={(e) =>
                      updatePageConfig(selectedPageKey, { subheadline: e.target.value })
                    }
                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>

                {/* Primary & Secondary Buttons */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Action Buttons on This Page
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Primary Button Label
                      </label>
                      <input
                        type="text"
                        value={currentPage.primaryBtnText}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { primaryBtnText: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Primary Button Link
                      </label>
                      <input
                        type="text"
                        value={currentPage.primaryBtnUrl}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { primaryBtnUrl: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Secondary Button Label
                      </label>
                      <input
                        type="text"
                        value={currentPage.secondaryBtnText}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { secondaryBtnText: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Secondary Button Link
                      </label>
                      <input
                        type="text"
                        value={currentPage.secondaryBtnUrl}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { secondaryBtnUrl: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Body Story Block */}
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Body Section Title
                    </label>
                    <input
                      type="text"
                      value={currentPage.bodyTitle}
                      onChange={(e) =>
                        updatePageConfig(selectedPageKey, { bodyTitle: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Body Content Copy
                    </label>
                    <textarea
                      rows={4}
                      value={currentPage.bodyContent}
                      onChange={(e) =>
                        updatePageConfig(selectedPageKey, { bodyContent: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                </div>

                {/* Editable Feature/Step Cards */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Page Highlight Cards ({currentPage.cards.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig(selectedPageKey, {
                          cards: [
                            ...currentPage.cards,
                            {
                              id: `card-${Date.now()}`,
                              title: "New Highlight",
                              description: "Describe how this helps pet parents.",
                              badge: "Verified",
                              icon: "ShieldCheck",
                            },
                          ],
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Card
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {currentPage.cards.map((card, idx) => (
                      <div
                        key={card.id || idx}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={card.title}
                            onChange={(e) => {
                              const next = [...currentPage.cards];
                              next[idx] = { ...next[idx], title: e.target.value };
                              updatePageConfig(selectedPageKey, { cards: next });
                            }}
                            className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = currentPage.cards.filter((_, i) => i !== idx);
                              updatePageConfig(selectedPageKey, { cards: next });
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            aria-label="Remove card"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={card.description}
                          onChange={(e) => {
                            const next = [...currentPage.cards];
                            next[idx] = { ...next[idx], description: e.target.value };
                            updatePageConfig(selectedPageKey, { cards: next });
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {pageSubTab === "media" && (
              <div className="space-y-6">
                {/* Primary Image Uploader */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-teal-700" /> Primary Hero / Feature Picture
                    </h3>
                    <div className="flex items-center gap-2">
                      <input
                        ref={pageHeroInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          readFileAsDataUrl(e.target.files?.[0], 4, (url) => {
                            updatePageConfig(selectedPageKey, { heroImageUrl: url });
                            addToast?.("Image uploaded to draft.", "success");
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => pageHeroInputRef.current?.click()}
                        className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-1"
                      >
                        <Upload className="w-3.5 h-3.5" /> Upload Picture
                      </button>
                    </div>
                  </div>

                  {currentPage.heroImageUrl && (
                    <img
                      src={currentPage.heroImageUrl}
                      alt={currentPage.heroImageAlt || currentPage.label}
                      className="w-full h-44 object-cover rounded-xl border border-slate-200"
                    />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Image Alt Text (Accessibility & Google Images)
                      </label>
                      <input
                        type="text"
                        value={currentPage.heroImageAlt}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { heroImageAlt: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Or Paste Image URL
                      </label>
                      <input
                        type="text"
                        value={currentPage.heroImageUrl}
                        onChange={(e) =>
                          updatePageConfig(selectedPageKey, { heroImageUrl: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold text-slate-600 mb-2">
                      Choose From Bundled Pet Care Photos:
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {MEDIA_LIBRARY_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updatePageConfig(selectedPageKey, { heroImageUrl: preset.url })
                          }
                          className="p-1 rounded-lg border border-slate-200 bg-white hover:border-teal-600 text-left"
                        >
                          <img
                            src={preset.url}
                            alt={preset.label}
                            className="w-full h-12 object-cover rounded"
                          />
                          <span className="block text-[10px] text-slate-600 truncate mt-1">
                            {preset.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Secondary Image (for Home Services Showcase) */}
                {selectedPageKey === "home" && (
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-900">
                        Services Showcase Picture (Home Page)
                      </h3>
                      <input
                        ref={pageSecondaryInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          readFileAsDataUrl(e.target.files?.[0], 4, (url) => {
                            updatePageConfig("home", { secondaryImageUrl: url });
                            addToast?.("Services showcase picture updated.", "success");
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => pageSecondaryInputRef.current?.click()}
                        className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Upload Photo
                      </button>
                    </div>
                    {currentPage.secondaryImageUrl && (
                      <img
                        src={currentPage.secondaryImageUrl}
                        alt={currentPage.secondaryImageAlt || "Services showcase"}
                        className="w-full h-36 object-cover rounded-xl border border-slate-200"
                      />
                    )}
                  </div>
                )}

                {/* Per-Page Colors */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <h3 className="text-xs font-bold text-slate-900">
                    Page Banner & Accent Colors
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { label: "Banner Background", key: "heroBgColor" as const },
                      { label: "Banner Text Color", key: "heroTextColor" as const },
                      { label: "Page Accent Color", key: "accentColor" as const },
                    ].map((c) => (
                      <label
                        key={c.key}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200"
                      >
                        <span className="text-xs font-medium text-slate-700">{c.label}</span>
                        <input
                          type="color"
                          value={currentPage[c.key]}
                          onChange={(e) =>
                            updatePageConfig(selectedPageKey, { [c.key]: e.target.value })
                          }
                          className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {pageSubTab === "seo" && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      SEO Page Title (&lt;title&gt;)
                    </label>
                    <span className="text-[11px] tabular-nums text-slate-500">
                      {currentPage.seoTitle.length} / 60 recommended
                    </span>
                  </div>
                  <input
                    type="text"
                    value={currentPage.seoTitle}
                    onChange={(e) =>
                      updatePageConfig(selectedPageKey, { seoTitle: e.target.value })
                    }
                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs font-semibold"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Search Engine Meta Description
                    </label>
                    <span className="text-[11px] tabular-nums text-slate-500">
                      {currentPage.seoDescription.length} / 160 recommended
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={currentPage.seoDescription}
                    onChange={(e) =>
                      updatePageConfig(selectedPageKey, { seoDescription: e.target.value })
                    }
                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Search Keywords (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={(currentPage.seoKeywords || []).join(", ")}
                      onChange={(e) =>
                        updatePageConfig(selectedPageKey, {
                          seoKeywords: e.target.value
                            .split(",")
                            .map((k) => k.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Schema.org Structured Data Type
                    </label>
                    <select
                      value={currentPage.schemaType}
                      onChange={(e) =>
                        updatePageConfig(selectedPageKey, {
                          schemaType: e.target.value as any,
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
                    >
                      <option value="WebSite">WebSite</option>
                      <option value="SearchResultsPage">SearchResultsPage</option>
                      <option value="Service">Service</option>
                      <option value="AboutPage">AboutPage</option>
                      <option value="ContactPage">ContactPage</option>
                      <option value="CollectionPage">CollectionPage</option>
                      <option value="WebPage">WebPage</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={!currentPage.noIndex}
                    onChange={(e) =>
                      updatePageConfig(selectedPageKey, { noIndex: !e.target.checked })
                    }
                  />
                  <span>Allow Google, Bing, and other search engines to index this page</span>
                </label>

                {/* Live Search Engine Snippet Preview */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Google Search Result Preview
                  </p>
                  <p className="text-xs text-slate-600">
                    {typeof window !== "undefined" ? window.location.origin : "https://pawshield.ph"}
                    {currentPage.route}
                  </p>
                  <p className="text-base font-semibold text-blue-700">{currentPage.seoTitle}</p>
                  <p className="text-xs text-slate-600">{currentPage.seoDescription}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BRAND, HEADER, FOOTER & FAVICON */}
      {activeTab === "brand" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Brand & Favicon */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="text-base font-extrabold text-slate-900">
              Website Brand, Logo & Favicon
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Site / Brand Name
                </label>
                <input
                  type="text"
                  value={siteConfig.global.siteName}
                  onChange={(e) => updateGlobal({ siteName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Brand Tagline
                </label>
                <input
                  type="text"
                  value={siteConfig.global.tagline}
                  onChange={(e) => updateGlobal({ tagline: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>

            {/* Favicon Upload */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                  <img
                    src={siteConfig.global.faviconUrl || "/favicon.svg"}
                    alt="Favicon preview"
                    className="w-7 h-7 object-contain"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Site Favicon</p>
                  <p className="text-[11px] text-slate-500">PNG, SVG, or ICO browser tab icon</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept=".svg,.png,.ico,image/*"
                  className="hidden"
                  onChange={(e) =>
                    readFileAsDataUrl(e.target.files?.[0], 1, (url) => {
                      updateGlobal({ faviconUrl: url });
                      addToast?.("Favicon updated live.", "success");
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() => faviconInputRef.current?.click()}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                >
                  Upload Favicon
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobal({ faviconUrl: "/favicon.svg" })}
                  className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                >
                  Default
                </button>
              </div>
            </div>

            {/* Logo Upload */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden">
                  {siteConfig.global.logoUrl ? (
                    <img
                      src={siteConfig.global.logoUrl}
                      alt="Logo"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <ShieldCheck className="w-6 h-6 text-teal-700" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Header & Footer Logo</p>
                  <p className="text-[11px] text-slate-500">Optional custom graphic mark</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    readFileAsDataUrl(e.target.files?.[0], 2, (url) => {
                      updateGlobal({ logoUrl: url });
                      addToast?.("Brand logo updated.", "success");
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                >
                  Upload Logo
                </button>
                {siteConfig.global.logoUrl && (
                  <button
                    type="button"
                    onClick={() => updateGlobal({ logoUrl: "" })}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Header Controls */}
            <div className="space-y-3 pt-3 border-t border-slate-200">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Top Header Settings
              </h3>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={siteConfig.header.showAnnouncement}
                  onChange={(e) => updateHeader({ showAnnouncement: e.target.checked })}
                />
                <span>Show top announcement banner above header</span>
              </label>
              {siteConfig.header.showAnnouncement && (
                <input
                  type="text"
                  value={siteConfig.header.announcementText}
                  onChange={(e) => updateHeader({ announcementText: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Header Primary Button
                  </label>
                  <input
                    type="text"
                    value={siteConfig.header.primaryCtaLabel}
                    onChange={(e) => updateHeader({ primaryCtaLabel: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Header Button Route
                  </label>
                  <input
                    type="text"
                    value={siteConfig.header.primaryCtaPath}
                    onChange={(e) => updateHeader({ primaryCtaPath: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              {/* Nav Links Editor */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Header Menu Links</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateHeader({
                        navLinks: [
                          ...siteConfig.header.navLinks,
                          {
                            id: `nav-${Date.now()}`,
                            label: "New Link",
                            path: "/search",
                            visible: true,
                          },
                        ],
                      })
                    }
                    className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Menu Link
                  </button>
                </div>

                {siteConfig.header.navLinks.map((lnk, idx) => (
                  <div key={lnk.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lnk.visible}
                      onChange={(e) => {
                        const next = [...siteConfig.header.navLinks];
                        next[idx] = { ...next[idx], visible: e.target.checked };
                        updateHeader({ navLinks: next });
                      }}
                    />
                    <input
                      type="text"
                      value={lnk.label}
                      onChange={(e) => {
                        const next = [...siteConfig.header.navLinks];
                        next[idx] = { ...next[idx], label: e.target.value };
                        updateHeader({ navLinks: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      value={lnk.path}
                      onChange={(e) => {
                        const next = [...siteConfig.header.navLinks];
                        next[idx] = { ...next[idx], path: e.target.value };
                        updateHeader({ navLinks: next });
                      }}
                      className="w-32 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateHeader({
                          navLinks: siteConfig.header.navLinks.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Controls */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-extrabold text-slate-900">Footer Content & Links</h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Footer Mission Summary
              </label>
              <textarea
                rows={2}
                value={siteConfig.footer.description}
                onChange={(e) => updateFooter({ description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Support Email
                </label>
                <input
                  type="email"
                  value={siteConfig.footer.supportEmail}
                  onChange={(e) => updateFooter({ supportEmail: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Support Hours
                </label>
                <input
                  type="text"
                  value={siteConfig.footer.supportHours}
                  onChange={(e) => updateFooter({ supportHours: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Caregiver Assurance Summary
              </label>
              <textarea
                rows={2}
                value={siteConfig.footer.supportSummary}
                onChange={(e) => updateFooter({ supportSummary: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Copyright Notice
              </label>
              <input
                type="text"
                value={siteConfig.footer.copyrightText}
                onChange={(e) => updateFooter({ copyrightText: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: THEME COLORS & BUTTONS */}
      {activeTab === "colors" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">1-Click Color Palettes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Start with a calm pet-care palette, then fine-tune any surface, button, or header color below.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                {THEME_PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateTheme(preset.theme)}
                    className="p-3.5 rounded-xl border border-slate-200 hover:border-teal-600 text-left bg-slate-50/70"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="w-4 h-4 rounded-full border border-black/10"
                        style={{ backgroundColor: preset.theme.primaryBtnBg }}
                      />
                      <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                    </div>
                    <p className="text-[11px] text-slate-600">{preset.summary}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                Custom Site Color Pickers
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: "Page Canvas Bg", key: "canvasBg" as const },
                  { label: "Card Surface Bg", key: "surfaceBg" as const },
                  { label: "Alternate Section Bg", key: "sectionAltBg" as const },
                  { label: "Brand Primary", key: "brandPrimary" as const },
                  { label: "Brand Accent", key: "brandAccent" as const },
                  { label: "Primary Text", key: "textPrimary" as const },
                  { label: "Muted Text", key: "textMuted" as const },
                  { label: "Header Background", key: "headerBg" as const },
                  { label: "Header Text", key: "headerText" as const },
                  { label: "Footer Background", key: "footerBg" as const },
                  { label: "Footer Text", key: "footerText" as const },
                  { label: "Primary Button Bg", key: "primaryBtnBg" as const },
                  { label: "Primary Button Text", key: "primaryBtnText" as const },
                  { label: "Secondary Button Bg", key: "secondaryBtnBg" as const },
                  { label: "Secondary Button Text", key: "secondaryBtnText" as const },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <span className="text-[11px] font-semibold text-slate-700">{item.label}</span>
                    <input
                      type="color"
                      value={theme[item.key]}
                      onChange={(e) => updateTheme({ [item.key]: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Live Theme & Contrast Preview */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Live Component & Contrast Preview</h3>

              <div
                className="rounded-xl border overflow-hidden"
                style={{ backgroundColor: theme.canvasBg, borderColor: theme.borderColor }}
              >
                <div
                  className="px-4 py-3 border-b flex items-center justify-between"
                  style={{
                    backgroundColor: theme.headerBg,
                    color: theme.headerText,
                    borderColor: theme.headerBorder,
                  }}
                >
                  <span className="font-bold text-xs">{siteConfig.global.siteName}</span>
                  <span
                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold"
                    style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
                  >
                    {siteConfig.header.primaryCtaLabel}
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  <div
                    className="p-4 rounded-xl border space-y-2"
                    style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
                  >
                    <p className="text-xs font-bold" style={{ color: theme.textPrimary }}>
                      Sample Caregiver Card
                    </p>
                    <p className="text-[11px]" style={{ color: theme.textMuted }}>
                      Background-checked pet sitters available this weekend with photo updates.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold"
                        style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
                      >
                        Primary CTA
                      </span>
                      <span
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold border"
                        style={{
                          backgroundColor: theme.secondaryBtnBg,
                          color: theme.secondaryBtnText,
                          borderColor: theme.secondaryBtnBorder,
                        }}
                      >
                        Secondary CTA
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="font-medium text-slate-700">Primary Button Contrast</span>
                  <span
                    className={`font-bold tabular-nums ${
                      primaryBtnContrast >= 4.5 ? "text-emerald-700" : "text-amber-600"
                    }`}
                  >
                    {primaryBtnContrast}:1 ({primaryBtnContrast >= 4.5 ? "AA Pass" : "Low"})
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="font-medium text-slate-700">Header Text Contrast</span>
                  <span
                    className={`font-bold tabular-nums ${
                      headerContrast >= 4.5 ? "text-emerald-700" : "text-amber-600"
                    }`}
                  >
                    {headerContrast}:1 ({headerContrast >= 4.5 ? "AA Pass" : "Low"})
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AI COPY ASSISTANT */}
      {activeTab === "ai" && <AdminHomepageAgentPage />}
    </div>
  );
}
