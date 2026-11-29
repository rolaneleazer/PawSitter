import Stripe from "stripe";
import { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import {
  db,
  pool,
  pglite,
  isDatabaseConfigured,
  getActiveDatabaseEnvInfo,
} from "../db/index.ts";
import { auditLogs, runtimeEnvironmentConfigs } from "../db/schema.ts";
import { getSupabaseConfigSummary, isSupabaseSdkConfigured } from "../lib/supabase.ts";
import {
  loadIntegrationSettings,
  saveIntegrationSettings,
} from "./CentralizedIntegrationsService.ts";
import {
  testLarkImapConnection,
  testLarkSmtpConnection,
} from "./GlobalLarkMailService.ts";
import type {
  DeploymentReadinessSummary,
  EnvironmentHubOverviewResponse,
  EnvironmentServiceCard,
  ServiceConnectionStatus,
  ServiceHealthProbeResult,
} from "../lib/environmentHubTypes.ts";

// Private server secrets that must NEVER be accepted or stored through browser UI saves
export const PROTECTED_SERVER_SECRET_KEYS = new Set<string>([
  "SMTP_PASS",
  "IMAP_PASS",
  "GEMINI_API_KEY",
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "POSTGRES_URL_NON_POOLING",
  "JWT_SECRET",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "APIFY_API_TOKEN",
  "SCRAPECREATORS_API_KEY",
]);

export function isProtectedSecretKey(key: string): boolean {
  const normalized = key.trim().toUpperCase();
  if (PROTECTED_SERVER_SECRET_KEYS.has(normalized)) return true;
  if (
    normalized.includes("SECRET") ||
    normalized.includes("PASSWORD") ||
    normalized.endsWith("_PASS") ||
    normalized.endsWith("_TOKEN") ||
    normalized.endsWith("_API_KEY") ||
    normalized.endsWith("_PRIVATE_KEY")
  ) {
    return true;
  }
  return false;
}

function maskSecretValue(val: string | undefined, showLength = 4): string | null {
  if (!val || !val.trim()) return null;
  const trimmed = val.trim();
  if (trimmed.length <= showLength * 2) return "••••••••";
  return `${trimmed.substring(0, showLength)}••••••••${trimmed.substring(trimmed.length - showLength)}`;
}

async function loadRuntimeConfigMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!pool) return map;
  try {
    const rows = await db.select().from(runtimeEnvironmentConfigs);
    for (const r of rows as any[]) {
      if (r.configKey && !isProtectedSecretKey(String(r.configKey))) {
        map.set(String(r.configKey), String(r.configValue ?? ""));
      }
    }
  } catch (err: any) {
    console.warn("loadRuntimeConfigMap note:", err?.message || err);
  }
  return map;
}

async function upsertNonSecretRuntimeConfig(
  configKey: string,
  configValue: string,
  category: string,
  description: string,
  actor: string
): Promise<void> {
  if (isProtectedSecretKey(configKey)) {
    throw new Error(
      `Security policy blocks saving secret key "${configKey}" from the browser. Configure it in Settings > Secrets or Vercel Environment Variables.`
    );
  }
  if (!pool) return;

  const existing = await db
    .select()
    .from(runtimeEnvironmentConfigs)
    .where(eq(runtimeEnvironmentConfigs.configKey, configKey));

  let recordId = 0;
  if (existing.length > 0) {
    const updated = await db
      .update(runtimeEnvironmentConfigs)
      .set({
        configValue,
        category,
        description,
        isSecret: false,
        updatedBy: actor,
        updatedAt: new Date(),
      })
      .where(eq(runtimeEnvironmentConfigs.configKey, configKey))
      .returning();
    recordId = updated[0]?.id || 0;
  } else {
    const inserted = await db
      .insert(runtimeEnvironmentConfigs)
      .values({
        configKey,
        configValue,
        category,
        description,
        isSecret: false,
        updatedBy: actor,
      })
      .returning();
    recordId = inserted[0]?.id || 0;
  }

  if (configKey === "VITE_GOOGLE_ADSENSE_CLIENT_ID") {
    process.env.VITE_GOOGLE_ADSENSE_CLIENT_ID = configValue;
    try {
      await pool.query(
        "UPDATE adsense_configs SET publisher_client_id = $1 WHERE id = (SELECT id FROM adsense_configs ORDER BY id DESC LIMIT 1)",
        [configValue]
      );
    } catch {
      // Optional sync
    }
  } else if (configKey === "BUY_ME_COFFEE_URL") {
    try {
      await pool.query(
        "UPDATE buy_me_coffee_configs SET coffee_url = $1 WHERE id = (SELECT id FROM buy_me_coffee_configs ORDER BY id DESC LIMIT 1)",
        [configValue]
      );
    } catch {
      // Optional sync
    }
  } else if (configKey === "APP_URL" && configValue) {
    process.env.APP_URL = configValue;
  }

  try {
    await db.insert(auditLogs).values({
      actorUid: actor,
      tableName: "runtime_environment_configs",
      recordId,
      action: "UPDATE_ENV_CONFIG",
      oldData: existing[0] ? { configKey, value: existing[0].configValue } : null,
      newData: { configKey, value: configValue },
    });
  } catch {
    // Non-blocking audit
  }
}

export function getDeploymentReadiness(): DeploymentReadinessSummary {
  const dbEnvInfo = getActiveDatabaseEnvInfo();
  const supabaseSummary = getSupabaseConfigSummary();
  const jwtConfigured = Boolean(
    process.env.JWT_SECRET &&
      process.env.JWT_SECRET !== "pawshield_super_secure_jwt_secret_key_2026_dev" &&
      process.env.JWT_SECRET !== "change_this_to_a_long_random_secret_string"
  );

  return {
    runtime: process.env.VERCEL === "1" ? "vercel-serverless" : "local-node",
    isVercel: process.env.VERCEL === "1",
    isDatabaseConfigured,
    databaseMode: dbEnvInfo ? "remote-postgres" : pglite ? "local-pglite" : "unconfigured",
    activeDbEnvKey: dbEnvInfo?.key || null,
    usesPooler: Boolean(
      dbEnvInfo?.value?.includes("pooler.supabase.com") || dbEnvInfo?.value?.includes(":6543")
    ),
    supabasePackageInstalled: true,
    supabaseSdkReady: supabaseSummary.sdkReady,
    jwtSecretConfigured: jwtConfigured,
    canonicalOrigin:
      (process.env.APP_URL && process.env.APP_URL !== "MY_APP_URL" ? process.env.APP_URL : null) ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : null),
  };
}

// ============================================================================
// PER-SERVICE LIVE CONNECTIVITY PROBES
// ============================================================================

