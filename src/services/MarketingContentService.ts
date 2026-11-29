import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { pool } from "../db/index.ts";
import { ensureSocialGrowthTables } from "./SocialGrowthService.ts";
import {
  BLOG_CATEGORIES,
  CURATED_BLOG_COVERS,
  evaluateBlogCompliance,
  getDefaultCoverForCategory,
  isSafeExternalCitationUrl,
  isSafeHttpOrLocalAssetUrl,
  isValidInternalPath,
  slugifyBlogTitle,
  type BlogCategoryKey,
  type BlogCitation,
  type BlogFaqItem,
  type BlogInternalLink,
  type BlogPostStatus,
  type BlogSectionBlock,
  type BlogShareKit,
  type BlogSocialCaptions,
  type BlogTrackedShareLink,
  type MarketingBlogPost,
  type MarketingStudioOverview,
  type ScrapedTrendItem,
  type TrendSourceType,
  type TrendStatus,
} from "../lib/marketingStudioTypes.ts";

let marketingTablesEnsured = false;

export async function ensureMarketingBlogTables(): Promise<void> {
  if (!pool || marketingTablesEnsured) return;
  await ensureSocialGrowthTables();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS marketing_scraped_trends (
      id SERIAL PRIMARY KEY,
      source TEXT NOT NULL,
      source_label TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'PH',
      topic_query TEXT NOT NULL DEFAULT '',
      engagement_hint TEXT NOT NULL DEFAULT '',
      intent TEXT NOT NULL DEFAULT 'COMMUNITY_THREAD',
      status TEXT NOT NULL DEFAULT 'NEW',
      published_at_hint TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_marketing_trends_status_created
      ON marketing_scraped_trends (status, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketing_blog_posts (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      seo_title TEXT NOT NULL,
      meta_description TEXT NOT NULL,
      focus_keyword TEXT NOT NULL DEFAULT '',
      secondary_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
      category TEXT NOT NULL DEFAULT 'Pet Care News',
      excerpt TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT '',
      cover_image_alt TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL DEFAULT 'PawShield Editorial Desk',
      reading_time_min INTEGER NOT NULL DEFAULT 5,
      word_count INTEGER NOT NULL DEFAULT 0,
      sections JSONB NOT NULL DEFAULT '[]'::jsonb,
      key_takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
      safety_disclaimer TEXT NOT NULL DEFAULT '',
      faq_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      internal_links JSONB NOT NULL DEFAULT '[]'::jsonb,
      citations JSONB NOT NULL DEFAULT '[]'::jsonb,
      social_captions JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      source_trend_id INTEGER REFERENCES marketing_scraped_trends(id) ON DELETE SET NULL,
      adsense_score INTEGER NOT NULL DEFAULT 0,
      seo_score INTEGER NOT NULL DEFAULT 0,
      compliance_passed BOOLEAN NOT NULL DEFAULT FALSE,
      compliance_report JSONB NOT NULL DEFAULT '{}'::jsonb,
      view_count INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_marketing_blog_status_pub
      ON marketing_blog_posts (status, published_at DESC NULLS LAST);
  `);
  marketingTablesEnsured = true;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY to enable AI article synthesis and live search discovery."
    );
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Strict SSRF-safe host allow-list for external trend scrapers
const ALLOWED_SCRAPER_HOSTS = new Set([
  "trends.google.com",
  "news.google.com",
  "www.reddit.com",
  "old.reddit.com",
]);

async function safeAllowlistedFetch(
  targetUrl: string,
  headers: Record<string, string> = {},
  timeoutMs = 8000
): Promise<Response> {
  const parsed = new URL(targetUrl);
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS outbound scraper requests are permitted.");
  }
  if (!ALLOWED_SCRAPER_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Host not in scraper allow-list: ${parsed.hostname}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "PawShieldEditorialRadar/1.0 (+https://pawshield.ph)",
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(raw: string): string {
  return String(raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tagName: string): string {
  const rx = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(rx);
  return match ? decodeXmlEntities(match[1]) : "";
}

function normalizeCategory(raw: unknown): BlogCategoryKey {
  const str = String(raw || "").trim();
  const exact = BLOG_CATEGORIES.find((c) => c.toLowerCase() === str.toLowerCase());
  if (exact) return exact;
  const lower = str.toLowerCase();
  if (lower.includes("travel") || lower.includes("sitting") || lower.includes("boarding")) {
    return "Travel & Pet Sitting";
  }
  if (lower.includes("cat")) return "Cat Care & Behavior";
  if (lower.includes("nutrition") || lower.includes("food") || lower.includes("diet")) {
    return "Pet Nutrition & Safety";
  }
  if (lower.includes("health") || lower.includes("vet") || lower.includes("dog")) {
    return "Dog Health & Wellness";
  }
  if (lower.includes("philippines") || lower.includes("manila") || lower.includes("local")) {
    return "Local Pet Community";
  }
  return "Pet Care News";
}

function sanitizeSocialCaptions(raw: unknown, title: string, focusKeyword: string): BlogSocialCaptions {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tag = focusKeyword.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) || "PetCare";
  return {
    facebook:
      typeof obj.facebook === "string" && obj.facebook.trim()
        ? obj.facebook.trim().slice(0, 2000)
        : `New guide for pet parents: ${title}. Read the full safety checklist and practical tips on our blog!`,
    twitterThread:
      typeof obj.twitterThread === "string" && obj.twitterThread.trim()
        ? obj.twitterThread.trim().slice(0, 2000)
        : `1/ ${title}\n\n2/ Key takeaways every dog and cat parent should know before booking care.\n\n3/ Read the complete breakdown and FAQ on our site. #PetCare #${tag}`,
    linkedin:
      typeof obj.linkedin === "string" && obj.linkedin.trim()
        ? obj.linkedin.trim().slice(0, 2500)
        : `Raising standards in neighborhood pet care: ${title}. We broke down the practical safety protocols and data-backed insights for modern pet owners.`,
    reddit:
      typeof obj.reddit === "string" && obj.reddit.trim()
        ? obj.reddit.trim().slice(0, 2000)
        : `I put together a detailed, vet-reviewed checklist on "${title}" after seeing so many pet parents ask about this here. Happy to answer questions in the comments!`,
    instagramTiktok:
      typeof obj.instagramTiktok === "string" && obj.instagramTiktok.trim()
        ? obj.instagramTiktok.trim().slice(0, 2000)
        : `Save this for your next trip or vet visit! ${title} — link in bio for the full guide. #PetParents #DogCare #CatCare #${tag}`,
    whatsapp:
      typeof obj.whatsapp === "string" && obj.whatsapp.trim()
        ? obj.whatsapp.trim().slice(0, 1200)
        : `Thought you might find this helpful for your pets: "${title}" — check it out here:`,
  };
}

function mapTrendRow(row: any): ScrapedTrendItem {
  return {
    id: Number(row.id),
    source: (row.source || "google_news") as TrendSourceType,
    sourceLabel: String(row.source_label || row.source || "Web"),
    title: String(row.title || ""),
    summary: String(row.summary || ""),
    url: String(row.url || ""),
    region: String(row.region || "PH"),
    topicQuery: String(row.topic_query || ""),
    engagementHint: String(row.engagement_hint || ""),
    intent: (row.intent || "COMMUNITY_THREAD") as ScrapedTrendItem["intent"],
    status: (row.status || "NEW") as TrendStatus,
    publishedAtHint: row.published_at_hint ? String(row.published_at_hint) : undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function mapBlogPostRow(row: any): MarketingBlogPost {
  const sections: BlogSectionBlock[] = Array.isArray(row.sections) ? row.sections : [];
  const keyTakeaways: string[] = Array.isArray(row.key_takeaways) ? row.key_takeaways : [];
  const faqItems: BlogFaqItem[] = Array.isArray(row.faq_items) ? row.faq_items : [];
  const internalLinks: BlogInternalLink[] = Array.isArray(row.internal_links) ? row.internal_links : [];
  const citations: BlogCitation[] = Array.isArray(row.citations) ? row.citations : [];
  const secondaryKeywords: string[] = Array.isArray(row.secondary_keywords)
    ? row.secondary_keywords
    : [];
  const title = String(row.title || "");
  const focusKeyword = String(row.focus_keyword || "");

  const computedAudit = evaluateBlogCompliance({
    title,
    seoTitle: String(row.seo_title || ""),
    slug: String(row.slug || ""),
    metaDescription: String(row.meta_description || ""),
    focusKeyword,
    excerpt: String(row.excerpt || ""),
    coverImageUrl: String(row.cover_image_url || ""),
    coverImageAlt: String(row.cover_image_alt || ""),
    sections,
    keyTakeaways,
    safetyDisclaimer: String(row.safety_disclaimer || ""),
    faqItems,
    internalLinks,
    citations,
  });

  return {
    id: Number(row.id),
    slug: String(row.slug || ""),
    title,
    seoTitle: String(row.seo_title || ""),
    metaDescription: String(row.meta_description || ""),
    focusKeyword,
    secondaryKeywords,
    category: normalizeCategory(row.category),
    excerpt: String(row.excerpt || ""),
    coverImageUrl: String(row.cover_image_url || ""),
    coverImageAlt: String(row.cover_image_alt || ""),
    authorName: String(row.author_name || "PawShield Editorial Desk"),
    readingTimeMin: computedAudit.readingTimeMin,
    wordCount: computedAudit.wordCount,
    sections,
    keyTakeaways,
    safetyDisclaimer: String(row.safety_disclaimer || ""),
    faqItems,
    internalLinks,
    citations,
    socialCaptions: sanitizeSocialCaptions(row.social_captions, title, focusKeyword),
    status: (row.status || "DRAFT") as BlogPostStatus,
    sourceTrendId: row.source_trend_id ? Number(row.source_trend_id) : null,
    adsenseScore: computedAudit.adsenseScore,
    seoScore: computedAudit.seoScore,
    compliancePassed: computedAudit.gatePassed,
    complianceReport: computedAudit,
    viewCount: Number(row.view_count || 0),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

// ---------- LIVE MULTI-SOURCE TREND SCRAPERS ----------

interface RawScrapedCandidate {
  source: TrendSourceType;
  sourceLabel: string;
  title: string;
  summary: string;
  url: string;
  engagementHint: string;
  intent: ScrapedTrendItem["intent"];
  publishedAtHint?: string;
}

async function fetchGoogleTrendsRss(region: string, query: string): Promise<RawScrapedCandidate[]> {
  const geo = ["PH", "US", "GB", "AU"].includes(region.toUpperCase())
    ? region.toUpperCase()
    : "US";
  const url = `https://trends.google.com/trending/rss?geo=${geo}`;
  const res = await safeAllowlistedFetch(url, { Accept: "application/rss+xml, application/xml, text/xml" });
  if (!res.ok) return [];
  const xml = await res.text();
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  const queryTerms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const parsed: Array<RawScrapedCandidate & { relevance: number }> = [];
  for (const itemBlock of itemMatches.slice(0, 20)) {
    const title = extractXmlTag(itemBlock, "title");
    const approxTraffic = extractXmlTag(itemBlock, "ht:approx_traffic") || "Trending now";
    const newsTitle = extractXmlTag(itemBlock, "ht:news_item_title");
    const newsUrl = extractXmlTag(itemBlock, "ht:news_item_url") || extractXmlTag(itemBlock, "link");
    const pubDate = extractXmlTag(itemBlock, "pubDate");
    if (!title || !isSafeExternalCitationUrl(newsUrl)) continue;

    const hay = `${title} ${newsTitle}`.toLowerCase();
    const relevance = queryTerms.reduce((acc, term) => acc + (hay.includes(term) ? 2 : 0), 0);
    parsed.push({
      source: "google_trends",
      sourceLabel: `Google Trends (${geo})`,
      title: newsTitle ? `${title} — ${newsTitle}`.slice(0, 175) : title.slice(0, 175),
      summary: newsTitle
        ? `Live Google Search spike in ${geo}: "${title}" (${approxTraffic} searches). Related coverage: ${newsTitle}.`
        : `Live Google Search breakout trend in ${geo} with ${approxTraffic} search volume.`,
      url: newsUrl,
      engagementHint: `${approxTraffic} searches`,
      intent: "SEARCH_SPIKE",
      publishedAtHint: pubDate,
      relevance,
    });
  }

  parsed.sort((a, b) => b.relevance - a.relevance);
  return parsed.slice(0, 6).map(({ relevance: _r, ...rest }) => rest);
}

async function fetchGoogleNewsRss(region: string, query: string): Promise<RawScrapedCandidate[]> {
  const geo = ["PH", "US", "GB", "AU"].includes(region.toUpperCase())
    ? region.toUpperCase()
    : "US";
  const cleanQuery = query.trim() || "pet care dog cat";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-${geo}&gl=${geo}&ceid=${geo}:en`;
  const res = await safeAllowlistedFetch(url, { Accept: "application/rss+xml, application/xml, text/xml" });
  if (!res.ok) return [];
  const xml = await res.text();
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  const results: RawScrapedCandidate[] = [];
  for (const itemBlock of itemMatches.slice(0, 8)) {
    const title = extractXmlTag(itemBlock, "title");
    const link = extractXmlTag(itemBlock, "link");
    const description = extractXmlTag(itemBlock, "description");
    const sourceTag = extractXmlTag(itemBlock, "source") || "Google News";
    const pubDate = extractXmlTag(itemBlock, "pubDate");
    if (!title || !isSafeExternalCitationUrl(link)) continue;

    results.push({
      source: "google_news",
      sourceLabel: `Google News · ${sourceTag}`.slice(0, 60),
      title: title.slice(0, 175),
      summary: (description || title).slice(0, 260),
      url: link,
      engagementHint: pubDate ? `Published ${pubDate.slice(0, 16)}` : "Fresh News",
      intent: "BREAKING_NEWS",
      publishedAtHint: pubDate,
    });
  }
  return results;
}

async function fetchRedditLiveThreads(query: string): Promise<RawScrapedCandidate[]> {
  const cleanQuery = query.trim() || "pet sitting dog cat care";
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(cleanQuery)}&sort=hot&t=month&limit=10`;
  const res = await safeAllowlistedFetch(url, { Accept: "application/json" });
  if (!res.ok) return [];
  const data = (await res.json()) as any;
  const children: any[] = Array.isArray(data?.data?.children) ? data.data.children : [];

  const results: RawScrapedCandidate[] = [];
  for (const child of children) {
    const post = child?.data;
    if (!post || !post.title || !post.permalink || post.over_18) continue;
    const fullUrl = `https://www.reddit.com${post.permalink}`;
    if (!isSafeExternalCitationUrl(fullUrl)) continue;
    const snippet = String(post.selftext || post.title || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 250);
    const sub = String(post.subreddit_name_prefixed || "r/pets");
    const ups = Number(post.ups || 0);
    const comments = Number(post.num_comments || 0);

    results.push({
      source: "reddit",
      sourceLabel: `Reddit · ${sub}`,
      title: String(post.title).trim().slice(0, 175),
      summary: snippet || `Active community discussion in ${sub}.`,
      url: fullUrl,
      engagementHint: `${ups} upvotes · ${comments} comments`,
      intent: /\?|how to|advice|tips|best|recommend/i.test(post.title)
        ? "EVERGREEN_QUESTION"
        : "COMMUNITY_THREAD",
      publishedAtHint: post.created_utc
        ? new Date(Number(post.created_utc) * 1000).toISOString().slice(0, 10)
        : undefined,
    });
    if (results.length >= 6) break;
  }
  return results;
}

async function fetchGeminiLiveWebAndSocialTrends(
  query: string,
  region: string
): Promise<RawScrapedCandidate[]> {
  if (!process.env.GEMINI_API_KEY?.trim()) return [];
  const ai = getGeminiClient();
  const regionLabel = region === "GLOBAL" ? "global English-speaking markets" : `region ${region}`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: `Find 5 real, current trending articles, search topics, or social discussions (Reddit, X/Twitter, Facebook, TikTok, pet health news, travel pet policies) related to: "${query}" in ${regionLabel}.
For each trend, summarize why pet parents are searching for it right now and what practical angle makes a great SEO article.
Return concise numbered bullet points with clear titles and 1-sentence summaries grounded strictly in live Google Search results.`,
    config: {
      systemInstruction:
        "You are an editorial SEO trend researcher for a verified pet sitting and pet care marketplace. Rely strictly on live Google Search results. Never invent URLs or fake statistics.",
      tools: [{ googleSearch: {} }],
    },
  });

  const groundingMeta = response.candidates?.[0]?.groundingMetadata as any;
  const rawChunks: any[] = Array.isArray(groundingMeta?.groundingChunks)
    ? groundingMeta.groundingChunks
    : [];
  const answerText = (response.text || "").trim();
  const lines = answerText
    .split(/\n+/)
    .map((l) => l.replace(/^[\d.\-*•\s]+/, "").trim())
    .filter((l) => l.length > 25);

  const results: RawScrapedCandidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawChunks.length && results.length < 6; i++) {
    const uri = typeof rawChunks[i]?.web?.uri === "string" ? rawChunks[i].web.uri.trim() : "";
    const chunkTitle =
      typeof rawChunks[i]?.web?.title === "string" ? rawChunks[i].web.title.trim() : "";
    if (!uri || !isSafeExternalCitationUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let host = "Web";
    try {
      host = new URL(uri).hostname.replace(/^www\./, "");
    } catch {
      host = "Web";
    }
    const lineSummary = lines[results.length] || `Live search & social discussion grounded from ${host} around "${query}".`;
    results.push({
      source: "gemini_search",
      sourceLabel: `Live Web & Social · ${host}`.slice(0, 60),
      title: (chunkTitle || lineSummary).slice(0, 175),
      summary: lineSummary.slice(0, 260),
      url: uri,
      engagementHint: "Gemini Live Search Grounded",
      intent: "SEARCH_SPIKE",
    });
  }

  return results;
}

export async function scrapeLiveTrends(params: {
  query: string;
  region?: string;
  sources?: TrendSourceType[];
}): Promise<{
  savedTrends: ScrapedTrendItem[];
  sourceSummary: Array<{ source: TrendSourceType; found: number; status: "ok" | "skipped" | "error"; note?: string }>;
}> {
  await ensureMarketingBlogTables();
  const cleanQuery = (params.query || "pet sitting dog cat care tips").trim().slice(0, 140);
  const region = (params.region || "PH").toUpperCase().slice(0, 10);
  const selectedSources: TrendSourceType[] =
    Array.isArray(params.sources) && params.sources.length > 0
      ? params.sources
      : ["google_trends", "google_news", "reddit", "gemini_search"];

  const tasks: Array<{ source: TrendSourceType; promise: Promise<RawScrapedCandidate[]> }> = [];
  for (const src of selectedSources) {
    if (src === "google_trends") {
      tasks.push({ source: src, promise: fetchGoogleTrendsRss(region, cleanQuery) });
    } else if (src === "google_news") {
      tasks.push({ source: src, promise: fetchGoogleNewsRss(region, cleanQuery) });
    } else if (src === "reddit") {
      tasks.push({ source: src, promise: fetchRedditLiveThreads(cleanQuery) });
    } else if (src === "gemini_search") {
      tasks.push({ source: src, promise: fetchGeminiLiveWebAndSocialTrends(cleanQuery, region) });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const sourceSummary: Array<{
    source: TrendSourceType;
    found: number;
    status: "ok" | "skipped" | "error";
    note?: string;
  }> = [];
  const allCandidates: RawScrapedCandidate[] = [];

  for (let i = 0; i < tasks.length; i++) {
    const src = tasks[i].source;
    const outcome = settled[i];
    if (outcome.status === "fulfilled") {
      const items = outcome.value;
      sourceSummary.push({
        source: src,
        found: items.length,
        status: src === "gemini_search" && !process.env.GEMINI_API_KEY?.trim() ? "skipped" : "ok",
        note:
          src === "gemini_search" && !process.env.GEMINI_API_KEY?.trim()
            ? "GEMINI_API_KEY not configured"
            : undefined,
      });
      allCandidates.push(...items);
    } else {
      sourceSummary.push({
        source: src,
        found: 0,
        status: "error",
        note: String(outcome.reason?.message || "Source temporarily unreachable").slice(0, 120),
      });
    }
  }

  // Deduplicate by URL and normalized title
  const deduped: RawScrapedCandidate[] = [];
  const seenKeys = new Set<string>();
  for (const item of allCandidates) {
    const key = `${item.url.toLowerCase()}|${item.title.toLowerCase().slice(0, 50)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(item);
  }

  const savedTrends: ScrapedTrendItem[] = [];
  if (pool && deduped.length > 0) {
    for (const item of deduped) {
      const existing = await pool.query(
        "SELECT id FROM marketing_scraped_trends WHERE url = $1 LIMIT 1",
        [item.url]
      );
      if (existing.rows.length > 0) {
        const updated = await pool.query(
          `UPDATE marketing_scraped_trends
           SET title = $1, summary = $2, engagement_hint = $3, topic_query = $4, region = $5
           WHERE id = $6
           RETURNING *`,
          [item.title, item.summary, item.engagementHint, cleanQuery, region, existing.rows[0].id]
        );
        savedTrends.push(mapTrendRow(updated.rows[0]));
      } else {
        const inserted = await pool.query(
          `INSERT INTO marketing_scraped_trends (
            source, source_label, title, summary, url, region, topic_query,
            engagement_hint, intent, status, published_at_hint
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'NEW',$10)
          RETURNING *`,
          [
            item.source,
            item.sourceLabel,
            item.title,
            item.summary,
            item.url,
            region,
            cleanQuery,
            item.engagementHint,
            item.intent,
            item.publishedAtHint || "",
          ]
        );
        savedTrends.push(mapTrendRow(inserted.rows[0]));
      }
    }
  }

  return { savedTrends, sourceSummary };
}

export async function listScrapedTrends(limit = 60): Promise<ScrapedTrendItem[]> {
  if (!pool) return [];
  await ensureMarketingBlogTables();
  const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 150);
  const res = await pool.query(
    `SELECT * FROM marketing_scraped_trends
     WHERE status != 'DISMISSED'
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map(mapTrendRow);
}

export async function updateTrendStatus(id: number, status: TrendStatus): Promise<ScrapedTrendItem | null> {
  if (!pool || !Number.isInteger(id) || id <= 0) return null;
  await ensureMarketingBlogTables();
  const validStatus: TrendStatus =
    status === "NEW" || status === "DRAFTED" || status === "DISMISSED" ? status : "NEW";
  const res = await pool.query(
    "UPDATE marketing_scraped_trends SET status = $1 WHERE id = $2 RETURNING *",
    [validStatus, id]
  );
  return res.rows[0] ? mapTrendRow(res.rows[0]) : null;
}

export async function deleteScrapedTrend(id: number): Promise<boolean> {
  if (!pool || !Number.isInteger(id) || id <= 0) return false;
  await ensureMarketingBlogTables();
  const res = await pool.query("DELETE FROM marketing_scraped_trends WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

// ---------- AI SEO ARTICLE FORGE (GEMINI 4 HYDROGEN) ----------

const ARTICLE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Compelling, trustworthy, non-clickbait article headline (45-80 chars)" },
    seoTitle: { type: Type.STRING, description: "Google SERP title tag strictly 38-58 characters including the focus keyword" },
    metaDescription: { type: Type.STRING, description: "Meta description strictly 130-156 characters with clear value proposition" },
    focusKeyword: { type: Type.STRING, description: "Primary 2-4 word SEO search keyword" },
    secondaryKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
    category: { type: Type.STRING, description: "One of: Pet Care News, Travel & Pet Sitting, Dog Health & Wellness, Cat Care & Behavior, Pet Nutrition & Safety, Local Pet Community" },
    excerpt: { type: Type.STRING, description: "Engaging 2-3 sentence introduction (45-70 words) naturally including the exact focus keyword" },
    coverImageAlt: { type: Type.STRING, description: "Descriptive accessibility alt text (35-110 chars)" },
    keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING }, description: "4 concise bullet takeaways" },
    sections: {
      type: Type.ARRAY,
      description: "5 to 6 rich H2 sections, each with 2-3 detailed paragraphs (140-200 words per section so total article exceeds 1100 words), optional practical bullets, and optional calloutTip",
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING },
          paragraphs: { type: Type.ARRAY, items: { type: Type.STRING } },
          bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
          calloutTip: { type: Type.STRING },
        },
        required: ["heading", "paragraphs"],
      },
    },
    safetyDisclaimer: {
      type: Type.STRING,
      description: "Clear 2-sentence informational & veterinary safety disclaimer suitable for Google AdSense YMYL compliance",
    },
    faqItems: {
      type: Type.ARRAY,
      description: "4 genuine pet parent Q&A items for Google FAQPage structured data",
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          answer: { type: Type.STRING },
        },
        required: ["question", "answer"],
      },
    },
    internalLinks: {
      type: Type.ARRAY,
      description: "2 relevant internal links using only paths from: /search, /guides, /become-a-sitter, /about, /contact",
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          path: { type: Type.STRING },
          context: { type: Type.STRING },
        },
        required: ["label", "path"],
      },
    },
    socialCaptions: {
      type: Type.OBJECT,
      properties: {
        facebook: { type: Type.STRING, description: "Warm community Facebook post with hook and question" },
        twitterThread: { type: Type.STRING, description: "3-part numbered X/Twitter thread with 2 relevant hashtags" },
        linkedin: { type: Type.STRING, description: "Professional pet-care industry insight post for LinkedIn" },
        reddit: { type: Type.STRING, description: "Helpful non-spammy value-first Reddit discussion post" },
        instagramTiktok: { type: Type.STRING, description: "Punchy Instagram/TikTok caption with hook and hashtags" },
        whatsapp: { type: Type.STRING, description: "Short friendly WhatsApp/Telegram share blurb" },
      },
      required: ["facebook", "twitterThread", "linkedin", "reddit", "instagramTiktok", "whatsapp"],
    },
  },
  required: [
    "title",
    "seoTitle",
    "metaDescription",
    "focusKeyword",
    "category",
    "excerpt",
    "keyTakeaways",
    "sections",
    "safetyDisclaimer",
    "faqItems",
    "internalLinks",
    "socialCaptions",
  ],
};

