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
import {
  deleteVaultSecretByKey,
  disconnectServiceVaultSecrets,
  isBootstrapOnlySecret,
  listVaultMetadata,
  recordServiceVaultVerification,
  resolveVaultSecret,
  saveVaultSecret,
} from "./EncryptedVaultService.ts";
import type {
  CustomVaultKeyItem,
  DeploymentReadinessSummary,
  EnvironmentHubOverviewResponse,
  EnvironmentServiceCard,
  ServiceConnectionStatus,
  ServiceHealthProbeResult,
} from "../lib/environmentHubTypes.ts";

// Allow-listed secret keys per Vault-backed service
const VAULT_ALLOWED_KEYS_BY_SERVICE: Record<string, string[]> = {
  "lark-mail": ["SMTP_PASS", "IMAP_PASS"],
  "google-analytics": ["GA4_SERVICE_ACCOUNT_JSON"],
  "google-search-console": ["GSC_SERVICE_ACCOUNT_JSON"],
  "stripe-payments": ["STRIPE_SECRET_KEY", "STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET"],
  "monetization-growth": ["APIFY_API_TOKEN", "SCRAPECREATORS_API_KEY"],
};

const VAULT_SECRET_LABELS: Record<string, string> = {
  SMTP_PASS: "Lark Mail Authorization Code",
  IMAP_PASS: "Optional Separate IMAP Code",
  GA4_SERVICE_ACCOUNT_JSON: "GA4 Service Account JSON Key",
  GSC_SERVICE_ACCOUNT_JSON: "Search Console Service Account JSON Key",
  STRIPE_SECRET_KEY: "Stripe Secret Key",
  STRIPE_PUBLISHABLE_KEY: "Stripe Publishable Key",
  STRIPE_WEBHOOK_SECRET: "Stripe Webhook Signing Secret",
  APIFY_API_TOKEN: "Apify Scraping API Token",
  SCRAPECREATORS_API_KEY: "ScrapeCreators API Key",
};

