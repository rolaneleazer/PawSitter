import crypto from "crypto";
import nodemailer from "nodemailer";
import { GoogleGenAI, Type } from "@google/genai";
import { pool } from "../db/index.ts";
import {
  DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS,
  mergeIntegrationSettings,
  type CentralizedIntegrationSettings,
  type GoogleTrendsSnapshot,
  type PublicIntegrationConfig,
  type RegionalDailyTrendItem,
} from "../lib/liveCrmIntegrationsTypes.ts";
import { loadActiveSiteCmsConfig, loadPublishedGuides } from "./AiVisibilityService.ts";

let tablesReady = false;

export async function ensureIntegrationAndAnalyticsTables(): Promise<void> {
  if (!pool || tablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS integration_settings (
      id SERIAL PRIMARY KEY,
      settings_json JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS site_analytics_events (
      id SERIAL PRIMARY KEY,
      event_type TEXT NOT NULL DEFAULT 'pageview',
      page_path TEXT NOT NULL,
      referrer_host TEXT DEFAULT '',
      utm_source TEXT DEFAULT '',
      utm_medium TEXT DEFAULT '',
      utm_campaign TEXT DEFAULT '',
      device_type TEXT DEFAULT 'desktop',
      session_hash TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS google_trends_snapshots (
      id SERIAL PRIMARY KEY,
      geo TEXT NOT NULL DEFAULT 'PH',
      snapshot_json JSONB NOT NULL,
      created_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  tablesReady = true;
}

export async function loadIntegrationSettings(): Promise<CentralizedIntegrationSettings> {
  const envDefaults: CentralizedIntegrationSettings = mergeIntegrationSettings({
    ...DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS,
    smtp: {
      ...DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.smtp,
      host: process.env.SMTP_HOST?.trim() || DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.smtp.host,
      port: Number(process.env.SMTP_PORT) || DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.smtp.port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE !== "false" : true,
      userEmail: process.env.SMTP_USER?.trim() || DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.smtp.userEmail,
      notifyToEmail:
        process.env.SMTP_NOTIFY_TO?.trim() ||
        process.env.SMTP_USER?.trim() ||
        DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.smtp.notifyToEmail,
    },
  });

  if (!pool) return envDefaults;
  try {
    await ensureIntegrationAndAnalyticsTables();
    const res = await pool.query(
      "SELECT settings_json, updated_by, updated_at FROM integration_settings ORDER BY id DESC LIMIT 1"
    );
    if (res.rows.length > 0 && res.rows[0].settings_json) {
      return mergeIntegrationSettings({
        ...res.rows[0].settings_json,
        updatedBy: res.rows[0].updated_by || undefined,
        updatedAt: res.rows[0].updated_at
          ? new Date(res.rows[0].updated_at).toISOString()
          : undefined,
      });
    }
  } catch (err: any) {
    console.warn("loadIntegrationSettings fallback:", err?.message || err);
  }
  return envDefaults;
}

export async function saveIntegrationSettings(
  incoming: Partial<CentralizedIntegrationSettings>,
  actor: string
): Promise<CentralizedIntegrationSettings> {
  const merged = mergeIntegrationSettings({
    ...incoming,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  });

  if (!pool) return merged;
  await ensureIntegrationAndAnalyticsTables();

  const existing = await pool.query("SELECT id FROM integration_settings ORDER BY id DESC LIMIT 1");
  if (existing.rows.length > 0) {
    await pool.query(
      "UPDATE integration_settings SET settings_json = $1, updated_by = $2, updated_at = NOW() WHERE id = $3",
      [JSON.stringify(merged), actor, existing.rows[0].id]
    );
  } else {
    await pool.query(
      "INSERT INTO integration_settings (settings_json, updated_by) VALUES ($1, $2)",
      [JSON.stringify(merged), actor]
    );
  }

  // Keep legacy google_analytics_config & search_console_config synced if those tables exist
  try {
    await pool.query(
      "UPDATE google_analytics_config SET measurement_id = $1, gtm_container_id = $2, tracking_enabled = $3, updated_at = NOW() WHERE id = 1",
      [
        merged.googleAnalytics.measurementId,
        merged.googleAnalytics.gtmContainerId,
        merged.googleAnalytics.enabled,
      ]
    );
  } catch {
    // Legacy table optional
  }

  try {
    if (merged.googleSearchConsole.propertyUrl || merged.googleSearchConsole.verificationToken) {
      await pool.query(
        "UPDATE search_console_config SET site_url = COALESCE(NULLIF($1, ''), site_url), verification_meta_tag = COALESCE(NULLIF($2, ''), verification_meta_tag), updated_at = NOW() WHERE id = 1",
        [
          merged.googleSearchConsole.propertyUrl,
          merged.googleSearchConsole.verificationToken,
        ]
      );
    }
  } catch {
    // Legacy table optional
  }

  return merged;
}

export async function getPublicIntegrationConfig(): Promise<PublicIntegrationConfig> {
  const settings = await loadIntegrationSettings();
  return {
    googleAnalytics: {
      enabled: settings.googleAnalytics.enabled,
      measurementId: settings.googleAnalytics.measurementId,
      gtmContainerId: settings.googleAnalytics.gtmContainerId,
      trackFirstPartyEvents: settings.googleAnalytics.trackFirstPartyEvents,
    },
    googleSearchConsole: {
      verificationToken: settings.googleSearchConsole.verificationToken,
    },
    liveChat: {
      enabled: settings.liveChat.enabled,
      welcomeHeading: settings.liveChat.welcomeHeading,
      welcomeSubtext: settings.liveChat.welcomeSubtext,
      responseTimeHint: settings.liveChat.responseTimeHint,
    },
  };
}

export function getServerSecretsReadiness() {
  const keys = [
    {
      key: "SMTP_PASS",
      label: "Lark Mail SMTP Authorization Code",
      category: "Email Alerts",
      configured: Boolean(process.env.SMTP_PASS?.trim()),
      hint: "Add your Lark Mail Authorization Code in Settings > Secrets (and Vercel Env) as SMTP_PASS.",
    },
    {
      key: "GEMINI_API_KEY",
      label: "Google Gemini AI Key",
      category: "AI & Trends",
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      hint: "Powers Google Trends insights, AI Search Visibility checks, and Social Growth Studio.",
    },
    {
      key: "DATABASE_URL",
      label: "PostgreSQL / Supabase Database",
      category: "Database",
      configured: Boolean(
        process.env.DATABASE_URL?.trim() ||
          process.env.POSTGRES_URL?.trim() ||
          process.env.POSTGRES_PRISMA_URL?.trim()
      ),
      hint: "Auto-injected by Vercel Supabase Marketplace or set via Supabase pooler URI.",
    },
    {
      key: "JWT_SECRET",
      label: "Session Signing Secret",
      category: "Security",
      configured: Boolean(process.env.JWT_SECRET?.trim()),
      hint: "32+ character signing key for persistent auth sessions.",
    },
    {
      key: "STRIPE_SECRET_KEY",
      label: "Stripe Escrow Payments",
      category: "Payments",
      configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      hint: "Optional—leave blank to run Cash-on-Service mode.",
    },
    {
      key: "APIFY_API_TOKEN",
      label: "Apify Scraping API Token",
      category: "Social Growth",
      configured: Boolean(process.env.APIFY_API_TOKEN?.trim()),
      hint: "Optional connector for deeper social media scraping in Social Growth Studio.",
    },
    {
      key: "SCRAPECREATORS_API_KEY",
      label: "ScrapeCreators API Key",
      category: "Social Growth",
      configured: Boolean(process.env.SCRAPECREATORS_API_KEY?.trim()),
      hint: "Optional connector for TikTok/Instagram scraping in Social Growth Studio.",
    },
  ];
  return keys;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendLarkSmtpEmail(params: {
  to?: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ sent: boolean; messageId?: string; smtpHost: string; error?: string }> {
  const settings = await loadIntegrationSettings();
  const smtp = settings.smtp;
  const pass = process.env.SMTP_PASS?.trim();
  const recipient = (params.to || smtp.notifyToEmail || smtp.userEmail || "").trim();

  if (!smtp.enabled) {
    return {
      sent: false,
      smtpHost: smtp.host,
      error: "Lark Mail SMTP notifications are currently paused in Centralized Setup.",
    };
  }
  if (!pass) {
    return {
      sent: false,
      smtpHost: smtp.host,
      error: "SMTP_PASS secret is not configured in server environment (Settings > Secrets).",
    };
  }
  if (!smtp.userEmail || !recipient) {
    return {
      sent: false,
      smtpHost: smtp.host,
      error: "Sender email (userEmail) and alert recipient email (notifyToEmail) must be configured.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure || smtp.port === 465,
      auth: {
        user: smtp.userEmail,
        pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });

    const info = await transporter.sendMail({
      from: `"${smtp.fromName.replace(/"/g, "")}" <${smtp.userEmail}>`,
      to: recipient,
      subject: params.subject,
      text: params.text,
      html: params.html || `<pre style="font-family:sans-serif;white-space:pre-wrap;">${escapeHtmlText(params.text)}</pre>`,
    });

    return {
      sent: true,
      messageId: info.messageId,
      smtpHost: smtp.host,
    };
  } catch (err: any) {
    console.error("Lark SMTP send error:", err?.message || err);
    return {
      sent: false,
      smtpHost: smtp.host,
      error: err?.message || "SMTP delivery failed. Verify host, port 465 SSL, user email, and SMTP_PASS.",
    };
  }
}

export async function sendTestLarkSmtpEmail(targetEmail?: string) {
  const settings = await loadIntegrationSettings();
  const site = await loadActiveSiteCmsConfig();
  const to = (targetEmail || settings.smtp.notifyToEmail || settings.smtp.userEmail).trim();
  const subject = `[${site.global.siteName}] Lark Mail SMTP Test Confirmation`;
  const text = [
    `Hello from ${site.global.siteName}!`,
    "",
    "Your Lark Mail SMTP integration is working correctly.",
    `SMTP Server: ${settings.smtp.host}:${settings.smtp.port} (SSL: ${settings.smtp.secure ? "On" : "Off"})`,
    `Sender Account: ${settings.smtp.userEmail}`,
    `Sent At: ${new Date().toISOString()}`,
    "",
    "Live Chat customer alerts will now arrive directly in this inbox with a quick link to reply in your Backoffice Inbox.",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 8px; color: #0f766e;">${escapeHtmlText(site.global.siteName)} — Lark Mail SMTP Verified</h2>
      <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Your Lark Mail SMTP connection is active and ready to deliver real-time Live Chat customer notifications.</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #64748b;">SMTP Host</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(settings.smtp.host)}:${settings.smtp.port}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Sender</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(settings.smtp.userEmail)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Timestamp</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(new Date().toISOString())}</td></tr>
      </table>
    </div>
  `;

  return sendLarkSmtpEmail({ to, subject, text, html });
}

export async function recordSiteAnalyticsEvent(params: {
  eventType?: string;
  pagePath: string;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  deviceType?: string;
  ipOrSessionKey: string;
}): Promise<void> {
  if (!pool) return;
  const cleanPath = (params.pagePath || "/").trim().slice(0, 200);
  if (!cleanPath.startsWith("/") || cleanPath.startsWith("/admin")) return;

  await ensureIntegrationAndAnalyticsTables();
  const daySalt = new Date().toISOString().slice(0, 10);
  const sessionHash = crypto
    .createHash("sha256")
    .update(`${params.ipOrSessionKey}:${daySalt}`)
    .digest("hex")
    .slice(0, 24);

  await pool.query(
    `INSERT INTO site_analytics_events (
      event_type, page_path, referrer_host, utm_source, utm_medium, utm_campaign, device_type, session_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      (params.eventType || "pageview").slice(0, 40),
      cleanPath,
      (params.referrerHost || "").slice(0, 120),
      (params.utmSource || "").slice(0, 80),
      (params.utmMedium || "").slice(0, 80),
      (params.utmCampaign || "").slice(0, 120),
      (params.deviceType || "desktop").slice(0, 20),
      sessionHash,
    ]
  );
}

async function fetchGoogleTrendsDailyRss(geo: string): Promise<RegionalDailyTrendItem[]> {
  const cleanGeo = /^[A-Z]{2}$/.test(geo.toUpperCase()) ? geo.toUpperCase() : "PH";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://trends.google.com/trending/rss?geo=${cleanGeo}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "PawShieldAnalytics/1.0" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const items: RegionalDailyTrendItem[] = [];
    for (const block of itemMatches.slice(0, 10)) {
      const title = (block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1] || "").trim();
      const approxTraffic = (block.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/)?.[1] || "").trim();
      const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "").trim();
      const link = (block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "").trim();
      if (!title) continue;
      items.push({ title, approxTraffic: approxTraffic || "Trending", pubDate, link });
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function refreshLiveGoogleTrendsSnapshot(params: {
  geo?: string;
  keywords?: string[];
  actor: string;
}): Promise<GoogleTrendsSnapshot> {
  const settings = await loadIntegrationSettings();
  const geo = (params.geo || settings.googleTrends.defaultGeo || "PH").toUpperCase().slice(0, 6);
  const trackedKeywords =
    Array.isArray(params.keywords) && params.keywords.length > 0
      ? params.keywords.slice(0, 8)
      : settings.googleTrends.trackedKeywords;

  const regionalDailyTrends = await fetchGoogleTrendsDailyRss(geo);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let aiInsightMarkdown = "";
  let keywordsMetrics = trackedKeywords.map((kw) => ({
    keyword: kw,
    interestScore: 0,
    direction: "STEADY" as const,
    summary: "Run a live refresh with GEMINI_API_KEY configured to retrieve live search-grounded trend insights.",
  }));
  let series: GoogleTrendsSnapshot["series"] = [];
  let risingQueries: string[] = [];
  let sources: Array<{ title: string; uri: string }> = [];

  if (apiKey) {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    // Step 1: Grounded live web search for current pet-care search demand in target geo
    const groundedRes = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Analyze current Google Search and consumer demand trends in region "${geo}" for pet care services: ${trackedKeywords.join(", ")}.
Highlight what pet owners are actively searching for right now (e.g., holiday pet boarding, verified sitters, dog walking, cat sitting, pricing, safety), seasonal timing, and 5 rising related search queries.`,
      config: {
        systemInstruction:
          "You are a search demand analyst using live Google Search results. Give factual, region-aware pet-care search demand insights in concise Markdown.",
        tools: [{ googleSearch: {} }],
      },
    });

    aiInsightMarkdown = (groundedRes.text || "").trim();
    const rawChunks: any[] = (groundedRes.candidates?.[0]?.groundingMetadata as any)?.groundingChunks || [];
    const seen = new Set<string>();
    for (const c of rawChunks) {
      const uri = c?.web?.uri;
      const title = c?.web?.title;
      if (typeof uri === "string" && /^https?:\/\//i.test(uri) && !seen.has(uri)) {
        seen.add(uri);
        sources.push({ title: String(title || uri), uri });
      }
    }

    // Step 2: Structure the grounded analysis into clean chart series + keyword table
    const structuredRes = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Convert this search demand research for region "${geo}" into structured trend data for our dashboard charts.
Keywords: ${trackedKeywords.join(", ")}
Research notes:
${aiInsightMarkdown}

Return relative interest scores (0-100 scale, like Google Trends index) for the keywords and a 6-month seasonal demand index curve for petBoarding, dogWalking, catCare, and petSitter.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            keywords: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  keyword: { type: Type.STRING },
                  interestScore: { type: Type.INTEGER },
                  direction: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ["keyword", "interestScore", "direction", "summary"],
              },
            },
            series: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  period: { type: Type.STRING },
                  petBoarding: { type: Type.INTEGER },
                  dogWalking: { type: Type.INTEGER },
                  catCare: { type: Type.INTEGER },
                  petSitter: { type: Type.INTEGER },
                },
                required: ["period", "petBoarding", "dogWalking", "catCare", "petSitter"],
              },
            },
            risingQueries: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ["keywords", "series", "risingQueries"],
        },
      },
    });

    try {
      const parsed = JSON.parse((structuredRes.text || "{}").trim());
      if (Array.isArray(parsed.keywords) && parsed.keywords.length > 0) {
        keywordsMetrics = parsed.keywords.map((k: any) => ({
          keyword: String(k.keyword || ""),
          interestScore: Math.min(100, Math.max(0, Number(k.interestScore || 50))),
          direction:
            k.direction === "RISING" || k.direction === "SEASONAL" ? k.direction : "STEADY",
          summary: String(k.summary || ""),
        }));
      }
      if (Array.isArray(parsed.series) && parsed.series.length > 0) {
        series = parsed.series.slice(0, 8).map((pt: any) => ({
          period: String(pt.period || ""),
          petBoarding: Math.min(100, Math.max(0, Number(pt.petBoarding || 0))),
          dogWalking: Math.min(100, Math.max(0, Number(pt.dogWalking || 0))),
          catCare: Math.min(100, Math.max(0, Number(pt.catCare || 0))),
          petSitter: Math.min(100, Math.max(0, Number(pt.petSitter || 0))),
        }));
      }
      if (Array.isArray(parsed.risingQueries)) {
        risingQueries = parsed.risingQueries.map(String).slice(0, 8);
      }
    } catch {
      // Keep grounded markdown + RSS even if JSON parse fails
    }
  }

  const snapshot: GoogleTrendsSnapshot = {
    geo,
    refreshedAt: new Date().toISOString(),
    sourceLabel: apiKey
      ? "Google Trends Daily RSS + Gemini Live Search Grounding"
      : "Google Trends Daily RSS (Add GEMINI_API_KEY for pet-care demand indexing)",
    aiInsightMarkdown,
    keywords: keywordsMetrics,
    series,
    risingQueries,
    regionalDailyTrends,
    sources: sources.slice(0, 8),
  };

  if (pool) {
    await ensureIntegrationAndAnalyticsTables();
    await pool.query(
      "INSERT INTO google_trends_snapshots (geo, snapshot_json, created_by) VALUES ($1, $2, $3)",
      [geo, JSON.stringify(snapshot), params.actor]
    );
  }

  return snapshot;
}

export async function getUnifiedGoogleHubOverview(params: { days?: number; geo?: string }) {
  const settings = await loadIntegrationSettings();
  const siteConfig = await loadActiveSiteCmsConfig();
  const guides = await loadPublishedGuides(false);
  const days = Math.min(Math.max(Number(params.days) || 30, 7), 90);
  const geo = (params.geo || settings.googleTrends.defaultGeo || "PH").toUpperCase();

  let pageViews = 0;
  let uniqueSessions = 0;
  let dailyTraffic: Array<{ date: string; pageViews: number; sessions: number }> = [];
  let topPages: Array<{ path: string; views: number }> = [];
  let channelBreakdown: Array<{ channel: string; visits: number }> = [];
  let deviceBreakdown: Array<{ device: string; visits: number }> = [];
  let crmLeadsCount = 0;
  let liveChatsCount = 0;
  let socialLinkClicks = 0;
  let latestTrends: GoogleTrendsSnapshot | null = null;

  if (pool) {
    await ensureIntegrationAndAnalyticsTables();
    const [totalsRes, dailyRes, topPagesRes, channelsRes, devicesRes, trendsRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*) AS page_views, COUNT(DISTINCT session_hash) AS sessions
         FROM site_analytics_events
         WHERE created_at >= NOW() - ($1::text || ' days')::interval`,
        [String(days)]
      ),
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'Mon DD') AS label,
                DATE_TRUNC('day', created_at) AS day_sort,
                COUNT(*) AS page_views,
                COUNT(DISTINCT session_hash) AS sessions
         FROM site_analytics_events
         WHERE created_at >= NOW() - ($1::text || ' days')::interval
         GROUP BY day_sort, label
         ORDER BY day_sort ASC`,
        [String(days)]
      ),
      pool.query(
        `SELECT page_path AS path, COUNT(*) AS views
         FROM site_analytics_events
         WHERE created_at >= NOW() - ($1::text || ' days')::interval
         GROUP BY page_path
         ORDER BY views DESC
         LIMIT 10`,
        [String(days)]
      ),
      pool.query(
        `SELECT COALESCE(NULLIF(utm_source, ''), NULLIF(referrer_host, ''), 'Direct') AS channel,
                COUNT(*) AS visits
         FROM site_analytics_events
         WHERE created_at >= NOW() - ($1::text || ' days')::interval
         GROUP BY channel
         ORDER BY visits DESC
         LIMIT 8`,
        [String(days)]
      ),
      pool.query(
        `SELECT device_type AS device, COUNT(*) AS visits
         FROM site_analytics_events
         WHERE created_at >= NOW() - ($1::text || ' days')::interval
         GROUP BY device_type
         ORDER BY visits DESC`,
        [String(days)]
      ),
      pool.query(
        "SELECT snapshot_json FROM google_trends_snapshots WHERE geo = $1 ORDER BY created_at DESC LIMIT 1",
        [geo]
      ),
    ]);

    pageViews = Number(totalsRes.rows[0]?.page_views || 0);
    uniqueSessions = Number(totalsRes.rows[0]?.sessions || 0);
    dailyTraffic = dailyRes.rows.map((r: any) => ({
      date: String(r.label),
      pageViews: Number(r.page_views || 0),
      sessions: Number(r.sessions || 0),
    }));
    topPages = topPagesRes.rows.map((r: any) => ({
      path: String(r.path),
      views: Number(r.views || 0),
    }));
    channelBreakdown = channelsRes.rows.map((r: any) => ({
      channel: String(r.channel),
      visits: Number(r.visits || 0),
    }));
    deviceBreakdown = devicesRes.rows.map((r: any) => ({
      device: String(r.device || "desktop"),
      visits: Number(r.visits || 0),
    }));
    if (trendsRes.rows.length > 0 && trendsRes.rows[0].snapshot_json) {
      latestTrends = trendsRes.rows[0].snapshot_json as GoogleTrendsSnapshot;
    }

    try {
      const crmRes = await pool.query("SELECT COUNT(*) AS cnt FROM crm_contacts");
      crmLeadsCount = Number(crmRes.rows[0]?.cnt || 0);
    } catch {
      // table may not exist yet
    }
    try {
      const chatRes = await pool.query("SELECT COUNT(*) AS cnt FROM chat_conversations");
      liveChatsCount = Number(chatRes.rows[0]?.cnt || 0);
    } catch {
      // table may not exist yet
    }
    try {
      const linkRes = await pool.query("SELECT COALESCE(SUM(click_count), 0) AS clicks FROM social_tracked_links");
      socialLinkClicks = Number(linkRes.rows[0]?.clicks || 0);
    } catch {
      // table may not exist yet
    }
  }

  // If no cached Trends snapshot yet, fetch live Google Trends RSS right away (fast & free)
  if (!latestTrends) {
    const rss = await fetchGoogleTrendsDailyRss(geo);
    latestTrends = {
      geo,
      refreshedAt: new Date().toISOString(),
      sourceLabel: "Google Trends Daily RSS (Click Refresh Live Pet-Care Trends for AI-grounded demand curves)",
      aiInsightMarkdown: "",
      keywords: settings.googleTrends.trackedKeywords.map((kw) => ({
        keyword: kw,
        interestScore: 0,
        direction: "STEADY",
        summary: "Click 'Refresh Live Trends' to run live regional pet-care search demand indexing.",
      })),
      series: [],
      risingQueries: [],
      regionalDailyTrends: rss,
      sources: [],
    };
  }

  const indexableCorePages = Object.values(siteConfig.pages).filter((p) => !p.noIndex);

  return {
    days,
    geo,
    brandName: siteConfig.global.siteName,
    settings,
    analytics: {
      pageViews,
      uniqueSessions,
      crmLeadsCount,
      liveChatsCount,
      socialLinkClicks,
      ga4Connected: Boolean(settings.googleAnalytics.enabled && settings.googleAnalytics.measurementId),
      dailyTraffic,
      topPages,
      channelBreakdown,
      deviceBreakdown,
    },
    searchConsole: {
      propertyUrl: settings.googleSearchConsole.propertyUrl || "",
      verificationConfigured: Boolean(settings.googleSearchConsole.verificationToken),
      sitemapUrl: settings.googleSearchConsole.sitemapUrl || "/sitemap.xml",
      targetCountry: settings.googleSearchConsole.targetCountry || "PH",
      indexableCorePagesCount: indexableCorePages.length,
      publishedGuidesCount: guides.length,
      indexedPagesInventory: indexableCorePages.map((p) => ({
        route: p.route,
        label: p.label,
        seoTitle: p.seoTitle,
        titleLen: (p.seoTitle || "").length,
        descLen: (p.seoDescription || "").length,
        schemaType: p.schemaType,
      })),
    },
    trends: latestTrends,
  };
}
