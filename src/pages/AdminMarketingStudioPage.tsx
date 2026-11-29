import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Link2,
  Loader2,
  Newspaper,
  Plus,
  Radar,
  RefreshCw,
  Rss,
  Save,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import {
  BLOG_CATEGORIES,
  CURATED_BLOG_COVERS,
  TREND_NICHE_PRESETS,
  TREND_REGIONS,
  evaluateBlogCompliance,
  slugifyBlogTitle,
  type BlogCategoryKey,
  type BlogCitation,
  type BlogFaqItem,
  type BlogInternalLink,
  type BlogSectionBlock,
  type BlogShareKit,
  type BlogSocialCaptions,
  type MarketingBlogPost,
  type MarketingStudioOverview,
  type ScrapedTrendItem,
  type TrendSourceType,
} from "../lib/marketingStudioTypes";

type StudioTab = "radar" | "editor" | "library";
type CaptionPlatformKey = keyof BlogSocialCaptions;

const CAPTION_TABS: Array<{ key: CaptionPlatformKey; label: string; hint: string }> = [
  { key: "facebook", label: "Facebook", hint: "Community storytelling & conversation prompt" },
  { key: "twitterThread", label: "X / Twitter Thread", hint: "3-part thread optimized for retweets & clicks" },
  { key: "linkedin", label: "LinkedIn", hint: "Trust & pet-care standards editorial summary" },
  { key: "reddit", label: "Reddit", hint: "Value-first, non-promotional community discussion" },
  { key: "instagramTiktok", label: "Instagram / TikTok", hint: "Hook-led caption with hashtags & bio CTA" },
  { key: "whatsapp", label: "WhatsApp / Telegram", hint: "Short friendly message for group chats" },
];

const SOURCE_OPTIONS: Array<{ id: TrendSourceType; label: string }> = [
  { id: "google_trends", label: "Google Trends" },
  { id: "google_news", label: "Google News" },
  { id: "reddit", label: "Reddit Threads" },
  { id: "gemini_search", label: "Gemini Live Web & Social" },
];

const INTERNAL_PATH_SUGGESTIONS: Array<{ label: string; path: string }> = [
  { label: "Find Verified Local Pet Sitters", path: "/search" },
  { label: "Read Pet Care Safety Guides", path: "/guides" },
  { label: "Apply to Become a Pet Sitter", path: "/become-a-sitter" },
  { label: "About Our Safety Mission", path: "/about" },
  { label: "Contact Pet Care Support", path: "/contact" },
];