function getLast4(val: string | undefined | null): string | null {
  if (!val || !val.trim()) return null;
  const trimmed = val.trim();
  return trimmed.length >= 4 ? trimmed.slice(-4) : trimmed.slice(-2);
}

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
  "GA4_SERVICE_ACCOUNT_JSON",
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
    const [smtpSecret, smtpRes, imapRes] = await Promise.all([
      resolveVaultSecret("SMTP_PASS"),
      testLarkSmtpConnection(),
      testLarkImapConnection(),
    ]);
    const bothConnected = smtpRes.connected && imapRes.connected;
    const anyConnected = smtpRes.connected || imapRes.connected;
    const hasPass = Boolean(smtpSecret.value);
    const viaVault = smtpSecret.source === "VAULT";

    let status: ServiceConnectionStatus = "disconnected";
    let statusLabel = "Not Connected";
    if (bothConnected) {
      status = "connected";
      statusLabel = viaVault ? "Connected (Vault)" : "SMTP & IMAP Connected";
    } else if (anyConnected) {
      status = "warning";
      statusLabel = smtpRes.connected
        ? viaVault
          ? "SMTP Connected (Vault) · IMAP Issue"
          : "SMTP Connected · IMAP Issue"
        : viaVault
        ? "IMAP Connected (Vault) · SMTP Issue"
        : "IMAP Connected · SMTP Issue";
    } else if (!hasPass) {
      status = "unconfigured";
      statusLabel = "Awaiting Auth Code";
    }

    const parts = [
      `SMTP (${smtpRes.host}:${smtpRes.port}): ${smtpRes.connected ? "OK" : smtpRes.error || smtpRes.message}`,
      `IMAP (${imapRes.host}:${imapRes.port}): ${imapRes.connected ? `OK (${imapRes.totalMessages ?? 0} msgs)` : imapRes.error || imapRes.message}`,
    ];
    const message = parts.join(" · ");
    const latencyMs = Date.now() - startedAt;

    if (viaVault) {
      await recordServiceVaultVerification("lark-mail", {
        status,
        message,
        latencyMs,
      }).catch(() => {});
    }

    return {
      serviceId,
      status,
      statusLabel,
      message,
      latencyMs,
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
        source: smtpSecret.source,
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
    const { testGa4DataApiConnection } = await import("./GoogleAnalyticsDataService.ts");
    const probe = await testGa4DataApiConnection();
    const viaVault = probe.credentialSource === "VAULT";

    let status: ServiceConnectionStatus = "unconfigured";
    let statusLabel = "Not Connected";
    if (probe.connected) {
      status = "connected";
      statusLabel = viaVault ? "Connected (Vault)" : "Connected (GA4 API)";
    } else if (probe.configured) {
      status = "disconnected";
      statusLabel = "GA4 Auth / Access Issue";
    } else if (probe.propertyId || probe.measurementId) {
      status = "warning";
      statusLabel = "Awaiting Service Account";
    }

    if (viaVault) {
      await recordServiceVaultVerification("google-analytics", {
        status,
        message: probe.message,
        latencyMs: probe.latencyMs,
      }).catch(() => {});
    }

    return {
      serviceId,
      status,
      statusLabel,
      message: probe.message,
      latencyMs: probe.latencyMs,
      checkedAt: nowIso,
      details: {
        propertyId: probe.propertyId || null,
        measurementId: probe.measurementId || null,
        gtmContainerId: probe.gtmContainerId || null,
        serviceAccountEmail: probe.serviceAccountEmail,
        realtimeActiveUsers: probe.realtimeActiveUsers,
        activeUsers7d: probe.activeUsers7d,
        source: probe.credentialSource,
      },
    };
  }

  if (serviceId === "google-search-console") {
    const settings = await loadIntegrationSettings();
    const gsc = settings.googleSearchConsole;
    const hasVerification = Boolean(gsc.verificationToken?.trim());
    const hasProperty = Boolean(gsc.propertyUrl?.trim());

    const { fetchLiveSearchConsoleData } = await import("./GoogleAccountConnectorService.ts");
    const liveProbe = await fetchLiveSearchConsoleData({ range: "7d", searchType: "WEB" });

    if (liveProbe.connected && liveProbe.summary) {
      return {
        serviceId,
        status: "connected",
        statusLabel:
          liveProbe.credentialSource === "VAULT" ? "Connected (Vault)" : "Connected (Live API)",
        message: `Live Search Console API verified for ${liveProbe.siteUrl} (${liveProbe.serviceAccountEmail || "Vault"}) · ${liveProbe.summary.totalClicks.toLocaleString()} clicks, ${liveProbe.summary.totalImpressions.toLocaleString()} impressions (7d).`,
        latencyMs: liveProbe.latencyMs,
        checkedAt: nowIso,
      };
    }

    if (liveProbe.configured && liveProbe.errorMessage) {
      return {
        serviceId,
        status: "warning",
        statusLabel: "API Permission Needed",
        message: liveProbe.errorMessage,
        latencyMs: liveProbe.latencyMs,
        checkedAt: nowIso,
      };
    }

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
        message: "Provide Property URL and either a Service Account JSON key or verification meta token.",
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
    const smtpSecret = await resolveVaultSecret("SMTP_PASS");
    const mailReady = Boolean(settings.smtp.enabled && smtpSecret.value);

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
          ? `Alerts routed via Global Lark Mail (${settings.smtp.notifyToEmail}).`
          : "Save your Lark Mail Authorization Code in the Global Lark Mail Vault to enable instant email alerts."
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
    const resolved = await resolveVaultSecret("STRIPE_SECRET_KEY");
    const secret = resolved.value;
    const viaVault = resolved.source === "VAULT";

    if (!secret) {
      return {
        serviceId,
        status: "warning",
        statusLabel: "Cash-on-Service Mode",
        message: "Stripe Secret Key is not set. Platform is safely running in Cash-on-Service mode.",
        latencyMs: Date.now() - startedAt,
        checkedAt: nowIso,
      };
    }
    try {
      const stripe = new Stripe(secret);
      const balance = await stripe.balance.retrieve();
      const mode = secret.startsWith("sk_live_") ? "Live" : "Test";
      const message = `Stripe API verified (${mode} Mode) · ${balance.available.length} currency ledger(s) active.`;
      const latencyMs = Date.now() - startedAt;
      if (viaVault) {
        await recordServiceVaultVerification("stripe-payments", {
          status: "connected",
          message,
          latencyMs,
        }).catch(() => {});
      }
      return {
        serviceId,
        status: "connected",
        statusLabel: viaVault ? `Connected (Vault · ${mode})` : `Connected (${mode} Mode)`,
        message,
        latencyMs,
        checkedAt: nowIso,
      };
    } catch (err: any) {
      const message = err?.message || "Stripe API authentication failed.";
      const latencyMs = Date.now() - startedAt;
      if (viaVault) {
        await recordServiceVaultVerification("stripe-payments", {
          status: "disconnected",
          message,
          latencyMs,
        }).catch(() => {});
      }
      return {
        serviceId,
        status: "disconnected",
        statusLabel: "Invalid Stripe Key",
        message,
        latencyMs,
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
    const [runtimeMap, apifySecret, scSecret] = await Promise.all([
      loadRuntimeConfigMap(),
      resolveVaultSecret("APIFY_API_TOKEN"),
      resolveVaultSecret("SCRAPECREATORS_API_KEY"),
    ]);
    const adSenseId =
      runtimeMap.get("VITE_GOOGLE_ADSENSE_CLIENT_ID") ||
      process.env.VITE_GOOGLE_ADSENSE_CLIENT_ID ||
      "";
    const coffeeUrl =
      runtimeMap.get("BUY_ME_COFFEE_URL") ||
      process.env.BUY_ME_COFFEE_URL ||
      "https://buymeacoffee.com/ronelmol";
    const apifyReady = Boolean(apifySecret.value);
    const scReady = Boolean(scSecret.value);
    const viaVault = apifySecret.source === "VAULT" || scSecret.source === "VAULT";

    const validAdSense = /^ca-pub-\d{10,}$/i.test(adSenseId.trim());
    const message = `AdSense: ${adSenseId || "Not Set"} · Buy Me a Coffee: ${coffeeUrl} · Social Connectors: ${
      apifyReady || scReady
        ? viaVault
          ? "Connected (Vault)"
          : "API Connector Ready"
        : "Built-in Live Web Search"
    }.`;
    const latencyMs = Date.now() - startedAt;

    if (viaVault) {
      await recordServiceVaultVerification("monetization-growth", {
        status: "connected",
        message,
        latencyMs,
      }).catch(() => {});
    }

    return {
      serviceId,
      status: validAdSense || coffeeUrl || apifyReady || scReady ? "connected" : "warning",
      statusLabel: viaVault
        ? "Connected (Vault)"
        : validAdSense
        ? "Configured"
        : "Default / Optional",
      message,
      latencyMs,
      checkedAt: nowIso,
    };
  }

  if (serviceId === "custom-vault") {
    const customEntries = await listVaultMetadata("custom-vault");
    return {
      serviceId,
      status: customEntries.length > 0 ? "connected" : "unconfigured",
      statusLabel: customEntries.length > 0 ? `Connected (Vault · ${customEntries.length})` : "Vault Ready",
      message:
        customEntries.length > 0
          ? `${customEntries.length} custom encrypted key(s) stored in AES-256-GCM Integrations Vault.`
          : "No custom third-party tokens saved yet. Add optional API keys for future modules below.",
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
  const [
    settings,
    runtimeMap,
    allVaultMeta,
    smtpSecret,
    imapSecret,
    stripeSecret,
    stripePubSecret,
    stripeWebhookSecret,
    apifySecret,
    scrapeCreatorsSecret,
    ga4Secret,
    gscSecret,
  ] = await Promise.all([
    loadIntegrationSettings(),
    loadRuntimeConfigMap(),
    listVaultMetadata(),
    resolveVaultSecret("SMTP_PASS"),
    resolveVaultSecret("IMAP_PASS"),
    resolveVaultSecret("STRIPE_SECRET_KEY"),
    resolveVaultSecret("STRIPE_PUBLISHABLE_KEY"),
    resolveVaultSecret("STRIPE_WEBHOOK_SECRET"),
    resolveVaultSecret("APIFY_API_TOKEN"),
    resolveVaultSecret("SCRAPECREATORS_API_KEY"),
    resolveVaultSecret("GA4_SERVICE_ACCOUNT_JSON"),
    resolveVaultSecret("GSC_SERVICE_ACCOUNT_JSON"),
  ]);
  const readiness = getDeploymentReadiness();
  const { extractSafeServiceAccountMeta } = await import("./GoogleAnalyticsDataService.ts");
  const ga4SaMeta = extractSafeServiceAccountMeta(ga4Secret.value);
  const gscSaMeta = extractSafeServiceAccountMeta(gscSecret.value);

  // Run fast non-destructive live checks in parallel on page load
  const [dbProbe, trendsProbe, liveChatProbe, analyticsProbe] = await Promise.all([
    testEnvironmentService("database"),
    testEnvironmentService("google-trends"),
    testEnvironmentService("live-chat"),
    testEnvironmentService("google-analytics"),
  ]);

  // Quick live Lark Mail check when SMTP_PASS is set (Vault or Env)
  const smtpPassReady = Boolean(smtpSecret.value);
  const imapPassReady = Boolean(imapSecret.value || smtpSecret.value);
  const larkViaVault = smtpSecret.source === "VAULT" || imapSecret.source === "VAULT";

  let larkStatus: ServiceConnectionStatus = "unconfigured";
  let larkStatusLabel = "Awaiting Auth Code";
  let larkStatusMessage = `SMTP (${settings.smtp.host}:${settings.smtp.port}) & IMAP (${settings.smtp.imapHost}:${settings.smtp.imapPort}) ready for ${settings.smtp.userEmail}. Paste your Lark Authorization Code below and click Update & Verify.`;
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
  const stripeConfigured = Boolean(stripeSecret.value);
  const stripeViaVault =
    stripeSecret.source === "VAULT" ||
    stripePubSecret.source === "VAULT" ||
    stripeWebhookSecret.source === "VAULT";

  const stripePubVal =
    stripePubSecret.value ||
    (process.env.VITE_STRIPE_PUBLISHABLE_KEY || "").trim();
  const stripePubSource: "VAULT" | "ENV" | "NONE" =
    stripePubSecret.source !== "NONE"
      ? stripePubSecret.source
      : stripePubVal
      ? "ENV"
      : "NONE";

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

  const socialViaVault =
    apifySecret.source === "VAULT" || scrapeCreatorsSecret.source === "VAULT";
  const dbEnvInfo = getActiveDatabaseEnvInfo();
  const supabaseSummary = getSupabaseConfigSummary();

  const customVaultKeys: CustomVaultKeyItem[] = allVaultMeta
    .filter((item) => item.serviceId === "custom-vault")
    .map((item) => ({
      secretKey: item.secretKey,
      label: item.label,
      maskedPreview: item.maskedPreview,
      last4: item.last4,
      updatedBy: item.updatedBy,
      updatedAt: item.updatedAt,
    }));

  const services: EnvironmentServiceCard[] = [
    {
      id: "lark-mail",
      name: "Global Lark Mail (SMTP & IMAP)",
      shortName: "Global Lark Mail",
      category: "Global Mail",
      summary:
        "Direct encrypted SMTP SSL (port 465) & IMAP SSL (port 993) mail hub using your Lark Mail third-party Authorization Code. Encrypted AES-256-GCM in Vault.",
      status: larkStatus,
      statusLabel: larkStatusLabel,
      statusMessage: larkStatusMessage,
      latencyMs: larkLatencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test SMTP & IMAP",
      setupGuideUrl: "https://www.larksuite.com/hc/en-US/articles/360049067794",
      vaultBacked: true,
      connectedViaVault: larkViaVault && larkStatus === "connected",
      lastVerifiedAt: smtpSecret.metadata?.lastVerifiedAt || null,
      lastVerifyMessage: smtpSecret.metadata?.lastVerifyMessage || null,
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
          helperText:
            "Allows Live Chat alerts, backoffice email replies, and future modules to send email via Lark.",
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
          label: "Lark Email Address",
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
          label: "Sending Server (SMTP)",
          type: "text",
          value: settings.smtp.host,
          placeholder: "smtp.larksuite.com",
          required: true,
        },
        {
          key: "port",
          label: "SMTP Port (SSL)",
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
          label: "Receiving Server (IMAP)",
          type: "text",
          value: settings.smtp.imapHost,
          placeholder: "imap.larksuite.com",
          required: true,
        },
        {
          key: "imapPort",
          label: "IMAP Port (SSL)",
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
          label: "Third-Party Authorization Code",
          configured: smtpPassReady,
          maskedPreview: smtpSecret.last4 ? `••••${smtpSecret.last4}` : null,
          last4: smtpSecret.last4,
          activeSource: smtpSecret.source,
          vaultEditable: true,
          source:
            smtpSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : smtpSecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Not Connected",
          required: true,
          placeholder: smtpSecret.last4
            ? `Saved (••••${smtpSecret.last4}) — paste new code to rotate`
            : "Paste Lark Mail Authorization Code...",
          hint: "Stored AES-256-GCM encrypted in PostgreSQL and never exposed back to the browser. Shared automatically across SMTP sending and IMAP receiving.",
          setupGuideUrl: "https://www.larksuite.com/hc/en-US/articles/360049067794",
          lastVerifiedAt: smtpSecret.metadata?.lastVerifiedAt || null,
          lastVerifyMessage: smtpSecret.metadata?.lastVerifyMessage || null,
          lastVerifyLatencyMs: smtpSecret.metadata?.lastVerifyLatencyMs ?? null,
        },
        {
          key: "IMAP_PASS",
          label: "Optional Separate IMAP Code",
          configured: imapPassReady,
          maskedPreview: imapSecret.last4
            ? `••••${imapSecret.last4}`
            : smtpPassReady
            ? "Inheriting SMTP_PASS"
            : null,
          last4: imapSecret.last4,
          activeSource: imapSecret.source,
          vaultEditable: true,
          source:
            imapSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : imapSecret.source === "ENV"
              ? "Server Environment Fallback"
              : smtpPassReady
              ? "Inherits SMTP_PASS"
              : "Optional",
          required: false,
          placeholder: imapSecret.last4
            ? `Saved (••••${imapSecret.last4}) — leave blank to keep`
            : "Optional — leave blank to reuse SMTP code",
          hint: "Leave blank to automatically reuse your Lark Authorization Code for IMAP port 993.",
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
        "Primary relational data store for bookings, sitters, CRM leads, Live Chat transcripts, and the Encrypted Integrations Vault.",
      status: dbProbe.status,
      statusLabel: dbProbe.statusLabel,
      statusMessage: dbProbe.message,
      latencyMs: dbProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Database & Schema",
      setupGuideUrl: "https://supabase.com/docs/guides/database/connecting-to-postgres",
      vaultBacked: false,
      connectedViaVault: false,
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
          last4: getLast4(dbEnvInfo?.value),
          activeSource: dbEnvInfo ? "ENV" : "NONE",
          vaultEditable: false,
          source: dbEnvInfo ? `Server Bootstrap (${dbEnvInfo.key})` : "Local PGlite Fallback",
          required: true,
          hint: "Bootstrap infrastructure key — must stay in server environment so the app can connect to PostgreSQL and unlock the Vault.",
          setupGuideUrl: "https://supabase.com/docs/guides/database/connecting-to-postgres",
        },
        {
          key: "SUPABASE_URL",
          label: "Supabase Project URL & SDK Keys",
          configured: isSupabaseSdkConfigured(),
          maskedPreview: supabaseSummary.urlPreview || null,
          last4: getLast4(supabaseSummary.urlPreview),
          activeSource: isSupabaseSdkConfigured() ? "ENV" : "NONE",
          vaultEditable: false,
          source: "Server Bootstrap / Vercel Marketplace",
          required: false,
          hint: "Automatically injected when connecting Supabase through Vercel Optional Integrations.",
          setupGuideUrl: "https://vercel.com/marketplace/supabase",
        },
      ],
    },
    {
      id: "google-analytics",
      name: "Google Analytics 4 (Data API & Tags)",
      shortName: "Google Analytics 4",
      category: "Analytics & Growth",
      summary:
        "Connects directly to the official Google Analytics 4 Data API using an encrypted Service Account JSON key (zero OAuth popups) and injects GA4/GTM tags on public pages.",
      status: analyticsProbe.status,
      statusLabel: analyticsProbe.statusLabel,
      statusMessage: analyticsProbe.message,
      latencyMs: analyticsProbe.latencyMs,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Live GA4 API",
      setupGuideUrl: "https://analytics.google.com",
      vaultBacked: true,
      connectedViaVault: ga4Secret.source === "VAULT" && analyticsProbe.status === "connected",
      lastVerifiedAt: ga4Secret.metadata?.lastVerifiedAt || null,
      lastVerifyMessage: ga4Secret.metadata?.lastVerifyMessage || null,
      highlights: [
        { label: "Property ID", value: settings.googleAnalytics.propertyId || "Not Set" },
        { label: "Measurement ID", value: settings.googleAnalytics.measurementId || "Not Set" },
        { label: "Service Account", value: ga4SaMeta.clientEmail || "Not Connected" },
      ],
      fields: [
        {
          key: "propertyId",
          label: "GA4 Numeric Property ID",
          type: "text",
          value: settings.googleAnalytics.propertyId,
          placeholder: "412345678",
          required: true,
          helperText: "Numeric ID from Google Analytics Admin → Property Details (not the G- Measurement ID).",
        },
        {
          key: "measurementId",
          label: "GA4 Measurement ID (Web Stream)",
          type: "text",
          value: settings.googleAnalytics.measurementId,
          placeholder: "G-XXXXXXXXXX",
          helperText: "Found in Google Analytics Admin → Data Streams → Web.",
        },
        {
          key: "gtmContainerId",
          label: "Google Tag Manager Container ID (Optional)",
          type: "text",
          value: settings.googleAnalytics.gtmContainerId,
          placeholder: "GTM-XXXXXXX",
        },
        {
          key: "enabled",
          label: "Enable Public GA4 & GTM Tag Injection",
          type: "boolean",
          value: settings.googleAnalytics.enabled,
          helperText: "Loads official gtag.js / gtm.js scripts on all public storefront routes.",
        },
        {
          key: "customEventsEnabled",
          label: "Forward Outbound Clicks & Custom Funnel Events",
          type: "boolean",
          value: settings.googleAnalytics.customEventsEnabled,
          helperText: "Emits outbound clicks, search actions, and booking funnel events to GA4.",
        },
      ],
      secrets: [
        {
          key: "GA4_SERVICE_ACCOUNT_JSON",
          label: "Google Cloud Service Account JSON Key",
          configured: Boolean(ga4Secret.value),
          maskedPreview: ga4SaMeta.clientEmail
            ? `${ga4SaMeta.clientEmail} (••••${ga4SaMeta.keyLast4 || "JSON"})`
            : ga4Secret.last4
            ? `••••${ga4Secret.last4}`
            : null,
          last4: ga4SaMeta.keyLast4 || ga4Secret.last4,
          activeSource: ga4Secret.source,
          vaultEditable: true,
          inputType: "textarea",
          source:
            ga4Secret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : ga4Secret.source === "ENV"
              ? "Server Environment Fallback"
              : "Not Connected",
          required: true,
          placeholder: ga4SaMeta.clientEmail
            ? `Saved (${ga4SaMeta.clientEmail}) — paste a new Service Account JSON key to rotate`
            : '{"type": "service_account", "project_id": "...", "client_email": "...", "private_key": "-----BEGIN PRIVATE KEY-----..."}',
          hint: "Encrypted AES-256-GCM in PostgreSQL and never returned to the browser. Add the service account client_email as Viewer in GA4 Admin → Property Access Management.",
          setupGuideUrl: "https://console.cloud.google.com/iam-admin/serviceaccounts",
          lastVerifiedAt: ga4Secret.metadata?.lastVerifiedAt || null,
          lastVerifyMessage: ga4Secret.metadata?.lastVerifyMessage || null,
          lastVerifyLatencyMs: ga4Secret.metadata?.lastVerifyLatencyMs ?? null,
        },
      ],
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
      testButtonLabel: "Verify Live Search Console",
      setupGuideUrl: "https://search.google.com/search-console",
      vaultBacked: true,
      connectedViaVault: gscSecret.source === "VAULT",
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
          placeholder: "sc-domain:thepetssitters.com or https://www.thepetssitters.com/",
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
      secrets: [
        {
          key: "GSC_SERVICE_ACCOUNT_JSON",
          label: "Google Cloud Service Account JSON (Optional — or reuses GA4 key)",
          configured: Boolean(gscSecret.value),
          maskedPreview: gscSaMeta.clientEmail
            ? `${gscSaMeta.clientEmail} (••••${gscSaMeta.keyLast4 || "JSON"})`
            : gscSecret.last4
            ? `••••${gscSecret.last4}`
            : null,
          last4: gscSaMeta.keyLast4 || gscSecret.last4,
          activeSource: gscSecret.source,
          vaultEditable: true,
          inputType: "textarea",
          source:
            gscSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : gscSecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Not Connected",
          required: false,
          placeholder: gscSaMeta.clientEmail
            ? `Saved (${gscSaMeta.clientEmail}) — paste a new Service Account JSON key to rotate`
            : '{"type": "service_account", "project_id": "...", "client_email": "...", "private_key": "-----BEGIN PRIVATE KEY-----..."}',
          hint: "Encrypted AES-256-GCM in PostgreSQL and never returned to the browser. Leave blank to automatically reuse your GA4 Service Account JSON, or paste a dedicated key and add its client_email in Search Console → Settings → Users and permissions.",
          setupGuideUrl: "https://console.cloud.google.com/iam-admin/serviceaccounts",
          lastVerifiedAt: gscSecret.metadata?.lastVerifiedAt || null,
          lastVerifyMessage: gscSecret.metadata?.lastVerifyMessage || null,
          lastVerifyLatencyMs: gscSecret.metadata?.lastVerifyLatencyMs ?? null,
        },
      ],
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
      vaultBacked: false,
      connectedViaVault: false,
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
      vaultBacked: false,
      connectedViaVault: false,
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
        : "Set GEMINI_API_KEY in server environment secrets to unlock live AI features.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Gemini API",
      setupGuideUrl: "https://aistudio.google.com/app/apikey",
      vaultBacked: false,
      connectedViaVault: false,
      highlights: [{ label: "Default Model", value: "gemini-4-hydrogen" }],
      fields: [],
      secrets: [
        {
          key: "GEMINI_API_KEY",
          label: "Google Gemini API Key",
          configured: geminiConfigured,
          maskedPreview: maskSecretValue(process.env.GEMINI_API_KEY),
          last4: getLast4(process.env.GEMINI_API_KEY),
          activeSource: geminiConfigured ? "ENV" : "NONE",
          vaultEditable: false,
          source: "Server Environment Secret",
          required: true,
          hint: "Core AI bootstrap key managed via server environment variables.",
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
        "Handles card authorization, escrow capture, and booking payout releases—configure directly in your Encrypted Vault or leave empty for Cash-on-Service mode.",
      status: stripeConfigured ? "connected" : "warning",
      statusLabel: stripeConfigured
        ? stripeViaVault
          ? "Connected (Vault)"
          : "Stripe Key Ready"
        : "Cash-on-Service Mode",
      statusMessage: stripeConfigured
        ? stripeSecret.metadata?.lastVerifyMessage ||
          `Stripe secret key is active (${stripeViaVault ? "Encrypted Vault" : "Server Env"}). Click Update & Verify or Test Stripe API to validate.`
        : "Running in Cash-on-Service mode. Paste your Stripe keys directly into the Encrypted Vault whenever ready for card escrow.",
      latencyMs: stripeSecret.metadata?.lastVerifyLatencyMs ?? 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Test Stripe API",
      setupGuideUrl: "https://dashboard.stripe.com/apikeys",
      vaultBacked: true,
      connectedViaVault: stripeViaVault && stripeConfigured,
      lastVerifiedAt: stripeSecret.metadata?.lastVerifiedAt || null,
      lastVerifyMessage: stripeSecret.metadata?.lastVerifyMessage || null,
      highlights: [
        {
          label: "Mode",
          value: stripeConfigured
            ? stripeSecret.value.startsWith("sk_live_")
              ? "Live"
              : "Test"
            : "Cash-on-Service",
        },
        {
          label: "Source",
          value: stripeViaVault ? "Vault" : stripeConfigured ? "Env" : "None",
        },
      ],
      fields: [],
      secrets: [
        {
          key: "STRIPE_SECRET_KEY",
          label: "Stripe Secret Key",
          configured: stripeConfigured,
          maskedPreview: stripeSecret.last4 ? `••••${stripeSecret.last4}` : null,
          last4: stripeSecret.last4,
          activeSource: stripeSecret.source,
          vaultEditable: true,
          source:
            stripeSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : stripeSecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Not Connected",
          required: false,
          placeholder: stripeSecret.last4
            ? `Saved (••••${stripeSecret.last4}) — paste new key to rotate`
            : "sk_test_... or sk_live_...",
          hint: "Starts with sk_test_ or sk_live_. Encrypted server-side in PostgreSQL; leave disconnected to operate in Cash-on-Service mode.",
          setupGuideUrl: "https://dashboard.stripe.com/apikeys",
          lastVerifiedAt: stripeSecret.metadata?.lastVerifiedAt || null,
          lastVerifyMessage: stripeSecret.metadata?.lastVerifyMessage || null,
          lastVerifyLatencyMs: stripeSecret.metadata?.lastVerifyLatencyMs ?? null,
        },
        {
          key: "STRIPE_PUBLISHABLE_KEY",
          label: "Stripe Publishable Key",
          configured: Boolean(stripePubVal),
          maskedPreview: getLast4(stripePubVal) ? `••••${getLast4(stripePubVal)}` : null,
          last4: getLast4(stripePubVal),
          activeSource: stripePubSource,
          vaultEditable: true,
          source:
            stripePubSource === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : stripePubSource === "ENV"
              ? "Server Environment Fallback"
              : "Optional",
          required: false,
          placeholder: getLast4(stripePubVal)
            ? `Saved (••••${getLast4(stripePubVal)}) — paste new key to rotate`
            : "pk_test_... or pk_live_...",
          hint: "Client tokenization key (pk_test_ or pk_live_).",
          setupGuideUrl: "https://dashboard.stripe.com/apikeys",
        },
        {
          key: "STRIPE_WEBHOOK_SECRET",
          label: "Stripe Webhook Signing Secret",
          configured: Boolean(stripeWebhookSecret.value),
          maskedPreview: stripeWebhookSecret.last4 ? `••••${stripeWebhookSecret.last4}` : null,
          last4: stripeWebhookSecret.last4,
          activeSource: stripeWebhookSecret.source,
          vaultEditable: true,
          source:
            stripeWebhookSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : stripeWebhookSecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Optional",
          required: false,
          placeholder: stripeWebhookSecret.last4
            ? `Saved (••••${stripeWebhookSecret.last4}) — paste new secret to rotate`
            : "whsec_...",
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
        : "Using development JWT fallback. Generate a strong JWT_SECRET and add it to server environment variables before production.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify Security Posture",
      setupGuideUrl: "https://vercel.com/docs/projects/environment-variables",
      vaultBacked: false,
      connectedViaVault: false,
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
          last4: readiness.jwtSecretConfigured ? getLast4(process.env.JWT_SECRET) : null,
          activeSource: readiness.jwtSecretConfigured ? "ENV" : "NONE",
          vaultEditable: false,
          source: "Server Bootstrap Secret",
          required: true,
          hint: "Core bootstrap secret used to sign sessions and derive Vault encryption key. Must stay in server env.",
          setupGuideUrl: "https://vercel.com/docs/projects/environment-variables",
        },
        {
          key: "FIREBASE_PROJECT_ID",
          label: "Firebase Auth Project",
          configured: true,
          maskedPreview: process.env.FIREBASE_PROJECT_ID || "ai-studio-pawshield-••••••••",
          last4: getLast4(process.env.FIREBASE_PROJECT_ID || "pawshield"),
          activeSource: "ENV",
          vaultEditable: false,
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
        "Manages Google AdSense publisher ID, Buy Me a Coffee link, and Vault-encrypted optional Social Growth scraping tokens.",
      status: adSenseValue || coffeeUrlValue || socialViaVault ? "connected" : "warning",
      statusLabel: socialViaVault
        ? "Connected (Vault)"
        : adSenseValue
        ? "Configured"
        : "Default Config",
      statusMessage: `AdSense Publisher: ${adSenseValue || "Not Set"} · Support Link: ${coffeeUrlValue} · Social Tokens: ${
        apifySecret.value || scrapeCreatorsSecret.value
          ? socialViaVault
            ? "Connected (Vault)"
            : "Connected (Env)"
          : "Built-in Web Search"
      }.`,
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify Config",
      setupGuideUrl: "https://www.google.com/adsense",
      vaultBacked: true,
      connectedViaVault: socialViaVault,
      lastVerifiedAt:
        apifySecret.metadata?.lastVerifiedAt || scrapeCreatorsSecret.metadata?.lastVerifiedAt || null,
      lastVerifyMessage:
        apifySecret.metadata?.lastVerifyMessage ||
        scrapeCreatorsSecret.metadata?.lastVerifyMessage ||
        null,
      highlights: [
        { label: "AdSense", value: adSenseValue || "Optional" },
        {
          label: "Scraping APIs",
          value:
            apifySecret.value || scrapeCreatorsSecret.value
              ? socialViaVault
                ? "Vault Active"
                : "Env Active"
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
          configured: Boolean(apifySecret.value),
          maskedPreview: apifySecret.last4 ? `••••${apifySecret.last4}` : null,
          last4: apifySecret.last4,
          activeSource: apifySecret.source,
          vaultEditable: true,
          source:
            apifySecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : apifySecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Optional",
          required: false,
          placeholder: apifySecret.last4
            ? `Saved (••••${apifySecret.last4}) — paste new token to rotate`
            : "apify_api_...",
          hint: "Optional deeper social scraper connector for Social Growth Studio.",
          setupGuideUrl: "https://console.apify.com/account/integrations",
        },
        {
          key: "SCRAPECREATORS_API_KEY",
          label: "ScrapeCreators API Key (Optional)",
          configured: Boolean(scrapeCreatorsSecret.value),
          maskedPreview: scrapeCreatorsSecret.last4 ? `••••${scrapeCreatorsSecret.last4}` : null,
          last4: scrapeCreatorsSecret.last4,
          activeSource: scrapeCreatorsSecret.source,
          vaultEditable: true,
          source:
            scrapeCreatorsSecret.source === "VAULT"
              ? "Encrypted Vault (AES-256-GCM)"
              : scrapeCreatorsSecret.source === "ENV"
              ? "Server Environment Fallback"
              : "Optional",
          required: false,
          placeholder: scrapeCreatorsSecret.last4
            ? `Saved (••••${scrapeCreatorsSecret.last4}) — paste new key to rotate`
            : "sc_live_...",
          hint: "Optional TikTok/Instagram connector for Social Growth Studio.",
          setupGuideUrl: "https://scrapecreators.com",
        },
      ],
    },
    {
      id: "custom-vault",
      name: "Custom Integrations Vault Keys",
      shortName: "Custom Vault Keys",
      category: "Custom Vault",
      summary:
        "Store, rotate, or revoke optional third-party API tokens (e.g., Apollo, Cloudflare, GitHub, Twilio, Slack) encrypted AES-256-GCM inside PostgreSQL for any future module.",
      status: customVaultKeys.length > 0 ? "connected" : "unconfigured",
      statusLabel:
        customVaultKeys.length > 0
          ? `Connected (Vault · ${customVaultKeys.length})`
          : "Vault Ready",
      statusMessage:
        customVaultKeys.length > 0
          ? `${customVaultKeys.length} custom encrypted key(s) saved in PostgreSQL Vault and ready for server modules via resolveVaultSecret().`
          : "Add any custom third-party API token below without touching Vercel or external dashboards.",
      latencyMs: 0,
      checkedAt,
      canTestLive: true,
      testButtonLabel: "Verify Custom Vault",
      setupGuideUrl: "/admin/environment?service=custom-vault",
      vaultBacked: true,
      connectedViaVault: customVaultKeys.length > 0,
      highlights: [
        { label: "Stored Keys", value: String(customVaultKeys.length) },
        { label: "Cipher", value: "AES-256-GCM" },
      ],
      fields: [],
      secrets: [],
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
      vaultSecretsCount: allVaultMeta.length,
      larkMailStatus: larkStatus,
      larkMailLabel: larkStatusLabel,
    },
    deploymentReadiness: readiness,
    services,
    customVaultKeys,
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
    const cleanProp =
      typeof values.propertyId === "string"
        ? values.propertyId.replace(/^properties\//i, "").replace(/[^\d]/g, "").slice(0, 20)
        : current.googleAnalytics.propertyId;
    if (cleanProp && !/^\d{6,15}$/.test(cleanProp)) {
      throw new Error("GA4 Property ID must be a 6–15 digit numeric ID.");
    }
    await saveIntegrationSettings(
      {
        ...current,
        googleAnalytics: {
          ...current.googleAnalytics,
          enabled:
            typeof values.enabled === "boolean"
              ? values.enabled
              : current.googleAnalytics.enabled,
          propertyId: cleanProp,
          measurementId:
            typeof values.measurementId === "string"
              ? values.measurementId.trim()
              : current.googleAnalytics.measurementId,
          gtmContainerId:
            typeof values.gtmContainerId === "string"
              ? values.gtmContainerId.trim()
              : current.googleAnalytics.gtmContainerId,
          customEventsEnabled:
            typeof values.customEventsEnabled === "boolean"
              ? values.customEventsEnabled
              : current.googleAnalytics.customEventsEnabled,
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

// ============================================================================
// ENCRYPTED INTEGRATIONS VAULT OPERATIONS (CONNECT, VERIFY, DISCONNECT, CUSTOM)
// ============================================================================

export async function connectAndVerifyVaultService(
  serviceId: string,
  payload: {
    values?: Record<string, unknown>;
    secrets?: Record<string, string>;
  },
  actor: string
): Promise<{
  probe: ServiceHealthProbeResult;
  overview: EnvironmentHubOverviewResponse;
  savedSecretKeys: string[];
}> {
  const allowedSecrets = VAULT_ALLOWED_KEYS_BY_SERVICE[serviceId];
  if (!allowedSecrets) {
    throw new Error(
      `Service "${serviceId}" does not support browser-side Encrypted Vault credentials.`
    );
  }

  // 1. Save any non-secret configuration fields first (e.g., Lark email, SMTP/IMAP host & port)
  if (payload.values && typeof payload.values === "object") {
    const cleanValues: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload.values)) {
      if (!isProtectedSecretKey(k)) {
        cleanValues[k] = v;
      }
    }
    if (Object.keys(cleanValues).length > 0 && serviceId !== "stripe-payments") {
      await updateEnvironmentServiceConfig(serviceId, cleanValues, actor);
    }
  }

  // 2. Encrypt & persist any newly entered write-only secrets into PostgreSQL Vault
  const savedSecretKeys: string[] = [];
  if (payload.secrets && typeof payload.secrets === "object") {
    for (const [rawKey, rawVal] of Object.entries(payload.secrets)) {
      const secretKey = rawKey.trim().toUpperCase();
      if (typeof rawVal !== "string" || !rawVal.trim()) {
        continue; // Blank input means keep existing rotated secret
      }
      if (!allowedSecrets.includes(secretKey) || isBootstrapOnlySecret(secretKey)) {
        throw new Error(`Key "${secretKey}" is not permitted for Vault service "${serviceId}".`);
      }
      if (
        secretKey === "GA4_SERVICE_ACCOUNT_JSON" ||
        secretKey === "GSC_SERVICE_ACCOUNT_JSON"
      ) {
        const { parseAndValidateGa4ServiceAccount, clearGa4TokenCache } = await import(
          "./GoogleAnalyticsDataService.ts"
        );
        parseAndValidateGa4ServiceAccount(rawVal.trim());
        clearGa4TokenCache();
      }
      await saveVaultSecret({
        secretKey,
        serviceId,
        label: VAULT_SECRET_LABELS[secretKey] || secretKey,
        plaintextValue: rawVal.trim(),
        actor,
      });
      savedSecretKeys.push(secretKey);
    }
  }

  // 3. Run immediate live handshake probe & persist verification metadata
  const probe = await testEnvironmentService(serviceId);
  await recordServiceVaultVerification(serviceId, {
    status: probe.status,
    message: probe.message,
    latencyMs: probe.latencyMs,
  }).catch(() => {});

  const overview = await getEnvironmentHubOverview();
  return { probe, overview, savedSecretKeys };
}

export async function disconnectVaultService(
  serviceId: string,
  actor: string
): Promise<{
  removedKeys: string[];
  overview: EnvironmentHubOverviewResponse;
}> {
  if (!VAULT_ALLOWED_KEYS_BY_SERVICE[serviceId] && serviceId !== "custom-vault") {
    throw new Error(`Service "${serviceId}" is not managed by the Encrypted Vault.`);
  }
  const { removedKeys } = await disconnectServiceVaultSecrets(serviceId, actor);
  if (serviceId === "google-analytics" || serviceId === "google-search-console") {
    const { clearGa4TokenCache } = await import("./GoogleAnalyticsDataService.ts");
    clearGa4TokenCache();
  }
  const overview = await getEnvironmentHubOverview();
  return { removedKeys, overview };
}

export async function testAllActiveServices(): Promise<{
  results: ServiceHealthProbeResult[];
  overview: EnvironmentHubOverviewResponse;
}> {
  const serviceIds = [
    "lark-mail",
    "database",
    "google-analytics",
    "google-search-console",
    "google-trends",
    "live-chat",
    "gemini-ai",
    "stripe-payments",
    "platform-host",
    "monetization-growth",
    "custom-vault",
  ];

  const settled = await Promise.allSettled(serviceIds.map((id) => testEnvironmentService(id)));
  const results: ServiceHealthProbeResult[] = settled.map((item, idx) => {
    if (item.status === "fulfilled") return item.value;
    return {
      serviceId: serviceIds[idx],
      status: "disconnected",
      statusLabel: "Probe Error",
      message: item.reason?.message || "Connection probe failed.",
      latencyMs: 0,
      checkedAt: new Date().toISOString(),
    };
  });

  const overview = await getEnvironmentHubOverview();
  return { results, overview };
}

export async function saveCustomVaultKey(
  params: { secretKey: string; label?: string; plaintextValue: string },
  actor: string
): Promise<{
  saved: CustomVaultKeyItem;
  overview: EnvironmentHubOverviewResponse;
}> {
  const meta = await saveVaultSecret({
    secretKey: params.secretKey,
    serviceId: "custom-vault",
    label: params.label || params.secretKey,
    plaintextValue: params.plaintextValue,
    actor,
  });
  const overview = await getEnvironmentHubOverview();
  return {
    saved: {
      secretKey: meta.secretKey,
      label: meta.label,
      maskedPreview: meta.maskedPreview,
      last4: meta.last4,
      updatedBy: meta.updatedBy,
      updatedAt: meta.updatedAt,
    },
    overview,
  };
}

export async function deleteCustomVaultKey(
  secretKey: string,
  actor: string
): Promise<{
  deleted: boolean;
  overview: EnvironmentHubOverviewResponse;
}> {
  const normalized = secretKey.trim().toUpperCase();
  if (isBootstrapOnlySecret(normalized)) {
    throw new Error(`Bootstrap key "${normalized}" cannot be modified from the Vault.`);
  }
  const deleted = await deleteVaultSecretByKey(normalized, actor);
  const overview = await getEnvironmentHubOverview();
  return { deleted, overview };
}
