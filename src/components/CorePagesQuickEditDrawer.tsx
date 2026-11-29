import React, { useState, useRef, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  X,
  Upload,
  Palette,
  LayoutTemplate,
  Search,
  Save,
  Trash2,
  ExternalLink,
  Sliders,
  Image as ImageIcon,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { resolveCorePageKey, useSiteConfig } from "../lib/SiteConfigContext";
import { CorePageKey, THEME_PALETTE_PRESETS, getContrastRatio } from "../lib/siteConfigTypes";
import { MEDIA_LIBRARY_PRESETS } from "../lib/defaultMedia";
import { useToast } from "./ToastContext";

export function CorePagesQuickEditDrawer() {
  const {
    siteConfig,
    isQuickEditOpen,
    setIsQuickEditOpen,
    activeQuickEditPage,
    setActiveQuickEditPage,
    updateGlobal,
    updateTheme,
    updateHeader,
    updatePageConfig,
    saveSiteConfig,
    saving,
  } = useSiteConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<"page" | "header" | "colors" | "seo">("page");
  const faviconInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isQuickEditOpen && !location.pathname.startsWith("/admin")) {
      setActiveQuickEditPage(resolveCorePageKey(location.pathname));
    }
  }, [isQuickEditOpen, location.pathname, setActiveQuickEditPage]);

  if (!isQuickEditOpen) return null;

  const page = siteConfig.pages[activeQuickEditPage];
  const btnContrast = getContrastRatio(siteConfig.theme.primaryBtnBg, siteConfig.theme.primaryBtnText);

  const readImageFile = (file: File, maxMb: number, onSuccess: (dataUrl: string) => void) => {
    if (file.size > maxMb * 1024 * 1024) {
      addToast?.(`Image must be smaller than ${maxMb}MB.`, "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      if (result) onSuccess(result);
    };
    reader.readAsDataURL(file);
  };

  const handlePublish = async () => {
    const res = await saveSiteConfig();
    if (res.ok) {
      addToast?.("All page, header, favicon, and color updates published live.", "success");
      setIsQuickEditOpen(false);
    } else {
      addToast?.(res.error || "Could not save changes.", "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/50 backdrop-blur-xs"
      onClick={() => setIsQuickEditOpen(false)}
    >
      <div
        className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col border-l border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-slate-900 truncate">
                Quick-Edit: {page.label}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Route: {page.route} · Live Site Customizer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsQuickEditOpen(false);
                navigate("/admin/pages-studio");
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg flex items-center gap-1 whitespace-nowrap"
            >
              <span>Full Studio</span>
              <ExternalLink className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setIsQuickEditOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg"
              aria-label="Close quick editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Page Selector */}
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
          <label className="text-xs font-semibold text-slate-600 shrink-0">Editing Page:</label>
          <select
            value={activeQuickEditPage}
            onChange={(e) => setActiveQuickEditPage(e.target.value as CorePageKey)}
            className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900"
          >
            {(Object.keys(siteConfig.pages) as CorePageKey[]).map((key) => (
              <option key={key} value={key}>
                {siteConfig.pages[key].label} ({siteConfig.pages[key].route})
              </option>
            ))}
          </select>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 px-4 bg-white overflow-x-auto">
          {[
            { id: "page", label: "Content & Picture", icon: LayoutTemplate },
            { id: "header", label: "Header & Favicon", icon: ShieldCheck },
            { id: "colors", label: "Colors & Buttons", icon: Palette },
            { id: "seo", label: "SEO Meta", icon: Search },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`py-3 px-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.id
                  ? "border-teal-700 text-teal-800"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === "page" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kicker Label</label>
                <input
                  type="text"
                  value={page.kicker}
                  onChange={(e) => updatePageConfig(activeQuickEditPage, { kicker: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Main Headline (H1)</label>
                <input
                  type="text"
                  value={page.headline}
                  onChange={(e) => updatePageConfig(activeQuickEditPage, { headline: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subheadline</label>
                <textarea
                  rows={3}
                  value={page.subheadline}
                  onChange={(e) => updatePageConfig(activeQuickEditPage, { subheadline: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Button Text</label>
                  <input
                    type="text"
                    value={page.primaryBtnText}
                    onChange={(e) => updatePageConfig(activeQuickEditPage, { primaryBtnText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Button Link</label>
                  <input
                    type="text"
                    value={page.primaryBtnUrl}
                    onChange={(e) => updatePageConfig(activeQuickEditPage, { primaryBtnUrl: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Secondary Button Text</label>
                  <input
                    type="text"
                    value={page.secondaryBtnText}
                    onChange={(e) => updatePageConfig(activeQuickEditPage, { secondaryBtnText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Secondary Button Link</label>
                  <input
                    type="text"
                    value={page.secondaryBtnUrl}
                    onChange={(e) => updatePageConfig(activeQuickEditPage, { secondaryBtnUrl: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              {/* Hero Image Upload + Presets */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-teal-700" /> Page Picture
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={heroInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          readImageFile(file, 3, (url) => {
                            updatePageConfig(activeQuickEditPage, { heroImageUrl: url });
                            addToast?.("Page picture updated in draft.", "success");
                          });
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => heroInputRef.current?.click()}
                      className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Upload Photo
                    </button>
                    {page.heroImageUrl && (
                      <button
                        type="button"
                        onClick={() => updatePageConfig(activeQuickEditPage, { heroImageUrl: "" })}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                        aria-label="Remove page picture"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {page.heroImageUrl && (
                  <img
                    src={page.heroImageUrl}
                    alt={page.heroImageAlt || page.label}
                    className="w-full h-32 object-cover rounded-lg border border-slate-200"
                  />
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  {MEDIA_LIBRARY_PRESETS.slice(0, 3).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updatePageConfig(activeQuickEditPage, { heroImageUrl: preset.url })}
                      className="text-left rounded-lg overflow-hidden border border-slate-200 hover:border-teal-600 bg-white p-1"
                    >
                      <img src={preset.url} alt={preset.label} className="w-full h-12 object-cover rounded" />
                      <span className="block text-[10px] text-slate-600 truncate mt-1">{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === "header" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Website Name</label>
                  <input
                    type="text"
                    value={siteConfig.global.siteName}
                    onChange={(e) => updateGlobal({ siteName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Brand Tagline</label>
                  <input
                    type="text"
                    value={siteConfig.global.tagline}
                    onChange={(e) => updateGlobal({ tagline: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              {/* Favicon Upload */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden">
                    <img
                      src={siteConfig.global.faviconUrl || "/favicon.svg"}
                      alt="Favicon"
                      className="w-6 h-6 object-contain"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Browser Tab Favicon</p>
                    <p className="text-[11px] text-slate-500">PNG, SVG, or ICO (updates immediately)</p>
                  </div>
                </div>
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept=".svg,.png,.ico,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFile(file, 1, (url) => {
                        updateGlobal({ faviconUrl: url });
                        addToast?.("Favicon updated in preview.", "success");
                      });
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => faviconInputRef.current?.click()}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1"
                >
                  <Upload className="w-3.5 h-3.5" /> Upload
                </button>
              </div>

              {/* Logo Upload */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden">
                    {siteConfig.global.logoUrl ? (
                      <img src={siteConfig.global.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                    ) : (
                      <ShieldCheck className="w-5 h-5 text-teal-700" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Header Logo</p>
                    <p className="text-[11px] text-slate-500">Shown across header and footer</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        readImageFile(file, 2, (url) => {
                          updateGlobal({ logoUrl: url });
                          addToast?.("Brand logo updated.", "success");
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Upload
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

              {/* Announcement & Header CTA */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={siteConfig.header.showAnnouncement}
                    onChange={(e) => updateHeader({ showAnnouncement: e.target.checked })}
                  />
                  <span>Show Top Announcement Banner</span>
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Header CTA Button</label>
                    <input
                      type="text"
                      value={siteConfig.header.primaryCtaLabel}
                      onChange={(e) => updateHeader({ primaryCtaLabel: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Header CTA Route</label>
                    <input
                      type="text"
                      value={siteConfig.header.primaryCtaPath}
                      onChange={(e) => updateHeader({ primaryCtaPath: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === "colors" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">1-Click Theme Palettes</label>
                <div className="grid grid-cols-2 gap-2">
                  {THEME_PALETTE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateTheme(preset.theme)}
                      className="p-2.5 rounded-xl border border-slate-200 hover:border-teal-600 text-left bg-slate-50/70"
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/10"
                          style={{ backgroundColor: preset.theme.primaryBtnBg }}
                        />
                        <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-1">{preset.summary}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                {[
                  { label: "Brand Primary", key: "brandPrimary" as const },
                  { label: "Primary Button Bg", key: "primaryBtnBg" as const },
                  { label: "Primary Button Text", key: "primaryBtnText" as const },
                  { label: "Header Background", key: "headerBg" as const },
                  { label: "Header Text", key: "headerText" as const },
                  { label: "Footer Background", key: "footerBg" as const },
                  { label: "Page Canvas Bg", key: "canvasBg" as const },
                  { label: "Main Text Color", key: "textPrimary" as const },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between p-2 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-xs font-medium text-slate-700">{item.label}</span>
                    <input
                      type="color"
                      value={siteConfig.theme[item.key]}
                      onChange={(e) => updateTheme({ [item.key]: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                ))}
              </div>

              {/* Per-page Hero Color Override */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  This Page ({page.label}) Banner Colors
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between p-2 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-xs text-slate-700">Hero Background</span>
                    <input
                      type="color"
                      value={page.heroBgColor}
                      onChange={(e) => updatePageConfig(activeQuickEditPage, { heroBgColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-xs text-slate-700">Hero Text</span>
                    <input
                      type="color"
                      value={page.heroTextColor}
                      onChange={(e) => updatePageConfig(activeQuickEditPage, { heroTextColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                </div>
              </div>

              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  btnContrast >= 4.5
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Primary button contrast: <strong>{btnContrast}:1</strong>{" "}
                  {btnContrast >= 4.5 ? "(WCAG AA Pass)" : "(Increase contrast to 4.5:1+)"}
                </span>
              </div>
            </>
          )}

          {activeTab === "seo" && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">SEO Title Tag</label>
                  <span className="text-[11px] tabular-nums text-slate-500">
                    {page.seoTitle.length} chars
                  </span>
                </div>
                <input
                  type="text"
                  value={page.seoTitle}
                  onChange={(e) => updatePageConfig(activeQuickEditPage, { seoTitle: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">Meta Description</label>
                  <span className="text-[11px] tabular-nums text-slate-500">
                    {page.seoDescription.length} chars
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={page.seoDescription}
                  onChange={(e) => updatePageConfig(activeQuickEditPage, { seoDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>

              {/* Google Search Preview */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                  Search Result Preview
                </span>
                <p className="text-xs text-slate-600 truncate">
                  {typeof window !== "undefined" ? window.location.origin : "https://pawshield.ph"}
                  {page.route}
                </p>
                <p className="text-sm font-semibold text-blue-700 leading-snug">{page.seoTitle}</p>
                <p className="text-xs text-slate-600 line-clamp-2">{page.seoDescription}</p>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setIsQuickEditOpen(false);
              navigate("/admin/pages-studio");
            }}
            className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
          >
            Open Full Studio
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsQuickEditOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 rounded-xl"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={saving}
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Publishing..." : "Save & Publish"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