async function gatherVerifiedCitationsWithGemini(
  topic: string,
  region: string
): Promise<{ researchNotes: string; citations: BlogCitation[] }> {
  const ai = getGeminiClient();
  const res = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: `Research current, accurate, trustworthy facts for a pet-care SEO article on: "${topic}" (audience region: ${region}).
Provide 6 concise factual bullet points covering current best practices, safety considerations, and real pet owner concerns.`,
    config: {
      systemInstruction:
        "You are a veterinary and pet-care fact researcher. Use live Google Search to gather authoritative facts from reputable sources (ASPCA, AVMA, veterinary clinics, official travel advisories, reputable pet-care journalism).",
      tools: [{ googleSearch: {} }],
    },
  });

  const groundingMeta = res.candidates?.[0]?.groundingMetadata as any;
  const rawChunks: any[] = Array.isArray(groundingMeta?.groundingChunks)
    ? groundingMeta.groundingChunks
    : [];
  const citations: BlogCitation[] = [];
  const seen = new Set<string>();
  for (const chunk of rawChunks) {
    const uri = typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim() : "";
    const title = typeof chunk?.web?.title === "string" ? chunk.web.title.trim() : "";
    if (!uri || !isSafeExternalCitationUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let publisher = "Reference";
    try {
      publisher = new URL(uri).hostname.replace(/^www\./, "");
    } catch {
      publisher = "Reference";
    }
    citations.push({
      title: (title || publisher).slice(0, 140),
      url: uri,
      publisher,
    });
    if (citations.length >= 5) break;
  }

  return {
    researchNotes: (res.text || "").trim().slice(0, 3500),
    citations,
  };
}

