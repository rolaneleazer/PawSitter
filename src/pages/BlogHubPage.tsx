import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, BookOpen, Newspaper, Rss, Search } from "lucide-react";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { useAuth } from "../lib/AuthContext";
import {
  BLOG_CATEGORIES,
  CURATED_BLOG_COVERS,
  type MarketingBlogPost,
} from "../lib/marketingStudioTypes";

function formatEditorialDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function BlogHubPage() {
  const { siteConfig } = useSiteConfig();
  const { dbUser } = useAuth();
  const { theme, global } = siteConfig;
  const isAdmin = dbUser?.role === "ADMIN";

  const [posts, setPosts] = useState<MarketingBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    let active = true;
    const brand = global.siteName || "PawShield";
    document.title = `Blog & Pet Care News | ${brand}`;

    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/public/blog?limit=40");
        if (res.ok) {
          const data = await res.json();
          if (active) setPosts(Array.isArray(data.posts) ? data.posts : []);
        }
      } catch {
        // graceful empty state
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [global.siteName]);

  const filteredPosts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return posts.filter((p) => {
      if (selectedCategory !== "ALL" && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        p.focusKeyword.toLowerCase().includes(q)
      );
    });
  }, [posts, selectedCategory, searchTerm]);

  const leadPost = filteredPosts[0] || null;
  const restPosts = filteredPosts.slice(1);

  return (
    <div className="min-h-screen" style={{ backgroundColor: theme.canvasBg }}>
      {/* Editorial Masthead */}
      <section className="border-b bg-white" style={{ borderColor: theme.borderColor }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div
                className="text-xs font-bold uppercase tracking-widest"
                style={{ color: theme.brandPrimary }}
              >
                {global.siteName} Editorial · Blog &amp; News
              </div>
              <h1
                className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight"
                style={{ color: theme.textPrimary, textWrap: "balance" as any }}
              >
                Pet Care News, Safety Advisories &amp; Sitter Insights
              </h1>
              <p className="text-base leading-relaxed" style={{ color: theme.textMuted }}>
                Timely reporting, seasonal wellness checklists, and practical guidance for modern dog and cat parents.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/guides"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border rounded-lg hover:bg-slate-50 transition-colors"
                style={{ borderColor: theme.borderColor, color: theme.textPrimary }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Pet Care Guides
              </Link>
              <a
                href="/rss.xml"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border rounded-lg hover:bg-slate-50 transition-colors"
                style={{ borderColor: theme.borderColor, color: theme.textPrimary }}
              >
                <Rss className="w-3.5 h-3.5 text-amber-600" />
                RSS Feed
              </a>
              {isAdmin && (
                <Link
                  to="/admin/marketing-studio"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: theme.brandPrimary }}
                >
                  Open Marketing Studio
                </Link>
              )}
            </div>
          </div>

          {/* Search & Category Navigation */}
          <div className="mt-8 pt-6 border-t flex flex-col md:flex-row md:items-center justify-between gap-4" style={{ borderColor: theme.borderColor }}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={`pb-1 border-b-2 transition-colors ${
                  selectedCategory === "ALL"
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                All Stories
              </button>
              {BLOG_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`pb-1 border-b-2 transition-colors ${
                    selectedCategory === cat
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-64 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search stories..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-12">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse">
                <div className="aspect-video bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-3 bg-slate-200 rounded w-1/3" />
                  <div className="h-5 bg-slate-200 rounded w-5/6" />
                  <div className="h-3 bg-slate-200 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : !leadPost ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
            <Newspaper className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                {searchTerm || selectedCategory !== "ALL"
                  ? "No matching stories found"
                  : "Fresh Pet Care Stories Coming Soon"}
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {isAdmin
                  ? "Use the Marketing & SEO Studio to scrape live trends and publish your first AdSense-compliant blog post."
                  : "Explore our verified pet care guides or browse background-checked neighborhood sitters while new stories publish."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isAdmin ? (
                <Link
                  to="/admin/marketing-studio"
                  className="px-4 py-2.5 text-xs font-semibold text-white rounded-lg"
                  style={{ backgroundColor: theme.brandPrimary }}
                >
                  Publish First Story in Studio
                </Link>
              ) : (
                <>
                  <Link
                    to="/guides"
                    className="px-4 py-2.5 text-xs font-semibold text-white rounded-lg"
                    style={{ backgroundColor: theme.brandPrimary }}
                  >
                    Read Pet Care Guides
                  </Link>
                  <Link
                    to="/search"
                    className="px-4 py-2.5 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                  >
                    Find a Verified Sitter
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Featured Lead Story (Asymmetric 2-Column Editorial Split) */}
            <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
              <Link
                to={`/blog/${leadPost.slug}`}
                className="lg:col-span-7 aspect-video lg:aspect-auto bg-slate-100 overflow-hidden block group"
              >
                <img
                  src={leadPost.coverImageUrl || CURATED_BLOG_COVERS[0].url}
                  alt={leadPost.coverImageAlt || leadPost.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </Link>
              <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                    <span className="font-bold" style={{ color: theme.brandPrimary }}>
                      {leadPost.category}
                    </span>
                    <span>·</span>
                    <span>{formatEditorialDate(leadPost.publishedAt || leadPost.createdAt)}</span>
                    <span>·</span>
                    <span className="tabular-nums">{leadPost.readingTimeMin} min read</span>
                  </div>
                  <Link to={`/blog/${leadPost.slug}`} className="block group">
                    <h2
                      className="text-2xl font-bold text-slate-900 group-hover:underline leading-snug"
                      style={{ textWrap: "balance" as any }}
                    >
                      {leadPost.title}
                    </h2>
                  </Link>
                  <p className="text-sm text-slate-600 leading-relaxed line-clamp-4">
                    {leadPost.excerpt}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <span className="text-xs font-medium text-slate-500">{leadPost.authorName}</span>
                  <Link
                    to={`/blog/${leadPost.slug}`}
                    className="inline-flex items-center gap-1 text-xs font-bold hover:underline"
                    style={{ color: theme.brandPrimary }}
                  >
                    Read Full Story
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </article>

            {/* Remaining Stories Grid */}
            {restPosts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {restPosts.map((post) => (
                  <article
                    key={post.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <Link
                      to={`/blog/${post.slug}`}
                      className="aspect-video bg-slate-100 overflow-hidden block group"
                    >
                      <img
                        src={post.coverImageUrl || CURATED_BLOG_COVERS[0].url}
                        alt={post.coverImageAlt || post.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </Link>
                    <div className="p-5 flex flex-col flex-1 justify-between space-y-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
                          <span className="font-bold" style={{ color: theme.brandPrimary }}>
                            {post.category}
                          </span>
                          <span>·</span>
                          <span>{formatEditorialDate(post.publishedAt || post.createdAt)}</span>
                          <span>·</span>
                          <span className="tabular-nums">{post.readingTimeMin} min</span>
                        </div>
                        <Link to={`/blog/${post.slug}`} className="block group">
                          <h3 className="text-base font-bold text-slate-900 group-hover:underline leading-snug">
                            {post.title}
                          </h3>
                        </Link>
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                          {post.excerpt}
                        </p>
                      </div>
                      <Link
                        to={`/blog/${post.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-bold pt-3 border-t border-slate-100 hover:underline"
                        style={{ color: theme.brandPrimary }}
                      >
                        Read Article
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
