import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { useToast } from "../components/ToastContext";
import {
  CURATED_BLOG_COVERS,
  type MarketingBlogPost,
} from "../lib/marketingStudioTypes";

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href: string) {
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function formatEditorialDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function BlogPostDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { siteConfig } = useSiteConfig();
  const { addToast: toast } = useToast();
  const { theme, global } = siteConfig;

  const [post, setPost] = useState<MarketingBlogPost | null>(null);
  const [related, setRelated] = useState<MarketingBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!slug) return;
      setLoading(true);
      setNotFound(false);
      try {
        const res = await fetch(`/api/public/blog/${encodeURIComponent(slug)}`);
        if (!res.ok) {
          if (active) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (active) {
          setPost(data.post || null);
          setRelated(Array.isArray(data.related) ? data.related : []);
        }
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [slug]);

  // Update per-article SEO metadata & BlogPosting + FAQPage + BreadcrumbList JSON-LD
  useEffect(() => {
    if (!post) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const canonicalUrl = `${origin}/blog/${post.slug}`;
    const siteName = global.siteName || "PawShield";
    const ogImage = post.coverImageUrl.startsWith("http")
      ? post.coverImageUrl
      : `${origin}${post.coverImageUrl || CURATED_BLOG_COVERS[0].url}`;
    const pageTitle = post.seoTitle || post.title;
    const pageDesc = post.metaDescription || post.excerpt;

    document.title = pageTitle;
    upsertMeta("name", "description", pageDesc);
    upsertMeta("name", "robots", "index, follow");
    upsertMeta("property", "og:type", "article");
    upsertMeta("property", "og:site_name", siteName);
    upsertMeta("property", "og:title", pageTitle);
    upsertMeta("property", "og:description", pageDesc);
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:image", ogImage);
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", pageTitle);
    upsertMeta("name", "twitter:description", pageDesc);
    upsertMeta("name", "twitter:image", ogImage);
    upsertCanonical(canonicalUrl);

    const existing = document.getElementById("pawshield-blog-jsonld");
    if (existing) existing.remove();

    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "BlogPosting",
          headline: post.title,
          description: pageDesc,
          image: ogImage,
          author: { "@type": "Organization", name: post.authorName || siteName },
          publisher: {
            "@type": "Organization",
            name: siteName,
            logo: { "@type": "ImageObject", url: `${origin}/favicon.svg` },
          },
          datePublished: post.publishedAt || post.createdAt,
          dateModified: post.updatedAt,
          mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
          wordCount: post.wordCount,
          articleSection: post.category,
          keywords: [post.focusKeyword, ...post.secondaryKeywords].filter(Boolean).join(", "),
        },
        ...(post.faqItems.length > 0
          ? [
              {
                "@type": "FAQPage",
                mainEntity: post.faqItems.map((faq) => ({
                  "@type": "Question",
                  name: faq.question,
                  acceptedAnswer: { "@type": "Answer", text: faq.answer },
                })),
              },
            ]
          : []),
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
            { "@type": "ListItem", position: 2, name: "Blog & News", item: `${origin}/blog` },
            { "@type": "ListItem", position: 3, name: post.title, item: canonicalUrl },
          ],
        },
      ],
    };

    const script = document.createElement("script");
    script.id = "pawshield-blog-jsonld";
    script.type = "application/ld+json";
    script.text = JSON.stringify(graph);
    document.head.appendChild(script);

    return () => {
      const cleanup = document.getElementById("pawshield-blog-jsonld");
      if (cleanup) cleanup.remove();
    };
  }, [post, global.siteName]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 space-y-6 animate-pulse">
        <div className="h-4 bg-slate-200 rounded w-1/3" />
        <div className="h-10 bg-slate-200 rounded w-5/6" />
        <div className="aspect-video bg-slate-200 rounded-2xl" />
        <div className="space-y-3">
          <div className="h-4 bg-slate-200 rounded w-full" />
          <div className="h-4 bg-slate-200 rounded w-11/12" />
          <div className="h-4 bg-slate-200 rounded w-4/5" />
        </div>
      </div>
    );
  }

  if (notFound || !post) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Article Not Found</h1>
        <p className="text-sm text-slate-600">
          This article may have been moved or unpublished. Browse our latest pet care news instead.
        </p>
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white rounded-lg"
          style={{ backgroundColor: theme.brandPrimary }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Blog &amp; News
        </Link>
      </div>
    );
  }

  const shareOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const canonicalUrl = `${shareOrigin}/blog/${post.slug}`;
  const shareEncUrl = encodeURIComponent(canonicalUrl);
  const shareEncTitle = encodeURIComponent(post.title);
  const shareButtons = [
    {
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${shareEncUrl}`,
    },
    {
      label: "X",
      href: `https://twitter.com/intent/tweet?text=${shareEncTitle}&url=${shareEncUrl}`,
    },
    {
      label: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${shareEncUrl}`,
    },
    {
      label: "Reddit",
      href: `https://www.reddit.com/submit?url=${shareEncUrl}&title=${shareEncTitle}`,
    },
    {
      label: "WhatsApp",
      href: `https://api.whatsapp.com/send?text=${encodeURIComponent(`${post.title} — ${canonicalUrl}`)}`,
    },
    {
      label: "Email",
      href: `mailto:?subject=${shareEncTitle}&body=${encodeURIComponent(`${post.title}\n\n${post.metaDescription}\n\n${canonicalUrl}`)}`,
    },
  ];

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      toast("Article link copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Could not copy link", "error");
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <article className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
          <Link to="/" className="hover:underline">
            Home
          </Link>
          <span>/</span>
          <Link to="/blog" className="hover:underline">
            Blog &amp; News
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-800">{post.category}</span>
        </nav>

        {/* Headline & Typographic Byline */}
        <header className="space-y-4">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight"
            style={{ textWrap: "balance" as any }}
          >
            {post.title}
          </h1>
          <p className="text-lg text-slate-600 leading-relaxed">{post.excerpt}</p>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-semibold text-slate-900">{post.authorName}</span>
              <span>·</span>
              <time dateTime={post.publishedAt || post.createdAt}>
                {formatEditorialDate(post.publishedAt || post.createdAt)}
              </time>
              <span>·</span>
              <span className="tabular-nums">{post.readingTimeMin} min read</span>
            </div>

            {/* Multi-Platform Share Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
                <Share2 className="w-3.5 h-3.5" />
                Share:
              </span>
              {shareButtons.map((btn) => (
                <a
                  key={btn.label}
                  href={btn.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
                >
                  {btn.label}
                </a>
              ))}
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </header>

        {/* Cover Image */}
        <figure className="space-y-2">
          <div className="aspect-video rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
            <img
              src={post.coverImageUrl || CURATED_BLOG_COVERS[0].url}
              alt={post.coverImageAlt || post.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          {post.coverImageAlt && (
            <figcaption className="text-xs text-slate-500">{post.coverImageAlt}</figcaption>
          )}
        </figure>

        {/* Key Takeaways & Table of Contents */}
        {post.keyTakeaways.length > 0 && (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Key Takeaways
            </h2>
            <ul className="space-y-2 text-sm text-slate-700 leading-relaxed">
              {post.keyTakeaways.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className="w-1.5 h-1.5 rounded-full mt-2 shrink-0"
                    style={{ backgroundColor: theme.brandPrimary }}
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {post.sections.length >= 3 && (
          <nav
            aria-label="Table of contents"
            className="border-y border-slate-200 py-4 space-y-2"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              In This Article
            </div>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-medium text-slate-700">
              {post.sections.map((sec, idx) => (
                <li key={idx}>
                  <a href={`#section-${idx + 1}`} className="hover:underline">
                    {idx + 1}. {sec.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* Structured H2 Editorial Body (Zero dangerouslySetInnerHTML) */}
        <div className="space-y-10">
          {post.sections.map((sec, idx) => (
            <section
              key={idx}
              id={`section-${idx + 1}`}
              className="space-y-4 scroll-mt-24"
            >
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                {sec.heading}
              </h2>
              {sec.paragraphs.map((para, pi) => (
                <p key={pi} className="text-base text-slate-700 leading-8">
                  {para}
                </p>
              ))}
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="list-disc pl-6 space-y-2 text-base text-slate-700 leading-7">
                  {sec.bullets.map((b, bi) => (
                    <li key={bi}>{b}</li>
                  ))}
                </ul>
              )}
              {sec.calloutTip && (
                <aside
                  className="p-4 sm:p-5 rounded-xl bg-slate-50 border-l-4 text-sm text-slate-700 leading-relaxed"
                  style={{ borderLeftColor: theme.brandPrimary }}
                >
                  <strong className="text-slate-900">Practical Care Tip: </strong>
                  {sec.calloutTip}
                </aside>
              )}
            </section>
          ))}
        </div>

        {/* Internal Marketplace Links */}
        {post.internalLinks.length > 0 && (
          <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" style={{ color: theme.brandPrimary }} />
              <h2 className="text-base font-bold text-slate-900">
                Helpful Next Steps on {global.siteName}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {post.internalLinks.map((lnk, idx) => (
                <Link
                  key={idx}
                  to={lnk.path}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors flex items-center justify-between gap-3 group"
                >
                  <div>
                    <div
                      className="text-sm font-bold group-hover:underline"
                      style={{ color: theme.brandPrimary }}
                    >
                      {lnk.label}
                    </div>
                    {lnk.context && (
                      <div className="text-xs text-slate-600 mt-0.5">{lnk.context}</div>
                    )}
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* FAQ Accordion (Matches FAQPage JSON-LD) */}
        {post.faqItems.length > 0 && (
          <section className="space-y-4 pt-4 border-t border-slate-200">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Frequently Asked Questions
            </h2>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {post.faqItems.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={idx} className="bg-white">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                    >
                      <span className="text-sm font-bold text-slate-900">{faq.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-slate-700 leading-relaxed">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Veterinary / Pet-Care Safety Disclaimer */}
        {post.safetyDisclaimer && (
          <aside className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 leading-relaxed">
            {post.safetyDisclaimer}
          </aside>
        )}

        {/* Verified References & Sources */}
        {post.citations.length > 0 && (
          <section className="pt-4 border-t border-slate-200 space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Verified Sources &amp; References
            </h2>
            <ul className="space-y-1.5 text-xs">
              {post.citations.map((cit, idx) => (
                <li key={idx}>
                  <a
                    href={cit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-slate-700 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{cit.title}</span>
                    {cit.publisher && <span className="text-slate-400">({cit.publisher})</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Related Articles */}
        {related.length > 0 && (
          <section className="pt-8 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">More from {global.siteName} Blog</h2>
              <Link to="/blog" className="text-xs font-semibold hover:underline" style={{ color: theme.brandPrimary }}>
                View all stories
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {related.map((item) => (
                <Link
                  key={item.id}
                  to={`/blog/${item.slug}`}
                  className="border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 transition-colors flex flex-col"
                >
                  <div className="aspect-video bg-slate-100 overflow-hidden">
                    <img
                      src={item.coverImageUrl || CURATED_BLOG_COVERS[0].url}
                      alt={item.coverImageAlt || item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 space-y-1">
                    <div className="text-[11px] font-semibold" style={{ color: theme.brandPrimary }}>
                      {item.category}
                    </div>
                    <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                      {item.title}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