const DEFAULT_FALLBACK_CITATIONS: BlogCitation[] = [
  {
    title: "ASPCA General Pet Care & Safety Guidelines",
    url: "https://www.aspca.org/pet-care",
    publisher: "aspca.org",
  },
  {
    title: "American Veterinary Medical Association — Pet Care Resources",
    url: "https://www.avma.org/resources-tools/pet-owners/petcare",
    publisher: "avma.org",
  },
];

async function ensureUniqueSlug(desiredSlug: string, excludeId?: number): Promise<string> {
  const base = slugifyBlogTitle(desiredSlug);
  if (!pool) return base;
  let candidate = base;
  for (let attempt = 0; attempt < 15; attempt++) {
    const check = excludeId
      ? await pool.query("SELECT id FROM marketing_blog_posts WHERE slug = $1 AND id != $2 LIMIT 1", [
          candidate,
          excludeId,
        ])
      : await pool.query("SELECT id FROM marketing_blog_posts WHERE slug = $1 LIMIT 1", [candidate]);
    if (check.rows.length === 0) return candidate;
    candidate = `${base.slice(0, 68)}-${attempt + 2}`;
  }
  return `${base.slice(0, 62)}-${Date.now().toString(36)}`;
}

export async function generateSeoArticleFromTopic(params: {
  trendId?: number;
  topic?: string;
  focusKeyword?: string;
  category?: string;
  region?: string;
  brandName?: string;
}): Promise<MarketingBlogPost> {
  await ensureMarketingBlogTables();
  const ai = getGeminiClient();

  let sourceTrend: ScrapedTrendItem | null = null;
  if (pool && params.trendId && Number.isInteger(params.trendId)) {
    const tRes = await pool.query("SELECT * FROM marketing_scraped_trends WHERE id = $1 LIMIT 1", [
      params.trendId,
    ]);
    if (tRes.rows[0]) sourceTrend = mapTrendRow(tRes.rows[0]);
  }

  const topic = (params.topic || sourceTrend?.title || "").trim();
  if (!topic) {
    throw new Error("Please select a trending topic or enter a custom article topic.");
  }

  const region = (params.region || sourceTrend?.region || "PH").toUpperCase();
  const brandName = (params.brandName || "PawShield").trim();
  const requestedKeyword = (params.focusKeyword || "").trim();
  const requestedCategory = params.category ? normalizeCategory(params.category) : null;

  // Step 1: Grounded web research for real verified citations
  let researchNotes = sourceTrend?.summary || "";
  let citations: BlogCitation[] = [];
  if (sourceTrend && isSafeExternalCitationUrl(sourceTrend.url)) {
    let pub = sourceTrend.sourceLabel;
    try {
      pub = new URL(sourceTrend.url).hostname.replace(/^www\./, "");
    } catch {
      // keep label
    }
    citations.push({
      title: sourceTrend.title.slice(0, 140),
      url: sourceTrend.url,
      publisher: pub,
    });
  }

  try {
    const grounded = await gatherVerifiedCitationsWithGemini(topic, region);
    if (grounded.researchNotes) {
      researchNotes = `${researchNotes ? `${researchNotes}\n\n` : ""}${grounded.researchNotes}`;
    }
    for (const c of grounded.citations) {
      if (!citations.some((existing) => existing.url === c.url)) {
        citations.push(c);
      }
    }
  } catch (err) {
    console.warn("Grounded citation step fallback:", err);
  }

  // Ensure at least 2 valid reputable citations exist for E-E-A-T
  for (const fallback of DEFAULT_FALLBACK_CITATIONS) {
    if (citations.length >= 2) break;
    if (!citations.some((c) => c.url === fallback.url)) {
      citations.push(fallback);
    }
  }
  citations = citations.slice(0, 5);

  // Step 2: Structured JSON generation using Gemini 4 Hydrogen (no deprecated sampling params!)
  const prompt = `Write a comprehensive, original, Google AdSense-compliant, SEO-optimized editorial blog post for ${brandName} (a trusted verified pet sitting, home boarding, and pet-care marketplace).

TOPIC / TRENDING SIGNAL: ${topic}
TARGET REGION: ${region}
${requestedKeyword ? `REQUIRED FOCUS KEYWORD: ${requestedKeyword}` : "CHOOSE A NATURAL 2-4 WORD FOCUS KEYWORD."}
${requestedCategory ? `CATEGORY: ${requestedCategory}` : ""}
LIVE RESEARCH CONTEXT:
${researchNotes || "Focus on practical, safe, real-world pet parent advice."}

STRICT QUALITY & COMPLIANCE REQUIREMENTS (MUST SATISFY ALL 14):
1. WORD COUNT: Write 1,100–1,450 total words of original, deeply helpful, practical editorial advice. Never write thin fluff.
2. STRUCTURE: Create 5 to 6 distinct H2 sections. Each section MUST have 2–3 substantial paragraphs (150–210 words per section), plus optional actionable bullet points and a brief callout tip.
3. SEO TITLE: Strictly between 38 and 58 characters, containing the exact focus keyword naturally.
4. META DESCRIPTION: Strictly between 130 and 155 characters summarizing the clear value to pet parents.
5. FOCUS KEYWORD PLACEMENT: Include the exact focus keyword inside the Title or SEO Title, inside the Excerpt/intro, and naturally 4–7 times across the body (0.4%–2.0% density — never stuff keywords).
6. EDITORIAL TONE: Clear, helpful, empathetic, evidence-based journalism. Zero clickbait, zero ALL-CAPS shouting, zero miracle medical claims, zero prohibited AdSense topics.
7. SAFETY DISCLAIMER: Include a clear 2-sentence veterinary/pet-care informational disclaimer stating the article is for educational purposes and does not replace advice from a licensed veterinarian.
8. FAQs: Include 4 genuine, well-answered FAQ items (each answer >= 45 words) for Google FAQPage rich snippets.
9. INTERNAL LINKS: Include 2 helpful internal marketplace links using ONLY paths from: /search, /guides, /become-a-sitter, /about, /contact.
10. SOCIAL SHARE KIT: Generate platform-tailored, non-spammy promotional captions for Facebook, X/Twitter (3-tweet thread), LinkedIn, Reddit, Instagram/TikTok, and WhatsApp.`;

  const structuredRes = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "You are a senior pet-care editorial strategist and technical SEO architect. Produce rich, original, AdSense-safe articles formatted strictly in the requested JSON schema.",
      responseMimeType: "application/json",
      responseSchema: ARTICLE_RESPONSE_SCHEMA,
    },
  });

  const rawText = (structuredRes.text || "").trim();
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("AI article generator returned an unexpected format. Please try again.");
    }
    parsed = JSON.parse(jsonMatch[0]);
  }

  const category = requestedCategory || normalizeCategory(parsed.category);
  const defaultCover = getDefaultCoverForCategory(category);
  const title = String(parsed.title || topic).trim().slice(0, 100);
  const focusKeyword = String(requestedKeyword || parsed.focusKeyword || topic.split(" ").slice(0, 3).join(" "))
    .trim()
    .slice(0, 70);
  const seoTitle = String(parsed.seoTitle || title).trim().slice(0, 60);
  const metaDescription = String(parsed.metaDescription || parsed.excerpt || "")
    .trim()
    .slice(0, 160);
  const slug = await ensureUniqueSlug(seoTitle || title);
  const excerpt = String(parsed.excerpt || "").trim();
  const coverImageUrl = defaultCover.url;
  const coverImageAlt =
    typeof parsed.coverImageAlt === "string" && parsed.coverImageAlt.trim().length >= 15
      ? parsed.coverImageAlt.trim().slice(0, 140)
      : defaultCover.defaultAlt;

  const sections: BlogSectionBlock[] = Array.isArray(parsed.sections)
    ? parsed.sections
        .filter((s: any) => s && typeof s.heading === "string" && Array.isArray(s.paragraphs))
        .map((s: any) => ({
          heading: String(s.heading).trim(),
          paragraphs: s.paragraphs
            .filter((p: unknown): p is string => typeof p === "string" && p.trim().length > 0)
            .map((p: string) => p.trim()),
          bullets: Array.isArray(s.bullets)
            ? s.bullets
                .filter((b: unknown): b is string => typeof b === "string" && b.trim().length > 0)
                .map((b: string) => b.trim())
            : [],
          calloutTip:
            typeof s.calloutTip === "string" && s.calloutTip.trim() ? s.calloutTip.trim() : "",
        }))
    : [];

  const keyTakeaways: string[] = Array.isArray(parsed.keyTakeaways)
    ? parsed.keyTakeaways
        .filter((k: unknown): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k: string) => k.trim())
        .slice(0, 6)
    : [];

  const faqItems: BlogFaqItem[] = Array.isArray(parsed.faqItems)
    ? parsed.faqItems
        .filter((f: any) => f && typeof f.question === "string" && typeof f.answer === "string")
        .map((f: any) => ({
          question: String(f.question).trim(),
          answer: String(f.answer).trim(),
        }))
        .slice(0, 8)
    : [];

  const internalLinks: BlogInternalLink[] = Array.isArray(parsed.internalLinks)
    ? parsed.internalLinks
        .filter((l: any) => l && typeof l.label === "string" && isValidInternalPath(l.path))
        .map((l: any) => ({
          label: String(l.label).trim().slice(0, 80),
          path: String(l.path).trim(),
          context: typeof l.context === "string" ? l.context.trim().slice(0, 160) : "",
        }))
        .slice(0, 4)
    : [
        {
          label: "Browse ID-Verified Local Pet Sitters",
          path: "/search",
          context: "Compare available sitters with transparent rates and booking escrow.",
        },
        {
          label: "Explore Our Pet Care Safety Guides",
          path: "/guides",
          context: "Read additional checklists for safe boarding, sitting, and walks.",
        },
      ];

  const safetyDisclaimer =
    typeof parsed.safetyDisclaimer === "string" && parsed.safetyDisclaimer.trim().length >= 45
      ? parsed.safetyDisclaimer.trim()
      : `Editorial Safety Notice: This ${brandName} article is provided for general educational and informational purposes only and is not a substitute for professional veterinary diagnosis, treatment, or medical advice. Always consult a licensed veterinarian regarding your pet's health or dietary needs.`;

  const secondaryKeywords: string[] = Array.isArray(parsed.secondaryKeywords)
    ? parsed.secondaryKeywords
        .filter((k: unknown): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k: string) => k.trim())
        .slice(0, 8)
    : [];

  const socialCaptions = sanitizeSocialCaptions(parsed.socialCaptions, title, focusKeyword);

  const audit = evaluateBlogCompliance({
    title,
    seoTitle,
    slug,
    metaDescription,
    focusKeyword,
    excerpt,
    coverImageUrl,
    coverImageAlt,
    sections,
    keyTakeaways,
    safetyDisclaimer,
    faqItems,
    internalLinks,
    citations,
  });

  if (!pool) {
    throw new Error("Database is not available.");
  }

  const inserted = await pool.query(
    `INSERT INTO marketing_blog_posts (
      slug, title, seo_title, meta_description, focus_keyword, secondary_keywords,
      category, excerpt, cover_image_url, cover_image_alt, author_name,
      reading_time_min, word_count, sections, key_takeaways, safety_disclaimer,
      faq_items, internal_links, citations, social_captions, status, source_trend_id,
      adsense_score, seo_score, compliance_passed, compliance_report
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'DRAFT',$21,$22,$23,$24,$25
    ) RETURNING *`,
    [
      slug,
      title,
      seoTitle,
      metaDescription,
      focusKeyword,
      JSON.stringify(secondaryKeywords),
      category,
      excerpt,
      coverImageUrl,
      coverImageAlt,
      `${brandName} Editorial Desk`,
      audit.readingTimeMin,
      audit.wordCount,
      JSON.stringify(sections),
      JSON.stringify(keyTakeaways),
      safetyDisclaimer,
      JSON.stringify(faqItems),
      JSON.stringify(internalLinks),
      JSON.stringify(citations),
      JSON.stringify(socialCaptions),
      sourceTrend?.id || null,
      audit.adsenseScore,
      audit.seoScore,
      audit.gatePassed,
      JSON.stringify(audit),
    ]
  );

  if (sourceTrend) {
    await pool.query("UPDATE marketing_scraped_trends SET status = 'DRAFTED' WHERE id = $1", [
      sourceTrend.id,
    ]);
  }

  return mapBlogPostRow(inserted.rows[0]);
}

