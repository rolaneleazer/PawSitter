import { useState, useEffect } from "react";
import { Link } from "react-router";
import {
  Search,
  ShieldCheck,
  BookOpen,
  Clock,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Eye,
} from "lucide-react";
import { AdSenseUnit } from "../components/AdSenseUnit";
import { useSiteConfig } from "../lib/SiteConfigContext";

interface ArticleSummary {
  id: number;
  slug: string;
  title: string;
  meta_description: string;
  category: string;
  target_keywords: string[];
  author_name: string;
  read_time_minutes: number;
  ai_direct_answer: string;
  key_takeaways: string[];
  view_count: number;
  published_at: string;
}

const CATEGORIES = [
  { id: "ALL", label: "All Guides" },
  { id: "SAFETY_AND_ESCROW", label: "Safety & Escrow" },
  { id: "PRICING_AND_RATES", label: "Rates & Pricing" },
  { id: "SITTER_GUIDE", label: "Caregiver Handbooks" },
  { id: "DOG_BOARDING", label: "Dog Boarding" },
  { id: "CAT_SITTING", label: "Cat Sitting" },
];

export function GuidesKnowledgeHubPage() {
  const { siteConfig } = useSiteConfig();
  const page = siteConfig.pages.guides;
  const theme = siteConfig.theme;

  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [totalCount, setTotalCount] = useState(0);

  const loadArticles = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeCategory !== "ALL") params.set("category", activeCategory);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const res = await fetch(`/api/seo-content/public/articles?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setArticles(data.articles || []);
        setTotalCount(data.total || 0);
      }
    } catch (err) {
      console.error("Failed to load guides:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadArticles();
  }, [activeCategory]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadArticles();
  };

  const featuredArticle = articles.length > 0 ? articles[0] : null;
  const standardArticles = articles.length > 0 ? articles.slice(1) : [];

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <nav className="flex items-center gap-2 text-xs font-medium" style={{ color: theme.textMuted }}>
          <Link to="/" className="hover:underline">Home</Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <span className="font-semibold" style={{ color: theme.textPrimary }}>{page.label}</span>
        </nav>

        {/* Hero Header */}
        <div
          className="rounded-3xl p-6 sm:p-10 shadow-lg relative overflow-hidden"
          style={{
            backgroundColor: page.heroBgColor || "#0F172A",
            color: page.heroTextColor || "#FFFFFF",
          }}
        >
          <div className="relative z-10 max-w-2xl space-y-4">
            {page.kicker && (
              <p className="text-xs font-bold uppercase tracking-wider text-teal-300">
                {page.kicker}
              </p>
            )}

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              {page.headline}
            </h1>

            <p className="text-sm sm:text-base leading-relaxed opacity-90">
              {page.subheadline}
            </p>

            <form onSubmit={handleSearchSubmit} className="pt-2 flex items-center gap-2 max-w-lg">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search pet care tips, daily rates, dog boarding..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 font-bold text-sm rounded-xl transition-opacity hover:opacity-90 shrink-0"
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
              >
                Search
              </button>
            </form>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors border"
                style={
                  active
                    ? {
                        backgroundColor: theme.primaryBtnBg,
                        color: theme.primaryBtnText,
                        borderColor: theme.primaryBtnBg,
                      }
                    : {
                        backgroundColor: theme.surfaceBg,
                        color: theme.textMuted,
                        borderColor: theme.borderColor,
                      }
                }
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <AdSenseUnit format="horizontal" className="my-4" />

        {/* Featured Guide */}
        {featuredArticle && (
          <div
            className="rounded-3xl p-6 sm:p-8 border shadow-xs hover:shadow-md transition-shadow"
            style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="px-2.5 py-1 rounded-md font-bold"
                    style={{ backgroundColor: theme.sectionAltBg, color: theme.brandPrimary }}
                  >
                    Featured Guide
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-semibold">
                    {featuredArticle.category.replace(/_/g, " ")}
                  </span>
                  <span className="flex items-center gap-1 text-slate-500 font-medium">
                    <Clock className="w-3.5 h-3.5" />
                    {featuredArticle.read_time_minutes} min read
                  </span>
                  <span className="flex items-center gap-1 text-slate-500 font-medium">
                    <Eye className="w-3.5 h-3.5" />
                    {featuredArticle.view_count || 128} reads
                  </span>
                </div>

                <Link to={`/guides/${featuredArticle.slug}`}>
                  <h2 className="text-xl sm:text-2xl font-extrabold hover:opacity-80 transition-opacity leading-snug" style={{ color: theme.textPrimary }}>
                    {featuredArticle.title}
                  </h2>
                </Link>

                <p className="text-sm leading-relaxed" style={{ color: theme.textMuted }}>
                  {featuredArticle.meta_description}
                </p>

                <div
                  className="border rounded-2xl p-4 text-xs space-y-1.5"
                  style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
                >
                  <p className="font-bold" style={{ color: theme.brandPrimary }}>
                    Quick Care Summary:
                  </p>
                  <p className="leading-relaxed font-medium" style={{ color: theme.textPrimary }}>
                    {featuredArticle.ai_direct_answer}
                  </p>
                </div>

                <div className="pt-2">
                  <Link
                    to={`/guides/${featuredArticle.slug}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 font-bold text-xs rounded-xl transition-opacity hover:opacity-90"
                    style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
                  >
                    <span>Read Full Guide</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              <div
                className="lg:col-span-4 rounded-2xl p-5 border space-y-3"
                style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
              >
                <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: theme.textMuted }}>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Key Takeaways</span>
                </h3>
                <ul className="space-y-2 text-xs" style={{ color: theme.textPrimary }}>
                  {(featuredArticle.key_takeaways || []).slice(0, 3).map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: theme.brandPrimary }} />
                      <span className="leading-snug">{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Article Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold" style={{ color: theme.textPrimary }}>
              {page.sectionTitle ||
                (activeCategory === "ALL"
                  ? "All Pet Care Articles"
                  : CATEGORIES.find((c) => c.id === activeCategory)?.label)}
            </h2>
            <span className="text-xs font-semibold tabular-nums" style={{ color: theme.textMuted }}>
              {totalCount} guides
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="bg-white rounded-2xl p-6 border border-slate-200 animate-pulse space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                  <div className="h-6 bg-slate-200 rounded w-3/4" />
                  <div className="h-16 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : standardArticles.length === 0 && !featuredArticle ? (
            <div
              className="rounded-2xl p-12 text-center border space-y-3"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              <BookOpen className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No guides match that search</h3>
              <p className="text-xs text-slate-500">Try choosing another category or clearing your search keywords.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {standardArticles.map((art) => (
                <div
                  key={art.id}
                  className="rounded-2xl p-6 border shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
                  style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                        {art.category.replace(/_/g, " ")}
                      </span>
                      <span className="flex items-center gap-1 text-slate-500 font-medium">
                        <Clock className="w-3.5 h-3.5" />
                        {art.read_time_minutes} min read
                      </span>
                    </div>

                    <Link to={`/guides/${art.slug}`}>
                      <h3 className="text-base font-bold hover:opacity-80 transition-opacity leading-snug" style={{ color: theme.textPrimary }}>
                        {art.title}
                      </h3>
                    </Link>

                    <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: theme.textMuted }}>
                      {art.meta_description}
                    </p>

                    <div
                      className="p-3 rounded-xl border text-[11px]"
                      style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor, color: theme.textMuted }}
                    >
                      <span className="font-semibold block mb-0.5" style={{ color: theme.textPrimary }}>
                        Quick Care Tip:
                      </span>
                      {art.ai_direct_answer}
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t flex items-center justify-between text-xs" style={{ borderColor: theme.borderColor }}>
                    <span style={{ color: theme.textMuted }}>
                      By {art.author_name || "PawShield Care Team"}
                    </span>
                    <Link
                      to={`/guides/${art.slug}`}
                      className="font-bold flex items-center gap-1 hover:underline"
                      style={{ color: theme.brandPrimary }}
                    >
                      <span>Read Guide</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Helpful CTA Banner */}
        <div
          className="rounded-2xl p-6 border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
        >
          <div className="space-y-1">
            <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
              <ShieldCheck className="w-4 h-4" style={{ color: theme.brandPrimary }} />
              <span>{page.bodyTitle}</span>
            </h3>
            <p className="text-xs" style={{ color: theme.textMuted }}>
              {page.bodyContent}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to={page.primaryBtnUrl || "/search"}
              className="px-4 py-2 font-bold text-xs rounded-xl whitespace-nowrap"
              style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
            >
              {page.primaryBtnText || "Find a Verified Sitter"}
            </Link>
            <Link
              to={page.secondaryBtnUrl || "/contact"}
              className="px-4 py-2 font-bold text-xs rounded-xl border whitespace-nowrap"
              style={{
                backgroundColor: theme.secondaryBtnBg,
                color: theme.secondaryBtnText,
                borderColor: theme.secondaryBtnBorder,
              }}
            >
              {page.secondaryBtnText || "Contact Support"}
            </Link>
          </div>
        </div>

        <AdSenseUnit format="horizontal" className="my-6" />
      </div>
    </div>
  );
}
