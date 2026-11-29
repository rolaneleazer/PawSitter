import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { pool } from "../db/index.ts";
import {
  loadAiVisibilitySettings,
  loadPublishedGuides,
  resolveEffectiveOrigin,
} from "./AiVisibilityService.ts";
import {
  getCachedVaultOrEnvSecret,
  resolveVaultSecret,
} from "./EncryptedVaultService.ts";
import {
  SOCIAL_PLATFORMS,
  getPlatformLabel,
  isValidExternalHttpUrl,
  sanitizeInternalDestinationPath,
  type CampaignStatus,
  type DiscoveredThreadItem,
  type GeneratedPostPayload,
  type GeneratedReplyAngle,
  type LeadStatus,
  type PostFormat,
  type SocialCampaignRecord,
  type SocialConnectorStatus,
  type SocialGrowthOverview,
  type SocialPlatform,
  type ThreadIntent,
  type TrackedShortLinkRecord,
  type VoiceAngle,
} from "../lib/socialGrowthTypes.ts";

let socialTablesEnsured = false;

export async function ensureSocialGrowthTables(): Promise<void> {
  if (!pool || socialTablesEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS social_discovered_threads (
      id SERIAL PRIMARY KEY,
      platform TEXT NOT NULL,
      source_engine TEXT NOT NULL DEFAULT 'gemini_search',
      title TEXT NOT NULL,
      snippet TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      community_or_author TEXT NOT NULL DEFAULT '',
      intent TEXT NOT NULL DEFAULT 'COMMUNITY_QUESTION',
      engagement_hint TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'NEW',
      notes TEXT DEFAULT '',
      created_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS social_tracked_links (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      platform TEXT NOT NULL,
      destination_path TEXT NOT NULL,
      utm_source TEXT NOT NULL,
      utm_medium TEXT NOT NULL DEFAULT 'social',
      utm_campaign TEXT NOT NULL,
      click_count INTEGER NOT NULL DEFAULT 0,
      last_clicked_at TIMESTAMP,
      created_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS social_link_clicks (
      id SERIAL PRIMARY KEY,
      link_id INTEGER NOT NULL REFERENCES social_tracked_links(id) ON DELETE CASCADE,
      referrer_host TEXT DEFAULT '',
      user_agent_type TEXT DEFAULT 'web',
      clicked_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS social_campaigns (
      id SERIAL PRIMARY KEY,
      platform TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'POST',
      title TEXT NOT NULL,
      hook TEXT NOT NULL DEFAULT '',
      content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
      call_to_action TEXT NOT NULL DEFAULT '',
      hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
      first_comment TEXT DEFAULT '',
      posting_tip TEXT DEFAULT '',
      destination_path TEXT NOT NULL DEFAULT '/search',
      tracked_link_id INTEGER REFERENCES social_tracked_links(id) ON DELETE SET NULL,
      source_thread_id INTEGER REFERENCES social_discovered_threads(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      published_url TEXT DEFAULT '',
      created_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  socialTablesEnsured = true;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to run live web discovery and post generation."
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

export function getConnectorStatuses(): SocialConnectorStatus[] {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const apifyVal = getCachedVaultOrEnvSecret("APIFY_API_TOKEN");
  const scVal = getCachedVaultOrEnvSecret("SCRAPECREATORS_API_KEY");
  const hasApify = Boolean(apifyVal);
  const hasScrapeCreators = Boolean(scVal);

  return [
    {
      id: "gemini_search",
      name: "Gemini Live Web Search",
      active: hasGemini,
      mode: hasGemini ? "Active" : "Requires GEMINI_API_KEY",
      description: "Live Google Search grounding across all 8 social networks.",
    },
    {
      id: "reddit_public",
      name: "Reddit Public Feed",
      active: true,
      mode: "Active (No Key Needed)",
      description: "Live public Reddit thread discovery with real post counts.",
    },
    {
      id: "apify",
      name: "Apify Scraping API",
      active: hasApify,
      mode: hasApify
        ? process.env.APIFY_API_TOKEN?.trim() === apifyVal
          ? "Connected via Env"
          : "Connected (Vault)"
        : "Optional (Integrations Vault)",
      description: "Optional deep social actor connector managed via Encrypted Integrations Vault.",
    },
    {
      id: "scrapecreators",
      name: "ScrapeCreators API",
      active: hasScrapeCreators,
      mode: hasScrapeCreators
        ? process.env.SCRAPECREATORS_API_KEY?.trim() === scVal
          ? "Connected via Env"
          : "Connected (Vault)"
        : "Optional (Integrations Vault)",
      description: "Optional TikTok/Instagram/Threads scraper connector via Encrypted Integrations Vault.",
    },
  ];
}

function inferPlatformFromUrl(url: string, fallback: SocialPlatform): SocialPlatform {
  const lower = url.toLowerCase();
  if (lower.includes("reddit.com")) return "reddit";
  if (lower.includes("threads.net") || lower.includes("threads.com")) return "threads";
  if (lower.includes("facebook.com") || lower.includes("fb.com")) return "facebook";
  if (lower.includes("instagram.com")) return "instagram";
  if (lower.includes("tiktok.com")) return "tiktok";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube_shorts";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "x";
  if (lower.includes("linkedin.com")) return "linkedin";
  return fallback;
}

function classifyIntent(text: string): ThreadIntent {
  const lower = text.toLowerCase();
  if (
    /looking for|recommend|need a|anyone know|lf\b|pet sitter|dog sitter|cat sitter|boarding near|who can watch/.test(
      lower
    )
  ) {
    return "HIGH_INTENT_LEAD";
  }
  if (/how to|tips|should i|advice|safe|question|\?/.test(lower)) {
    return "COMMUNITY_QUESTION";
  }
  return "TRENDING_TOPIC";
}

function extractHostPathLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const segs = parsed.pathname.split("/").filter(Boolean);
    if (parsed.hostname.includes("reddit.com") && segs[0] === "r" && segs[1]) {
      return `r/${segs[1]}`;
    }
    if (segs[0]) {
      return `${parsed.hostname.replace(/^www\./, "")}/${segs[0]}`;
    }
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

async function fetchPublicRedditThreads(query: string, limit = 6): Promise<DiscoveredThreadItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=relevance&t=year&limit=${limit}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "PawShieldSocialGrowth/1.0 (+https://pawshield.ph)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const children: any[] = data?.data?.children || [];
    const results: DiscoveredThreadItem[] = [];

    for (const item of children) {
      const post = item?.data;
      if (!post || !post.permalink || !post.title) continue;
      const fullUrl = `https://www.reddit.com${post.permalink}`;
      if (!isValidExternalHttpUrl(fullUrl)) continue;
      const snippet = String(post.selftext || post.title || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 260);
      results.push({
        platform: "reddit",
        sourceEngine: "reddit_public",
        title: String(post.title).trim().slice(0, 180),
        snippet: snippet || "Public Reddit community discussion.",
        url: fullUrl,
        communityOrAuthor: post.subreddit_name_prefixed || `u/${post.author || "reddit"}`,
        intent: classifyIntent(`${post.title} ${snippet}`),
        engagementHint: `${Number(post.ups || 0)} upvotes · ${Number(post.num_comments || 0)} comments`,
      });
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchScrapeCreatorsOptional(
  query: string,
  platforms: SocialPlatform[]
): Promise<DiscoveredThreadItem[]> {
  const { value: apiKey } = await resolveVaultSecret("SCRAPECREATORS_API_KEY");
  if (!apiKey) return [];
  const wantsTikTok = platforms.includes("tiktok");
  if (!wantsTikTok) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const endpoint = `https://api.scrapecreators.com/v1/tiktok/search/keyword?query=${encodeURIComponent(query)}`;
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { "x-api-key": apiKey },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const list: any[] = Array.isArray(data?.search_item_list)
      ? data.search_item_list
      : Array.isArray(data?.videos)
      ? data.videos
      : [];
    const items: DiscoveredThreadItem[] = [];
    for (const entry of list.slice(0, 4)) {
      const info = entry?.aweme_info || entry;
      const desc = String(info?.desc || info?.title || "").trim();
      const author = info?.author?.unique_id || info?.author?.nickname || "tiktok";
      const videoId = info?.aweme_id || info?.id;
      const url = videoId
        ? `https://www.tiktok.com/@${encodeURIComponent(author)}/video/${encodeURIComponent(videoId)}`
        : "";
      if (!desc || !isValidExternalHttpUrl(url)) continue;
      items.push({
        platform: "tiktok",
        sourceEngine: "scrapecreators",
        title: desc.slice(0, 140),
        snippet: desc.slice(0, 240),
        url,
        communityOrAuthor: `@${author}`,
        intent: classifyIntent(desc),
        engagementHint: info?.statistics?.digg_count
          ? `${Number(info.statistics.digg_count).toLocaleString()} likes`
          : "ScrapeCreators Live",
      });
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchGeminiLiveSocialDiscovery(
  query: string,
  platforms: SocialPlatform[],
  region: string
): Promise<{ threads: DiscoveredThreadItem[]; summary: string; queriesUsed: string[] }> {
  const ai = getGeminiClient();
  const selectedMeta = SOCIAL_PLATFORMS.filter((p) => platforms.includes(p.id));
  const platformNames = selectedMeta.map((p) => p.label).join(", ");
  const siteHints = selectedMeta
    .slice(0, 5)
    .map((p) => p.domainFilter)
    .join(" OR ");

  const prompt = `Search the live public web for recent social media threads, community discussions, and trending pet-care posts matching: "${query}"${
    region ? ` (focus region: ${region})` : ""
  }.
Prioritize public links from: ${platformNames} (${siteHints}).
Summarize the top 4-6 real discussions or trends you find in concise Markdown bullet points (mentioning the platform and what pet owners are asking or talking about). Do not invent URLs.`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "You are a social listening analyst. Use live Google Search results to find genuine public discussions and trends. Be concise, factual, and grounded only in real web search results.",
      tools: [{ googleSearch: {} }],
    },
  });

  const summary = (response.text || "").trim();
  const groundingMeta = response.candidates?.[0]?.groundingMetadata as any;
  const rawChunks: any[] = Array.isArray(groundingMeta?.groundingChunks)
    ? groundingMeta.groundingChunks
    : [];
  const queriesUsed: string[] = Array.isArray(groundingMeta?.webSearchQueries)
    ? groundingMeta.webSearchQueries.filter((q: unknown): q is string => typeof q === "string")
    : [];

  const fallbackPlatform = platforms[0] || "reddit";
  const threads: DiscoveredThreadItem[] = [];
  const seen = new Set<string>();

  for (const chunk of rawChunks) {
    const uri = typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim() : "";
    const title = typeof chunk?.web?.title === "string" ? chunk.web.title.trim() : "";
    if (!uri || !isValidExternalHttpUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    const detectedPlatform = inferPlatformFromUrl(uri, fallbackPlatform);
    threads.push({
      platform: detectedPlatform,
      sourceEngine: "gemini_search",
      title: title || `Discussion on ${getPlatformLabel(detectedPlatform)}`,
      snippet: `Live web discussion discovered via Google Search for "${query}". Open thread to read full conversation or draft a helpful reply.`,
      url: uri,
      communityOrAuthor: extractHostPathLabel(uri),
      intent: classifyIntent(`${title} ${query}`),
      engagementHint: "Live Search Grounded",
    });
  }

  return { threads, summary, queriesUsed };
}

export async function discoverLiveSocialThreads(params: {
  query: string;
  platforms: SocialPlatform[];
  region?: string;
}): Promise<{
  threads: DiscoveredThreadItem[];
  trendSummary: string;
  queriesUsed: string[];
  enginesUsed: string[];
}> {
  const cleanQuery = params.query.trim().slice(0, 220);
  if (!cleanQuery) {
    throw new Error("Please enter a topic or keyword to scan live threads.");
  }

  const validPlatforms: SocialPlatform[] =
    Array.isArray(params.platforms) && params.platforms.length > 0
      ? params.platforms.filter((p) => SOCIAL_PLATFORMS.some((m) => m.id === p))
      : SOCIAL_PLATFORMS.map((p) => p.id);

  const region = (params.region || "").trim().slice(0, 80);
  const enginesUsed: string[] = [];

  const tasks: [
    Promise<{ threads: DiscoveredThreadItem[]; summary: string; queriesUsed: string[] } | null>,
    Promise<DiscoveredThreadItem[]>,
    Promise<DiscoveredThreadItem[]>
  ] = [
    process.env.GEMINI_API_KEY?.trim()
      ? fetchGeminiLiveSocialDiscovery(cleanQuery, validPlatforms, region)
      : Promise.resolve(null),
    validPlatforms.includes("reddit")
      ? fetchPublicRedditThreads(region ? `${cleanQuery} ${region}` : cleanQuery, 6)
      : Promise.resolve([]),
    fetchScrapeCreatorsOptional(cleanQuery, validPlatforms),
  ];

  const [geminiResult, redditThreads, scrapeCreatorsThreads] = await Promise.all(tasks);

  const merged: DiscoveredThreadItem[] = [];
  const seenUrls = new Set<string>();
  const addUnique = (items: DiscoveredThreadItem[]) => {
    for (const item of items) {
      const key = item.url.replace(/\/+$/, "").toLowerCase();
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      merged.push(item);
    }
  };

  if (redditThreads.length > 0) {
    enginesUsed.push("Reddit Public Feed");
    addUnique(redditThreads);
  }
  if (scrapeCreatorsThreads.length > 0) {
    enginesUsed.push("ScrapeCreators API");
    addUnique(scrapeCreatorsThreads);
  }
  if (geminiResult) {
    enginesUsed.push("Gemini Live Web Search");
    addUnique(geminiResult.threads);
  }

  if (!geminiResult && merged.length === 0) {
    throw new Error(
      "No live threads returned. Configure GEMINI_API_KEY in Settings > Secrets for cross-platform web search discovery."
    );
  }

  return {
    threads: merged.slice(0, 18),
    trendSummary: geminiResult?.summary || "",
    queriesUsed: geminiResult?.queriesUsed || [],
    enginesUsed,
  };
}

function generateShortCode(platform: SocialPlatform): string {
  const prefix = platform.slice(0, 2).toLowerCase();
  const rand = crypto.randomBytes(3).toString("hex");
  return `${prefix}-${rand}`;
}

function mapTrackedLinkRow(row: any): TrackedShortLinkRecord {
  return {
    id: Number(row.id),
    code: String(row.code),
    label: String(row.label),
    platform: row.platform as SocialPlatform,
    destinationPath: String(row.destination_path),
    utmSource: String(row.utm_source),
    utmMedium: String(row.utm_medium),
    utmCampaign: String(row.utm_campaign),
    clickCount: Number(row.click_count || 0),
    lastClickedAt: row.last_clicked_at ? new Date(row.last_clicked_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function createTrackedShortLink(params: {
  label: string;
  platform: SocialPlatform;
  destinationPath: string;
  utmCampaign: string;
  actor: string;
}): Promise<TrackedShortLinkRecord> {
  await ensureSocialGrowthTables();
  const safePath = sanitizeInternalDestinationPath(params.destinationPath);
  const safeLabel = (params.label || "Social Campaign Link").trim().slice(0, 120);
  const safeCampaign =
    (params.utmCampaign || safeLabel)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "social-growth";
  const code = generateShortCode(params.platform);

  const inserted = await pool.query(
    `INSERT INTO social_tracked_links (
      code, label, platform, destination_path, utm_source, utm_medium, utm_campaign, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *`,
    [code, safeLabel, params.platform, safePath, params.platform, "social", safeCampaign, params.actor]
  );
  return mapTrackedLinkRow(inserted.rows[0]);
}

export async function listTrackedShortLinks(limit = 50): Promise<TrackedShortLinkRecord[]> {
  if (!pool) return [];
  await ensureSocialGrowthTables();
  const res = await pool.query(
    "SELECT * FROM social_tracked_links ORDER BY created_at DESC, id DESC LIMIT $1",
    [Math.min(Math.max(limit, 1), 100)]
  );
  return res.rows.map(mapTrackedLinkRow);
}

export async function deleteTrackedShortLink(id: number): Promise<boolean> {
  if (!pool || !Number.isInteger(id) || id <= 0) return false;
  await ensureSocialGrowthTables();
  const res = await pool.query("DELETE FROM social_tracked_links WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

export async function resolveTrackedRedirectAndLogClick(
  rawCode: string,
  referrerHeader: string | undefined,
  userAgentHeader: string | undefined
): Promise<string | null> {
  if (!pool) return null;
  const code = (rawCode || "").trim().slice(0, 40);
  if (!/^[a-z0-9-]+$/i.test(code)) return null;

  await ensureSocialGrowthTables();
  const res = await pool.query("SELECT * FROM social_tracked_links WHERE code = $1 LIMIT 1", [code]);
  if (res.rows.length === 0) return null;

  const link = mapTrackedLinkRow(res.rows[0]);
  let referrerHost = "";
  if (referrerHeader && isValidExternalHttpUrl(referrerHeader)) {
    try {
      referrerHost = new URL(referrerHeader).hostname.replace(/^www\./, "").slice(0, 120);
    } catch {
      referrerHost = "";
    }
  }
  const ua = (userAgentHeader || "").toLowerCase();
  const uaType = /mobile|android|iphone|ipad/.test(ua) ? "mobile" : "desktop";

  await pool.query(
    "UPDATE social_tracked_links SET click_count = click_count + 1, last_clicked_at = NOW() WHERE id = $1",
    [link.id]
  );
  await pool.query(
    "INSERT INTO social_link_clicks (link_id, referrer_host, user_agent_type) VALUES ($1, $2, $3)",
    [link.id, referrerHost, uaType]
  );

  const safePath = sanitizeInternalDestinationPath(link.destinationPath);
  const sep = safePath.includes("?") ? "&" : "?";
  const qs = new URLSearchParams({
    utm_source: link.utmSource,
    utm_medium: link.utmMedium,
    utm_campaign: link.utmCampaign,
  }).toString();
  return `${safePath}${sep}${qs}`;
}

export async function generateTrendingPostWithAI(params: {
  platform: SocialPlatform;
  format: PostFormat;
  destinationPath: string;
  voiceAngle: VoiceAngle;
  topic: string;
  sourceThreadTitle?: string;
  sourceThreadSnippet?: string;
  trackedUrl: string;
  brandName: string;
  tagline: string;
}): Promise<GeneratedPostPayload> {
  const ai = getGeminiClient();
  const platformLabel = getPlatformLabel(params.platform);

  const formatInstruction =
    params.format === "THREAD"
      ? "Return 4 to 6 concise, numbered sequential thread posts inside `blocks` (each punchy and under 280 characters where suitable)."
      : params.format === "CAROUSEL"
      ? "Return 5 to 6 carousel slide scripts inside `blocks` formatted as 'Slide 1: ...', 'Slide 2: ...' plus a caption."
      : params.format === "VIDEO_SCRIPT"
      ? "Return 4 timed short-form video scenes inside `blocks` (0-3s Hook, 3-20s Problem, 20-45s Pet-Care Solution, 45-60s Call to Action)."
      : "Return 2 to 4 well-paced paragraphs inside `blocks` ready to paste as a single engaging social post.";

  const prompt = `Create a high-performing, authentic, non-spammy ${platformLabel} ${params.format} for ${params.brandName} (${params.tagline}).
Topic / Trend: ${params.topic}
${params.sourceThreadTitle ? `Inspired by real community discussion: "${params.sourceThreadTitle}" (${params.sourceThreadSnippet || ""})` : ""}
Voice angle: ${params.voiceAngle.replace(/_/g, " ")}
App destination to promote naturally: ${params.destinationPath}
Tracked link to embed cleanly in the call to action: ${params.trackedUrl}

Requirements:
- Speak directly to loving pet parents (or trustworthy pet caregivers if destination is /become-a-sitter).
- Lead with genuine value, empathy, or a relatable pet-care insight so the post earns organic engagement and shares.
- ${formatInstruction}
- Include the exact tracked URL (${params.trackedUrl}) naturally in the CTA or final block without sounding robotic.
- Keep hashtags relevant (3 to 6 concise tags without # symbol prefix).`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "You are a senior consumer pet-care social growth strategist. Write warm, human, authentic social content tailored to the exact platform conventions.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: "Internal campaign title" },
          hook: { type: Type.STRING, description: "Opening scroll-stopping hook line" },
          blocks: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Post paragraphs, thread entries, carousel slides, or video scenes",
          },
          callToAction: { type: Type.STRING, description: "Clear CTA line including the tracked URL" },
          hashtags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Relevant social hashtags without leading #",
          },
          firstComment: {
            type: Type.STRING,
            description: "Follow-up first comment to spark discussion and pin the link",
          },
          postingTip: {
            type: Type.STRING,
            description: "Practical 1-sentence tip for posting cleanly on this platform",
          },
        },
        required: ["title", "hook", "blocks", "callToAction", "hashtags", "firstComment", "postingTip"],
      },
    },
  });

  const parsed = JSON.parse((response.text || "{}").trim()) as Partial<GeneratedPostPayload>;
  return {
    title: String(parsed.title || `${platformLabel}: ${params.topic.slice(0, 60)}`),
    hook: String(parsed.hook || ""),
    blocks: Array.isArray(parsed.blocks) && parsed.blocks.length > 0 ? parsed.blocks.map(String) : [params.topic],
    callToAction: String(parsed.callToAction || `Explore verified pet care here: ${params.trackedUrl}`),
    hashtags: Array.isArray(parsed.hashtags)
      ? parsed.hashtags.map((h) => String(h).replace(/^#/, "").trim()).filter(Boolean).slice(0, 8)
      : ["PetCare", "PetSitting"],
    firstComment: String(parsed.firstComment || ""),
    postingTip: String(parsed.postingTip || "Post during evening pet-parent browsing hours and reply to early comments."),
  };
}

export async function generateHelpfulRepliesWithAI(params: {
  platform: SocialPlatform;
  threadTitle: string;
  threadSnippet: string;
  destinationPath: string;
  trackedUrl: string;
  brandName: string;
}): Promise<GeneratedReplyAngle[]> {
  const ai = getGeminiClient();
  const platformLabel = getPlatformLabel(params.platform);

  const prompt = `A pet owner or community member posted this discussion on ${platformLabel}:
Title: "${params.threadTitle}"
Context: "${params.threadSnippet || params.threadTitle}"

Draft 3 genuinely helpful, human, community-safe reply options for ${params.brandName} that DO NOT feel spammy or pushy, while subtly mentioning ${params.brandName} and including ${params.trackedUrl} (pointing to ${params.destinationPath}) naturally where helpful:
1. "Helpful Advice First" — gives practical pet-care advice first, brief optional mention at the end.
2. "Safety Checklist Tip" — shares 2-3 key vetting tips (ID check, meet-and-greet, GPS updates) and points to the link.
3. "Direct Care Match" — warm, direct recommendation for finding a verified local caregiver.`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "You write empathetic, community-respectful social replies that moderators welcome and pet parents trust. Avoid hype, excessive emojis, or sales clichés.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            angle: { type: Type.STRING },
            label: { type: Type.STRING },
            replyText: { type: Type.STRING },
            whyItWorks: { type: Type.STRING },
          },
          required: ["angle", "label", "replyText", "whyItWorks"],
        },
      },
    },
  });

  const parsed = JSON.parse((response.text || "[]").trim());
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, 3).map((item: any, idx: number) => ({
    angle: String(item.angle || `angle-${idx + 1}`),
    label: String(item.label || `Reply Option ${idx + 1}`),
    replyText: String(item.replyText || ""),
    whyItWorks: String(item.whyItWorks || ""),
  }));
}

function mapLeadRow(row: any): DiscoveredThreadItem {
  return {
    id: Number(row.id),
    platform: row.platform as SocialPlatform,
    sourceEngine: row.source_engine as DiscoveredThreadItem["sourceEngine"],
    title: String(row.title || ""),
    snippet: String(row.snippet || ""),
    url: String(row.url || ""),
    communityOrAuthor: String(row.community_or_author || ""),
    intent: (row.intent || "COMMUNITY_QUESTION") as ThreadIntent,
    engagementHint: String(row.engagement_hint || ""),
    status: (row.status || "NEW") as LeadStatus,
    notes: String(row.notes || ""),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
  };
}

export async function saveDiscoveredLead(
  lead: DiscoveredThreadItem,
  actor: string
): Promise<DiscoveredThreadItem> {
  await ensureSocialGrowthTables();
  if (!isValidExternalHttpUrl(lead.url)) {
    throw new Error("A valid http(s) thread URL is required.");
  }
  const existing = await pool.query(
    "SELECT * FROM social_discovered_threads WHERE url = $1 LIMIT 1",
    [lead.url.trim()]
  );
  if (existing.rows.length > 0) {
    return mapLeadRow(existing.rows[0]);
  }
  const inserted = await pool.query(
    `INSERT INTO social_discovered_threads (
      platform, source_engine, title, snippet, url, community_or_author, intent, engagement_hint, status, notes, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING *`,
    [
      lead.platform,
      lead.sourceEngine || "gemini_search",
      lead.title.trim().slice(0, 220),
      (lead.snippet || "").trim().slice(0, 600),
      lead.url.trim().slice(0, 500),
      (lead.communityOrAuthor || "").trim().slice(0, 120),
      lead.intent || "COMMUNITY_QUESTION",
      (lead.engagementHint || "").trim().slice(0, 120),
      lead.status || "NEW",
      (lead.notes || "").trim().slice(0, 400),
      actor,
    ]
  );
  return mapLeadRow(inserted.rows[0]);
}

export async function listSavedLeads(limit = 50): Promise<DiscoveredThreadItem[]> {
  if (!pool) return [];
  await ensureSocialGrowthTables();
  const res = await pool.query(
    "SELECT * FROM social_discovered_threads ORDER BY created_at DESC, id DESC LIMIT $1",
    [Math.min(Math.max(limit, 1), 100)]
  );
  return res.rows.map(mapLeadRow);
}

export async function updateSavedLead(
  id: number,
  updates: { status?: LeadStatus; notes?: string }
): Promise<DiscoveredThreadItem | null> {
  await ensureSocialGrowthTables();
  const allowedStatuses: LeadStatus[] = ["NEW", "REPLIED", "CONVERTED", "ARCHIVED"];
  const current = await pool.query("SELECT * FROM social_discovered_threads WHERE id = $1", [id]);
  if (current.rows.length === 0) return null;

  const nextStatus =
    updates.status && allowedStatuses.includes(updates.status)
      ? updates.status
      : current.rows[0].status;
  const nextNotes =
    typeof updates.notes === "string" ? updates.notes.slice(0, 400) : current.rows[0].notes;

  const res = await pool.query(
    "UPDATE social_discovered_threads SET status = $1, notes = $2 WHERE id = $3 RETURNING *",
    [nextStatus, nextNotes, id]
  );
  return mapLeadRow(res.rows[0]);
}

export async function deleteSavedLead(id: number): Promise<boolean> {
  await ensureSocialGrowthTables();
  const res = await pool.query("DELETE FROM social_discovered_threads WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

function mapCampaignRow(row: any): SocialCampaignRecord {
  return {
    id: Number(row.id),
    platform: row.platform as SocialPlatform,
    format: (row.format || "POST") as PostFormat,
    title: String(row.title || ""),
    hook: String(row.hook || ""),
    contentBlocks: Array.isArray(row.content_blocks) ? row.content_blocks.map(String) : [],
    callToAction: String(row.call_to_action || ""),
    hashtags: Array.isArray(row.hashtags) ? row.hashtags.map(String) : [],
    firstComment: String(row.first_comment || ""),
    postingTip: String(row.posting_tip || ""),
    destinationPath: String(row.destination_path || "/search"),
    trackedLinkId: row.tracked_link_id ? Number(row.tracked_link_id) : null,
    trackedLinkCode: row.tracked_link_code ? String(row.tracked_link_code) : null,
    trackedLinkClicks: Number(row.tracked_link_clicks || 0),
    sourceThreadId: row.source_thread_id ? Number(row.source_thread_id) : null,
    status: (row.status || "DRAFT") as CampaignStatus,
    publishedUrl: String(row.published_url || ""),
    createdBy: String(row.created_by || "admin"),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function saveSocialCampaign(params: {
  platform: SocialPlatform;
  format: PostFormat;
  title: string;
  hook: string;
  contentBlocks: string[];
  callToAction: string;
  hashtags: string[];
  firstComment?: string;
  postingTip?: string;
  destinationPath: string;
  trackedLinkId?: number | null;
  sourceThreadId?: number | null;
  status?: CampaignStatus;
  publishedUrl?: string;
  actor: string;
}): Promise<SocialCampaignRecord> {
  await ensureSocialGrowthTables();
  const safePath = sanitizeInternalDestinationPath(params.destinationPath);
  const safePublishedUrl =
    params.publishedUrl && isValidExternalHttpUrl(params.publishedUrl)
      ? params.publishedUrl.trim().slice(0, 500)
      : "";

  const inserted = await pool.query(
    `INSERT INTO social_campaigns (
      platform, format, title, hook, content_blocks, call_to_action, hashtags,
      first_comment, posting_tip, destination_path, tracked_link_id, source_thread_id,
      status, published_url, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    RETURNING id`,
    [
      params.platform,
      params.format || "POST",
      params.title.trim().slice(0, 200),
      (params.hook || "").trim().slice(0, 500),
      JSON.stringify(Array.isArray(params.contentBlocks) ? params.contentBlocks.slice(0, 15) : []),
      (params.callToAction || "").trim().slice(0, 500),
      JSON.stringify(Array.isArray(params.hashtags) ? params.hashtags.slice(0, 12) : []),
      (params.firstComment || "").trim().slice(0, 600),
      (params.postingTip || "").trim().slice(0, 300),
      safePath,
      params.trackedLinkId || null,
      params.sourceThreadId || null,
      params.status || "DRAFT",
      safePublishedUrl,
      params.actor,
    ]
  );

  const hydrated = await pool.query(
    `SELECT c.*, l.code AS tracked_link_code, COALESCE(l.click_count, 0) AS tracked_link_clicks
     FROM social_campaigns c
     LEFT JOIN social_tracked_links l ON c.tracked_link_id = l.id
     WHERE c.id = $1`,
    [inserted.rows[0].id]
  );
  return mapCampaignRow(hydrated.rows[0]);
}

export async function listSocialCampaigns(limit = 50): Promise<SocialCampaignRecord[]> {
  if (!pool) return [];
  await ensureSocialGrowthTables();
  const res = await pool.query(
    `SELECT c.*, l.code AS tracked_link_code, COALESCE(l.click_count, 0) AS tracked_link_clicks
     FROM social_campaigns c
     LEFT JOIN social_tracked_links l ON c.tracked_link_id = l.id
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT $1`,
    [Math.min(Math.max(limit, 1), 100)]
  );
  return res.rows.map(mapCampaignRow);
}

export async function updateSocialCampaign(
  id: number,
  updates: {
    status?: CampaignStatus;
    publishedUrl?: string;
    title?: string;
    hook?: string;
    contentBlocks?: string[];
    callToAction?: string;
  }
): Promise<SocialCampaignRecord | null> {
  await ensureSocialGrowthTables();
  const existingRes = await pool.query("SELECT * FROM social_campaigns WHERE id = $1", [id]);
  if (existingRes.rows.length === 0) return null;
  const cur = existingRes.rows[0];

  const allowedStatuses: CampaignStatus[] = ["DRAFT", "READY", "POSTED"];
  const nextStatus =
    updates.status && allowedStatuses.includes(updates.status) ? updates.status : cur.status;
  let nextPublishedUrl = cur.published_url || "";
  if (typeof updates.publishedUrl === "string") {
    const trimmed = updates.publishedUrl.trim();
    if (trimmed === "") {
      nextPublishedUrl = "";
    } else if (isValidExternalHttpUrl(trimmed)) {
      nextPublishedUrl = trimmed.slice(0, 500);
    } else {
      throw new Error("Published post URL must start with https:// or http://");
    }
  }

  await pool.query(
    `UPDATE social_campaigns
     SET status = $1,
         published_url = $2,
         title = $3,
         hook = $4,
         content_blocks = $5,
         call_to_action = $6,
         updated_at = NOW()
     WHERE id = $7`,
    [
      nextStatus,
      nextPublishedUrl,
      typeof updates.title === "string" ? updates.title.trim().slice(0, 200) : cur.title,
      typeof updates.hook === "string" ? updates.hook.trim().slice(0, 500) : cur.hook,
      Array.isArray(updates.contentBlocks)
        ? JSON.stringify(updates.contentBlocks.slice(0, 15))
        : JSON.stringify(cur.content_blocks || []),
      typeof updates.callToAction === "string"
        ? updates.callToAction.trim().slice(0, 500)
        : cur.call_to_action,
      id,
    ]
  );

  const hydrated = await pool.query(
    `SELECT c.*, l.code AS tracked_link_code, COALESCE(l.click_count, 0) AS tracked_link_clicks
     FROM social_campaigns c
     LEFT JOIN social_tracked_links l ON c.tracked_link_id = l.id
     WHERE c.id = $1`,
    [id]
  );
  return mapCampaignRow(hydrated.rows[0]);
}

export async function deleteSocialCampaign(id: number): Promise<boolean> {
  await ensureSocialGrowthTables();
  const res = await pool.query("DELETE FROM social_campaigns WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

export async function getSocialGrowthOverview(requestOrigin: string): Promise<SocialGrowthOverview> {
  const { settings, siteConfig } = await loadAiVisibilitySettings();
  const effectiveOrigin = resolveEffectiveOrigin(settings, requestOrigin);
  const guides = await loadPublishedGuides(false);

  const coreDestinations: Array<{ path: string; label: string; category: "core" | "guide" }> = [
    { path: "/search", label: "Find a Verified Sitter (/search)", category: "core" },
    { path: "/search?service=BOARDING", label: "Pet Boarding Search (/search?service=BOARDING)", category: "core" },
    { path: "/search?service=HOUSE_SITTING", label: "House Sitting Search (/search?service=HOUSE_SITTING)", category: "core" },
    { path: "/search?service=DOG_WALKING", label: "Dog Walking Search (/search?service=DOG_WALKING)", category: "core" },
    { path: "/become-a-sitter", label: "Become a Verified Sitter (/become-a-sitter)", category: "core" },
    { path: "/guides", label: "Pet Care Guides Hub (/guides)", category: "core" },
    { path: "/", label: "Homepage (/)", category: "core" },
  ];

  const guideDestinations = guides.slice(0, 12).map((g) => ({
    path: `/guides/${g.slug}`,
    label: `Guide: ${g.title}`,
    category: "guide" as const,
  }));

  let savedLeads = 0;
  let repliedLeads = 0;
  let totalCampaigns = 0;
  let postedCampaigns = 0;
  let totalTrackedLinks = 0;
  let totalClicks = 0;
  let clicksByPlatform: Array<{ platform: SocialPlatform; clicks: number; links: number }> = [];

  if (pool) {
    await ensureSocialGrowthTables();
    const [leadStats, campStats, linkStats, platformStats] = await Promise.all([
      pool.query(
        "SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status IN ('REPLIED','CONVERTED')) AS replied FROM social_discovered_threads"
      ),
      pool.query(
        "SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'POSTED') AS posted FROM social_campaigns"
      ),
      pool.query(
        "SELECT COUNT(*) AS total, COALESCE(SUM(click_count), 0) AS clicks FROM social_tracked_links"
      ),
      pool.query(
        "SELECT platform, COUNT(*) AS links, COALESCE(SUM(click_count), 0) AS clicks FROM social_tracked_links GROUP BY platform ORDER BY clicks DESC"
      ),
    ]);

    savedLeads = Number(leadStats.rows[0]?.total || 0);
    repliedLeads = Number(leadStats.rows[0]?.replied || 0);
    totalCampaigns = Number(campStats.rows[0]?.total || 0);
    postedCampaigns = Number(campStats.rows[0]?.posted || 0);
    totalTrackedLinks = Number(linkStats.rows[0]?.total || 0);
    totalClicks = Number(linkStats.rows[0]?.clicks || 0);
    clicksByPlatform = platformStats.rows.map((r: any) => ({
      platform: r.platform as SocialPlatform,
      links: Number(r.links || 0),
      clicks: Number(r.clicks || 0),
    }));
  }

  return {
    brandName: siteConfig.global.siteName,
    tagline: siteConfig.global.tagline,
    effectiveOrigin,
    connectors: getConnectorStatuses(),
    stats: {
      savedLeads,
      repliedLeads,
      totalCampaigns,
      postedCampaigns,
      totalTrackedLinks,
      totalClicks,
    },
    clicksByPlatform,
    destinations: [...coreDestinations, ...guideDestinations],
  };
}