export async function autoOptimizeBlogDraft(postId: number): Promise<MarketingBlogPost> {
  const existing = await getBlogPostById(postId);
  if (!existing) {
    throw new Error("Blog post not found.");
  }
  const failingChecks = existing.complianceReport.checks.filter((c) => !c.passed);
  if (failingChecks.length === 0) {
    return existing;
  }

  const ai = getGeminiClient();
  const prompt = `You are repairing an editorial blog draft so that it passes 100% of our 14-point Google AdSense & Technical SEO Publish Gate while preserving its authentic voice and topic.

CURRENT DRAFT JSON:
${JSON.stringify({
  title: existing.title,
  seoTitle: existing.seoTitle,
  metaDescription: existing.metaDescription,
  focusKeyword: existing.focusKeyword,
  secondaryKeywords: existing.secondaryKeywords,
  category: existing.category,
  excerpt: existing.excerpt,
  coverImageAlt: existing.coverImageAlt,
  keyTakeaways: existing.keyTakeaways,
  sections: existing.sections,
  safetyDisclaimer: existing.safetyDisclaimer,
  faqItems: existing.faqItems,
  internalLinks: existing.internalLinks,
  socialCaptions: existing.socialCaptions,
})}

FAILING COMPLIANCE CHECKS THAT MUST BE FIXED:
${failingChecks.map((c) => `- [${c.group.toUpperCase()}] ${c.label}: Currently "${c.currentValue}". Requirement: ${c.requirement}. Fix: ${c.fixHint}`).join("\n")}

Return the complete improved article JSON strictly following the schema. Ensure:
- seoTitle is strictly 38-58 characters and includes the exact focusKeyword.
- metaDescription is strictly 130-155 characters.
- Total article word count exceeds 1,050 words across 5+ substantive H2 sections.
- Exact focusKeyword appears in the excerpt/first section and naturally 4-7 times total.
- safetyDisclaimer is >= 60 chars and mentions licensed veterinary consultation.
- At least 3-4 detailed FAQ items and 2 valid internalLinks (/search, /guides, /become-a-sitter).`;

  const res = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "You are a technical SEO and Google AdSense compliance editor. Fix every listed compliance gap accurately while keeping helpful, original pet-care prose.",
      responseMimeType: "application/json",
      responseSchema: ARTICLE_RESPONSE_SCHEMA,
    },
  });

  const rawText = (res.text || "").trim();
  const parsed = JSON.parse(rawText.match(/\{[\s\S]*\}/)?.[0] || rawText);

  const repairedCitations =
    existing.citations.filter((c) => isSafeExternalCitationUrl(c.url)).length >= 2
      ? existing.citations
      : [...existing.citations, ...DEFAULT_FALLBACK_CITATIONS].slice(0, 4);

  const repairedCover = isSafeHttpOrLocalAssetUrl(existing.coverImageUrl)
    ? existing.coverImageUrl
    : getDefaultCoverForCategory(existing.category).url;

  return updateBlogPostDraft(postId, {
    title: String(parsed.title || existing.title).trim(),
    seoTitle: String(parsed.seoTitle || existing.seoTitle).trim().slice(0, 60),
    metaDescription: String(parsed.metaDescription || existing.metaDescription).trim().slice(0, 160),
    focusKeyword: String(parsed.focusKeyword || existing.focusKeyword).trim(),
    secondaryKeywords: Array.isArray(parsed.secondaryKeywords)
      ? parsed.secondaryKeywords
      : existing.secondaryKeywords,
    category: normalizeCategory(parsed.category || existing.category),
    excerpt: String(parsed.excerpt || existing.excerpt).trim(),
    coverImageUrl: repairedCover,
    coverImageAlt:
      typeof parsed.coverImageAlt === "string" && parsed.coverImageAlt.trim().length >= 15
        ? parsed.coverImageAlt.trim()
        : existing.coverImageAlt || getDefaultCoverForCategory(existing.category).defaultAlt,
    sections: Array.isArray(parsed.sections) && parsed.sections.length > 0 ? parsed.sections : existing.sections,
    keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways : existing.keyTakeaways,
    safetyDisclaimer: String(parsed.safetyDisclaimer || existing.safetyDisclaimer).trim(),
    faqItems: Array.isArray(parsed.faqItems) && parsed.faqItems.length > 0 ? parsed.faqItems : existing.faqItems,
    internalLinks:
      Array.isArray(parsed.internalLinks) && parsed.internalLinks.length > 0
        ? parsed.internalLinks
        : existing.internalLinks,
    citations: repairedCitations,
    socialCaptions: sanitizeSocialCaptions(
      parsed.socialCaptions || existing.socialCaptions,
      String(parsed.title || existing.title),
      String(parsed.focusKeyword || existing.focusKeyword)
    ),
  });
}