function createBlankDraft(): MarketingBlogPost {
  const cover = CURATED_BLOG_COVERS[0];
  const base = {
    title: "",
    seoTitle: "",
    slug: "",
    metaDescription: "",
    focusKeyword: "",
    excerpt: "",
    coverImageUrl: cover.url,
    coverImageAlt: cover.defaultAlt,
    sections: [
      { heading: "", paragraphs: [""], bullets: [], calloutTip: "" },
    ] as BlogSectionBlock[],
    keyTakeaways: [""],
    safetyDisclaimer:
      "Editorial Safety Notice: This article is provided for general educational and informational purposes only and does not replace professional veterinary advice, diagnosis, or treatment. Always consult a licensed veterinarian regarding your pet's specific health or dietary needs.",
    faqItems: [{ question: "", answer: "" }] as BlogFaqItem[],
    internalLinks: [
      {
        label: "Browse ID-Verified Local Pet Sitters",
        path: "/search",
        context: "Compare background-checked caregivers near you.",
      },
    ] as BlogInternalLink[],
    citations: [] as BlogCitation[],
  };
  const audit = evaluateBlogCompliance(base);
  return {
    id: 0,
    ...base,
    secondaryKeywords: [],
    category: "Pet Care News",
    authorName: "PawShield Editorial Desk",
    readingTimeMin: audit.readingTimeMin,
    wordCount: audit.wordCount,
    socialCaptions: {
      facebook: "",
      twitterThread: "",
      linkedin: "",
      reddit: "",
      instagramTiktok: "",
      whatsapp: "",
    },
    status: "DRAFT",
    sourceTrendId: null,
    adsenseScore: audit.adsenseScore,
    seoScore: audit.seoScore,
    compliancePassed: audit.gatePassed,
    complianceReport: audit,
    viewCount: 0,
    publishedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function AdminMarketingStudioPage() {
  const { user } = useAuth();
  const { addToast: toast } = useToast();

  const apiFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...((init.headers as Record<string, string>) || {}),
      };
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
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [user]
  );

  const [activeTab, setActiveTab] = useState<StudioTab>("radar");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<MarketingStudioOverview | null>(null);

  // Trend Radar controls
  const [scrapeQuery, setScrapeQuery] = useState(TREND_NICHE_PRESETS[0].query);
  const [scrapeRegion, setScrapeRegion] = useState("PH");
  const [selectedSources, setSelectedSources] = useState<TrendSourceType[]>([
    "google_trends",
    "google_news",
    "reddit",
    "gemini_search",
  ]);
  const [scraping, setScraping] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<"ALL" | TrendSourceType>("ALL");
  const [lastScrapeSummary, setLastScrapeSummary] = useState<
    Array<{ source: TrendSourceType; found: number; status: string; note?: string }>
  >([]);

  // Custom Article Forge bar
  const [customTopic, setCustomTopic] = useState("");
  const [customKeyword, setCustomKeyword] = useState("");
  const [customCategory, setCustomCategory] = useState<BlogCategoryKey>("Pet Care News");
  const [generatingForTrendId, setGeneratingForTrendId] = useState<number | "custom" | null>(null);

  // Article Editor state
  const [draft, setDraft] = useState<MarketingBlogPost>(() => createBlankDraft());
  const [savingDraft, setSavingDraft] = useState(false);
  const [optimizingDraft, setOptimizingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Library & Share Kit state
  const [libraryFilter, setLibraryFilter] = useState<"ALL" | "PUBLISHED" | "DRAFT">("ALL");
  const [shareKit, setShareKit] = useState<BlogShareKit | null>(null);
  const [loadingShareKit, setLoadingShareKit] = useState(false);
  const [activeCaptionTab, setActiveCaptionTab] = useState<CaptionPlatformKey>("facebook");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiFetch<MarketingStudioOverview>("/api/v1/admin/marketing-studio/overview");
      setOverview(data);
    } catch (err: any) {
      toast(err?.message || "Failed to load Marketing & SEO Studio", "error");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Live deterministic 14-point compliance report updated on every editor edit
  const liveAudit = useMemo(
    () =>
      evaluateBlogCompliance({
        title: draft.title,
        seoTitle: draft.seoTitle,
        slug: draft.slug,
        metaDescription: draft.metaDescription,
        focusKeyword: draft.focusKeyword,
        excerpt: draft.excerpt,
        coverImageUrl: draft.coverImageUrl,
        coverImageAlt: draft.coverImageAlt,
        sections: draft.sections,
        keyTakeaways: draft.keyTakeaways,
        safetyDisclaimer: draft.safetyDisclaimer,
        faqItems: draft.faqItems,
        internalLinks: draft.internalLinks,
        citations: draft.citations,
      }),
    [draft]
  );

  const copyText = async (text: string, id: string, label = "Copied to clipboard") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast(label, "success");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      toast("Clipboard copy unavailable in this browser context", "error");
    }
  };

  // ---------- TREND RADAR ACTIONS ----------

  const toggleSource = (src: TrendSourceType) => {
    setSelectedSources((prev) => {
      if (prev.includes(src)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== src);
      }
      return [...prev, src];
    });
  };

  const handleScrapeTrends = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!scrapeQuery.trim()) {
      toast("Enter a keyword or niche to scan trends.", "error");
      return;
    }
    setScraping(true);
    try {
      const res = await apiFetch<{
        savedTrends: ScrapedTrendItem[];
        sourceSummary: Array<{ source: TrendSourceType; found: number; status: string; note?: string }>;
      }>("/api/v1/admin/marketing-studio/trends/scrape", {
        method: "POST",
        body: JSON.stringify({
          query: scrapeQuery.trim(),
          region: scrapeRegion,
          sources: selectedSources,
        }),
      });
      setLastScrapeSummary(res.sourceSummary || []);
      toast(
        `Discovered ${res.savedTrends.length} live trend signal(s) across ${selectedSources.length} source(s).`,
        "success"
      );
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Trend scraping failed", "error");
    } finally {
      setScraping(false);
    }
  };

  const handleDismissTrend = async (trendId: number) => {
    try {
      await apiFetch(`/api/v1/admin/marketing-studio/trends/${trendId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "DISMISSED" }),
      });
      setOverview((prev) =>
        prev ? { ...prev, trends: prev.trends.filter((t) => t.id !== trendId) } : prev
      );
    } catch (err: any) {
      toast(err?.message || "Could not dismiss trend", "error");
    }
  };

  const handleGenerateFromTrend = async (trend: ScrapedTrendItem) => {
    setGeneratingForTrendId(trend.id);
    try {
      const res = await apiFetch<{ post: MarketingBlogPost }>(
        "/api/v1/admin/marketing-studio/articles/generate",
        {
          method: "POST",
          body: JSON.stringify({
            trendId: trend.id,
            region: trend.region || scrapeRegion,
          }),
        }
      );
      setDraft(res.post);
      setActiveTab("editor");
      toast("Generated SEO & AdSense-checked draft from live trend.", "success");
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Article generation failed", "error");
    } finally {
      setGeneratingForTrendId(null);
    }
  };

  const handleGenerateCustomArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTopic.trim()) {
      toast("Enter a topic to generate an article.", "error");
      return;
    }
    setGeneratingForTrendId("custom");
    try {
      const res = await apiFetch<{ post: MarketingBlogPost }>(
        "/api/v1/admin/marketing-studio/articles/generate",
        {
          method: "POST",
          body: JSON.stringify({
            topic: customTopic.trim(),
            focusKeyword: customKeyword.trim() || undefined,
            category: customCategory,
            region: scrapeRegion,
          }),
        }
      );
      setDraft(res.post);
      setCustomTopic("");
      setCustomKeyword("");
      setActiveTab("editor");
      toast("SEO article draft created and evaluated against the 14-point gate.", "success");
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Article generation failed", "error");
    } finally {
      setGeneratingForTrendId(null);
    }
  };

  // ---------- EDITOR & PUBLISH GATE ACTIONS ----------

  const handleSaveDraft = async (): Promise<MarketingBlogPost | null> => {
    if (!draft.title.trim()) {
      toast("Enter an article headline before saving.", "error");
      return null;
    }
    setSavingDraft(true);
    try {
      const payload = {
        ...draft,
        slug: draft.slug.trim() || slugifyBlogTitle(draft.seoTitle || draft.title),
      };
      const res = draft.id
        ? await apiFetch<{ post: MarketingBlogPost }>(
            `/api/v1/admin/marketing-studio/articles/${draft.id}`,
            { method: "PUT", body: JSON.stringify(payload) }
          )
        : await apiFetch<{ post: MarketingBlogPost }>("/api/v1/admin/marketing-studio/articles", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setDraft(res.post);
      toast("Article draft saved.", "success");
      await loadOverview(true);
      return res.post;
    } catch (err: any) {
      toast(err?.message || "Failed to save article", "error");
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleAutoOptimize = async () => {
    let targetId = draft.id;
    if (!targetId) {
      const saved = await handleSaveDraft();
      if (!saved) return;
      targetId = saved.id;
    } else {
      const saved = await handleSaveDraft();
      if (!saved) return;
    }

    setOptimizingDraft(true);
    try {
      const res = await apiFetch<{ post: MarketingBlogPost }>(
        `/api/v1/admin/marketing-studio/articles/${targetId}/auto-optimize`,
        { method: "POST" }
      );
      setDraft(res.post);
      if (res.post.compliancePassed) {
        toast("AI optimization complete — all 14 AdSense & SEO checks passed!", "success");
      } else {
        toast(
          `AI repaired draft (${res.post.complianceReport.passedCount}/${res.post.complianceReport.totalCount} checks passing).`,
          "info"
        );
      }
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Auto-optimization failed", "error");
    } finally {
      setOptimizingDraft(false);
    }
  };

  const handlePublish = async () => {
    if (!liveAudit.gatePassed) {
      toast(
        `Cannot publish yet: ${liveAudit.failedCount} AdSense/SEO gate check(s) still failing.`,
        "error"
      );
      return;
    }
    const saved = await handleSaveDraft();
    if (!saved) return;

    setPublishing(true);
    try {
      const res = await apiFetch<{ post: MarketingBlogPost; shareKit: BlogShareKit }>(
        `/api/v1/admin/marketing-studio/articles/${saved.id}/publish`,
        { method: "POST" }
      );
      setDraft(res.post);
      setShareKit(res.shareKit);
      setActiveTab("library");
      toast("Published to /blog & generated tracked UTM share links for all platforms!", "success");
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Publishing blocked by compliance gate", "error");
    } finally {
      setPublishing(false);
    }
  };

  const handleOpenShareKit = async (postId: number) => {
    setLoadingShareKit(true);
    setActiveTab("library");
    try {
      const res = await apiFetch<{ shareKit: BlogShareKit }>(
        `/api/v1/admin/marketing-studio/articles/${postId}/share-kit`
      );
      setShareKit(res.shareKit);
    } catch (err: any) {
      toast(err?.message || "Failed to load Share Kit", "error");
    } finally {
      setLoadingShareKit(false);
    }
  };

  const handleUnpublish = async (postId: number) => {
    try {
      const res = await apiFetch<{ post: MarketingBlogPost }>(
        `/api/v1/admin/marketing-studio/articles/${postId}/unpublish`,
        { method: "POST" }
      );
      if (draft.id === postId) setDraft(res.post);
      if (shareKit?.postId === postId) {
        setShareKit((prev) => (prev ? { ...prev, status: "DRAFT" } : null));
      }
      toast("Article moved back to Draft.", "info");
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Failed to unpublish article", "error");
    }
  };

  const handleDeletePost = async (postId: number) => {
    try {
      await apiFetch(`/api/v1/admin/marketing-studio/articles/${postId}`, {
        method: "DELETE",
      });
      if (draft.id === postId) setDraft(createBlankDraft());
      if (shareKit?.postId === postId) setShareKit(null);
      toast("Article deleted.", "info");
      await loadOverview(true);
    } catch (err: any) {
      toast(err?.message || "Failed to delete article", "error");
    }
  };

  // Editor array helpers
  const updateSection = (idx: number, patch: Partial<BlogSectionBlock>) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const addSection = () => {
    setDraft((prev) => ({
      ...prev,
      sections: [...prev.sections, { heading: "", paragraphs: [""], bullets: [], calloutTip: "" }],
    }));
  };

  const removeSection = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx),
    }));
  };

  const filteredTrends = useMemo(() => {
    const list = overview?.trends || [];
    if (sourceFilter === "ALL") return list;
    return list.filter((t) => t.source === sourceFilter);
  }, [overview?.trends, sourceFilter]);

  const filteredPosts = useMemo(() => {
    const list = overview?.posts || [];
    if (libraryFilter === "ALL") return list;
    return list.filter((p) => p.status === libraryFilter);
  }, [overview?.posts, libraryFilter]);

  const stats = overview?.stats;
  const adsenseChecks = liveAudit.checks.filter((c) => c.group === "adsense");
  const seoChecks = liveAudit.checks.filter((c) => c.group === "seo");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Marketing &amp; SEO Content Engine
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Scrape live search &amp; social trends, synthesize AdSense-safe SEO articles, enforce a 14-point publish gate, and share with tracked UTM links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/blog"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Newspaper className="w-3.5 h-3.5 text-slate-500" />
            View Public Blog
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </Link>
          <a
            href="/rss.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Rss className="w-3.5 h-3.5 text-amber-600" />
            RSS Feed
          </a>
          <button
            type="button"
            onClick={() => {
              setDraft(createBlankDraft());
              setActiveTab("editor");
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Blank Draft
          </button>
          <button
            type="button"
            onClick={() => loadOverview(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* 4-Metric KPI Strip (Flat single-elevation cards, tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Scraped Trend Signals
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {stats?.totalTrends ?? 0}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {stats?.newTrends ?? 0} queued
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Published Blog Articles
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {stats?.publishedArticles ?? 0}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {stats?.draftArticles ?? 0} drafts
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            AdSense &amp; SEO Gate Ready
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums">
              {stats?.gatePassingArticles ?? 0}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              of {stats?.totalArticles ?? 0} articles
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Blog Views &amp; Share Clicks
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-700 tabular-nums">
              {(stats?.totalBlogViews ?? 0).toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              · {(stats?.totalShareClicks ?? 0).toLocaleString()} UTM clicks
            </span>
          </div>
        </div>
      </div>

      {/* Primary Module Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("radar")}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            activeTab === "radar"
              ? "bg-indigo-600 text-white border-indigo-600"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Radar className="w-3.5 h-3.5" />
          1. Trend Radar &amp; Scraper
          <span className="tabular-nums opacity-80">({overview?.trends.length ?? 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("editor")}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            activeTab === "editor"
              ? "bg-indigo-600 text-white border-indigo-600"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          2. Article Studio &amp; AdSense Gate
          <span className="tabular-nums opacity-80">
            ({liveAudit.passedCount}/{liveAudit.totalCount})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("library")}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            activeTab === "library"
              ? "bg-indigo-600 text-white border-indigo-600"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          3. Published Library &amp; Share Kit
          <span className="tabular-nums opacity-80">({overview?.posts.length ?? 0})</span>
        </button>
      </div>

      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          Loading Marketing &amp; SEO Content Engine...
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* TAB 1: TREND RADAR & LIVE SCRAPER                                 */}
      {/* ================================================================= */}
      {activeTab === "radar" && overview && (
        <div className="space-y-6">
          {/* Scraper Controls Panel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Live Search Engine &amp; Social Media Trend Scraper
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scans live Google Trends RSS, Google News RSS, public Reddit threads, and Gemini Live Search across social platforms.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                {overview.connectors.map((c) => (
                  <span key={c.id} className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        c.active ? "bg-emerald-500" : "bg-amber-400"
                      }`}
                    />
                    <span className="font-medium">{c.name.split(" ")[0]}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Quick Niche Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1">
                Niches:
              </span>
              {TREND_NICHE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setScrapeQuery(preset.query)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                    scrapeQuery === preset.query
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleScrapeTrends} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-6 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={scrapeQuery}
                  onChange={(e) => setScrapeQuery(e.target.value)}
                  placeholder="Enter topic, niche, or keyword (e.g., dog travel safety Philippines)..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="lg:col-span-3">
                <select
                  value={scrapeRegion}
                  onChange={(e) => setScrapeRegion(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {TREND_REGIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3">
                <button
                  type="submit"
                  disabled={scraping}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {scraping ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Scanning Live Feeds...
                    </>
                  ) : (
                    <>
                      <Radar className="w-4 h-4" />
                      Scan Live Trends
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Engine toggles */}
            <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sources:
              </span>
              {SOURCE_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedSources.includes(opt.id)}
                    onChange={() => toggleSource(opt.id)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {lastScrapeSummary.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
                <span className="font-semibold text-slate-700">Last Scan:</span>
                {lastScrapeSummary.map((item) => (
                  <span key={item.source} className="text-slate-600 tabular-nums">
                    <strong className="text-slate-900">{item.source.replace("_", " ")}</strong>:{" "}
                    {item.found} found
                    {item.note ? ` (${item.note})` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Direct Custom Topic Article Generator */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-1">
              Quick Custom SEO Article Forge
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Have a specific title or keyword in mind? Generate a complete 1,100+ word AdSense-safe article with verified web citations and social share captions in one step.
            </p>
            <form onSubmit={handleGenerateCustomArticle} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Article topic (e.g., How to Prepare Your Dog for an In-Home Pet Sitter in 2026)"
                className="md:col-span-5 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={customKeyword}
                onChange={(e) => setCustomKeyword(e.target.value)}
                placeholder="Target focus keyword (optional)"
                className="md:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <select
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as BlogCategoryKey)}
                className="md:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {BLOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={generatingForTrendId !== null}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {generatingForTrendId === "custom" ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Writing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate Draft
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Scraped Trend Queue */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Discovered Search &amp; Social Trends ({filteredTrends.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Pick any high-signal trend to synthesize a fully sourced, AdSense-safe SEO article.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(["ALL", "google_trends", "google_news", "reddit", "gemini_search"] as const).map(
                  (src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSourceFilter(src)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                        sourceFilter === src
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {src === "ALL"
                        ? "All"
                        : src === "google_trends"
                        ? "Trends"
                        : src === "google_news"
                        ? "News"
                        : src === "reddit"
                        ? "Reddit"
                        : "Live Search"}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredTrends.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  No scraped trends in queue yet
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Click &ldquo;Scan Live Trends&rdquo; above to pull real-time stories and discussions from Google Trends, Google News, Reddit, and Gemini Live Web Search.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTrends.map((trend) => (
                  <div
                    key={trend.id}
                    className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 font-medium">
                        <span className="font-semibold text-indigo-700">{trend.sourceLabel}</span>
                        <span>·</span>
                        <span>{trend.region}</span>
                        {trend.engagementHint && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">{trend.engagementHint}</span>
                          </>
                        )}
                        {trend.status === "DRAFTED" && (
                          <>
                            <span>·</span>
                            <span className="text-emerald-700 font-semibold">Article Drafted</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {trend.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{trend.summary}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={trend.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        Source
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        disabled={generatingForTrendId !== null}
                        onClick={() => handleGenerateFromTrend(trend)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
                      >
                        {generatingForTrendId === trend.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Generating...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            Create SEO Article
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissTrend(trend.id)}
                        title="Dismiss trend"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ARTICLE STUDIO & 14-POINT ADSENSE/SEO PUBLISH GATE         */}
      {/* ================================================================= */}
      {activeTab === "editor" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols: Structured Editorial & SEO Editor */}
          <div className="lg:col-span-8 space-y-5">
            {/* Core Metadata Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {draft.id ? `Editing Article #${draft.id}` : "New Editorial Draft"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Status: <strong className="text-slate-800">{draft.status}</strong> ·{" "}
                    <span className="tabular-nums">{liveAudit.wordCount.toLocaleString()} words</span> ·{" "}
                    <span className="tabular-nums">{liveAudit.readingTimeMin} min read</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview Article
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Article Headline (H1)
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        title: val,
                        slug: prev.id ? prev.slug : slugifyBlogTitle(val),
                      }));
                    }}
                    placeholder="Write a clear, helpful, non-clickbait headline..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        SEO Title Tag (30–60 chars)
                      </label>
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          draft.seoTitle.length >= 30 && draft.seoTitle.length <= 60
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }`}
                      >
                        {draft.seoTitle.length}/60
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draft.seoTitle}
                      onChange={(e) => setDraft((prev) => ({ ...prev, seoTitle: e.target.value }))}
                      placeholder="Concise SERP title including focus keyword"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      URL Slug (/blog/...)
                    </label>
                    <input
                      type="text"
                      value={draft.slug}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))
                      }
                      placeholder="clean-keyword-url-slug"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Meta Description (120–160 chars)
                    </label>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        draft.metaDescription.length >= 120 && draft.metaDescription.length <= 160
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      {draft.metaDescription.length}/160
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={draft.metaDescription}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, metaDescription: e.target.value }))
                    }
                    placeholder="Clear summary shown in Google search snippets and OpenGraph social cards..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Primary Focus Keyword
                    </label>
                    <input
                      type="text"
                      value={draft.focusKeyword}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, focusKeyword: e.target.value }))
                      }
                      placeholder="e.g., in-home pet sitting"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Blog Category
                    </label>
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          category: e.target.value as BlogCategoryKey,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {BLOG_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Author / Editorial Desk
                    </label>
                    <input
                      type="text"
                      value={draft.authorName}
                      onChange={(e) => setDraft((prev) => ({ ...prev, authorName: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lead Excerpt / Introduction (Include Focus Keyword Naturally)
                  </label>
                  <textarea
                    rows={3}
                    value={draft.excerpt}
                    onChange={(e) => setDraft((prev) => ({ ...prev, excerpt: e.target.value }))}
                    placeholder="Hook readers immediately with a helpful 2–3 sentence overview..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Cover Image & Alt Text */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Editorial Cover Image &amp; OpenGraph Media
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {CURATED_BLOG_COVERS.map((cover) => {
                  const selected = draft.coverImageUrl === cover.url;
                  return (
                    <button
                      key={cover.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          coverImageUrl: cover.url,
                          coverImageAlt:
                            prev.coverImageAlt.length >= 15 ? prev.coverImageAlt : cover.defaultAlt,
                        }))
                      }
                      className={`text-left rounded-lg border overflow-hidden transition-colors ${
                        selected
                          ? "border-indigo-600 ring-2 ring-indigo-600/20"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="aspect-video bg-slate-100 overflow-hidden">
                        <img
                          src={cover.url}
                          alt={cover.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-2 text-[11px] font-semibold text-slate-700 truncate">
                        {cover.label}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cover Image URL
                  </label>
                  <input
                    type="text"
                    value={draft.coverImageUrl}
                    onChange={(e) => setDraft((prev) => ({ ...prev, coverImageUrl: e.target.value }))}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Descriptive Image Alt Text (&gt;= 15 chars)
                  </label>
                  <input
                    type="text"
                    value={draft.coverImageAlt}
                    onChange={(e) => setDraft((prev) => ({ ...prev, coverImageAlt: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Structured H2 Sections */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Article Body Sections (H2 Hierarchy · {draft.sections.length} Sections)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Use 4+ substantive H2 sections for strong readability, SEO depth, and AdSense ad-spacing safety.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSection}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Section
                </button>
              </div>

              <div className="space-y-4">
                {draft.sections.map((sec, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500 tabular-nums">H2 #{idx + 1}</span>
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) => updateSection(idx, { heading: e.target.value })}
                        placeholder="Section heading..."
                        className="flex-1 px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {draft.sections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSection(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          title="Remove section"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Paragraphs (separate paragraphs with a blank line)
                      </label>
                      <textarea
                        rows={5}
                        value={(sec.paragraphs || []).join("\n\n")}
                        onChange={(e) =>
                          updateSection(idx, {
                            paragraphs: e.target.value
                              .split(/\n{2,}/)
                              .map((p) => p.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Key Bullet Points (one per line, optional)
                        </label>
                        <textarea
                          rows={3}
                          value={(sec.bullets || []).join("\n")}
                          onChange={(e) =>
                            updateSection(idx, {
                              bullets: e.target.value
                                .split("\n")
                                .map((b) => b.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Editorial Callout Tip (optional)
                        </label>
                        <textarea
                          rows={3}
                          value={sec.calloutTip || ""}
                          onChange={(e) => updateSection(idx, { calloutTip: e.target.value })}
                          placeholder="Practical tip box highlighted inside this section..."
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Key Takeaways & Safety Disclaimer */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Key Takeaways (one per line)
                </label>
                <textarea
                  rows={3}
                  value={draft.keyTakeaways.join("\n")}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      keyTakeaways: e.target.value
                        .split("\n")
                        .map((k) => k.trim())
                        .filter(Boolean),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Pet-Care &amp; Veterinary Informational Disclaimer (Required for AdSense Safety)
                </label>
                <textarea
                  rows={2}
                  value={draft.safetyDisclaimer}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, safetyDisclaimer: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* FAQs, Internal Links & Verified Citations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* FAQ Builder */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    FAQPage Rich Snippets ({draft.faqItems.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        faqItems: [...prev.faqItems, { question: "", answer: "" }],
                      }))
                    }
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    + Add FAQ
                  </button>
                </div>
                <div className="space-y-3">
                  {draft.faqItems.map((faq, idx) => (
                    <div key={idx} className="p-3 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={faq.question}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              faqItems: prev.faqItems.map((f, i) =>
                                i === idx ? { ...f, question: e.target.value } : f
                              ),
                            }))
                          }
                          placeholder="Question..."
                          className="flex-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              faqItems: prev.faqItems.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={faq.answer}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            faqItems: prev.faqItems.map((f, i) =>
                              i === idx ? { ...f, answer: e.target.value } : f
                            ),
                          }))
                        }
                        placeholder="Clear factual answer (>= 25 chars)..."
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Citations & Internal Links */}
              <div className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Verified External Citations ({draft.citations.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          citations: [...prev.citations, { title: "", url: "", publisher: "" }],
                        }))
                      }
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      + Add Source
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {draft.citations.map((cit, idx) => (
                      <div key={idx} className="p-2.5 border border-slate-200 rounded-lg space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={cit.title}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                citations: prev.citations.map((c, i) =>
                                  i === idx ? { ...c, title: e.target.value } : c
                                ),
                              }))
                            }
                            placeholder="Source title (e.g., ASPCA Safety Guide)"
                            className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded-md"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                citations: prev.citations.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="url"
                          value={cit.url}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              citations: prev.citations.map((c, i) =>
                                i === idx ? { ...c, url: e.target.value } : c
                              ),
                            }))
                          }
                          placeholder="https://..."
                          className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Internal Marketplace Links ({draft.internalLinks.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          internalLinks: [
                            ...prev.internalLinks,
                            { label: "Find Verified Sitters Near You", path: "/search", context: "" },
                          ],
                        }))
                      }
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      + Add Link
                    </button>
                  </div>
                  <div className="space-y-2">
                    {draft.internalLinks.map((lnk, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={lnk.label}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              internalLinks: prev.internalLinks.map((l, i) =>
                                i === idx ? { ...l, label: e.target.value } : l
                              ),
                            }))
                          }
                          placeholder="Anchor text"
                          className="flex-1 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                        <select
                          value={lnk.path}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              internalLinks: prev.internalLinks.map((l, i) =>
                                i === idx ? { ...l, path: e.target.value } : l
                              ),
                            }))
                          }
                          className="px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                        >
                          {INTERNAL_PATH_SUGGESTIONS.map((opt) => (
                            <option key={opt.path} value={opt.path}>
                              {opt.path}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              internalLinks: prev.internalLinks.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Cols: Sticky 14-Point Strict AdSense & SEO Publish Gate */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    AdSense &amp; SEO Publish Gate
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    All 14 safety &amp; ranking checks must pass before publishing live.
                  </p>
                </div>
                {liveAudit.gatePassed ? (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0" />
                )}
              </div>

              {/* Dual Score Readout */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    AdSense Safety
                  </div>
                  <div
                    className={`text-xl font-bold tabular-nums mt-0.5 ${
                      liveAudit.adsenseScore === 100 ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {liveAudit.adsenseScore}%
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Technical SEO
                  </div>
                  <div
                    className={`text-xl font-bold tabular-nums mt-0.5 ${
                      liveAudit.seoScore === 100 ? "text-emerald-700" : "text-indigo-700"
                    }`}
                  >
                    {liveAudit.seoScore}%
                  </div>
                </div>
              </div>

              {/* Gate Status Banner */}
              <div
                className={`p-3 rounded-lg border text-xs font-medium flex items-start gap-2 ${
                  liveAudit.gatePassed
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                {liveAudit.gatePassed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <span>
                  {liveAudit.gatePassed
                    ? "Gate passed (14/14). This article is safe for Google AdSense and ready to rank."
                    : `Publishing locked: ${liveAudit.failedCount} of ${liveAudit.totalCount} check(s) require attention.`}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={publishing || !liveAudit.gatePassed}
                  onClick={handlePublish}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 rounded-lg transition-colors"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Publishing &amp; Generating UTM Links...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      {draft.status === "PUBLISHED"
                        ? "Update Live Published Article"
                        : "Publish to Blog & News"}
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={savingDraft}
                    onClick={handleSaveDraft}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    {savingDraft ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={optimizingDraft || liveAudit.gatePassed}
                    onClick={handleAutoOptimize}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {optimizingDraft ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Fixing...
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-3.5 h-3.5" />
                        AI Auto-Fix
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Checklist Details */}
              <div className="space-y-3 pt-2 border-t border-slate-100 max-h-[460px] overflow-y-auto pr-1">
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Google AdSense Policy Safety (6)
                  </h4>
                  <ul className="space-y-2">
                    {adsenseChecks.map((chk) => (
                      <li
                        key={chk.id}
                        className={`p-2.5 rounded-lg border text-xs ${
                          chk.passed
                            ? "bg-white border-slate-200"
                            : "bg-rose-50/60 border-rose-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex items-start gap-1.5 font-semibold text-slate-800">
                            {chk.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                            )}
                            {chk.label}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                            {chk.currentValue}
                          </span>
                        </div>
                        {!chk.passed && (
                          <p className="text-[11px] text-rose-800 mt-1 pl-5">{chk.fixHint}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Technical SEO &amp; Ranking Readiness (8)
                  </h4>
                  <ul className="space-y-2">
                    {seoChecks.map((chk) => (
                      <li
                        key={chk.id}
                        className={`p-2.5 rounded-lg border text-xs ${
                          chk.passed
                            ? "bg-white border-slate-200"
                            : "bg-amber-50/70 border-amber-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex items-start gap-1.5 font-semibold text-slate-800">
                            {chk.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            )}
                            {chk.label}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                            {chk.currentValue}
                          </span>
                        </div>
                        {!chk.passed && (
                          <p className="text-[11px] text-amber-900 mt-1 pl-5">{chk.fixHint}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: PUBLISHED LIBRARY & MULTI-PLATFORM SHARE KIT               */}
      {/* ================================================================= */}
      {activeTab === "library" && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Articles Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Blog &amp; News Articles ({filteredPosts.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {(["ALL", "PUBLISHED", "DRAFT"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setLibraryFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                      libraryFilter === st
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {st === "ALL" ? "All" : st === "PUBLISHED" ? "Published" : "Drafts"}
                  </button>
                ))}
              </div>
            </div>

            {filteredPosts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">No articles yet</p>
                <p className="text-xs text-slate-500">
                  Generate your first article from the Trend Radar tab or click &ldquo;New Blank Draft&rdquo;.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPosts.map((post) => (
                  <div
                    key={post.id}
                    className={`p-4 sm:px-5 space-y-2.5 transition-colors ${
                      shareKit?.postId === post.id ? "bg-indigo-50/40" : "hover:bg-slate-50/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-slate-500">
                          <span
                            className={`font-bold ${
                              post.status === "PUBLISHED" ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {post.status}
                          </span>
                          <span>·</span>
                          <span>{post.category}</span>
                          <span>·</span>
                          <span className="tabular-nums">{post.wordCount.toLocaleString()} words</span>
                          <span>·</span>
                          <span className="tabular-nums">{post.viewCount.toLocaleString()} views</span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 mt-1 leading-snug">
                          {post.title}
                        </h3>
                        <p className="text-xs text-slate-500 font-mono mt-0.5">/blog/{post.slug}</p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-xs font-bold text-slate-800">
                          AdSense {post.adsenseScore}% · SEO {post.seoScore}%
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            post.compliancePassed ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {post.compliancePassed
                            ? "14/14 Gate Passed"
                            : `${post.complianceReport.failedCount} check(s) pending`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(post);
                          setActiveTab("editor");
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        Edit &amp; Audit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenShareKit(post.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg"
                      >
                        <Share2 className="w-3 h-3" />
                        Share Kit &amp; UTMs
                      </button>
                      {post.status === "PUBLISHED" && (
                        <>
                          <Link
                            to={`/blog/${post.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                          >
                            Live Post
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleUnpublish(post.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-amber-700"
                          >
                            Unpublish
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        className="ml-auto p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title="Delete article"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right 5 Cols: Multi-Platform Share Kit, OG Card Preview & Platform Captions */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Multi-Platform Share Kit &amp; OG Preview
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tracked UTM short links, social share triggers, OpenGraph card preview, and ready-to-post captions.
              </p>
            </div>

            {loadingShareKit ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                Building tracked UTM links &amp; share kit...
              </div>
            ) : !shareKit ? (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-1.5 px-4">
                <Share2 className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Select &ldquo;Share Kit &amp; UTMs&rdquo; on any article
                </p>
                <p className="text-xs text-slate-500">
                  Preview how your article looks on Facebook, X, LinkedIn, Reddit, WhatsApp, Pinterest, Telegram, and Email.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Live OpenGraph / Twitter Card Preview */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Social OpenGraph / X Card Preview
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                    <div className="aspect-video bg-slate-200 overflow-hidden">
                      <img
                        src={shareKit.coverImageUrl}
                        alt={shareKit.coverImageAlt}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3 bg-white border-t border-slate-200 space-y-1">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Globe className="w-3 h-3" />
                        <span className="truncate">{shareKit.canonicalUrl}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 line-clamp-2">
                        {shareKit.seoTitle || shareKit.title}
                      </div>
                      <div className="text-xs text-slate-600 line-clamp-2">
                        {shareKit.metaDescription}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Canonical URL copy */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareKit.canonicalUrl}
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(shareKit.canonicalUrl, "canonical", "Canonical URL copied")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    {copiedId === "canonical" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>

                {/* Per-Platform UTM Tracked Links & Direct Share Buttons */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Tracked UTM Share Links (/go/:code)
                    </span>
                    <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                      {shareKit.totalTrackedClicks} total clicks
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {shareKit.platformLinks.map((lnk) => (
                      <div
                        key={lnk.platform}
                        className="px-3 py-2 bg-white flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">{lnk.platformLabel}</div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {lnk.shortUrl}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-slate-500 tabular-nums mr-1">
                            {lnk.clickCount} clicks
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(lnk.shortUrl, `utm-${lnk.platform}`, `${lnk.platformLabel} UTM link copied`)
                            }
                            className="p-1.5 text-slate-600 hover:text-indigo-700 border border-slate-200 rounded-md hover:bg-slate-50"
                            title="Copy tracked short link"
                          >
                            {copiedId === `utm-${lnk.platform}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <a
                            href={lnk.shareActionUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md"
                          >
                            Share
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Platform-Tailored Captions */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Platform-Tailored Promotion Captions
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CAPTION_TABS.map((ct) => (
                      <button
                        key={ct.key}
                        type="button"
                        onClick={() => setActiveCaptionTab(ct.key)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                          activeCaptionTab === ct.key
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {ct.label}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const currentTab = CAPTION_TABS.find((t) => t.key === activeCaptionTab)!;
                    const captionBody = shareKit.captions[activeCaptionTab] || "";
                    const matchedPlatformKey =
                      activeCaptionTab === "twitterThread"
                        ? "x"
                        : activeCaptionTab === "instagramTiktok"
                        ? "facebook"
                        : activeCaptionTab;
                    const matchedLink =
                      shareKit.platformLinks.find((l) => l.platform === matchedPlatformKey)
                        ?.shortUrl || shareKit.canonicalUrl;
                    const fullCopyWithLink = `${captionBody}\n\n${matchedLink}`;

                    return (
                      <div className="space-y-2">
                        <p className="text-[11px] text-slate-500">{currentTab.hint}</p>
                        <textarea
                          rows={5}
                          readOnly
                          value={captionBody}
                          className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 leading-relaxed"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(fullCopyWithLink, `cap-${activeCaptionTab}`, `${currentTab.label} caption + UTM link copied`)
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                          >
                            {copiedId === `cap-${activeCaptionTab}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            Copy Caption + Tracked Link
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Editorial Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-y-auto border border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                <span className="text-sm font-bold text-slate-900">Public Blog Layout Preview</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 sm:p-8 space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">
                  {draft.category} · {liveAudit.readingTimeMin} min read
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
                  {draft.title || "Untitled Article"}
                </h1>
                <p className="text-base text-slate-600 leading-relaxed">{draft.excerpt}</p>
              </div>
              {draft.coverImageUrl && (
                <div className="aspect-video rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  <img
                    src={draft.coverImageUrl}
                    alt={draft.coverImageAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              {draft.sections.map((sec, i) => (
                <section key={i} className="space-y-3">
                  <h2 className="text-xl font-bold text-slate-900">{sec.heading}</h2>
                  {sec.paragraphs.map((p, pi) => (
                    <p key={pi} className="text-sm text-slate-700 leading-7">
                      {p}
                    </p>
                  ))}
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
                      {sec.bullets.map((b, bi) => (
                        <li key={bi}>{b}</li>
                      ))}
                    </ul>
                  )}
                  {sec.calloutTip && (
                    <div className="p-4 rounded-lg bg-slate-50 border-l-4 border-indigo-600 text-xs text-slate-700">
                      <strong className="text-slate-900">Tip:</strong> {sec.calloutTip}
                    </div>
                  )}
                </section>
              ))}
              {draft.safetyDisclaimer && (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {draft.safetyDisclaimer}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
