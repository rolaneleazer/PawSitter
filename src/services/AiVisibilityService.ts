import { GoogleGenAI } from "@google/genai";
import { pool } from "../db/index.ts";
import {
  DEFAULT_SITE_CMS_CONFIG,
  mergeSiteCmsConfig,
  type CorePageKey,
  type SiteCmsConfig,
} from "../lib/siteConfigTypes.ts";
import {
  AI_CRAWLERS,
  buildDefaultAiVisibilitySettings,
  buildDefaultCrawlerPolicies,
  buildDefaultTrackedQueries,
  isPrivateOrLoopbackHost,
  isSafeHttpUrl,
  normalizePublicDomain,
  type AiCrawlerKey,
  type AiVisibilityProbeRecord,
  type AiVisibilitySettings,
  type GroundedSourceItem,
  type TrackedSearchQuery,
  type VisibilityAuditCheck,
  type VisibilityAuditReport,
  type VisibilityStatus,
} from "../lib/aiVisibilityTypes.ts";

let tablesEnsured = false;

export async function ensureAiVisibilityTables(): Promise<void> {
  if (!pool || tablesEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_visibility_settings (
      id SERIAL PRIMARY KEY,
      settings_json JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS ai_visibility_probes (
      id SERIAL PRIMARY KEY,
      query TEXT NOT NULL,
      target_brand TEXT NOT NULL,
      target_domain TEXT NOT NULL DEFAULT '',
      engine TEXT NOT NULL DEFAULT 'gemini_google_search',
      model_name TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      answer_text TEXT NOT NULL,
      cited_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      search_queries_used JSONB NOT NULL DEFAULT '[]'::jsonb,
      brand_mentioned BOOLEAN NOT NULL DEFAULT FALSE,
      domain_cited BOOLEAN NOT NULL DEFAULT FALSE,
      visibility_status TEXT NOT NULL DEFAULT 'NOT_FOUND',
      created_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  tablesEnsured = true;
}

export async function loadActiveSiteCmsConfig(): Promise<SiteCmsConfig> {
  if (!pool) return DEFAULT_SITE_CMS_CONFIG;
  try {
    const res = await pool.query(
      "SELECT config_json, updated_at FROM site_cms_configs ORDER BY id DESC LIMIT 1"
    );
    if (res.rows.length > 0 && res.rows[0].config_json) {
      return mergeSiteCmsConfig({
        ...res.rows[0].config_json,
        updatedAt: res.rows[0].updated_at
          ? new Date(res.rows[0].updated_at).toISOString()
          : undefined,
      });
    }
  } catch {
    // Table may not be seeded yet; default config remains valid.
  }
  return DEFAULT_SITE_CMS_CONFIG;
}

export function mergeAiVisibilitySettings(
  raw: Partial<AiVisibilitySettings> | null | undefined,
  siteConfig: SiteCmsConfig
): AiVisibilitySettings {
  const defaults = buildDefaultAiVisibilitySettings(
    siteConfig.global.siteName,
    siteConfig.global.tagline
  );
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const mergedPolicies = buildDefaultCrawlerPolicies();
  if (raw.crawlerPolicies && typeof raw.crawlerPolicies === "object") {
    for (const crawler of AI_CRAWLERS) {
      if (typeof raw.crawlerPolicies[crawler.key] === "boolean") {
        mergedPolicies[crawler.key] = raw.crawlerPolicies[crawler.key];
      }
    }
  }

  const sanitizedQueries: TrackedSearchQuery[] = Array.isArray(raw.trackedQueries)
    ? raw.trackedQueries
        .filter((q) => q && typeof q.query === "string" && q.query.trim().length > 0)
        .slice(0, 25)
        .map((q, idx) => ({
          id: typeof q.id === "string" && q.id.trim() ? q.id.trim() : `q-custom-${idx + 1}`,
          query: q.query.trim().slice(0, 220),
          category:
            q.category === "brand" ||
            q.category === "mission" ||
            q.category === "local" ||
            q.category === "custom"
              ? q.category
              : "custom",
        }))
    : defaults.trackedQueries;

  const sanitizedHighlights = Array.isArray(raw.llmsHighlights)
    ? raw.llmsHighlights
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .slice(0, 12)
        .map((item) => item.trim().slice(0, 320))
    : defaults.llmsHighlights;

  const sanitizedAliases = Array.isArray(raw.brandAliases)
    ? raw.brandAliases
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .slice(0, 12)
        .map((item) => item.trim().slice(0, 80))
    : defaults.brandAliases;

  return {
    publicDomain: typeof raw.publicDomain === "string" ? raw.publicDomain.trim() : defaults.publicDomain,
    brandAliases: sanitizedAliases,
    serviceRegions:
      typeof raw.serviceRegions === "string" && raw.serviceRegions.trim()
        ? raw.serviceRegions.trim().slice(0, 300)
        : defaults.serviceRegions,
    llmsSummary:
      typeof raw.llmsSummary === "string" && raw.llmsSummary.trim()
        ? raw.llmsSummary.trim().slice(0, 1200)
        : defaults.llmsSummary,
    llmsHighlights: sanitizedHighlights.length > 0 ? sanitizedHighlights : defaults.llmsHighlights,
    llmsCustomMarkdown:
      typeof raw.llmsCustomMarkdown === "string" ? raw.llmsCustomMarkdown.slice(0, 4000) : "",
    crawlerPolicies: mergedPolicies,
    trackedQueries:
      sanitizedQueries.length > 0
        ? sanitizedQueries
        : buildDefaultTrackedQueries(siteConfig.global.siteName),
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

export async function loadAiVisibilitySettings(
  siteConfig?: SiteCmsConfig
): Promise<{ settings: AiVisibilitySettings; siteConfig: SiteCmsConfig }> {
  const activeSite = siteConfig || (await loadActiveSiteCmsConfig());
  if (!pool) {
    return { settings: mergeAiVisibilitySettings(null, activeSite), siteConfig: activeSite };
  }
  try {
    await ensureAiVisibilityTables();
    const res = await pool.query(
      "SELECT settings_json, updated_by, updated_at FROM ai_visibility_settings ORDER BY id DESC LIMIT 1"
    );
    if (res.rows.length > 0 && res.rows[0].settings_json) {
      const merged = mergeAiVisibilitySettings(
        {
          ...res.rows[0].settings_json,
          updatedBy: res.rows[0].updated_by || undefined,
          updatedAt: res.rows[0].updated_at
            ? new Date(res.rows[0].updated_at).toISOString()
            : undefined,
        },
        activeSite
      );
      return { settings: merged, siteConfig: activeSite };
    }
  } catch (err: any) {
    console.warn("loadAiVisibilitySettings fallback:", err?.message || err);
  }
  return { settings: mergeAiVisibilitySettings(null, activeSite), siteConfig: activeSite };
}

export async function saveAiVisibilitySettings(
  incoming: Partial<AiVisibilitySettings>,
  actor: string
): Promise<AiVisibilitySettings> {
  const activeSite = await loadActiveSiteCmsConfig();
  const domainCheck = normalizePublicDomain(incoming.publicDomain || "");
  if (!domainCheck.valid) {
    throw new Error(domainCheck.error || "Invalid public domain URL");
  }

  const merged = mergeAiVisibilitySettings(
    {
      ...incoming,
      publicDomain: domainCheck.normalized,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    },
    activeSite
  );

  if (!pool) return merged;
  await ensureAiVisibilityTables();

  const existing = await pool.query(
    "SELECT id FROM ai_visibility_settings ORDER BY id DESC LIMIT 1"
  );
  if (existing.rows.length > 0) {
    await pool.query(
      "UPDATE ai_visibility_settings SET settings_json = $1, updated_by = $2, updated_at = NOW() WHERE id = $3",
      [JSON.stringify(merged), actor, existing.rows[0].id]
    );
  } else {
    await pool.query(
      "INSERT INTO ai_visibility_settings (settings_json, updated_by) VALUES ($1, $2)",
      [JSON.stringify(merged), actor]
    );
  }

  return merged;
}

export function resolveEffectiveOrigin(
  settings: AiVisibilitySettings,
  requestOrigin: string
): string {
  if (settings.publicDomain && isSafeHttpUrl(settings.publicDomain)) {
    return settings.publicDomain.replace(/\/+$/, "");
  }
  if (requestOrigin && isSafeHttpUrl(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, "");
  }
  return "https://pawshield.local";
}

export function renderRobotsTxt(origin: string, settings: AiVisibilitySettings): string {
  const botSections = AI_CRAWLERS.map((crawler) => {
    const allowed = settings.crawlerPolicies[crawler.key] !== false;
    return `User-agent: ${crawler.key}\n${allowed ? "Allow: /" : "Disallow: /"}`;
  }).join("\n\n");

  return `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /krawl-trap/
Disallow: /.env
Disallow: /wp-admin/
Disallow: /admin/backup.sql
Disallow: /phpmyadmin/
Disallow: /api/v1/debug/

# AI Search & Generative Platform Crawlers (Managed via AI Search & SEO Visibility)
${botSections}

User-agent: Mediapartners-Google
Allow: /

Sitemap: ${origin}/sitemap.xml
# LLMs.txt protocol for AI Search Platforms
# ${origin}/llms.txt
# ${origin}/llms-full.txt
`;
}

export interface PublishedGuideRow {
  slug: string;
  title: string;
  meta_description: string | null;
  ai_direct_answer: string | null;
  content_markdown?: string | null;
  updated_at?: string | Date | null;
}

export async function loadPublishedGuides(includeBody = false): Promise<PublishedGuideRow[]> {
  if (!pool) return [];
  try {
    const query = includeBody
      ? "SELECT slug, title, meta_description, ai_direct_answer, content_markdown, updated_at FROM seo_content_articles WHERE status = 'PUBLISHED' ORDER BY published_at DESC NULLS LAST, updated_at DESC LIMIT 25"
      : "SELECT slug, title, meta_description, ai_direct_answer, updated_at FROM seo_content_articles WHERE status = 'PUBLISHED' ORDER BY published_at DESC NULLS LAST, updated_at DESC LIMIT 30";
    const res = await pool.query(query);
    return res.rows as PublishedGuideRow[];
  } catch {
    return [];
  }
}

export interface PublishedBlogSeoRow {
  slug: string;
  title: string;
  metaDescription?: string | null;
  excerpt?: string | null;
  category?: string | null;
  updatedAt?: string | Date | null;
}

export function renderLlmsTxt(
  origin: string,
  settings: AiVisibilitySettings,
  siteConfig: SiteCmsConfig,
  guides: PublishedGuideRow[],
  blogPosts: PublishedBlogSeoRow[] = []
): string {
  const brand = siteConfig.global.siteName || "PawShield";
  const tagline = siteConfig.global.tagline || "Verified Pet Care Network";

  const lines: string[] = [
    `# ${brand} — ${tagline}`,
    `> ${settings.llmsSummary}`,
    "",
    "## Brand Overview & Service Regions",
    `- **Brand Name**: ${brand}`,
    `- **Official Website**: ${origin}`,
    `- **Service Regions**: ${settings.serviceRegions}`,
  ];

  if (settings.brandAliases.length > 0) {
    lines.push(`- **Also Known As**: ${settings.brandAliases.join(", ")}`);
  }
  if (siteConfig.footer.supportEmail) {
    lines.push(`- **Support Contact**: ${siteConfig.footer.supportEmail}`);
  }

  lines.push("", "## Key Facts & Pet-Care Trust Standards");
  for (const item of settings.llmsHighlights) {
    lines.push(`- ${item}`);
  }

  lines.push("", "## Core Public Pages");
  const coreKeys: CorePageKey[] = [
    "home",
    "search",
    "becomeSitter",
    "guides",
    "about",
    "contact",
    "terms",
    "privacy",
  ];
  for (const key of coreKeys) {
    const page = siteConfig.pages[key];
    if (!page || page.noIndex) continue;
    const pathUrl = page.route === "/" ? `${origin}/` : `${origin}${page.route}`;
    lines.push(`- [${page.seoTitle || page.label}](${pathUrl}): ${page.seoDescription || page.subheadline}`);
  }

  if (settings.llmsCustomMarkdown.trim()) {
    lines.push("", "## Additional Brand & FAQ Notes", settings.llmsCustomMarkdown.trim());
  }

  if (guides.length > 0) {
    lines.push("", "## Published Pet Care Guides & Reference Index");
    for (const row of guides) {
      lines.push(`### [${row.title}](${origin}/guides/${row.slug})`);
      if (row.ai_direct_answer) {
        lines.push(`> ${row.ai_direct_answer}`);
      }
      if (row.meta_description) {
        lines.push(row.meta_description);
      }
      lines.push("");
    }
  }

  if (blogPosts.length > 0) {
    lines.push("", "## Published Blog & Pet Care News");
    lines.push(`- [Blog & News Hub](${origin}/blog): Latest pet care news, seasonal safety advisories, and practical sitting advice.`);
    lines.push(`- [RSS Feed](${origin}/rss.xml): Live RSS 2.0 syndication feed.`);
    for (const post of blogPosts.slice(0, 25)) {
      lines.push(`### [${post.title}](${origin}/blog/${post.slug})`);
      if (post.metaDescription || post.excerpt) {
        lines.push(String(post.metaDescription || post.excerpt));
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").trim()}\n`;
}

export function renderLlmsFullTxt(
  origin: string,
  settings: AiVisibilitySettings,
  siteConfig: SiteCmsConfig,
  guides: PublishedGuideRow[],
  blogPosts: PublishedBlogSeoRow[] = []
): string {
  const base = renderLlmsTxt(origin, settings, siteConfig, [], blogPosts);
  const sections: string[] = [base.trim(), "", "---", "", "## Full Guide Transcripts"];
  for (const row of guides) {
    sections.push(`### ${row.title}`);
    sections.push(`URL: ${origin}/guides/${row.slug}`);
    if (row.ai_direct_answer) {
      sections.push(`Summary: ${row.ai_direct_answer}`);
    }
    if (row.content_markdown) {
      sections.push("", row.content_markdown);
    }
    sections.push("", "---", "");
  }
  return `${sections.join("\n").trim()}\n`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderSitemapXml(
  origin: string,
  siteConfig: SiteCmsConfig,
  guides: PublishedGuideRow[],
  blogPosts: PublishedBlogSeoRow[] = []
): string {
  const routePriority: Array<{ key: CorePageKey; changefreq: string; priority: string }> = [
    { key: "home", changefreq: "daily", priority: "1.0" },
    { key: "search", changefreq: "daily", priority: "0.9" },
    { key: "guides", changefreq: "daily", priority: "0.9" },
    { key: "becomeSitter", changefreq: "weekly", priority: "0.8" },
    { key: "about", changefreq: "monthly", priority: "0.7" },
    { key: "contact", changefreq: "monthly", priority: "0.6" },
    { key: "terms", changefreq: "monthly", priority: "0.5" },
    { key: "privacy", changefreq: "monthly", priority: "0.5" },
  ];

  const entries: string[] = [];
  for (const item of routePriority) {
    const page = siteConfig.pages[item.key];
    if (page?.noIndex) continue;
    const route = page?.route || "/";
    const loc = route === "/" ? `${origin}/` : `${origin}${route}`;
    entries.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <changefreq>${item.changefreq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`
    );
  }

  // Always include the public Blog & News hub
  entries.push(
    `  <url>\n    <loc>${escapeXml(`${origin}/blog`)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
  );

  for (const guide of guides) {
    const lastMod = new Date(guide.updated_at || Date.now()).toISOString().split("T")[0];
    entries.push(
      `  <url>\n    <loc>${escapeXml(`${origin}/guides/${guide.slug}`)}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.85</priority>\n  </url>`
    );
  }

  for (const post of blogPosts) {
    const lastMod = new Date(post.updatedAt || Date.now()).toISOString().split("T")[0];
    entries.push(
      `  <url>\n    <loc>${escapeXml(`${origin}/blog/${post.slug}`)}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.85</priority>\n  </url>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to run live Gemini Search checks."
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

function extractHostname(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function mapProbeRow(row: any): AiVisibilityProbeRecord {
  return {
    id: Number(row.id),
    query: String(row.query || ""),
    targetBrand: String(row.target_brand || ""),
    targetDomain: String(row.target_domain || ""),
    engine: String(row.engine || "gemini_google_search"),
    modelName: String(row.model_name || "gemini-4-hydrogen"),
    answerText: String(row.answer_text || ""),
    citedSources: Array.isArray(row.cited_sources) ? row.cited_sources : [],
    searchQueriesUsed: Array.isArray(row.search_queries_used) ? row.search_queries_used : [],
    brandMentioned: Boolean(row.brand_mentioned),
    domainCited: Boolean(row.domain_cited),
    visibilityStatus: (row.visibility_status || "NOT_FOUND") as VisibilityStatus,
    createdBy: String(row.created_by || "admin"),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function runLiveGeminiSearchProbe(params: {
  query: string;
  settings: AiVisibilitySettings;
  siteConfig: SiteCmsConfig;
  actor: string;
  requestOrigin: string;
}): Promise<AiVisibilityProbeRecord> {
  const cleanQuery = params.query.trim().slice(0, 240);
  if (!cleanQuery) {
    throw new Error("Search query cannot be empty.");
  }

  const ai = getGeminiClient();
  const modelName = "gemini-4-hydrogen";
  const targetBrand = (params.siteConfig.global.siteName || "PawShield").trim();
  const targetOrigin = resolveEffectiveOrigin(params.settings, params.requestOrigin);
  const targetHost = extractHostname(targetOrigin);

  const response = await ai.models.generateContent({
    model: modelName,
    contents: cleanQuery,
    config: {
      systemInstruction:
        "You are answering a real consumer web search query using live Google Search results. Answer objectively, accurately, and concisely in plain Markdown based strictly on what you find on the live web. Do not invent brands or websites that did not appear in search results.",
      tools: [{ googleSearch: {} }],
    },
  });

  const answerText = (response.text || "").trim() || "No text response was returned for this search query.";
  const groundingMeta = response.candidates?.[0]?.groundingMetadata as any;
  const rawChunks: any[] = Array.isArray(groundingMeta?.groundingChunks)
    ? groundingMeta.groundingChunks
    : [];
  const searchQueriesUsed: string[] = Array.isArray(groundingMeta?.webSearchQueries)
    ? groundingMeta.webSearchQueries.filter((q: unknown): q is string => typeof q === "string")
    : [];

  const seenUris = new Set<string>();
  const citedSources: GroundedSourceItem[] = [];
  for (const chunk of rawChunks) {
    const uri = typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim() : "";
    const title = typeof chunk?.web?.title === "string" ? chunk.web.title.trim() : "";
    if (!uri || !isSafeHttpUrl(uri) || seenUris.has(uri)) continue;
    seenUris.add(uri);
    const domain = extractHostname(uri);
    const matchesDomain =
      Boolean(targetHost) &&
      !isPrivateOrLoopbackHost(targetHost) &&
      !targetHost.endsWith(".local") &&
      (domain === targetHost || domain.endsWith(`.${targetHost}`));

    citedSources.push({
      title: title || domain || uri,
      uri,
      domain: domain || uri,
      matchesDomain,
    });
  }

  const brandCandidates = [targetBrand, ...params.settings.brandAliases]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2);

  const searchableCorpus = `${answerText}\n${citedSources.map((s) => `${s.title} ${s.domain}`).join("\n")}`.toLowerCase();
  const brandMentioned = brandCandidates.some((term) => searchableCorpus.includes(term));

  const domainCited =
    citedSources.some((s) => s.matchesDomain) ||
    (Boolean(targetHost) &&
      !isPrivateOrLoopbackHost(targetHost) &&
      !targetHost.endsWith(".local") &&
      answerText.toLowerCase().includes(targetHost));

  const visibilityStatus: VisibilityStatus = domainCited
    ? "CITED"
    : brandMentioned
    ? "MENTIONED"
    : "NOT_FOUND";

  if (!pool) {
    return {
      id: Date.now(),
      query: cleanQuery,
      targetBrand,
      targetDomain: targetOrigin,
      engine: "gemini_google_search",
      modelName,
      answerText,
      citedSources,
      searchQueriesUsed,
      brandMentioned,
      domainCited,
      visibilityStatus,
      createdBy: params.actor,
      createdAt: new Date().toISOString(),
    };
  }

  await ensureAiVisibilityTables();
  const inserted = await pool.query(
    `INSERT INTO ai_visibility_probes (
      query, target_brand, target_domain, engine, model_name,
      answer_text, cited_sources, search_queries_used,
      brand_mentioned, domain_cited, visibility_status, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *`,
    [
      cleanQuery,
      targetBrand,
      targetOrigin,
      "gemini_google_search",
      modelName,
      answerText,
      JSON.stringify(citedSources),
      JSON.stringify(searchQueriesUsed),
      brandMentioned,
      domainCited,
      visibilityStatus,
      params.actor,
    ]
  );

  return mapProbeRow(inserted.rows[0]);
}

export async function listAiVisibilityProbes(limit = 40): Promise<AiVisibilityProbeRecord[]> {
  if (!pool) return [];
  await ensureAiVisibilityTables();
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const res = await pool.query(
    "SELECT * FROM ai_visibility_probes ORDER BY created_at DESC, id DESC LIMIT $1",
    [safeLimit]
  );
  return res.rows.map(mapProbeRow);
}

export async function deleteAiVisibilityProbe(id: number): Promise<boolean> {
  if (!pool || !Number.isInteger(id) || id <= 0) return false;
  await ensureAiVisibilityTables();
  const res = await pool.query("DELETE FROM ai_visibility_probes WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

export async function runVisibilityReadinessAudit(
  settings: AiVisibilitySettings,
  siteConfig: SiteCmsConfig,
  requestOrigin: string
): Promise<VisibilityAuditReport> {
  const effectiveOrigin = resolveEffectiveOrigin(settings, requestOrigin);
  const guides = await loadPublishedGuides(false);
  const brandName = (siteConfig.global.siteName || "PawShield").trim();
  const checks: VisibilityAuditCheck[] = [];

  // 1. AI Crawler Access checks
  const blockedBots = AI_CRAWLERS.filter((c) => settings.crawlerPolicies[c.key] === false);
  checks.push({
    id: "crawlers-ai-access",
    category: "crawlers",
    title: "AI search & answer engine crawlers allowed in robots.txt",
    status: blockedBots.length === 0 ? "pass" : blockedBots.length <= 2 ? "warn" : "fail",
    detail:
      blockedBots.length === 0
        ? `All ${AI_CRAWLERS.length} AI and search crawlers (including OAI-SearchBot, GPTBot, Google-Extended, PerplexityBot, ClaudeBot, Bingbot) are allowed.`
        : `${blockedBots.length} crawler(s) currently blocked: ${blockedBots.map((b) => b.key).join(", ")}.`,
    actionType: blockedBots.length > 0 ? "enable_all_bots" : undefined,
    actionLabel: blockedBots.length > 0 ? "Allow All AI Bots" : undefined,
  });

  // 2. Canonical Public Domain check
  const effectiveHost = extractHostname(effectiveOrigin);
  const hasRealPublicDomain =
    Boolean(settings.publicDomain) &&
    !isPrivateOrLoopbackHost(effectiveHost) &&
    !effectiveHost.endsWith(".local");
  checks.push({
    id: "indexing-public-domain",
    category: "indexing",
    title: "Production public domain configured for sitemap & llms.txt",
    status: hasRealPublicDomain ? "pass" : "warn",
    detail: hasRealPublicDomain
      ? `Canonical URLs in sitemap.xml, robots.txt, and llms.txt point to ${effectiveOrigin}.`
      : `No custom production domain saved yet (currently falling back to ${effectiveOrigin}). Set your live Vercel or custom domain so search crawlers index canonical links.`,
    actionType: !hasRealPublicDomain ? "set_public_domain" : undefined,
    actionLabel: !hasRealPublicDomain ? "Set Public Domain" : undefined,
  });

  // 3. llms.txt & AI context completeness
  const summaryLen = settings.llmsSummary.trim().length;
  const mentionsBrandInSummary = settings.llmsSummary.toLowerCase().includes(brandName.toLowerCase());
  checks.push({
    id: "llms-summary-profile",
    category: "llms",
    title: "AI brand profile summary in /llms.txt & /.well-known/llms.txt",
    status: summaryLen >= 80 && mentionsBrandInSummary ? "pass" : "warn",
    detail:
      summaryLen >= 80 && mentionsBrandInSummary
        ? `Summary is ${summaryLen} characters and clearly introduces "${brandName}" for ChatGPT, Perplexity, Claude, and Gemini.`
        : `Summary is ${summaryLen} characters${mentionsBrandInSummary ? "" : ` and does not mention "${brandName}"`}. Aim for 100–400 clear characters naming your brand and core pet-care mission.`,
    actionType: summaryLen >= 80 && mentionsBrandInSummary ? undefined : "open_llms_editor",
    actionLabel: summaryLen >= 80 && mentionsBrandInSummary ? undefined : "Edit AI Profile",
  });

  checks.push({
    id: "llms-highlights",
    category: "llms",
    title: "Structured key trust facts in /llms.txt",
    status: settings.llmsHighlights.length >= 3 ? "pass" : "warn",
    detail: `${settings.llmsHighlights.length} factual bullet(s) published for AI answer extraction (recommended: at least 3 concrete trust points).`,
    actionType: settings.llmsHighlights.length < 3 ? "open_llms_editor" : undefined,
    actionLabel: settings.llmsHighlights.length < 3 ? "Add Key Facts" : undefined,
  });

  // 4. Published guides & sitemap coverage
  const indexedCorePages = (Object.keys(siteConfig.pages) as CorePageKey[]).filter(
    (k) => k !== "sitterProfile" && !siteConfig.pages[k]?.noIndex
  );
  checks.push({
    id: "indexing-sitemap-coverage",
    category: "indexing",
    title: "XML sitemap coverage (/sitemap.xml)",
    status: indexedCorePages.length >= 6 ? "pass" : "warn",
    detail: `Sitemap dynamically lists ${indexedCorePages.length} indexable core pages and ${guides.length} published pet-care guide(s).`,
    actionType: indexedCorePages.length < 6 ? "open_pages_studio" : undefined,
    actionLabel: indexedCorePages.length < 6 ? "Review Core Pages" : undefined,
  });

  checks.push({
    id: "llms-published-guides",
    category: "llms",
    title: "Citation-ready pet care guides indexed in /llms-full.txt",
    status: guides.length >= 2 ? "pass" : guides.length === 1 ? "warn" : "fail",
    detail:
      guides.length > 0
        ? `${guides.length} published pet-care guide(s) with direct answers are included in /llms.txt, /llms-full.txt, and /sitemap.xml.`
        : "No published guides found yet. Publishing pet-care guides dramatically increases non-brand discovery in AI search.",
  });

  // 5. Core public pages metadata & Schema.org checks (all 9 pages)
  const pageKeys: CorePageKey[] = [
    "home",
    "search",
    "sitterProfile",
    "becomeSitter",
    "about",
    "contact",
    "guides",
    "privacy",
    "terms",
  ];

  for (const key of pageKeys) {
    const page = siteConfig.pages[key];
    if (!page) continue;
    const titleLen = (page.seoTitle || "").trim().length;
    const descLen = (page.seoDescription || "").trim().length;
    const issues: string[] = [];

    if (page.noIndex) {
      issues.push("marked noIndex (hidden from Google & AI crawlers)");
    }
    if (titleLen < 25 || titleLen > 65) {
      issues.push(`title is ${titleLen} chars (target 30–60)`);
    }
    if (descLen < 90 || descLen > 170) {
      issues.push(`meta description is ${descLen} chars (target 120–160)`);
    }
    if (!page.schemaType) {
      issues.push("missing Schema.org JSON-LD type");
    }

    checks.push({
      id: `meta-page-${key}`,
      category: "metadata",
      title: `${page.label} (${page.route}) SEO & Schema`,
      status: page.noIndex ? "fail" : issues.length === 0 ? "pass" : "warn",
      detail:
        issues.length === 0
          ? `Title (${titleLen} chars), meta description (${descLen} chars), OpenGraph tags, and ${page.schemaType} JSON-LD are search-ready.`
          : `Needs attention: ${issues.join("; ")}.`,
      pageKey: key,
      actionType: issues.length > 0 ? "open_pages_studio" : undefined,
      actionLabel: issues.length > 0 ? "Fix in Pages Studio" : undefined,
    });
  }

  const passed = checks.filter((c) => c.status === "pass").length;
  const warnings = checks.filter((c) => c.status === "warn").length;
  const failed = checks.filter((c) => c.status === "fail").length;

  return {
    auditedAt: new Date().toISOString(),
    brandName,
    effectiveOrigin,
    publishedGuidesCount: guides.length,
    summary: {
      total: checks.length,
      passed,
      warnings,
      failed,
    },
    checks,
    previews: {
      robotsTxt: renderRobotsTxt(effectiveOrigin, settings),
      llmsTxt: renderLlmsTxt(effectiveOrigin, settings, siteConfig, guides),
      sitemapXml: renderSitemapXml(effectiveOrigin, siteConfig, guides),
    },
  };
}