// ---------- BLOG POST CRUD & STRICT PUBLISH GATE ----------

export async function listBlogPostsAdmin(limit = 60): Promise<MarketingBlogPost[]> {
  if (!pool) return [];
  await ensureMarketingBlogTables();
  const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 150);
  const res = await pool.query(
    `SELECT * FROM marketing_blog_posts
     ORDER BY updated_at DESC, id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map(mapBlogPostRow);
}

export async function getBlogPostById(id: number): Promise<MarketingBlogPost | null> {
  if (!pool || !Number.isInteger(id) || id <= 0) return null;
  await ensureMarketingBlogTables();
  const res = await pool.query("SELECT * FROM marketing_blog_posts WHERE id = $1 LIMIT 1", [id]);
  return res.rows[0] ? mapBlogPostRow(res.rows[0]) : null;
}

export async function createManualBlogDraft(input: Partial<MarketingBlogPost>): Promise<MarketingBlogPost> {
  if (!pool) throw new Error("Database not available.");
  await ensureMarketingBlogTables();

  const category = normalizeCategory(input.category);
  const defaultCover = getDefaultCoverForCategory(category);
  const title = String(input.title || "Untitled Pet Care Article").trim().slice(0, 120);
  const seoTitle = String(input.seoTitle || title).trim().slice(0, 80);
  const slug = await ensureUniqueSlug(input.slug || seoTitle || title);
  const metaDescription = String(input.metaDescription || "").trim().slice(0, 200);
  const focusKeyword = String(input.focusKeyword || "").trim().slice(0, 80);
  const secondaryKeywords = Array.isArray(input.secondaryKeywords)
    ? input.secondaryKeywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
    : [];
  const excerpt = String(input.excerpt || "").trim();
  const coverImageUrl =
    typeof input.coverImageUrl === "string" && isSafeHttpOrLocalAssetUrl(input.coverImageUrl)
      ? input.coverImageUrl.trim()
      : defaultCover.url;
  const coverImageAlt = String(input.coverImageAlt || defaultCover.defaultAlt).trim();
  const authorName = String(input.authorName || "PawShield Editorial Desk").trim().slice(0, 80);
  const sections = Array.isArray(input.sections) ? input.sections : [];
  const keyTakeaways = Array.isArray(input.keyTakeaways) ? input.keyTakeaways : [];
  const safetyDisclaimer = String(input.safetyDisclaimer || "").trim();
  const faqItems = Array.isArray(input.faqItems) ? input.faqItems : [];
  const internalLinks = Array.isArray(input.internalLinks) ? input.internalLinks : [];
  const citations = Array.isArray(input.citations) ? input.citations : [];
  const socialCaptions = sanitizeSocialCaptions(input.socialCaptions, title, focusKeyword);

  const audit = evaluateBlogCompliance({
    title,
    seoTitle,
    slug,
    metaDescription,
    focusKeyword,
    excerpt,
    coverImageUrl,
    coverImageAlt,
    sections,
    keyTakeaways,
    safetyDisclaimer,
    faqItems,
    internalLinks,
    citations,
  });

  const inserted = await pool.query(
    `INSERT INTO marketing_blog_posts (
      slug, title, seo_title, meta_description, focus_keyword, secondary_keywords,
      category, excerpt, cover_image_url, cover_image_alt, author_name,
      reading_time_min, word_count, sections, key_takeaways, safety_disclaimer,
      faq_items, internal_links, citations, social_captions, status,
      adsense_score, seo_score, compliance_passed, compliance_report
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'DRAFT',$21,$22,$23,$24
    ) RETURNING *`,
    [
      slug,
      title,
      seoTitle,
      metaDescription,
      focusKeyword,
      JSON.stringify(secondaryKeywords),
      category,
      excerpt,
      coverImageUrl,
      coverImageAlt,
      authorName,
      audit.readingTimeMin,
      audit.wordCount,
      JSON.stringify(sections),
      JSON.stringify(keyTakeaways),
      safetyDisclaimer,
      JSON.stringify(faqItems),
      JSON.stringify(internalLinks),
      JSON.stringify(citations),
      JSON.stringify(socialCaptions),
      audit.adsenseScore,
      audit.seoScore,
      audit.gatePassed,
      JSON.stringify(audit),
    ]
  );

  return mapBlogPostRow(inserted.rows[0]);
}

export async function updateBlogPostDraft(
  id: number,
  patch: Partial<MarketingBlogPost>
): Promise<MarketingBlogPost> {
  if (!pool) throw new Error("Database not available.");
  await ensureMarketingBlogTables();

  const current = await getBlogPostById(id);
  if (!current) {
    throw new Error("Blog post not found.");
  }

  const title = typeof patch.title === "string" ? patch.title.trim().slice(0, 120) : current.title;
  const seoTitle =
    typeof patch.seoTitle === "string" ? patch.seoTitle.trim().slice(0, 90) : current.seoTitle;
  const requestedSlug =
    typeof patch.slug === "string" && patch.slug.trim() ? patch.slug.trim() : current.slug;
  const slug =
    requestedSlug !== current.slug ? await ensureUniqueSlug(requestedSlug, id) : current.slug;
  const metaDescription =
    typeof patch.metaDescription === "string"
      ? patch.metaDescription.trim().slice(0, 220)
      : current.metaDescription;
  const focusKeyword =
    typeof patch.focusKeyword === "string"
      ? patch.focusKeyword.trim().slice(0, 80)
      : current.focusKeyword;
  const secondaryKeywords = Array.isArray(patch.secondaryKeywords)
    ? patch.secondaryKeywords
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k) => k.trim())
        .slice(0, 10)
    : current.secondaryKeywords;
  const category = patch.category ? normalizeCategory(patch.category) : current.category;
  const excerpt = typeof patch.excerpt === "string" ? patch.excerpt.trim() : current.excerpt;
  const coverImageUrl =
    typeof patch.coverImageUrl === "string"
      ? patch.coverImageUrl.trim()
      : current.coverImageUrl;
  const coverImageAlt =
    typeof patch.coverImageAlt === "string"
      ? patch.coverImageAlt.trim().slice(0, 160)
      : current.coverImageAlt;
  const authorName =
    typeof patch.authorName === "string" && patch.authorName.trim()
      ? patch.authorName.trim().slice(0, 80)
      : current.authorName;

  const sections: BlogSectionBlock[] = Array.isArray(patch.sections)
    ? patch.sections.map((s) => ({
        heading: String(s?.heading || "").trim(),
        paragraphs: Array.isArray(s?.paragraphs)
          ? s.paragraphs.map((p) => String(p || "").trim()).filter(Boolean)
          : [],
        bullets: Array.isArray(s?.bullets)
          ? s.bullets.map((b) => String(b || "").trim()).filter(Boolean)
          : [],
        calloutTip: typeof s?.calloutTip === "string" ? s.calloutTip.trim() : "",
      }))
    : current.sections;

  const keyTakeaways = Array.isArray(patch.keyTakeaways)
    ? patch.keyTakeaways.map((k) => String(k || "").trim()).filter(Boolean)
    : current.keyTakeaways;
  const safetyDisclaimer =
    typeof patch.safetyDisclaimer === "string"
      ? patch.safetyDisclaimer.trim()
      : current.safetyDisclaimer;
  const faqItems: BlogFaqItem[] = Array.isArray(patch.faqItems)
    ? patch.faqItems.map((f) => ({
        question: String(f?.question || "").trim(),
        answer: String(f?.answer || "").trim(),
      }))
    : current.faqItems;
  const internalLinks: BlogInternalLink[] = Array.isArray(patch.internalLinks)
    ? patch.internalLinks.map((l) => ({
        label: String(l?.label || "").trim(),
        path: String(l?.path || "").trim(),
        context: typeof l?.context === "string" ? l.context.trim() : "",
      }))
    : current.internalLinks;
  const citations: BlogCitation[] = Array.isArray(patch.citations)
    ? patch.citations.map((c) => ({
        title: String(c?.title || "").trim(),
        url: String(c?.url || "").trim(),
        publisher: typeof c?.publisher === "string" ? c.publisher.trim() : "",
      }))
    : current.citations;
  const socialCaptions = patch.socialCaptions
    ? sanitizeSocialCaptions(patch.socialCaptions, title, focusKeyword)
    : current.socialCaptions;

  const audit = evaluateBlogCompliance({
    title,
    seoTitle,
    slug,
    metaDescription,
    focusKeyword,
    excerpt,
    coverImageUrl,
    coverImageAlt,
    sections,
    keyTakeaways,
    safetyDisclaimer,
    faqItems,
    internalLinks,
    citations,
  });

  // Strict protection: if already PUBLISHED, edits that break compliance cannot stay PUBLISHED silently
  if (current.status === "PUBLISHED" && !audit.gatePassed) {
    const failedLabels = audit.checks
      .filter((c) => !c.passed)
      .map((c) => c.label)
      .join(", ");
    const err: any = new Error(
      `Cannot save changes to a live published post while AdSense/SEO gate checks fail (${failedLabels}). Fix the failing checks or unpublish to draft first.`
    );
    err.statusCode = 400;
    err.complianceReport = audit;
    throw err;
  }

  const updated = await pool.query(
    `UPDATE marketing_blog_posts
     SET slug = $1, title = $2, seo_title = $3, meta_description = $4, focus_keyword = $5,
         secondary_keywords = $6, category = $7, excerpt = $8, cover_image_url = $9,
         cover_image_alt = $10, author_name = $11, reading_time_min = $12, word_count = $13,
         sections = $14, key_takeaways = $15, safety_disclaimer = $16, faq_items = $17,
         internal_links = $18, citations = $19, social_captions = $20,
         adsense_score = $21, seo_score = $22, compliance_passed = $23,
         compliance_report = $24, updated_at = NOW()
     WHERE id = $25
     RETURNING *`,
    [
      slug,
      title,
      seoTitle,
      metaDescription,
      focusKeyword,
      JSON.stringify(secondaryKeywords),
      category,
      excerpt,
      coverImageUrl,
      coverImageAlt,
      authorName,
      audit.readingTimeMin,
      audit.wordCount,
      JSON.stringify(sections),
      JSON.stringify(keyTakeaways),
      safetyDisclaimer,
      JSON.stringify(faqItems),
      JSON.stringify(internalLinks),
      JSON.stringify(citations),
      JSON.stringify(socialCaptions),
      audit.adsenseScore,
      audit.seoScore,
      audit.gatePassed,
      JSON.stringify(audit),
      id,
    ]
  );

  return mapBlogPostRow(updated.rows[0]);
}

const SHARE_PLATFORMS: Array<{
  key: string;
  label: string;
  utmMedium: string;
}> = [
  { key: "facebook", label: "Facebook", utmMedium: "social" },
  { key: "x", label: "X / Twitter", utmMedium: "social" },
  { key: "linkedin", label: "LinkedIn", utmMedium: "social" },
  { key: "reddit", label: "Reddit", utmMedium: "community" },
  { key: "whatsapp", label: "WhatsApp", utmMedium: "messaging" },
  { key: "pinterest", label: "Pinterest", utmMedium: "social" },
  { key: "telegram", label: "Telegram", utmMedium: "messaging" },
  { key: "email", label: "Email Newsletter", utmMedium: "email" },
];

async function ensureTrackedShareLinksForPost(post: MarketingBlogPost, actor = "admin"): Promise<void> {
  if (!pool) return;
  await ensureSocialGrowthTables();
  const destinationPath = `/blog/${post.slug}`;
  const campaign = `blog_${post.slug.slice(0, 42)}`;

  for (const plat of SHARE_PLATFORMS) {
    const existing = await pool.query(
      `SELECT id FROM social_tracked_links
       WHERE destination_path = $1 AND platform = $2
       LIMIT 1`,
      [destinationPath, plat.key]
    );
    if (existing.rows.length > 0) continue;

    const shortHash = crypto
      .createHash("sha256")
      .update(`${post.id}:${plat.key}:${post.slug}:${Date.now()}`)
      .digest("hex")
      .slice(0, 7);
    const code = `b${post.id}${plat.key.slice(0, 2)}${shortHash}`.slice(0, 14);

    await pool.query(
      `INSERT INTO social_tracked_links (
        code, label, platform, destination_path, utm_source, utm_medium, utm_campaign, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (code) DO NOTHING`,
      [
        code,
        `Blog: ${post.title.slice(0, 56)} (${plat.label})`,
        plat.key,
        destinationPath,
        plat.key,
        plat.utmMedium,
        campaign,
        actor,
      ]
    );
  }
}

export async function publishBlogPost(
  id: number,
  actor = "admin"
): Promise<{ post: MarketingBlogPost }> {
  if (!pool) throw new Error("Database not available.");
  await ensureMarketingBlogTables();

  const current = await getBlogPostById(id);
  if (!current) {
    const err: any = new Error("Blog post not found.");
    err.statusCode = 404;
    throw err;
  }

  // Re-run deterministic 14-point AdSense & Technical SEO compliance gate server-side
  const audit = evaluateBlogCompliance({
    title: current.title,
    seoTitle: current.seoTitle,
    slug: current.slug,
    metaDescription: current.metaDescription,
    focusKeyword: current.focusKeyword,
    excerpt: current.excerpt,
    coverImageUrl: current.coverImageUrl,
    coverImageAlt: current.coverImageAlt,
    sections: current.sections,
    keyTakeaways: current.keyTakeaways,
    safetyDisclaimer: current.safetyDisclaimer,
    faqItems: current.faqItems,
    internalLinks: current.internalLinks,
    citations: current.citations,
  });

  if (!audit.gatePassed) {
    const failedNames = audit.checks
      .filter((c) => !c.passed)
      .map((c) => c.label)
      .join("; ");
    const err: any = new Error(
      `Publish blocked by AdSense & SEO Safety Gate: ${audit.failedCount} check(s) failing (${failedNames}).`
    );
    err.statusCode = 400;
    err.complianceReport = audit;
    throw err;
  }

  const res = await pool.query(
    `UPDATE marketing_blog_posts
     SET status = 'PUBLISHED',
         published_at = COALESCE(published_at, NOW()),
         adsense_score = $1,
         seo_score = $2,
         compliance_passed = TRUE,
         compliance_report = $3,
         updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [audit.adsenseScore, audit.seoScore, JSON.stringify(audit), id]
  );

  const publishedPost = mapBlogPostRow(res.rows[0]);
  await ensureTrackedShareLinksForPost(publishedPost, actor);

  return { post: publishedPost };
}