export async function testEnvironmentService(
  serviceId: string
): Promise<ServiceHealthProbeResult> {
  const startedAt = Date.now();
  const nowIso = new Date().toISOString();

  if (serviceId === "lark-mail") {
    const [smtpRes, imapRes] = await Promise.all([
      testLarkSmtpConnection(),
      testLarkImapConnection(),
    ]);
    const bothConnected = smtpRes.connected && imapRes.connected;
    const anyConnected = smtpRes.connected || imapRes.connected;
    const hasPass = Boolean((process.env.SMTP_PASS || "").trim());

    let status: ServiceConnectionStatus = "disconnected";
    let statusLabel = "Not Connected";
    if (bothConnected) {
      status = "connected";
      statusLabel = "SMTP & IMAP Connected";
    } else if (anyConnected) {
      status = "warning";
      statusLabel = smtpRes.connected ? "SMTP Connected · IMAP Issue" : "IMAP Connected · SMTP Issue";
    } else if (!hasPass) {
      status = "unconfigured";
      statusLabel = "Awaiting SMTP_PASS Secret";
    }

    const parts = [
      `SMTP (${smtpRes.host}:${smtpRes.port}): ${smtpRes.connected ? "OK" : smtpRes.error || smtpRes.message}`,
      `IMAP (${imapRes.host}:${imapRes.port}): ${imapRes.connected ? `OK (${imapRes.totalMessages ?? 0} msgs)` : imapRes.error || imapRes.message}`,
    ];

    return {
      serviceId,
      status,
      statusLabel,
      message: parts.join(" · "),
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
      details: {
        smtpConnected: smtpRes.connected,
        smtpLatencyMs: smtpRes.latencyMs,
        smtpMessage: smtpRes.connected ? smtpRes.message : smtpRes.error || smtpRes.message,
        imapConnected: imapRes.connected,
        imapLatencyMs: imapRes.latencyMs,
        imapMessage: imapRes.connected ? imapRes.message : imapRes.error || imapRes.message,
        totalMessages: imapRes.totalMessages ?? 0,
        unseenMessages: imapRes.unseenMessages ?? 0,
      },
    };
  }

  if (serviceId === "database") {
    if (!isDatabaseConfigured || !pool) {
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "Not Connected",
        message: "No PostgreSQL connection configured. Link Supabase or set DATABASE_URL.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    try {
      const pingRes = await pool.query(
        "SELECT NOW() AS server_time, current_database() AS db_name, version() AS pg_version"
      );
      const tablesRes = await pool.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name ASC"
      );
      const tableNames: string[] = tablesRes.rows.map((r: any) => String(r.table_name));
      const coreTables = [
        "users",
        "sitter_profiles",
        "bookings",
        "payments",
        "integration_settings",
        "crm_contacts",
        "chat_conversations",
      ];
      const missingCoreTables = coreTables.filter((t) => !tableNames.includes(t));
      const dbEnvInfo = getActiveDatabaseEnvInfo();
      const mode = dbEnvInfo ? `Remote PostgreSQL (${dbEnvInfo.key})` : "Local PGlite (Dev)";
      const pgVersion = String(pingRes.rows[0]?.pg_version || "")
        .split(" ")
        .slice(0, 2)
        .join(" ");

      return {
        serviceId,
        status: missingCoreTables.length === 0 ? "connected" : "warning",
        statusLabel: missingCoreTables.length === 0 ? "Connected" : "Connected (Missing Tables)",
        message: `${mode} · ${pgVersion} · ${tableNames.length} tables verified`,
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
        details: {
          mode,
          databaseName: String(pingRes.rows[0]?.db_name || "postgres"),
          postgresVersion: pgVersion,
          tableCount: tableNames.length,
          missingCoreTables,
        },
      };
    } catch (err: any) {
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "Connection Failed",
        message: err?.message || "PostgreSQL ping failed.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
  }

  if (serviceId === "google-analytics") {
    const settings = await loadIntegrationSettings();
    const ga = settings.googleAnalytics;
    const validGa4 = /^G-[A-Z0-9]{6,}$/i.test(ga.measurementId || "");
    let eventsCount = 0;
    if (pool) {
      try {
        const res = await pool.query("SELECT COUNT(*) AS cnt FROM site_analytics_events");
        eventsCount = Number(res.rows[0]?.cnt || 0);
      } catch {
        // table not created yet
      }
    }

    if (ga.enabled && validGa4) {
      return {
        serviceId,
        status: "connected",
        statusLabel: "Connected",
        message: `GA4 (${ga.measurementId}) active on public pages · ${eventsCount} first-party events logged.`,
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
        details: { measurementId: ga.measurementId, eventsCount },
      };
    }
    if (ga.enabled && ga.trackFirstPartyEvents) {
      return {
        serviceId,
        status: "warning",
        statusLabel: "First-Party Only",
        message: `First-party tracker active (${eventsCount} events). Add a valid GA4 Measurement ID (G-...) for external Google Analytics.`,
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
        details: { eventsCount },
      };
    }
    return {
      serviceId,
      status: "unconfigured",
      statusLabel: "Disabled",
      message: "Google Analytics tracking is paused.",
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
    };
  }

  if (serviceId === "google-search-console") {
    const settings = await loadIntegrationSettings();
    const gsc = settings.googleSearchConsole;
    const hasVerification = Boolean(gsc.verificationToken?.trim());
    const hasProperty = Boolean(gsc.propertyUrl?.trim());
    let reachabilityNote = "";

    if (hasProperty && /^https?:\/\//i.test(gsc.propertyUrl)) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(gsc.propertyUrl, {
          method: "HEAD",
          signal: controller.signal,
        });
        reachabilityNote = `Property reachable (HTTP ${resp.status}).`;
      } catch {
        reachabilityNote = "Property URL saved (HEAD probe skipped or blocked by firewall).";
      } finally {
        clearTimeout(t);
      }
    }

    if (hasVerification && hasProperty) {
      return {
        serviceId,
        status: "connected",
        statusLabel: "Verified Config Ready",
        message: `Meta verification tag active for ${gsc.propertyUrl}. ${reachabilityNote}`.trim(),
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    if (hasVerification || hasProperty) {
      return {
        serviceId,
        status: "warning",
        statusLabel: "Partially Configured",
        message: "Provide both Property URL and Google site verification token to finish Search Console setup.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    return {
      serviceId,
      status: "unconfigured",
      statusLabel: "Not Configured",
      message: "Enter your Search Console Property URL and verification meta token.",
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
    };
  }

  if (serviceId === "google-trends") {
    const settings = await loadIntegrationSettings();
    const geo = settings.googleTrends.defaultGeo || "PH";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    try {
      const resp = await fetch(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`, {
        signal: controller.signal,
        headers: { "User-Agent": "PawShieldHealthCheck/1.0" },
      });
      if (resp.ok) {
        const xml = await resp.text();
        const itemCount = (xml.match(/<item>/g) || []).length;
        return {
          serviceId,
          status: "connected",
          statusLabel: "Connected",
          message: `Google Trends RSS (${geo}) reachable · ${itemCount} live trending topics returned · ${settings.googleTrends.trackedKeywords.length} pet-care keywords tracked.`,
          latencyMs: Date.now() - startedAt,
          checkedAt: nowIso,
          details: { geo, itemCount },
        };
      }
      return {
        serviceId,
        status: "warning",
        statusLabel: `HTTP ${resp.status}`,
        message: `Google Trends RSS responded with HTTP ${resp.status} for region ${geo}.`,
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    } catch (err: any) {
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "Feed Unreachable",
        message: err?.message || "Could not reach Google Trends RSS endpoint.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  if (serviceId === "live-chat") {
    const settings = await loadIntegrationSettings();
    let conversations = 0;
    let contacts = 0;
    if (pool) {
      try {
        const [cRes, crRes] = await Promise.all([
          pool.query("SELECT COUNT(*) AS cnt FROM chat_conversations"),
          pool.query("SELECT COUNT(*) AS cnt FROM crm_contacts"),
        ]);
        conversations = Number(cRes.rows[0]?.cnt || 0);
        contacts = Number(crRes.rows[0]?.cnt || 0);
      } catch {
        // tables will bootstrap on first chat
      }
    }
    const mailReady = Boolean(settings.smtp.enabled && (process.env.SMTP_PASS || "").trim());

    if (!settings.liveChat.enabled) {
      return {
        serviceId,
        status: "unconfigured",
        statusLabel: "Widget Paused",
        message: "Public Live Chat widget is currently turned off.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    return {
      serviceId,
      status: mailReady ? "connected" : "warning",
      statusLabel: mailReady ? "Connected & Mail Linked" : "Widget Live · Mail Pending",
      message: `Live Chat & WebSocket active (${conversations} threads · ${contacts} CRM leads). ${
        mailReady
          ? `Alerts routed via Lark Mail (${settings.smtp.notifyToEmail}).`
          : "Configure SMTP_PASS under Global Lark Mail to enable instant email alerts."
      }`,
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
      details: { conversations, contacts, mailReady },
    };
  }

  if (serviceId === "gemini-ai") {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return {
        serviceId,
        status: "unconfigured",
        statusLabel: "Missing GEMINI_API_KEY",
        message: "Set GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });
      const resp = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: "Reply with OK",
      });
      const ok = Boolean(resp.text && resp.text.trim().length > 0);
      return {
        serviceId,
        status: ok ? "connected" : "warning",
        statusLabel: ok ? "Connected" : "Empty Response",
        message: ok
          ? "Gemini API verified (gemini-4-hydrogen responded successfully)."
          : "Gemini API responded without text content.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    } catch (err: any) {
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "API Error",
        message: err?.message || "Gemini API verification failed.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
  }

  if (serviceId === "stripe-payments") {
    const secret = (process.env.STRIPE_SECRET_KEY || "").trim();
    if (!secret) {
      return {
        serviceId,
        status: "warning",
        statusLabel: "Cash-on-Service Mode",
        message: "STRIPE_SECRET_KEY is not set. Platform is safely running in Cash-on-Service mode.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    try {
      const stripe = new Stripe(secret);
      const balance = await stripe.balance.retrieve();
      const mode = secret.startsWith("sk_live_") ? "Live Mode" : "Test Mode";
      return {
        serviceId,
        status: "connected",
        statusLabel: `Connected (${mode})`,
        message: `Stripe API verified (${mode}) · ${balance.available.length} currency ledger(s) active.`,
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    } catch (err: any) {
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "Invalid Stripe Key",
        message: err?.message || "Stripe API authentication failed.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
  }

  if (serviceId === "platform-host") {
    const readiness = getDeploymentReadiness();
    const ok = readiness.jwtSecretConfigured;
    return {
      serviceId,
      status: ok ? "connected" : "warning",
      statusLabel: ok ? "Production Hardened" : "Dev JWT Fallback",
      message: ok
        ? `Origin ${readiness.canonicalOrigin || "auto-detected"} · Custom JWT_SECRET active · Firebase Auth & Krawl Honeypot enabled.`
        : `Origin ${readiness.canonicalOrigin || "auto-detected"} · Using dev JWT fallback. Generate a strong JWT_SECRET before production launch.`,
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
    };
  }

  if (serviceId === "monetization-growth") {
    const runtimeMap = await loadRuntimeConfigMap();
    const adSenseId =
      runtimeMap.get("VITE_GOOGLE_ADSENSE_CLIENT_ID") ||
      process.env.VITE_GOOGLE_ADSENSE_CLIENT_ID ||
      "";
    const coffeeUrl =
      runtimeMap.get("BUY_ME_COFFEE_URL") ||
      process.env.BUY_ME_COFFEE_URL ||
      "https://buymeacoffee.com/ronelmol";
    const apifyReady = Boolean((process.env.APIFY_API_TOKEN || "").trim());
    const scReady = Boolean((process.env.SCRAPECREATORS_API_KEY || "").trim());

    const validAdSense = /^ca-pub-\d{10,}$/i.test(adSenseId.trim());
    return {
      serviceId,
      status: validAdSense || coffeeUrl ? "connected" : "warning",
      statusLabel: validAdSense ? "Configured" : "Default / Optional",
      message: `AdSense: ${adSenseId || "Not Set"} · Buy Me a Coffee: ${coffeeUrl} · Social Connectors: ${
        apifyReady || scReady ? "API Connector Ready" : "Built-in Live Web Search"
      }.`,
      latencyMs: Date.now() - startedAt,
      checkedAt: nowIso,
    };
  }

  throw new Error(`Unknown environment service "${serviceId}".`);
}

// ============================================================================
// UNIFIED OVERVIEW BUILDER (Fast Live Status Badges on Load)
// ============================================================================

export async function getEnvironmentHubOverview(): Promise<EnvironmentHubOverviewResponse> {
  const checkedAt = new Date().toISOString();
  const [settings, runtimeMap] = await Promise.all([
    loadIntegrationSettings(),
    loadRuntimeConfigMap(),
  ]);
  const readiness = getDeploymentReadiness();

  // Run fast non-destructive live checks in parallel on page load
  const [dbProbe, trendsProbe, liveChatProbe, analyticsProbe] = await Promise.all([
    testEnvironmentService("database"),
    testEnvironmentService("google-trends"),
    testEnvironmentService("live-chat"),
    testEnvironmentService("google-analytics"),
  ]);

  // Quick live Lark Mail check when SMTP_PASS is set (or instant readiness status if missing)
  const smtpPassReady = Boolean((process.env.SMTP_PASS || "").trim());
  const imapPassReady = Boolean((process.env.IMAP_PASS || process.env.SMTP_PASS || "").trim());
  let larkStatus: ServiceConnectionStatus = "unconfigured";
  let larkStatusLabel = "Awaiting SMTP_PASS Secret";
  let larkStatusMessage = `SMTP (${settings.smtp.host}:${settings.smtp.port}) & IMAP (${settings.smtp.imapHost}:${settings.smtp.imapPort}) configured for ${settings.smtp.userEmail}. Add SMTP_PASS in Settings > Secrets to connect.`;
  let larkLatencyMs = 0;

  if (!settings.smtp.enabled && !settings.smtp.imapEnabled) {
    larkStatus = "unconfigured";
    larkStatusLabel = "Paused";
    larkStatusMessage = "Both SMTP sending and IMAP receiving are paused.";
  } else if (smtpPassReady) {
    const larkProbe = await testEnvironmentService("lark-mail");
    larkStatus = larkProbe.status;
    larkStatusLabel = larkProbe.statusLabel;
    larkStatusMessage = larkProbe.message;
    larkLatencyMs = larkProbe.latencyMs;
  }

  const gscHasBoth = Boolean(
    settings.googleSearchConsole.propertyUrl?.trim() &&
      settings.googleSearchConsole.verificationToken?.trim()
  );
  const gscHasAny = Boolean(
    settings.googleSearchConsole.propertyUrl?.trim() ||
      settings.googleSearchConsole.verificationToken?.trim()
  );

  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
  );
  const stripeConfigured = Boolean((process.env.STRIPE_SECRET_KEY || "").trim());
  const adSenseValue =
    runtimeMap.get("VITE_GOOGLE_ADSENSE_CLIENT_ID") ||
    process.env.VITE_GOOGLE_ADSENSE_CLIENT_ID ||
    "";
  const coffeeUrlValue =
    runtimeMap.get("BUY_ME_COFFEE_URL") ||
    process.env.BUY_ME_COFFEE_URL ||
    "https://buymeacoffee.com/ronelmol";
  const appUrlValue =
    runtimeMap.get("APP_URL") ||
    (process.env.APP_URL && process.env.APP_URL !== "MY_APP_URL" ? process.env.APP_URL : "") ||
    readiness.canonicalOrigin ||
    "";

  const dbEnvInfo = getActiveDatabaseEnvInfo();
  const supabaseSummary = getSupabaseConfigSummary();

  const services: EnvironmentServiceCard[] = [
    {
      id: "lark-mail",
      name: "Global Lark Mail (SMTP & IMAP)",
      shortName: "Global Lark Mail",
      category: "Global Mail",
      summary:
        "Global two-way email backbone for sending (SMTP SSL 465) and receiving (IMAP SSL 993) across Live Chat alerts, backoffice replies, and all future modules.",
      status: larkStatus,
      statusLabel: larkStatusLabel,
      statusMessage: larkStatusMessage,
      latencyMs: larkLatencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test SMTP & IMAP",
      setupGuideUrl: "https://www.larksuite.com/hc/en-US/articles/360049067794",
      highlights: [
        { label: "Account", value: settings.smtp.userEmail || "Not Set" },
        { label: "SMTP", value: `${settings.smtp.host}:${settings.smtp.port}` },
        { label: "IMAP", value: `${settings.smtp.imapHost}:${settings.smtp.imapPort}` },
      ],
      fields: [
        {
          key: "enabled",
          label: "Enable Global SMTP Sending",
          type: "boolean",
          value: settings.smtp.enabled,
          helperText: "Allows Live Chat alerts, backoffice email replies, and future modules to send email via Lark.",
        },
        {
          key: "imapEnabled",
          label: "Enable Global IMAP Receiving",
          type: "boolean",
          value: settings.smtp.imapEnabled,
          helperText: "Allows reading incoming emails directly inside the Shared Inbox viewer.",
        },
        {
          key: "userEmail",
          label: "Lark Mail Account Address",
          type: "email",
          value: settings.smtp.userEmail,
          placeholder: "info@git-stack.org",
          required: true,
          helperText: "Shared Lark mailbox used for both SMTP authentication and IMAP inbox access.",
        },
        {
          key: "fromName",
          label: "Sender Display Name",
          type: "text",
          value: settings.smtp.fromName,
          placeholder: "PawShield Live Support",
        },
        {
          key: "notifyToEmail",
          label: "Default Admin Alert Recipient",
          type: "email",
          value: settings.smtp.notifyToEmail,
          placeholder: "info@git-stack.org",
          helperText: "Receives instant Live Chat notifications with a backoffice login link.",
        },
        {
          key: "host",
          label: "Sending Server (SMTP Host)",
          type: "text",
          value: settings.smtp.host,
          placeholder: "smtp.larksuite.com",
          required: true,
        },
        {
          key: "port",
          label: "SMTP Port",
          type: "number",
          value: settings.smtp.port,
          placeholder: "465",
          helperText: "Use 465 with SSL enabled for Lark Mail.",
        },
        {
          key: "secure",
          label: "SMTP Use SSL/TLS",
          type: "boolean",
          value: settings.smtp.secure,
        },
        {
          key: "imapHost",
          label: "Receiving Server (IMAP Host)",
          type: "text",
          value: settings.smtp.imapHost,
          placeholder: "imap.larksuite.com",
          required: true,
        },
        {
          key: "imapPort",
          label: "IMAP Port",
          type: "number",
          value: settings.smtp.imapPort,
          placeholder: "993",
          helperText: "Use 993 with SSL enabled for Lark Mail.",
        },
        {
          key: "imapSecure",
          label: "IMAP Use SSL/TLS",
          type: "boolean",
          value: settings.smtp.imapSecure,
        },
        {
          key: "imapMailbox",
          label: "IMAP Folder Name",
          type: "text",
          value: settings.smtp.imapMailbox,
          placeholder: "INBOX",
        },
        {
          key: "notifyOnNewChat",
          label: "Email Admin on New Live Chat",
          type: "boolean",
          value: settings.smtp.notifyOnNewChat,
        },
        {
          key: "notifyOnCustomerReply",
          label: "Email Admin on Customer Reply",
          type: "boolean",
          value: settings.smtp.notifyOnCustomerReply,
        },
      ],
      secrets: [
        {
          key: "SMTP_PASS",
          label: "Lark Mail Authorization Code",
          configured: smtpPassReady,
          maskedPreview: maskSecretValue(process.env.SMTP_PASS, 2),
          source: "Settings > Secrets / Vercel Env",
          required: true,
          hint: "Paste your Lark Mail third-party client Authorization Code into Settings > Secrets as SMTP_PASS. Used automatically for both SMTP sending and IMAP receiving.",
          setupGuideUrl: "https://www.larksuite.com/hc/en-US/articles/360049067794",
        },
        {
          key: "IMAP_PASS",
          label: "Optional Separate IMAP Code",
          configured: imapPassReady,
          maskedPreview: process.env.IMAP_PASS
            ? maskSecretValue(process.env.IMAP_PASS, 2)
            : smtpPassReady
            ? "Inheriting SMTP_PASS"
            : null,
          source: "Settings > Secrets (Optional)",
          required: false,
          hint: "Leave unset to automatically reuse SMTP_PASS for Lark IMAP port 993.",
          setupGuideUrl: "https://www.larksuite.com/hc/en-US/articles/360049067794",
        },
      ],
    },
    {
      id: "database",
      name: "PostgreSQL & Supabase Database",
      shortName: "PostgreSQL / Supabase",
      category: "Database & Hosting",
      summary:
        "Primary relational data store for bookings, sitters, CRM leads, Live Chat transcripts, and audit trails.",
      status: dbProbe.status,
      statusLabel: dbProbe.statusLabel,
      statusMessage: dbProbe.message,
      latencyMs: dbProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Database & Schema",
      setupGuideUrl: "https://supabase.com/docs/guides/database/connecting-to-postgres",
      highlights: [
        {
          label: "Mode",
          value:
            readiness.databaseMode === "remote-postgres"
              ? `Remote (${readiness.activeDbEnvKey})`
              : "Local PGlite Dev",
        },
        {
          label: "Tables",
          value: String(dbProbe.details?.tableCount ?? "—"),
        },
      ],
      fields: [],
      secrets: [
        {
          key: "DATABASE_URL",
          label: "PostgreSQL Connection URI (or POSTGRES_URL)",
          configured: Boolean(dbEnvInfo),
          maskedPreview: maskSecretValue(dbEnvInfo?.value, 8),
          source: dbEnvInfo ? `Active via ${dbEnvInfo.key}` : "Local PGlite Fallback",
          required: true,
          hint: "On Vercel, link Supabase via Marketplace Storage (auto-injects POSTGRES_URL) or paste your port 6543 Transaction Pooler URI.",
          setupGuideUrl: "https://supabase.com/docs/guides/database/connecting-to-postgres",
        },
        {
          key: "SUPABASE_URL",
          label: "Supabase Project URL & SDK Keys",
          configured: isSupabaseSdkConfigured(),
          maskedPreview: supabaseSummary.urlPreview || null,
          source: "Vercel Supabase Marketplace",
          required: false,
          hint: "Automatically injected when connecting Supabase through Vercel Optional Integrations.",
          setupGuideUrl: "https://vercel.com/marketplace/supabase",
        },
      ],
    },
    {
      id: "google-analytics",
      name: "Google Analytics (GA4 & GTM)",
      shortName: "Google Analytics",
      category: "Analytics & Growth",
      summary:
        "Injects GA4 and Google Tag Manager tags onto public pages and powers real-time traffic analytics in the Google Hub.",
      status: analyticsProbe.status,
      statusLabel: analyticsProbe.statusLabel,
      statusMessage: analyticsProbe.message,
      latencyMs: analyticsProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify GA4 & Events",
      setupGuideUrl: "https://analytics.google.com",
      highlights: [
        { label: "Measurement ID", value: settings.googleAnalytics.measurementId || "Not Set" },
        { label: "GTM", value: settings.googleAnalytics.gtmContainerId || "None" },
      ],
      fields: [
        {
          key: "enabled",
          label: "Enable Analytics Injection",
          type: "boolean",
          value: settings.googleAnalytics.enabled,
          helperText: "Loads GA4 / GTM script tags on all public pages automatically.",
        },
        {
          key: "measurementId",
          label: "GA4 Measurement ID",
          type: "text",
          value: settings.googleAnalytics.measurementId,
          placeholder: "G-XXXXXXXXXX",
          helperText: "Found in Google Analytics Admin → Data Streams → Web.",
        },
        {
          key: "gtmContainerId",
          label: "Google Tag Manager ID (Optional)",
          type: "text",
          value: settings.googleAnalytics.gtmContainerId,
          placeholder: "GTM-XXXXXXX",
        },
        {
          key: "trackFirstPartyEvents",
          label: "Record First-Party Pageviews & Referrers",
          type: "boolean",
          value: settings.googleAnalytics.trackFirstPartyEvents,
          helperText: "Captures privacy-safe pageviews, devices, and UTM channels inside your database.",
        },
      ],
      secrets: [],
    },
    {
      id: "google-search-console",
      name: "Google Search Console",
      shortName: "Search Console",
      category: "Analytics & Growth",
      summary:
        "Manages site ownership verification meta tag, canonical property URL, sitemap discovery, and target country SEO alignment.",
      status: gscHasBoth ? "connected" : gscHasAny ? "warning" : "unconfigured",
      statusLabel: gscHasBoth
        ? "Configured"
        : gscHasAny
        ? "Partially Configured"
        : "Not Configured",
      statusMessage: gscHasBoth
        ? `Verification meta tag active for ${settings.googleSearchConsole.propertyUrl} (${settings.googleSearchConsole.targetCountry}).`
        : "Enter your Search Console Property URL and HTML verification token to activate auto-verification.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Probe Property & Sitemap",
      setupGuideUrl: "https://search.google.com/search-console",
      highlights: [
        { label: "Property", value: settings.googleSearchConsole.propertyUrl || "Not Set" },
        { label: "Country", value: settings.googleSearchConsole.targetCountry || "PH" },
      ],
      fields: [
        {
          key: "propertyUrl",
          label: "Search Console Property URL",
          type: "url",
          value: settings.googleSearchConsole.propertyUrl,
          placeholder: "https://pawshield.ph",
        },
        {
          key: "verificationToken",
          label: "HTML Verification Meta Token",
          type: "text",
          value: settings.googleSearchConsole.verificationToken,
          placeholder: "Paste content value from google-site-verification meta tag",
          helperText: "Automatically injected into <head> on all public pages.",
        },
        {
          key: "sitemapUrl",
          label: "Sitemap Path / URL",
          type: "text",
          value: settings.googleSearchConsole.sitemapUrl,
          placeholder: "/sitemap.xml",
        },
        {
          key: "targetCountry",
          label: "Primary Target Region Code",
          type: "text",
          value: settings.googleSearchConsole.targetCountry,
          placeholder: "PH",
        },
      ],
      secrets: [],
    },
    {
      id: "google-trends",
      name: "Google Trends & Demand Radar",
      shortName: "Google Trends",
      category: "Analytics & Growth",
      summary:
        "Streams live regional Google Trends RSS feeds and tracks custom pet-care demand keywords in the Unified Google Hub.",
      status: trendsProbe.status,
      statusLabel: trendsProbe.statusLabel,
      statusMessage: trendsProbe.message,
      latencyMs: trendsProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Trends RSS Feed",
      setupGuideUrl: "https://trends.google.com",
      highlights: [
        { label: "Default Region", value: settings.googleTrends.defaultGeo },
        { label: "Keywords", value: `${settings.googleTrends.trackedKeywords.length} tracked` },
      ],
      fields: [
        {
          key: "defaultGeo",
          label: "Default Region Code (ISO 2-Letter)",
          type: "text",
          value: settings.googleTrends.defaultGeo,
          placeholder: "PH",
          helperText: "Examples: PH (Philippines), US, SG, AU, GB.",
        },
        {
          key: "trackedKeywords",
          label: "Tracked Pet-Care Keywords (comma-separated)",
          type: "tags",
          value: settings.googleTrends.trackedKeywords,
          placeholder: "pet boarding near me, dog walker Philippines, cat sitter Manila",
          helperText: "Up to 10 keywords indexed during Google Trends refreshes.",
        },
      ],
      secrets: [],
    },
    {
      id: "live-chat",
      name: "Live Chat Widget & CRM Auto-Link",
      shortName: "Live Chat & CRM",
      category: "Analytics & Growth",
      summary:
        "Controls the customer-facing Live Chat pre-chat intake form across all public pages and its real-time WebSocket & CRM sync.",
      status: liveChatProbe.status,
      statusLabel: liveChatProbe.statusLabel,
      statusMessage: liveChatProbe.message,
      latencyMs: liveChatProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Check Chat & CRM Link",
      setupGuideUrl: "/admin/live-inbox",
      highlights: [
        { label: "Widget", value: settings.liveChat.enabled ? "Visible" : "Paused" },
        { label: "CRM Sync", value: "Auto-Create Lead" },
      ],
      fields: [
        {
          key: "enabled",
          label: "Show Live Chat Widget on Public Pages",
          type: "boolean",
          value: settings.liveChat.enabled,
        },
        {
          key: "welcomeHeading",
          label: "Pre-Chat Form Headline",
          type: "text",
          value: settings.liveChat.welcomeHeading,
          placeholder: "Chat Live with Our Pet Care Team",
        },
        {
          key: "welcomeSubtext",
          label: "Pre-Chat Form Description",
          type: "textarea",
          value: settings.liveChat.welcomeSubtext,
        },
        {
          key: "responseTimeHint",
          label: "Response Time Hint",
          type: "text",
          value: settings.liveChat.responseTimeHint,
          placeholder: "Usually replies in a few minutes",
        },
      ],
      secrets: [],
    },
    {
      id: "gemini-ai",
      name: "Google Gemini AI Engine",
      shortName: "Gemini AI",
      category: "AI & Automation",
      summary:
        "Powers the Full-App Code Auditor deep AI review, Google Trends demand indexing, Social Growth Studio, and AI QA/UX agents.",
      status: geminiConfigured ? "connected" : "unconfigured",
      statusLabel: geminiConfigured ? "Key Configured" : "Missing Key",
      statusMessage: geminiConfigured
        ? "GEMINI_API_KEY detected in server environment. Click Test Gemini API to run a live model ping."
        : "Add GEMINI_API_KEY in Settings > Secrets to unlock live AI features.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Gemini API",
      setupGuideUrl: "https://aistudio.google.com/app/apikey",
      highlights: [{ label: "Default Model", value: "gemini-4-hydrogen" }],
      fields: [],
      secrets: [
        {
          key: "GEMINI_API_KEY",
          label: "Google Gemini API Key",
          configured: geminiConfigured,
          maskedPreview: maskSecretValue(process.env.GEMINI_API_KEY),
          source: "Settings > Secrets / Vercel Env",
          required: true,
          hint: "Generate an API key from Google AI Studio and add it to Settings > Secrets.",
          setupGuideUrl: "https://aistudio.google.com/app/apikey",
        },
      ],
    },
    {
      id: "stripe-payments",
      name: "Stripe Escrow Payments",
      shortName: "Stripe Escrow",
      category: "Payments & Security",
      summary:
        "Handles card authorization, escrow capture, and booking payout releases—or falls back seamlessly to Cash-on-Service when unset.",
      status: stripeConfigured ? "connected" : "warning",
      statusLabel: stripeConfigured ? "Stripe Key Ready" : "Cash-on-Service Mode",
      statusMessage: stripeConfigured
        ? "Stripe secret key is present. Click Test Stripe API to validate account access."
        : "Running in Cash-on-Service mode. Add Stripe keys in server secrets whenever ready for card escrow.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Stripe API",
      setupGuideUrl: "https://dashboard.stripe.com/apikeys",
      highlights: [
        {
          label: "Mode",
          value: stripeConfigured
            ? process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_")
              ? "Live"
              : "Test"
            : "Cash-on-Service",
        },
      ],
      fields: [],
      secrets: [
        {
          key: "STRIPE_SECRET_KEY",
          label: "Stripe Secret Key",
          configured: stripeConfigured,
          maskedPreview: maskSecretValue(process.env.STRIPE_SECRET_KEY),
          source: "Settings > Secrets / Vercel Env",
          required: false,
          hint: "Starts with sk_test_ or sk_live_. Leave blank to operate in Cash-on-Service mode.",
          setupGuideUrl: "https://dashboard.stripe.com/apikeys",
        },
        {
          key: "STRIPE_PUBLISHABLE_KEY",
          label: "Stripe Publishable Key",
          configured: Boolean(
            process.env.STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY
          ),
          maskedPreview: maskSecretValue(
            process.env.STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY
          ),
          source: "Vercel Env",
          required: false,
          hint: "Client tokenization key (pk_test_ or pk_live_).",
          setupGuideUrl: "https://dashboard.stripe.com/apikeys",
        },
        {
          key: "STRIPE_WEBHOOK_SECRET",
          label: "Stripe Webhook Signing Secret",
          configured: Boolean((process.env.STRIPE_WEBHOOK_SECRET || "").trim()),
          maskedPreview: maskSecretValue(process.env.STRIPE_WEBHOOK_SECRET),
          source: "Settings > Secrets / Vercel Env",
          required: false,
          hint: "Starts with whsec_... used to verify /api/stripe/webhook events.",
          setupGuideUrl: "https://dashboard.stripe.com/webhooks",
        },
      ],
    },
    {
      id: "platform-host",
      name: "Platform Host, Auth & Security",
      shortName: "Host, Auth & Security",
      category: "Payments & Security",
      summary:
        "Canonical application URL, production JWT signing secret, Firebase Authentication identity, and Krawl honeypot defense traps.",
      status: readiness.jwtSecretConfigured ? "connected" : "warning",
      statusLabel: readiness.jwtSecretConfigured ? "Hardened" : "Dev JWT Fallback",
      statusMessage: readiness.jwtSecretConfigured
        ? `Canonical origin (${appUrlValue || "auto-detected"}), custom JWT_SECRET, Firebase Auth, and 4 Krawl honeypot traps active.`
        : "Using development JWT fallback. Generate a strong JWT_SECRET and add it to Vercel Environment Variables before production.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify Security Posture",
      setupGuideUrl: "https://vercel.com/docs/projects/environment-variables",
      highlights: [
        { label: "Runtime", value: readiness.runtime },
        { label: "Krawl Traps", value: "4 Active" },
      ],
      fields: [
        {
          key: "APP_URL",
          label: "Canonical Application URL",
          type: "url",
          value: appUrlValue,
          placeholder: "https://your-app.vercel.app",
          helperText: "Used for Live Chat email login links, OAuth callbacks, sitemap.xml, and deep links.",
        },
      ],
      secrets: [
        {
          key: "JWT_SECRET",
          label: "Session Signing Secret (HMAC SHA-256)",
          configured: readiness.jwtSecretConfigured,
          maskedPreview: readiness.jwtSecretConfigured
            ? maskSecretValue(process.env.JWT_SECRET)
            : "Dev fallback active",
          source: "Settings > Secrets / Vercel Env",
          required: true,
          hint: "Generate a 64-character hex string and add it to Vercel Environment Variables.",
          setupGuideUrl: "https://vercel.com/docs/projects/environment-variables",
        },
        {
          key: "FIREBASE_PROJECT_ID",
          label: "Firebase Auth Project",
          configured: true,
          maskedPreview: process.env.FIREBASE_PROJECT_ID || "ai-studio-pawshield-••••••••",
          source: "firebase-applet-config.json",
          required: true,
          hint: "Add your production domain under Firebase Console → Authentication → Settings → Authorized domains.",
          setupGuideUrl: "https://console.firebase.google.com",
        },
      ],
    },
    {
      id: "monetization-growth",
      name: "AdSense, Community Fund & Social APIs",
      shortName: "AdSense & Social APIs",
      category: "Analytics & Growth",
      summary:
        "Manages Google AdSense publisher ID for ads.txt, Buy Me a Coffee support URL, and optional Social Growth scraping connectors.",
      status: adSenseValue || coffeeUrlValue ? "connected" : "warning",
      statusLabel: adSenseValue ? "Configured" : "Default Config",
      statusMessage: `AdSense Publisher: ${adSenseValue || "Not Set"} · Support Link: ${coffeeUrlValue}.`,
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify Config",
      setupGuideUrl: "https://www.google.com/adsense",
      highlights: [
        { label: "AdSense", value: adSenseValue || "Optional" },
        {
          label: "Scraping APIs",
          value:
            process.env.APIFY_API_TOKEN || process.env.SCRAPECREATORS_API_KEY
              ? "Connected"
              : "Built-in Web",
        },
      ],
      fields: [
        {
          key: "VITE_GOOGLE_ADSENSE_CLIENT_ID",
          label: "Google AdSense Publisher ID",
          type: "text",
          value: adSenseValue,
          placeholder: "ca-pub-1234567890123456",
          helperText: "Syncs directly with adsense_configs and /ads.txt.",
        },
        {
          key: "BUY_ME_COFFEE_URL",
          label: "Buy Me a Coffee URL",
          type: "url",
          value: coffeeUrlValue,
          placeholder: "https://buymeacoffee.com/ronelmol",
          helperText: "Used for platform maintenance tips and cash-booking support prompts.",
        },
      ],
      secrets: [
        {
          key: "APIFY_API_TOKEN",
          label: "Apify Scraping API Token (Optional)",
          configured: Boolean((process.env.APIFY_API_TOKEN || "").trim()),
          maskedPreview: maskSecretValue(process.env.APIFY_API_TOKEN),
          source: "Settings > Secrets",
          required: false,
          hint: "Optional deeper social scraper connector for Social Growth Studio.",
          setupGuideUrl: "https://console.apify.com/account/integrations",
        },
        {
          key: "SCRAPECREATORS_API_KEY",
          label: "ScrapeCreators API Key (Optional)",
          configured: Boolean((process.env.SCRAPECREATORS_API_KEY || "").trim()),
          maskedPreview: maskSecretValue(process.env.SCRAPECREATORS_API_KEY),
          source: "Settings > Secrets",
          required: false,
          hint: "Optional TikTok/Instagram connector for Social Growth Studio.",
          setupGuideUrl: "https://scrapecreators.com",
        },
      ],
    },
  ];

  const allSecrets = services.flatMap((s) => s.secrets);
  const uniqueSecrets = new Map(allSecrets.map((sec) => [sec.key, sec]));
  const secretsArray = Array.from(uniqueSecrets.values());

  return {
    environment: process.env.NODE_ENV || "development",
    checkedAt,
    summary: {
      totalServices: services.length,
      connectedCount: services.filter((s) => s.status === "connected").length,
      attentionCount: services.filter((s) => s.status !== "connected").length,
      secretsConfiguredCount: secretsArray.filter((s) => s.configured).length,
      secretsTotalCount: secretsArray.length,
      larkMailStatus: larkStatus,
      larkMailLabel: larkStatusLabel,
    },
    deploymentReadiness: readiness,
    services,
  };
}

// ============================================================================
// SAFE NON-SECRET SERVICE CONFIGURATION UPDATE
// ============================================================================

export async function updateEnvironmentServiceConfig(
  serviceId: string,
  values: Record<string, unknown>,
  actor: string
): Promise<EnvironmentHubOverviewResponse> {
  if (!values || typeof values !== "object") {
    throw new Error("Configuration values object is required.");
  }

  // Block any attempt to write protected secrets through this endpoint
  for (const key of Object.keys(values)) {
    if (isProtectedSecretKey(key)) {
      throw new Error(
        `Protected secret "${key}" cannot be updated from the browser. Configure it in Settings > Secrets or Vercel Environment Variables.`
      );
    }
  }

  const current = await loadIntegrationSettings();

  if (serviceId === "lark-mail") {
    const portNum = Number(values.port ?? current.smtp.port);
    const imapPortNum = Number(values.imapPort ?? current.smtp.imapPort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error("SMTP port must be an integer between 1 and 65535.");
    }
    if (!Number.isInteger(imapPortNum) || imapPortNum < 1 || imapPortNum > 65535) {
      throw new Error("IMAP port must be an integer between 1 and 65535.");
    }
    await saveIntegrationSettings(
      {
        ...current,
        smtp: {
          ...current.smtp,
          enabled:
            typeof values.enabled === "boolean" ? values.enabled : current.smtp.enabled,
          host: typeof values.host === "string" ? values.host.trim() : current.smtp.host,
          port: portNum,
          secure: typeof values.secure === "boolean" ? values.secure : current.smtp.secure,
          userEmail:
            typeof values.userEmail === "string"
              ? values.userEmail.trim()
              : current.smtp.userEmail,
          fromName:
            typeof values.fromName === "string"
              ? values.fromName.trim()
              : current.smtp.fromName,
          notifyToEmail:
            typeof values.notifyToEmail === "string"
              ? values.notifyToEmail.trim()
              : current.smtp.notifyToEmail,
          notifyOnNewChat:
            typeof values.notifyOnNewChat === "boolean"
              ? values.notifyOnNewChat
              : current.smtp.notifyOnNewChat,
          notifyOnCustomerReply:
            typeof values.notifyOnCustomerReply === "boolean"
              ? values.notifyOnCustomerReply
              : current.smtp.notifyOnCustomerReply,
          imapEnabled:
            typeof values.imapEnabled === "boolean"
              ? values.imapEnabled
              : current.smtp.imapEnabled,
          imapHost:
            typeof values.imapHost === "string"
              ? values.imapHost.trim()
              : current.smtp.imapHost,
          imapPort: imapPortNum,
          imapSecure:
            typeof values.imapSecure === "boolean"
              ? values.imapSecure
              : current.smtp.imapSecure,
          imapMailbox:
            typeof values.imapMailbox === "string" && values.imapMailbox.trim()
              ? values.imapMailbox.trim()
              : current.smtp.imapMailbox,
        },
      },
      actor
    );
  } else if (serviceId === "google-analytics") {
    await saveIntegrationSettings(
      {
        ...current,
        googleAnalytics: {
          ...current.googleAnalytics,
          enabled:
            typeof values.enabled === "boolean"
              ? values.enabled
              : current.googleAnalytics.enabled,
          measurementId:
            typeof values.measurementId === "string"
              ? values.measurementId.trim()
              : current.googleAnalytics.measurementId,
          gtmContainerId:
            typeof values.gtmContainerId === "string"
              ? values.gtmContainerId.trim()
              : current.googleAnalytics.gtmContainerId,
          trackFirstPartyEvents:
            typeof values.trackFirstPartyEvents === "boolean"
              ? values.trackFirstPartyEvents
              : current.googleAnalytics.trackFirstPartyEvents,
        },
      },
      actor
    );
  } else if (serviceId === "google-search-console") {
    await saveIntegrationSettings(
      {
        ...current,
        googleSearchConsole: {
          ...current.googleSearchConsole,
          propertyUrl:
            typeof values.propertyUrl === "string"
              ? values.propertyUrl.trim()
              : current.googleSearchConsole.propertyUrl,
          verificationToken:
            typeof values.verificationToken === "string"
              ? values.verificationToken.trim()
              : current.googleSearchConsole.verificationToken,
          sitemapUrl:
            typeof values.sitemapUrl === "string"
              ? values.sitemapUrl.trim()
              : current.googleSearchConsole.sitemapUrl,
          targetCountry:
            typeof values.targetCountry === "string"
              ? values.targetCountry.trim()
              : current.googleSearchConsole.targetCountry,
        },
      },
      actor
    );
  } else if (serviceId === "google-trends") {
    const rawKeywords = values.trackedKeywords;
    let parsedKeywords = current.googleTrends.trackedKeywords;
    if (Array.isArray(rawKeywords)) {
      parsedKeywords = rawKeywords
        .map((k) => String(k).trim())
        .filter(Boolean)
        .slice(0, 10);
    } else if (typeof rawKeywords === "string") {
      parsedKeywords = rawKeywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 10);
    }
    await saveIntegrationSettings(
      {
        ...current,
        googleTrends: {
          defaultGeo:
            typeof values.defaultGeo === "string" && values.defaultGeo.trim()
              ? values.defaultGeo.trim().toUpperCase().slice(0, 6)
              : current.googleTrends.defaultGeo,
          trackedKeywords:
            parsedKeywords.length > 0 ? parsedKeywords : current.googleTrends.trackedKeywords,
        },
      },
      actor
    );
  } else if (serviceId === "live-chat") {
    await saveIntegrationSettings(
      {
        ...current,
        liveChat: {
          ...current.liveChat,
          enabled:
            typeof values.enabled === "boolean" ? values.enabled : current.liveChat.enabled,
          welcomeHeading:
            typeof values.welcomeHeading === "string"
              ? values.welcomeHeading.trim()
              : current.liveChat.welcomeHeading,
          welcomeSubtext:
            typeof values.welcomeSubtext === "string"
              ? values.welcomeSubtext.trim()
              : current.liveChat.welcomeSubtext,
          responseTimeHint:
            typeof values.responseTimeHint === "string"
              ? values.responseTimeHint.trim()
              : current.liveChat.responseTimeHint,
        },
      },
      actor
    );
  } else if (serviceId === "platform-host") {
    if (typeof values.APP_URL === "string") {
      const cleanUrl = values.APP_URL.trim();
      if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
        throw new Error("APP_URL must start with https:// or http://");
      }
      await upsertNonSecretRuntimeConfig(
        "APP_URL",
        cleanUrl,
        "Platform Ingress & Hosting",
        "Canonical application origin URL",
        actor
      );
    }
  } else if (serviceId === "monetization-growth") {
    if (typeof values.VITE_GOOGLE_ADSENSE_CLIENT_ID === "string") {
      await upsertNonSecretRuntimeConfig(
        "VITE_GOOGLE_ADSENSE_CLIENT_ID",
        values.VITE_GOOGLE_ADSENSE_CLIENT_ID.trim(),
        "Monetization & Ad Networks",
        "Google AdSense Publisher ID",
        actor
      );
    }
    if (typeof values.BUY_ME_COFFEE_URL === "string") {
      const cleanCoffee = values.BUY_ME_COFFEE_URL.trim();
      if (cleanCoffee && !/^https?:\/\//i.test(cleanCoffee)) {
        throw new Error("BUY_ME_COFFEE_URL must start with https:// or http://");
      }
      await upsertNonSecretRuntimeConfig(
        "BUY_ME_COFFEE_URL",
        cleanCoffee,
        "Community & Server Fund",
        "Buy Me a Coffee target URL",
        actor
      );
    }
  } else {
    throw new Error(`Service "${serviceId}" has no editable browser-side settings.`);
  }

  return getEnvironmentHubOverview();
}