export async function unpublishBlogPost(id: number): Promise<MarketingBlogPost | null> {
  if (!pool || !Number.isInteger(id) || id <= 0) return null;
  await ensureMarketingBlogTables();
  const res = await pool.query(
    `UPDATE marketing_blog_posts
     SET status = 'DRAFT', updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id]
  );
  return res.rows[0] ? mapBlogPostRow(res.rows[0]) : null;
}

export async function deleteBlogPost(id: number): Promise<boolean> {
  if (!pool || !Number.isInteger(id) || id <= 0) return false;
  await ensureMarketingBlogTables();
  const res = await pool.query("DELETE FROM marketing_blog_posts WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

function buildDirectPlatformShareUrl(
  platform: string,
  shareUrl: string,
  title: string,
  description: string,
  coverImageUrl: string
): string {
  const encUrl = encodeURIComponent(shareUrl);
  const encTitle = encodeURIComponent(title);
  const encText = encodeURIComponent(`${title} — ${shareUrl}`);
  const encMedia = encodeURIComponent(coverImageUrl);
  const encDesc = encodeURIComponent(description);

  switch (platform) {
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`;
    case "x":
      return `https://twitter.com/intent/tweet?text=${encTitle}&url=${encUrl}`;
    case "linkedin":
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`;
    case "reddit":
      return `https://www.reddit.com/submit?url=${encUrl}&title=${encTitle}`;
    case "whatsapp":
      return `https://api.whatsapp.com/send?text=${encText}`;
    case "pinterest":
      return `https://pinterest.com/pin/create/button/?url=${encUrl}&media=${encMedia}&description=${encDesc}`;
    case "telegram":
      return `https://t.me/share/url?url=${encUrl}&text=${encTitle}`;
    case "email":
      return `mailto:?subject=${encTitle}&body=${encodeURIComponent(`${title}\n\n${description}\n\nRead here: ${shareUrl}`)}`;
    default:
      return shareUrl;
  }
}

export async function getBlogShareKit(postId: number, origin: string): Promise<BlogShareKit> {
  const post = await getBlogPostById(postId);
  if (!post) {
    const err: any = new Error("Blog post not found.");
    err.statusCode = 404;
    throw err;
  }

  await ensureTrackedShareLinksForPost(post);

  const cleanOrigin = origin.replace(/\/+$/, "");
  const canonicalUrl = `${cleanOrigin}/blog/${post.slug}`;
  const absoluteCover = post.coverImageUrl.startsWith("http")
    ? post.coverImageUrl
    : `${cleanOrigin}${post.coverImageUrl}`;

  let rows: any[] = [];
  if (pool) {
    const linkRes = await pool.query(
      `SELECT * FROM social_tracked_links
       WHERE destination_path = $1
       ORDER BY id ASC`,
      [`/blog/${post.slug}`]
    );
    rows = linkRes.rows;
  }

  const platformLinks: BlogTrackedShareLink[] = SHARE_PLATFORMS.map((plat) => {
    const row = rows.find((r) => r.platform === plat.key);
    const code = row ? String(row.code) : "";
    const shortUrl = code
      ? `${cleanOrigin}/go/${code}`
      : `${canonicalUrl}?utm_source=${plat.key}&utm_medium=${plat.utmMedium}&utm_campaign=blog_${post.slug.slice(0, 32)}`;
    const destinationUrl = `${canonicalUrl}?utm_source=${plat.key}&utm_medium=${plat.utmMedium}&utm_campaign=blog_${post.slug.slice(0, 32)}`;
    return {
      id: row ? Number(row.id) : 0,
      platform: plat.key,
      platformLabel: plat.label,
      code,
      shortUrl,
      destinationUrl,
      shareActionUrl: buildDirectPlatformShareUrl(
        plat.key,
        shortUrl,
        post.seoTitle || post.title,
        post.metaDescription || post.excerpt,
        absoluteCover
      ),
      clickCount: row ? Number(row.click_count || 0) : 0,
      lastClickedAt: row?.last_clicked_at ? new Date(row.last_clicked_at).toISOString() : null,
    };
  });

  const totalTrackedClicks = platformLinks.reduce((acc, item) => acc + item.clickCount, 0);

  return {
    postId: post.id,
    slug: post.slug,
    title: post.title,
    seoTitle: post.seoTitle,
    metaDescription: post.metaDescription,
    canonicalUrl,
    coverImageUrl: absoluteCover,
    coverImageAlt: post.coverImageAlt,
    status: post.status,
    totalTrackedClicks,
    platformLinks,
    captions: post.socialCaptions,
  };
}

export async function getMarketingStudioOverview(): Promise<MarketingStudioOverview> {
  await ensureMarketingBlogTables();
  const [trends, posts] = await Promise.all([listScrapedTrends(80), listBlogPostsAdmin(80)]);

  let totalShareClicks = 0;
  if (pool) {
    try {
      const clicksRes = await pool.query(
        "SELECT COALESCE(SUM(click_count), 0) AS total FROM social_tracked_links WHERE destination_path LIKE '/blog/%'"
      );
      totalShareClicks = Number(clicksRes.rows[0]?.total || 0);
    } catch {
      totalShareClicks = 0;
    }
  }

  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());

  return {
    stats: {
      totalTrends: trends.length,
      newTrends: trends.filter((t) => t.status === "NEW").length,
      totalArticles: posts.length,
      publishedArticles: posts.filter((p) => p.status === "PUBLISHED").length,
      draftArticles: posts.filter((p) => p.status === "DRAFT").length,
      gatePassingArticles: posts.filter((p) => p.compliancePassed).length,
      totalBlogViews: posts.reduce((acc, p) => acc + p.viewCount, 0),
      totalShareClicks,
    },
    connectors: [
      {
        id: "google_trends",
        name: "Google Trends Live RSS",
        active: true,
        mode: "Active (Live Feed)",
        description: "Real-time regional search breakouts from Google Trends.",
      },
      {
        id: "google_news",
        name: "Google News RSS",
        active: true,
        mode: "Active (Live Feed)",
        description: "Fresh news headlines & stories by keyword and region.",
      },
      {
        id: "reddit",
        name: "Reddit Community Threads",
        active: true,
        mode: "Active (Public JSON)",
        description: "Real pet parent questions, discussions, and hot threads.",
      },
      {
        id: "gemini_search",
        name: "Gemini Live Search & Social Radar",
        active: hasGemini,
        mode: hasGemini ? "Active (gemini-4-hydrogen)" : "Requires GEMINI_API_KEY",
        description: "AI-grounded discovery across Search Engines & Social Platforms.",
      },
    ],
    trends,
    posts,
  };
}

// ---------- PUBLIC BLOG & SEO INDEXING QUERIES ----------

export async function listPublishedBlogPosts(params?: {
  category?: string;
  search?: string;
  limit?: number;
}): Promise<MarketingBlogPost[]> {
  if (!pool) return [];
  await ensureMarketingBlogTables();
  const safeLimit = Math.min(Math.max(Number(params?.limit) || 30, 1), 100);
  const values: any[] = [];
  const clauses: string[] = ["status = 'PUBLISHED'"];

  if (params?.category && params.category !== "ALL") {
    values.push(params.category);
    clauses.push(`category = $${values.length}`);
  }
  if (params?.search && params.search.trim()) {
    values.push(`%${params.search.trim().toLowerCase()}%`);
    clauses.push(
      `(LOWER(title) LIKE $${values.length} OR LOWER(excerpt) LIKE $${values.length} OR LOWER(focus_keyword) LIKE $${values.length})`
    );
  }

  values.push(safeLimit);
  const res = await pool.query(
    `SELECT * FROM marketing_blog_posts
     WHERE ${clauses.join(" AND ")}
     ORDER BY published_at DESC NULLS LAST, id DESC
     LIMIT $${values.length}`,
    values
  );
  return res.rows.map(mapBlogPostRow);
}

export async function getPublishedBlogPostBySlug(
  slug: string,
  incrementViews = false
): Promise<MarketingBlogPost | null> {
  if (!pool || !slug || !slug.trim()) return null;
  await ensureMarketingBlogTables();
  const cleanSlug = slug.trim().toLowerCase();
  const res = await pool.query(
    "SELECT * FROM marketing_blog_posts WHERE slug = $1 AND status = 'PUBLISHED' LIMIT 1",
    [cleanSlug]
  );
  if (!res.rows[0]) return null;

  if (incrementViews) {
    try {
      await pool.query("UPDATE marketing_blog_posts SET view_count = view_count + 1 WHERE id = $1", [
        res.rows[0].id,
      ]);
      res.rows[0].view_count = Number(res.rows[0].view_count || 0) + 1;
    } catch {
      // non-blocking view increment
    }
  }
  return mapBlogPostRow(res.rows[0]);
}

export interface PublishedBlogSeoSummary {
  slug: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  excerpt: string;
  category: string;
  authorName: string;
  coverImageUrl: string;
  publishedAt: string;
  updatedAt: string;
}

export async function loadPublishedBlogPostsForSeo(): Promise<PublishedBlogSeoSummary[]> {
  if (!pool) return [];
  try {
    await ensureMarketingBlogTables();
    const res = await pool.query(
      `SELECT slug, title, seo_title, meta_description, excerpt, category, author_name, cover_image_url, published_at, updated_at
       FROM marketing_blog_posts
       WHERE status = 'PUBLISHED'
       ORDER BY published_at DESC NULLS LAST, updated_at DESC
       LIMIT 100`
    );
    return res.rows.map((r) => ({
      slug: String(r.slug),
      title: String(r.title),
      seoTitle: String(r.seo_title || r.title),
      metaDescription: String(r.meta_description || r.excerpt || ""),
      excerpt: String(r.excerpt || ""),
      category: String(r.category || "Pet Care News"),
      authorName: String(r.author_name || "PawShield Editorial Desk"),
      coverImageUrl: String(r.cover_image_url || CURATED_BLOG_COVERS[0].url),
      publishedAt: r.published_at ? new Date(r.published_at).toISOString() : new Date().toISOString(),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

function escapeXmlValue(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderBlogRssXml(
  origin: string,
  siteName: string,
  siteDescription: string,
  posts: PublishedBlogSeoSummary[]
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const itemsXml = posts
    .map((p) => {
      const link = `${cleanOrigin}/blog/${p.slug}`;
      const pubDate = new Date(p.publishedAt).toUTCString();
      return `    <item>
      <title>${escapeXmlValue(p.title)}</title>
      <link>${escapeXmlValue(link)}</link>
      <guid isPermaLink="true">${escapeXmlValue(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escapeXmlValue(p.category)}</category>
      <description>${escapeXmlValue(p.metaDescription || p.excerpt)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXmlValue(siteName)} — Blog &amp; Pet Care News</title>
    <link>${escapeXmlValue(`${cleanOrigin}/blog`)}</link>
    <atom:link href="${escapeXmlValue(`${cleanOrigin}/rss.xml`)}" rel="self" type="application/rss+xml" />
    <description>${escapeXmlValue(siteDescription)}</description>
    <language>en</language>
${itemsXml}
  </channel>
</rss>
`;
}

export function escapeHtmlAttr(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Server-side HTML meta & JSON-LD injector for /blog/:slug so social media crawlers
 * (Facebook, X/Twitter, LinkedIn, WhatsApp, Discord) and Googlebot see exact OG cards and schema.
 */
export function injectBlogPostMetaIntoHtml(
  htmlTemplate: string,
  post: MarketingBlogPost,
  origin: string,
  siteName: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const canonicalUrl = `${cleanOrigin}/blog/${post.slug}`;
  const ogImage = post.coverImageUrl.startsWith("http")
    ? post.coverImageUrl
    : `${cleanOrigin}${post.coverImageUrl || CURATED_BLOG_COVERS[0].url}`;
  const pageTitle = post.seoTitle || post.title;
  const pageDesc = post.metaDescription || post.excerpt;

  const blogPostingGraph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: post.title,
        description: pageDesc,
        image: ogImage,
        author: {
          "@type": "Organization",
          name: post.authorName || siteName,
        },
        publisher: {
          "@type": "Organization",
          name: siteName,
          logo: {
            "@type": "ImageObject",
            url: `${cleanOrigin}/favicon.svg`,
          },
        },
        datePublished: post.publishedAt || post.createdAt,
        dateModified: post.updatedAt,
        mainEntityOfPage: {
          "@type": "WebPage",
          "@id": canonicalUrl,
        },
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
                acceptedAnswer: {
                  "@type": "Answer",
                  text: faq.answer,
                },
              })),
            },
          ]
        : []),
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${cleanOrigin}/` },
          { "@type": "ListItem", position: 2, name: "Blog & News", item: `${cleanOrigin}/blog` },
          { "@type": "ListItem", position: 3, name: post.title, item: canonicalUrl },
        ],
      },
    ],
  };

  // Safely escape closing </script> inside JSON-LD
  const safeJsonLd = JSON.stringify(blogPostingGraph).replace(/</g, "\\u003c");

  const metaBlock = `
    <meta name="description" content="${escapeHtmlAttr(pageDesc)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />
    <meta property="og:title" content="${escapeHtmlAttr(pageTitle)}" />
    <meta property="og:description" content="${escapeHtmlAttr(pageDesc)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />
    <meta property="og:image:alt" content="${escapeHtmlAttr(post.coverImageAlt || post.title)}" />
    <meta property="article:published_time" content="${escapeHtmlAttr(post.publishedAt || post.createdAt)}" />
    <meta property="article:modified_time" content="${escapeHtmlAttr(post.updatedAt)}" />
    <meta property="article:section" content="${escapeHtmlAttr(post.category)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(pageTitle)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(pageDesc)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />
    <script id="ssr-blog-jsonld" type="application/ld+json">${safeJsonLd}</script>`;

  let out = htmlTemplate;
  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(pageTitle)}</title>`);
  }
  out = out.replace(/<\/head>/i, `${metaBlock}\n  </head>`);
  return out;
}
