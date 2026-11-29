import crypto from "crypto";
import { loadIntegrationSettings } from "./CentralizedIntegrationsService.ts";
import { resolveVaultSecret } from "./EncryptedVaultService.ts";
import type {
  Ga4AcquisitionReport,
  Ga4CampaignRow,
  Ga4ChannelRow,
  Ga4CityRow,
  Ga4ConnectionInfo,
  Ga4ContentAndEventsReport,
  Ga4CountryRow,
  Ga4CredentialSource,
  Ga4DailyTrendPoint,
  Ga4DateRangeKey,
  Ga4DemographicSlice,
  Ga4DemographicsReport,
  Ga4EventRow,
  Ga4FirstUserChannelRow,
  Ga4LandingPageRow,
  Ga4OverviewMetrics,
  Ga4PageRow,
  Ga4PlatformDeviceRow,
  Ga4RealtimeSnapshot,
  Ga4ReferrerRow,
  Ga4RetentionCohortRow,
  Ga4RetentionReport,
  Ga4SourceMediumRow,
  Ga4TagConfig,
  Ga4TagDiagnosticCheck,
  Ga4TagDiagnostics,
  Ga4TechSlice,
  Ga4TechnologyReport,
  Ga4WeeklyLoyaltyPoint,
  PureGa4DashboardResponse,
  PureGa4HubSummary,
} from "../lib/googleAnalyticsTypes.ts";

const GOOGLE_OAUTH_TOKEN_URI = "https://oauth2.googleapis.com/token";
const GA4_READONLY_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const GA4_DATA_API_BASE = "https://analyticsdata.googleapis.com/v1beta";

export interface ParsedGa4ServiceAccount {
  clientEmail: string;
  privateKey: string;
  projectId: string | null;
  privateKeyId: string | null;
  privateKeyIdLast4: string | null;
}

interface CachedAccessToken {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
}

export function normalizeGa4PropertyId(raw: string | undefined | null): string {
  return String(raw || "")
    .replace(/^properties\//i, "")
    .replace(/[^\d]/g, "")
    .slice(0, 20);
}

export function isValidGa4PropertyId(propertyId: string): boolean {
  return /^\d{6,15}$/.test(propertyId.trim());
}

export function isValidGa4MeasurementId(measurementId: string): boolean {
  return /^G-[A-Z0-9]{4,20}$/i.test(measurementId.trim());
}

export function isValidGtmContainerId(gtmId: string): boolean {
  return /^GTM-[A-Z0-9]{4,15}$/i.test(gtmId.trim());
}

/**
 * Strictly validates a Google Cloud Service Account JSON key before saving or using.
 * Enforces official Google OAuth2 token_uri allow-list to prevent SSRF.
 */
export function parseAndValidateGa4ServiceAccount(rawJson: string): ParsedGa4ServiceAccount {
  const trimmed = (rawJson || "").trim();
  if (!trimmed) {
    throw new Error("Service Account JSON cannot be empty.");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(
      "Invalid JSON format. Paste the full contents of the Google Cloud Service Account .json key file."
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Service Account JSON must be a JSON object.");
  }

  if (parsed.type !== "service_account") {
    throw new Error(
      'Invalid Google credential type. Expected "type": "service_account" from Google Cloud IAM Service Accounts.'
    );
  }

  const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
  if (!clientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    throw new Error("Service Account JSON is missing a valid client_email address.");
  }

  const rawKey = typeof parsed.private_key === "string" ? parsed.private_key : "";
  const privateKey = rawKey.replace(/\\n/g, "\n").trim();
  if (
    !privateKey.includes("-----BEGIN PRIVATE KEY-----") &&
    !privateKey.includes("-----BEGIN RSA PRIVATE KEY-----")
  ) {
    throw new Error("Service Account JSON is missing a valid PEM private_key.");
  }

  // Strictly lock token_uri to Google's official OAuth2 endpoint (SSRF protection)
  if (parsed.token_uri !== undefined && parsed.token_uri !== null && parsed.token_uri !== "") {
    const tokenUri = String(parsed.token_uri).trim();
    if (tokenUri !== GOOGLE_OAUTH_TOKEN_URI) {
      throw new Error(
        `Unsupported token_uri "${tokenUri}". Only official Google endpoint ${GOOGLE_OAUTH_TOKEN_URI} is allowed.`
      );
    }
  }

  // Verify the private key can actually be parsed by Node crypto
  try {
    crypto.createPrivateKey(privateKey);
  } catch {
    throw new Error(
      "The private_key inside the Service Account JSON could not be parsed. Re-download the JSON key from Google Cloud."
    );
  }

  const projectId =
    typeof parsed.project_id === "string" && parsed.project_id.trim()
      ? parsed.project_id.trim().slice(0, 120)
      : null;
  const privateKeyId =
    typeof parsed.private_key_id === "string" && parsed.private_key_id.trim()
      ? parsed.private_key_id.trim().slice(0, 120)
      : null;
  const privateKeyIdLast4 = privateKeyId
    ? privateKeyId.slice(-4)
    : clientEmail.slice(0, 4);

  return {
    clientEmail,
    privateKey,
    projectId,
    privateKeyId,
    privateKeyIdLast4,
  };
}

/**
 * Safely extracts non-sensitive Service Account metadata (never exposes private key).
 */
export function extractSafeServiceAccountMeta(rawJson: string | null | undefined): {
  clientEmail: string | null;
  projectId: string | null;
  keyLast4: string | null;
} {
  if (!rawJson || !rawJson.trim()) {
    return { clientEmail: null, projectId: null, keyLast4: null };
  }
  try {
    const parsed = parseAndValidateGa4ServiceAccount(rawJson);
    return {
      clientEmail: parsed.clientEmail,
      projectId: parsed.projectId,
      keyLast4: parsed.privateKeyIdLast4,
    };
  } catch {
    return { clientEmail: null, projectId: null, keyLast4: null };
  }
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const cachedTokensByScope = new Map<string, CachedAccessToken>();

export function clearGa4TokenCache(): void {
  cachedTokensByScope.clear();
}

export async function getGoogleServiceAccountAccessToken(
  account: ParsedGa4ServiceAccount,
  scope: string
): Promise<string> {
  const cacheKey = `${account.clientEmail}:${account.privateKeyId || "default"}:${scope}`;
  const nowMs = Date.now();
  const cached = cachedTokensByScope.get(cacheKey);
  if (cached && cached.expiresAtMs > nowMs + 60_000) {
    return cached.accessToken;
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: account.clientEmail,
      scope,
      aud: GOOGLE_OAUTH_TOKEN_URI,
      exp,
      iat,
    })
  );
  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(account.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    });
    const resp = await fetch(GOOGLE_OAUTH_TOKEN_URI, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: controller.signal,
    });

    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok || typeof json.access_token !== "string") {
      const errDesc =
        (typeof json.error_description === "string" && json.error_description) ||
        (typeof json.error === "string" && json.error) ||
        `HTTP ${resp.status}`;
      throw new Error(`Google OAuth2 authentication failed: ${errDesc}`);
    }

    const expiresInSec = Number(json.expires_in) || 3500;
    cachedTokensByScope.set(cacheKey, {
      cacheKey,
      accessToken: json.access_token,
      expiresAtMs: nowMs + Math.max(300, expiresInSec - 300) * 1000,
    });

    return json.access_token;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("Timed out connecting to Google OAuth2 authentication server.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function getGa4AccessToken(account: ParsedGa4ServiceAccount): Promise<string> {
  return getGoogleServiceAccountAccessToken(account, GA4_READONLY_SCOPE);
}

interface Ga4ApiRow {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
}

interface Ga4ApiReportResponse {
  rows?: Ga4ApiRow[];
  totals?: Ga4ApiRow[];
  rowCount?: number;
  metadata?: Record<string, unknown>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function formatGoogleGa4ApiError(
  status: number,
  apiError: { code?: number; message?: string; status?: string } | undefined,
  actorLabel: string,
  propertyId: string
): Error & { statusCode?: number; tokenExpired?: boolean } {
  const rawMessage = apiError?.message || `GA4 Data API returned HTTP ${status}`;
  const lower = rawMessage.toLowerCase();

  let err: Error & { statusCode?: number; tokenExpired?: boolean };

  if (status === 401 || apiError?.status === "UNAUTHENTICATED") {
    err = new Error(
      `Your Google Sign-In session expired or is no longer authorized. Click "Sign in with Google" to reconnect.`
    );
    err.statusCode = 401;
    err.tokenExpired = true;
    return err;
  }

  if (lower.includes("analyticsdata.googleapis.com") || lower.includes("has not been used in project")) {
    err = new Error(
      `Google Analytics Data API is not enabled in your Google Cloud project yet. Enable "Google Analytics Data API" in Google Cloud Console and retry.`
    );
  } else if (status === 403 || apiError?.status === "PERMISSION_DENIED" || lower.includes("permission")) {
    err = new Error(
      `Permission denied for GA4 Property ${propertyId}. Ensure "${actorLabel}" has Viewer access in Google Analytics Admin → Property Access Management.`
    );
  } else if (status === 404 || apiError?.status === "NOT_FOUND") {
    err = new Error(
      `GA4 Property ID "${propertyId}" was not found. Confirm your numeric Property ID in GA4 Admin → Property Details (not the G- Measurement ID).`
    );
  } else {
    err = new Error(`GA4 Data API error (${status}): ${rawMessage}`);
  }
  err.statusCode = status;
  return err;
}

async function runGa4Endpoint(
  endpoint: "runReport" | "runRealtimeReport",
  propertyId: string,
  accessToken: string,
  payload: Record<string, unknown>,
  serviceAccountEmail: string
): Promise<Ga4ApiReportResponse> {
  if (!isValidGa4PropertyId(propertyId)) {
    throw new Error("GA4 Property ID must be a 6–15 digit numeric ID.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const url = `${GA4_DATA_API_BASE}/properties/${propertyId}:${endpoint}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const json = (await resp.json().catch(() => ({}))) as Ga4ApiReportResponse;
    if (!resp.ok || json.error) {
      throw formatGoogleGa4ApiError(resp.status, json.error, serviceAccountEmail, propertyId);
    }
    return json;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(`GA4 ${endpoint} timed out after 12 seconds.`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveGa4RuntimeConfig(): Promise<{
  tagConfig: Ga4TagConfig;
  propertyId: string;
  credentialSource: Ga4CredentialSource;
  rawServiceAccountJson: string;
  parsedAccount: ParsedGa4ServiceAccount | null;
  parseError: string | null;
}> {
  const [settings, secret] = await Promise.all([
    loadIntegrationSettings(),
    resolveVaultSecret("GA4_SERVICE_ACCOUNT_JSON"),
  ]);

  const propertyId = normalizeGa4PropertyId(
    settings.googleAnalytics.propertyId || process.env.GA4_PROPERTY_ID || ""
  );

  const tagConfig: Ga4TagConfig = {
    enabled: settings.googleAnalytics.enabled,
    propertyId,
    measurementId: settings.googleAnalytics.measurementId || "",
    gtmContainerId: settings.googleAnalytics.gtmContainerId || "",
    customEventsEnabled: settings.googleAnalytics.customEventsEnabled,
    trackFirstPartyEvents: settings.googleAnalytics.trackFirstPartyEvents,
  };

  let parsedAccount: ParsedGa4ServiceAccount | null = null;
  let parseError: string | null = null;

  if (secret.value) {
    try {
      parsedAccount = parseAndValidateGa4ServiceAccount(secret.value);
    } catch (err: any) {
      parseError = err?.message || "Stored GA4 Service Account JSON is invalid.";
    }
  }

  return {
    tagConfig,
    propertyId,
    credentialSource: secret.source,
    rawServiceAccountJson: secret.value,
    parsedAccount,
    parseError,
  };
}

export function buildGa4TagDiagnostics(
  tagConfig: Ga4TagConfig,
  hasServiceAccount: boolean
): Ga4TagDiagnostics {
  const measurementIdValid = isValidGa4MeasurementId(tagConfig.measurementId);
  const gtmIdValid = isValidGtmContainerId(tagConfig.gtmContainerId);
  const propertyIdValid = isValidGa4PropertyId(tagConfig.propertyId);
  const gtagInjectionActive = tagConfig.enabled && measurementIdValid;
  const gtmInjectionActive = tagConfig.enabled && gtmIdValid;

  const checks: Ga4TagDiagnosticCheck[] = [
    {
      id: "property-id",
      label: "GA4 Numeric Property ID",
      status: propertyIdValid ? "pass" : "fail",
      detail: propertyIdValid
        ? `Property #${tagConfig.propertyId} configured for official GA4 Data API queries.`
        : "Enter your numeric GA4 Property ID (GA4 Admin → Property Details).",
    },
    {
      id: "service-account",
      label: "Service Account API Credential",
      status: hasServiceAccount ? "pass" : "fail",
      detail: hasServiceAccount
        ? "Valid Google Cloud Service Account JSON loaded for server-side GA4 Data API reporting."
        : "Save your Google Cloud Service Account JSON in the Encrypted Integrations Vault.",
    },
    {
      id: "measurement-id",
      label: "GA4 Web Stream Tag (gtag.js)",
      status: gtagInjectionActive ? "pass" : measurementIdValid ? "warn" : "fail",
      detail: gtagInjectionActive
        ? `Measurement ID ${tagConfig.measurementId} is actively injected on all public storefront routes.`
        : measurementIdValid
        ? `Measurement ID ${tagConfig.measurementId} is valid, but public tag injection is currently paused.`
        : "Add a valid GA4 Measurement ID (format: G-XXXXXXXXXX) to collect visitor events in Google Analytics.",
    },
    {
      id: "gtm-container",
      label: "Google Tag Manager (gtm.js)",
      status: gtmInjectionActive ? "pass" : tagConfig.gtmContainerId ? "fail" : "warn",
      detail: gtmInjectionActive
        ? `GTM container ${tagConfig.gtmContainerId} is active on public pages.`
        : tagConfig.gtmContainerId
        ? `Container ID "${tagConfig.gtmContainerId}" does not match GTM-XXXXXXX format.`
        : "Optional — add a GTM Container ID (GTM-XXXXXXX) if you manage extra marketing tags via Tag Manager.",
    },
    {
      id: "custom-events",
      label: "Enhanced Click & Conversion Events",
      status: tagConfig.enabled && tagConfig.customEventsEnabled ? "pass" : "warn",
      detail:
        tagConfig.enabled && tagConfig.customEventsEnabled
          ? "SPA page_view, outbound clicks, search interactions, and booking funnel events emit to window.gtag / dataLayer."
          : "Enable Custom Events & Tag Injection to forward storefront clicks and booking events into GA4.",
    },
  ];

  const active = gtagInjectionActive || gtmInjectionActive;
  const customActive = active && tagConfig.customEventsEnabled;

  return {
    measurementIdValid,
    gtmIdValid,
    propertyIdValid,
    gtagInjectionActive,
    gtmInjectionActive,
    customEventsCatalog: [
      {
        eventName: "page_view",
        category: "Core Navigation",
        description: "Automatically fired on every public route change with path, location, and title.",
        active,
      },
      {
        eventName: "outbound_click",
        category: "Click Telemetry",
        description: "Captures clicks on external links, social links, and referral URLs.",
        active: customActive,
      },
      {
        eventName: "cta_click",
        category: "Click Telemetry",
        description: "Tracks primary button interactions and navigation calls-to-action.",
        active: customActive,
      },
      {
        eventName: "search_sitters",
        category: "Marketplace Funnel",
        description: "Recorded when pet owners filter or search available verified sitters.",
        active: customActive,
      },
      {
        eventName: "view_sitter_profile",
        category: "Marketplace Funnel",
        description: "Fired when a visitor inspects a sitter profile and rate card.",
        active: customActive,
      },
      {
        eventName: "booking_initiated",
        category: "Key Event",
        description: "Triggered when a customer starts reservation checkout (mark as Key Event in GA4).",
        active: customActive,
      },
      {
        eventName: "live_chat_started",
        category: "Key Event",
        description: "Triggered when a visitor opens and submits a live support conversation.",
        active: customActive,
      },
    ],
    checks,
    checkedAt: new Date().toISOString(),
  };
}

function toIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(base: Date, deltaDays: number): Date {
  const next = new Date(base.getTime());
  next.setUTCDate(next.getUTCDate() + deltaDays);
  return next;
}

function isValidIsoDate(val: string | undefined): val is string {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && toIsoDateUtc(d) === val;
}

function getDateRangeSpec(
  rawRange: string | undefined,
  customStart?: string,
  customEnd?: string
): {
  key: Ga4DateRangeKey;
  label: string;
  startDate: string;
  endDate: string;
  resolvedStartDate: string;
  resolvedEndDate: string;
} {
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayIso = toIsoDateUtc(todayUtc);

  if (rawRange === "custom" && isValidIsoDate(customStart) && isValidIsoDate(customEnd)) {
    const startMs = Date.parse(`${customStart}T00:00:00Z`);
    const endMs = Date.parse(`${customEnd}T00:00:00Z`);
    const safeStart = startMs <= endMs ? customStart : customEnd;
    const safeEnd = startMs <= endMs ? customEnd : customStart;
    // Cap custom queries to 366 days for API stability
    const diffDays = Math.round((Date.parse(`${safeEnd}T00:00:00Z`) - Date.parse(`${safeStart}T00:00:00Z`)) / 86_400_000);
    const boundedStart = diffDays > 366 ? toIsoDateUtc(addDaysUtc(new Date(`${safeEnd}T00:00:00Z`), -366)) : safeStart;
    return {
      key: "custom",
      label: "Custom Range",
      startDate: boundedStart,
      endDate: safeEnd,
      resolvedStartDate: boundedStart,
      resolvedEndDate: safeEnd,
    };
  }

  switch (rawRange) {
    case "today":
      return {
        key: "today",
        label: "Today",
        startDate: "today",
        endDate: "today",
        resolvedStartDate: todayIso,
        resolvedEndDate: todayIso,
      };
    case "yesterday": {
      const yIso = toIsoDateUtc(addDaysUtc(todayUtc, -1));
      return {
        key: "yesterday",
        label: "Yesterday",
        startDate: "yesterday",
        endDate: "yesterday",
        resolvedStartDate: yIso,
        resolvedEndDate: yIso,
      };
    }
    case "7d":
      return {
        key: "7d",
        label: "Last 7 Days",
        startDate: "6daysAgo",
        endDate: "today",
        resolvedStartDate: toIsoDateUtc(addDaysUtc(todayUtc, -6)),
        resolvedEndDate: todayIso,
      };
    case "14d":
      return {
        key: "14d",
        label: "Last 14 Days",
        startDate: "13daysAgo",
        endDate: "today",
        resolvedStartDate: toIsoDateUtc(addDaysUtc(todayUtc, -13)),
        resolvedEndDate: todayIso,
      };
    case "28d":
      return {
        key: "28d",
        label: "Last 28 Days",
        startDate: "27daysAgo",
        endDate: "today",
        resolvedStartDate: toIsoDateUtc(addDaysUtc(todayUtc, -27)),
        resolvedEndDate: todayIso,
      };
    case "this_month": {
      const firstOfMonth = toIsoDateUtc(new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 1)));
      return {
        key: "this_month",
        label: "This Month",
        startDate: firstOfMonth,
        endDate: todayIso,
        resolvedStartDate: firstOfMonth,
        resolvedEndDate: todayIso,
      };
    }
    case "last_month": {
      const firstOfLastMonth = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() - 1, 1));
      const lastOfLastMonth = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 0));
      const sIso = toIsoDateUtc(firstOfLastMonth);
      const eIso = toIsoDateUtc(lastOfLastMonth);
      return {
        key: "last_month",
        label: "Last Month",
        startDate: sIso,
        endDate: eIso,
        resolvedStartDate: sIso,
        resolvedEndDate: eIso,
      };
    }
    case "this_year": {
      const firstOfYear = `${todayUtc.getUTCFullYear()}-01-01`;
      return {
        key: "this_year",
        label: "This Year",
        startDate: firstOfYear,
        endDate: todayIso,
        resolvedStartDate: firstOfYear,
        resolvedEndDate: todayIso,
      };
    }
    case "90d":
      return {
        key: "90d",
        label: "Last 90 Days",
        startDate: "89daysAgo",
        endDate: "today",
        resolvedStartDate: toIsoDateUtc(addDaysUtc(todayUtc, -89)),
        resolvedEndDate: todayIso,
      };
    case "30d":
    default:
      return {
        key: "30d",
        label: "Last 30 Days",
        startDate: "29daysAgo",
        endDate: "today",
        resolvedStartDate: toIsoDateUtc(addDaysUtc(todayUtc, -29)),
        resolvedEndDate: todayIso,
      };
  }
}

function dimVal(row: Ga4ApiRow, idx: number, fallback = "(not set)"): string {
  const v = row.dimensionValues?.[idx]?.value?.trim();
  return v ? v : fallback;
}

function metNum(row: Ga4ApiRow, idx: number): number {
  const n = Number(row.metricValues?.[idx]?.value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatGa4DateLabel(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd;
  const year = Number(yyyymmdd.slice(0, 4));
  const month = Number(yyyymmdd.slice(4, 6)) - 1;
  const day = Number(yyyymmdd.slice(6, 8));
  const d = new Date(Date.UTC(year, month, day));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatGa4IsoDate(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd;
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

function isAiSearchReferrer(ref: string): boolean {
  return /(chatgpt\.com|chat\.openai\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|aistudio\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com|poe\.com|deepseek\.com)/i.test(
    ref
  );
}

function capitalizeWord(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "Unknown";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function buildWeeklyCohortsSpec(): Array<{
  name: string;
  label: string;
  startDate: string;
  endDate: string;
}> {
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  // Build 6 consecutive 7-day cohorts from oldest (5 weeks ago) to current week
  const cohorts: Array<{ name: string; label: string; startDate: string; endDate: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const end = addDaysUtc(todayUtc, -i * 7);
    const start = addDaysUtc(end, -6);
    const startIso = toIsoDateUtc(start);
    const endIso = toIsoDateUtc(end);
    const shortStart = start.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    const shortEnd = end.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    cohorts.push({
      name: `cohort_${5 - i}`,
      label: `${shortStart} – ${shortEnd}`,
      startDate: startIso,
      endDate: endIso,
    });
  }
  return cohorts;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toPct(part: number, total: number): number {
  if (total <= 0) return 0;
  return round1((part / total) * 100);
}

/**
 * Live connection probe for Environment Vault and Google Analytics Test button.
 */
export async function testGa4DataApiConnection(
  oauthAccessToken?: string,
  googleAccountEmail?: string | null
): Promise<{
  connected: boolean;
  configured: boolean;
  tokenExpired?: boolean;
  credentialSource: Ga4CredentialSource;
  propertyId: string;
  measurementId: string;
  gtmContainerId: string;
  googleAccountEmail: string | null;
  serviceAccountEmail: string | null;
  projectId: string | null;
  realtimeActiveUsers: number | null;
  activeUsers7d: number | null;
  latencyMs: number;
  message: string;
  error?: string;
}> {
  const startedAt = Date.now();
  const runtime = await resolveGa4RuntimeConfig();
  const useOAuth = Boolean(oauthAccessToken);
  const credentialSource: Ga4CredentialSource = useOAuth ? "GOOGLE_OAUTH" : runtime.credentialSource;
  const actorLabel = useOAuth
    ? googleAccountEmail || "your signed-in Google account"
    : runtime.parsedAccount?.clientEmail || "service account";

  if (!useOAuth && runtime.parseError) {
    return {
      connected: false,
      configured: false,
      credentialSource,
      propertyId: runtime.propertyId,
      measurementId: runtime.tagConfig.measurementId,
      gtmContainerId: runtime.tagConfig.gtmContainerId,
      googleAccountEmail: googleAccountEmail || null,
      serviceAccountEmail: null,
      projectId: null,
      realtimeActiveUsers: null,
      activeUsers7d: null,
      latencyMs: Date.now() - startedAt,
      message: runtime.parseError,
      error: runtime.parseError,
    };
  }

  if ((!useOAuth && !runtime.parsedAccount) || !isValidGa4PropertyId(runtime.propertyId)) {
    const missing: string[] = [];
    if (!isValidGa4PropertyId(runtime.propertyId)) missing.push("selected GA4 Property");
    if (!useOAuth && !runtime.parsedAccount) missing.push("Google Sign-In or Service Account JSON");
    const msg = `Not connected to GA4 Data API — missing ${missing.join(" and ")}.`;
    return {
      connected: false,
      configured: false,
      credentialSource,
      propertyId: runtime.propertyId,
      measurementId: runtime.tagConfig.measurementId,
      gtmContainerId: runtime.tagConfig.gtmContainerId,
      googleAccountEmail: googleAccountEmail || null,
      serviceAccountEmail: runtime.parsedAccount?.clientEmail || null,
      projectId: runtime.parsedAccount?.projectId || null,
      realtimeActiveUsers: null,
      activeUsers7d: null,
      latencyMs: Date.now() - startedAt,
      message: msg,
    };
  }

  try {
    const token = useOAuth ? oauthAccessToken! : await getGa4AccessToken(runtime.parsedAccount!);
    const [summaryRes, realtimeRes] = await Promise.all([
      runGa4Endpoint(
        "runReport",
        runtime.propertyId,
        token,
        {
          dateRanges: [{ startDate: "7daysAgo", endDate: "today" }],
          metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }],
        },
        actorLabel
      ),
      runGa4Endpoint(
        "runRealtimeReport",
        runtime.propertyId,
        token,
        {
          metrics: [{ name: "activeUsers" }],
        },
        actorLabel
      ).catch(() => ({ rows: [] } as Ga4ApiReportResponse)),
    ]);

    const activeUsers7d = metNum(summaryRes.rows?.[0] || {}, 0);
    const realtimeActiveUsers = metNum(realtimeRes.rows?.[0] || {}, 0);
    const latencyMs = Date.now() - startedAt;

    return {
      connected: true,
      configured: true,
      tokenExpired: false,
      credentialSource,
      propertyId: runtime.propertyId,
      measurementId: runtime.tagConfig.measurementId,
      gtmContainerId: runtime.tagConfig.gtmContainerId,
      googleAccountEmail: useOAuth ? googleAccountEmail || null : null,
      serviceAccountEmail: useOAuth ? null : runtime.parsedAccount?.clientEmail || null,
      projectId: useOAuth ? null : runtime.parsedAccount?.projectId || null,
      realtimeActiveUsers,
      activeUsers7d,
      latencyMs,
      message: `Live GA4 Data API verified for Property #${runtime.propertyId} (${actorLabel}) · ${realtimeActiveUsers} active now · ${activeUsers7d.toLocaleString()} users (7d).`,
    };
  } catch (err: any) {
    const errMsg = err?.message || "Failed to authenticate with Google Analytics 4 Data API.";
    return {
      connected: false,
      configured: true,
      tokenExpired: Boolean(err?.tokenExpired || err?.statusCode === 401),
      credentialSource,
      propertyId: runtime.propertyId,
      measurementId: runtime.tagConfig.measurementId,
      gtmContainerId: runtime.tagConfig.gtmContainerId,
      googleAccountEmail: useOAuth ? googleAccountEmail || null : null,
      serviceAccountEmail: runtime.parsedAccount?.clientEmail || null,
      projectId: runtime.parsedAccount?.projectId || null,
      realtimeActiveUsers: null,
      activeUsers7d: null,
      latencyMs: Date.now() - startedAt,
      message: errMsg,
      error: errMsg,
    };
  }
}

/**
 * Fetches 100% pure Google Analytics 4 Data API telemetry across all requested dimensions.
 * Never fabricates data or blends first-party DB counts.
 */
export async function fetchPureGa4Dashboard(
  rangeInput?: string,
  oauthAccessToken?: string,
  googleAccountEmail?: string | null,
  customStartDate?: string,
  customEndDate?: string
): Promise<PureGa4DashboardResponse> {
  const startedAt = Date.now();
  const rangeSpec = getDateRangeSpec(rangeInput, customStartDate, customEndDate);
  const runtime = await resolveGa4RuntimeConfig();
  const useOAuth = Boolean(oauthAccessToken);
  const credentialSource: Ga4CredentialSource = useOAuth ? "GOOGLE_OAUTH" : runtime.credentialSource;
  const hasAnyAuth = useOAuth || Boolean(runtime.parsedAccount);

  const tagDiagnostics = buildGa4TagDiagnostics(runtime.tagConfig, hasAnyAuth);

  const baseConnection: Ga4ConnectionInfo = {
    connected: false,
    configured: Boolean(hasAnyAuth && isValidGa4PropertyId(runtime.propertyId)),
    credentialSource,
    propertyId: runtime.propertyId,
    googleAccountEmail: useOAuth ? googleAccountEmail || null : null,
    tokenExpired: false,
    serviceAccountEmail: runtime.parsedAccount?.clientEmail || null,
    projectId: runtime.parsedAccount?.projectId || null,
    keyLast4: runtime.parsedAccount?.privateKeyIdLast4 || null,
    range: rangeSpec.key,
    rangeLabel: rangeSpec.label,
    startDate: rangeSpec.startDate,
    endDate: rangeSpec.endDate,
    resolvedStartDate: rangeSpec.resolvedStartDate,
    resolvedEndDate: rangeSpec.resolvedEndDate,
    fetchedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
    errorCode: null,
    errorMessage: null,
  };

  if (!useOAuth && runtime.parseError) {
    return {
      pureGa4: true,
      connection: {
        ...baseConnection,
        errorCode: "INVALID_SERVICE_ACCOUNT",
        errorMessage: runtime.parseError,
      },
      tagConfig: runtime.tagConfig,
      tagDiagnostics,
      realtime: null,
      overview: null,
      demographics: null,
      acquisition: null,
      technology: null,
      contentAndEvents: null,
      retention: null,
      reportWarnings: [],
    };
  }

  if (!hasAnyAuth || !isValidGa4PropertyId(runtime.propertyId)) {
    return {
      pureGa4: true,
      connection: {
        ...baseConnection,
        errorCode: useOAuth ? "NO_PROPERTY_SELECTED" : "NOT_CONFIGURED",
        errorMessage: useOAuth
          ? "Signed in with Google. Select your GA4 Property from the auto-discovered dropdown above to load live data."
          : null,
      },
      tagConfig: runtime.tagConfig,
      tagDiagnostics,
      realtime: null,
      overview: null,
      demographics: null,
      acquisition: null,
      technology: null,
      contentAndEvents: null,
      retention: null,
      reportWarnings: [],
    };
  }

  const actorLabel = useOAuth
    ? googleAccountEmail || "your signed-in Google account"
    : runtime.parsedAccount!.clientEmail;
  const propertyId = runtime.propertyId;
  const dateRanges = [{ startDate: rangeSpec.startDate, endDate: rangeSpec.endDate }];

  let accessToken: string;
  try {
    accessToken = useOAuth ? oauthAccessToken! : await getGa4AccessToken(runtime.parsedAccount!);
  } catch (err: any) {
    return {
      pureGa4: true,
      connection: {
        ...baseConnection,
        latencyMs: Date.now() - startedAt,
        errorCode: "OAUTH_ERROR",
        errorMessage: err?.message || "Failed to authenticate with Google OAuth2.",
      },
      tagConfig: runtime.tagConfig,
      tagDiagnostics,
      realtime: null,
      overview: null,
      demographics: null,
      acquisition: null,
      technology: null,
      contentAndEvents: null,
      retention: null,
      reportWarnings: [],
    };
  }

  // Core overview queries first to validate property access before running parallel reports.
  // GA4 Data API enforces a strict maximum of 10 metrics per runReport request, so we split
  // our 12 overview KPIs cleanly into 10 core engagement metrics + 2 event metrics in parallel.
  let overviewTotalsRes: Ga4ApiReportResponse;
  let overviewEventsRes: Ga4ApiReportResponse;
  try {
    [overviewTotalsRes, overviewEventsRes] = await Promise.all([
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          metrics: [
            { name: "activeUsers" },
            { name: "newUsers" },
            { name: "totalUsers" },
            { name: "sessions" },
            { name: "engagedSessions" },
            { name: "engagementRate" },
            { name: "bounceRate" },
            { name: "screenPageViews" },
            { name: "averageSessionDuration" },
            { name: "userEngagementDuration" },
          ],
        },
        actorLabel
      ),
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          metrics: [{ name: "eventCount" }, { name: "keyEvents" }],
        },
        actorLabel
      ),
    ]);
  } catch (err: any) {
    const isExpired = Boolean(err?.tokenExpired || err?.statusCode === 401);
    return {
      pureGa4: true,
      connection: {
        ...baseConnection,
        latencyMs: Date.now() - startedAt,
        tokenExpired: isExpired,
        errorCode: isExpired ? "TOKEN_EXPIRED" : "GA4_API_ERROR",
        errorMessage: err?.message || "Failed to query Google Analytics 4 Data API.",
      },
      tagConfig: runtime.tagConfig,
      tagDiagnostics,
      realtime: null,
      overview: null,
      demographics: null,
      acquisition: null,
      technology: null,
      contentAndEvents: null,
      retention: null,
      reportWarnings: [],
    };
  }

  const weeklyCohortsMeta = buildWeeklyCohortsSpec();

  // Run all remaining GA4 reports in isolated parallel queries so Google Signals thresholding
  // or dimension-specific incompatibilities never break the dashboard.
  const queryDefs = {
    daily: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "date" }],
          metrics: [
            { name: "activeUsers" },
            { name: "newUsers" },
            { name: "sessions" },
            { name: "screenPageViews" },
            { name: "engagedSessions" },
            { name: "eventCount" },
            { name: "keyEvents" },
          ],
          orderBys: [{ dimension: { dimensionName: "date" } }],
          limit: 400,
        },
        actorLabel
      ),
    rtTotals: () =>
      runGa4Endpoint(
        "runRealtimeReport",
        propertyId,
        accessToken,
        {
          metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }, { name: "eventCount" }],
        },
        actorLabel
      ),
    rtCountry: () =>
      runGa4Endpoint(
        "runRealtimeReport",
        propertyId,
        accessToken,
        {
          dimensions: [{ name: "country" }],
          metrics: [{ name: "activeUsers" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 8,
        },
        actorLabel
      ),
    rtDevice: () =>
      runGa4Endpoint(
        "runRealtimeReport",
        propertyId,
        accessToken,
        {
          dimensions: [{ name: "deviceCategory" }],
          metrics: [{ name: "activeUsers" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 5,
        },
        actorLabel
      ),
    rtPage: () =>
      runGa4Endpoint(
        "runRealtimeReport",
        propertyId,
        accessToken,
        {
          dimensions: [{ name: "unifiedScreenName" }],
          metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 8,
        },
        actorLabel
      ),
    rtEvent: () =>
      runGa4Endpoint(
        "runRealtimeReport",
        propertyId,
        accessToken,
        {
          dimensions: [{ name: "eventName" }],
          metrics: [{ name: "eventCount" }],
          orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    countries: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "country" }],
          metrics: [
            { name: "activeUsers" },
            { name: "sessions" },
            { name: "engagedSessions" },
            { name: "screenPageViews" },
          ],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 20,
        },
        actorLabel
      ),
    cities: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "city" }, { name: "country" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 20,
        },
        actorLabel
      ),
    genders: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "userGender" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    ages: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "userAgeBracket" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    interests: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "brandingInterest" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 15,
        },
        actorLabel
      ),
    firstUserChannels: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "firstUserPrimaryChannelGroup" }],
          metrics: [{ name: "newUsers" }, { name: "activeUsers" }, { name: "sessions" }],
          orderBys: [{ metric: { metricName: "newUsers" }, desc: true }],
          limit: 15,
        },
        actorLabel
      ),
    channels: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "sessionDefaultChannelGroup" }],
          metrics: [
            { name: "sessions" },
            { name: "activeUsers" },
            { name: "engagementRate" },
            { name: "keyEvents" },
            { name: "newUsers" },
          ],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          limit: 15,
        },
        actorLabel
      ),
    sourceMediums: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "sessionSourceMedium" }],
          metrics: [
            { name: "sessions" },
            { name: "activeUsers" },
            { name: "engagementRate" },
            { name: "keyEvents" },
          ],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          limit: 20,
        },
        actorLabel
      ),
    referrers: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "pageReferrer" }],
          metrics: [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          limit: 15,
        },
        actorLabel
      ),
    campaigns: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "sessionCampaignName" }, { name: "sessionSourceMedium" }],
          metrics: [{ name: "sessions" }, { name: "activeUsers" }, { name: "keyEvents" }],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          limit: 15,
        },
        actorLabel
      ),
    devices: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "deviceCategory" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    platforms: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "platform" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    os: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "operatingSystem" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 12,
        },
        actorLabel
      ),
    browsers: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "browser" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 12,
        },
        actorLabel
      ),
    screens: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "screenResolution" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 10,
        },
        actorLabel
      ),
    pages: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
          metrics: [
            { name: "screenPageViews" },
            { name: "activeUsers" },
            { name: "userEngagementDuration" },
            { name: "bounceRate" },
            { name: "eventCount" },
          ],
          orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
          limit: 25,
        },
        actorLabel
      ),
    platformDevices: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "platform" }, { name: "deviceCategory" }],
          metrics: [{ name: "activeUsers" }, { name: "sessions" }],
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 12,
        },
        actorLabel
      ),
    landingPages: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "landingPagePlusQueryString" }],
          metrics: [
            { name: "sessions" },
            { name: "activeUsers" },
            { name: "newUsers" },
            { name: "engagementRate" },
            { name: "averageSessionDuration" },
            { name: "keyEvents" },
          ],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          limit: 25,
        },
        actorLabel
      ),
    events: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges,
          dimensions: [{ name: "eventName" }],
          metrics: [{ name: "eventCount" }, { name: "totalUsers" }, { name: "keyEvents" }],
          orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
          limit: 30,
        },
        actorLabel
      ),
    retentionCohorts: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          cohortSpec: {
            cohorts: weeklyCohortsMeta.map((c) => ({
              name: c.name,
              dimension: "firstSessionDate",
              dateRange: { startDate: c.startDate, endDate: c.endDate },
            })),
            cohortsRange: {
              granularity: "WEEKLY",
              startOffset: 0,
              endOffset: 5,
            },
          },
          dimensions: [{ name: "cohort" }, { name: "cohortNthWeek" }],
          metrics: [{ name: "cohortActiveUsers" }, { name: "cohortTotalUsers" }],
          limit: 100,
        },
        actorLabel
      ),
    weeklyLoyalty: () =>
      runGa4Endpoint(
        "runReport",
        propertyId,
        accessToken,
        {
          dateRanges: [{ startDate: "41daysAgo", endDate: "today" }],
          dimensions: [{ name: "yearWeek" }, { name: "newVsReturning" }],
          metrics: [{ name: "activeUsers" }],
          orderBys: [{ dimension: { dimensionName: "yearWeek" } }],
          limit: 40,
        },
        actorLabel
      ),
  };

  const keys = Object.keys(queryDefs) as Array<keyof typeof queryDefs>;
  const settled = await Promise.allSettled(keys.map((k) => queryDefs[k]()));
  const reportMap = {} as Record<keyof typeof queryDefs, Ga4ApiReportResponse>;
  const reportWarnings: string[] = [];

  settled.forEach((res, idx) => {
    const key = keys[idx];
    if (res.status === "fulfilled") {
      reportMap[key] = res.value;
    } else {
      reportMap[key] = { rows: [] };
      reportWarnings.push(`GA4 "${key}" sub-report: ${res.reason?.message || "unavailable"}`);
    }
  });

  // 1. Overview Metrics
  const ovRow = overviewTotalsRes.rows?.[0] || {};
  const ovEvRow = overviewEventsRes.rows?.[0] || {};
  const activeUsers = metNum(ovRow, 0);
  const newUsers = metNum(ovRow, 1);
  const totalUsers = metNum(ovRow, 2);
  const sessions = metNum(ovRow, 3);
  const engagedSessions = metNum(ovRow, 4);
  const engagementRatePct = round1(metNum(ovRow, 5) * 100);
  const bounceRatePct = round1(metNum(ovRow, 6) * 100);
  const screenPageViews = metNum(ovRow, 7);
  const avgSessionDurationSec = Math.round(metNum(ovRow, 8));
  const totalEngagementDurationSec = metNum(ovRow, 9);
  const eventCount = metNum(ovEvRow, 0);
  const keyEvents = metNum(ovEvRow, 1);

  const overviewMetrics: Ga4OverviewMetrics = {
    activeUsers,
    newUsers,
    returningUsers: Math.max(0, totalUsers - newUsers),
    totalUsers,
    sessions,
    engagedSessions,
    engagementRatePct,
    bounceRatePct,
    screenPageViews,
    avgSessionDurationSec,
    avgEngagementTimePerUserSec: activeUsers > 0 ? Math.round(totalEngagementDurationSec / activeUsers) : 0,
    eventCount,
    keyEvents,
    keyEventRatePct: toPct(keyEvents, sessions),
  };

  const dailyByIso = new Map<string, Ga4DailyTrendPoint>();
  for (const row of reportMap.daily.rows || []) {
    const rawDate = dimVal(row, 0, "");
    const isoDate = formatGa4IsoDate(rawDate);
    dailyByIso.set(isoDate, {
      rawDate,
      isoDate,
      label: formatGa4DateLabel(rawDate),
      activeUsers: metNum(row, 0),
      newUsers: metNum(row, 1),
      sessions: metNum(row, 2),
      screenPageViews: metNum(row, 3),
      engagedSessions: metNum(row, 4),
      eventCount: metNum(row, 5),
      keyEvents: metNum(row, 6),
    });
  }

  // Zero-fill continuous calendar days for ranges <= 95 days so daily bar charts align seamlessly
  const dailyTrend: Ga4DailyTrendPoint[] = [];
  const startDt = new Date(`${rangeSpec.resolvedStartDate}T00:00:00Z`);
  const endDt = new Date(`${rangeSpec.resolvedEndDate}T00:00:00Z`);
  const spanDays = Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000);
  if (dailyByIso.size > 0 && spanDays >= 0 && spanDays <= 95) {
    for (let offset = 0; offset <= spanDays; offset++) {
      const d = addDaysUtc(startDt, offset);
      const iso = toIsoDateUtc(d);
      const existing = dailyByIso.get(iso);
      if (existing) {
        dailyTrend.push(existing);
      } else {
        const yyyymmdd = iso.replace(/-/g, "");
        dailyTrend.push({
          rawDate: yyyymmdd,
          isoDate: iso,
          label: formatGa4DateLabel(yyyymmdd),
          activeUsers: 0,
          newUsers: 0,
          sessions: 0,
          screenPageViews: 0,
          engagedSessions: 0,
          eventCount: 0,
          keyEvents: 0,
        });
      }
    }
  } else {
    dailyTrend.push(...Array.from(dailyByIso.values()));
  }

  // 2. Realtime Snapshot
  const rtRow = reportMap.rtTotals.rows?.[0] || {};
  const rtActiveUsers = metNum(rtRow, 0);
  const rtDevRows = reportMap.rtDevice.rows || [];
  const rtDevTotal = rtDevRows.reduce((acc, r) => acc + metNum(r, 0), 0);

  const realtime: Ga4RealtimeSnapshot = {
    activeUsers: rtActiveUsers,
    screenPageViews: metNum(rtRow, 1),
    eventCount: metNum(rtRow, 2),
    byCountry: (reportMap.rtCountry.rows || []).map((r) => ({
      country: dimVal(r, 0),
      activeUsers: metNum(r, 0),
    })),
    byDevice: rtDevRows.map((r) => {
      const u = metNum(r, 0);
      return {
        device: dimVal(r, 0),
        activeUsers: u,
        sharePct: toPct(u, rtDevTotal),
      };
    }),
    byPage: (reportMap.rtPage.rows || []).map((r) => ({
      page: dimVal(r, 0, "/"),
      activeUsers: metNum(r, 0),
      views: metNum(r, 1),
    })),
    byEvent: (reportMap.rtEvent.rows || []).map((r) => ({
      eventName: dimVal(r, 0),
      eventCount: metNum(r, 0),
    })),
  };

  // 3. Demographics & Interests
  const countryRows = reportMap.countries.rows || [];
  const totalCountryUsers = countryRows.reduce((s, r) => s + metNum(r, 0), 0);
  const countries: Ga4CountryRow[] = countryRows.map((r) => {
    const u = metNum(r, 0);
    return {
      country: dimVal(r, 0),
      activeUsers: u,
      sessions: metNum(r, 1),
      engagedSessions: metNum(r, 2),
      screenPageViews: metNum(r, 3),
      sharePct: toPct(u, totalCountryUsers),
    };
  });

  const cityRows = reportMap.cities.rows || [];
  const totalCityUsers = cityRows.reduce((s, r) => s + metNum(r, 0), 0);
  const cities: Ga4CityRow[] = cityRows.map((r) => {
    const u = metNum(r, 0);
    return {
      city: dimVal(r, 0),
      country: dimVal(r, 1),
      activeUsers: u,
      sessions: metNum(r, 1),
      screenPageViews: metNum(r, 2),
      sharePct: toPct(u, totalCityUsers),
    };
  });

  const mapDemoSlices = (rows: Ga4ApiRow[] | undefined): Ga4DemographicSlice[] => {
    const list = rows || [];
    const total = list.reduce((s, r) => s + metNum(r, 0), 0);
    return list.map((r) => {
      const u = metNum(r, 0);
      return {
        label: dimVal(r, 0),
        activeUsers: u,
        sessions: metNum(r, 1),
        sharePct: toPct(u, total),
      };
    });
  };

  const genders = mapDemoSlices(reportMap.genders.rows);
  const ageBrackets = mapDemoSlices(reportMap.ages.rows);
  const interests = mapDemoSlices(reportMap.interests.rows);

  const signalsThresholdNotice =
    genders.length === 0 && ageBrackets.length === 0 && interests.length === 0
      ? "Google Analytics 4 returned 0 rows for Gender, Age, and Interests in this range. Enable Google Signals in GA4 Admin → Data Collection and ensure sufficient visitor volume to pass Google's privacy thresholds."
      : null;

  const demographics: Ga4DemographicsReport = {
    countries,
    cities,
    genders,
    ageBrackets,
    interests,
    signalsThresholdNotice,
  };

  // 4. Acquisition
  const firstUserChannelRows = reportMap.firstUserChannels.rows || [];
  const totalFirstUserNew = firstUserChannelRows.reduce((s, r) => s + metNum(r, 0), 0);
  const firstUserChannels: Ga4FirstUserChannelRow[] = firstUserChannelRows.map((r) => {
    const nu = metNum(r, 0);
    return {
      channel: dimVal(r, 0, "Unassigned"),
      newUsers: nu,
      activeUsers: metNum(r, 1),
      sessions: metNum(r, 2),
      sharePct: toPct(nu, totalFirstUserNew),
    };
  });

  const channelRows = reportMap.channels.rows || [];
  const totalChannelSessions = channelRows.reduce((s, r) => s + metNum(r, 0), 0);
  const channels: Ga4ChannelRow[] = channelRows.map((r) => {
    const sess = metNum(r, 0);
    return {
      channel: dimVal(r, 0, "Unassigned"),
      sessions: sess,
      activeUsers: metNum(r, 1),
      engagementRatePct: round1(metNum(r, 2) * 100),
      keyEvents: metNum(r, 3),
      newUsers: metNum(r, 4),
      sharePct: toPct(sess, totalChannelSessions),
    };
  });

  const sourceMediums: Ga4SourceMediumRow[] = (reportMap.sourceMediums.rows || []).map((r) => ({
    sourceMedium: dimVal(r, 0, "(direct) / (none)"),
    sessions: metNum(r, 0),
    activeUsers: metNum(r, 1),
    engagementRatePct: round1(metNum(r, 2) * 100),
    keyEvents: metNum(r, 3),
  }));

  const referrers: Ga4ReferrerRow[] = (reportMap.referrers.rows || []).map((r) => {
    const rawRef = r.dimensionValues?.[0]?.value?.trim() || "";
    const normalized =
      !rawRef || rawRef === "(not set)" || rawRef === "(direct)" ? "direct" : rawRef;
    return {
      referrer: normalized,
      sessions: metNum(r, 0),
      activeUsers: metNum(r, 1),
      screenPageViews: metNum(r, 2),
      isAiSearch: normalized !== "direct" && isAiSearchReferrer(normalized),
    };
  });

  const campaigns: Ga4CampaignRow[] = (reportMap.campaigns.rows || []).map((r) => ({
    campaign: dimVal(r, 0, "(organic / direct)"),
    sourceMedium: dimVal(r, 1, "(direct) / (none)"),
    sessions: metNum(r, 0),
    activeUsers: metNum(r, 1),
    keyEvents: metNum(r, 2),
  }));

  const acquisition: Ga4AcquisitionReport = {
    firstUserChannels,
    channels,
    sourceMediums,
    referrers,
    campaigns,
  };

  // 5. Technology & Platform
  const mapTechSlices = (rows: Ga4ApiRow[] | undefined): Ga4TechSlice[] => {
    const list = rows || [];
    const total = list.reduce((s, r) => s + metNum(r, 0), 0);
    return list.map((r) => {
      const u = metNum(r, 0);
      return {
        label: dimVal(r, 0),
        activeUsers: u,
        sessions: metNum(r, 1),
        engagementRatePct: round1(metNum(r, 2) * 100),
        sharePct: toPct(u, total),
      };
    });
  };

  const platDevRows = reportMap.platformDevices.rows || [];
  const totalPlatDevUsers = platDevRows.reduce((s, r) => s + metNum(r, 0), 0);
  const platformDevices: Ga4PlatformDeviceRow[] = platDevRows.map((r) => {
    const platform = capitalizeWord(dimVal(r, 0, "Web"));
    const deviceCategory = capitalizeWord(dimVal(r, 1, "Desktop"));
    const u = metNum(r, 0);
    return {
      platform,
      deviceCategory,
      label: `${platform} · ${deviceCategory}`,
      activeUsers: u,
      sessions: metNum(r, 1),
      sharePct: toPct(u, totalPlatDevUsers),
    };
  });

  const technology: Ga4TechnologyReport = {
    platformDevices,
    devices: mapTechSlices(reportMap.devices.rows),
    platforms: mapTechSlices(reportMap.platforms.rows),
    operatingSystems: mapTechSlices(reportMap.os.rows),
    browsers: mapTechSlices(reportMap.browsers.rows),
    screenResolutions: mapTechSlices(reportMap.screens.rows),
  };

  // 6. Pages, Landing Pages, Engagement Time, Clicks & Key Events
  const pageRows = reportMap.pages.rows || [];
  const totalPageViewsSum = pageRows.reduce((s, r) => s + metNum(r, 0), 0);
  const pages: Ga4PageRow[] = pageRows.map((r) => {
    const views = metNum(r, 0);
    const users = metNum(r, 1);
    const engagementSec = metNum(r, 2);
    return {
      pagePath: dimVal(r, 0, "/"),
      pageTitle: dimVal(r, 1, "Untitled Page"),
      screenPageViews: views,
      activeUsers: users,
      avgEngagementTimeSec: users > 0 ? Math.round(engagementSec / users) : 0,
      bounceRatePct: round1(metNum(r, 3) * 100),
      eventCount: metNum(r, 4),
      sharePct: toPct(views, totalPageViewsSum),
    };
  });

  const landingPages: Ga4LandingPageRow[] = (reportMap.landingPages.rows || []).map((r) => ({
    landingPage: dimVal(r, 0, "/"),
    sessions: metNum(r, 0),
    activeUsers: metNum(r, 1),
    newUsers: metNum(r, 2),
    engagementRatePct: round1(metNum(r, 3) * 100),
    avgSessionDurationSec: Math.round(metNum(r, 4)),
    keyEvents: metNum(r, 5),
  }));

  const events: Ga4EventRow[] = (reportMap.events.rows || []).map((r) => {
    const eventName = dimVal(r, 0);
    const count = metNum(r, 0);
    const users = metNum(r, 1);
    const keyEv = metNum(r, 2);
    const isClickOrInteraction = /click|scroll|cta|submit|search|chat|booking|file_download|form|engagement/i.test(
      eventName
    );
    return {
      eventName,
      eventCount: count,
      totalUsers: users,
      keyEvents: keyEv,
      eventsPerUser: users > 0 ? round1(count / users) : 0,
      isClickOrInteraction,
    };
  });

  const totalClicksAndInteractions = events
    .filter((e) => e.isClickOrInteraction)
    .reduce((acc, e) => acc + e.eventCount, 0);
  const totalKeyEvents = events.reduce((acc, e) => acc + e.keyEvents, 0);

  const contentAndEvents: Ga4ContentAndEventsReport = {
    pages,
    landingPages,
    events,
    totalClicksAndInteractions,
    totalKeyEvents,
  };

  // 7. 6-Week Retention Cohorts & Weekly New vs Returning Loyalty
  const cohortCellsByName = new Map<
    string,
    { totalUsers: number; byOffset: Map<number, number> }
  >();
  for (const row of reportMap.retentionCohorts.rows || []) {
    const cName = dimVal(row, 0, "");
    const nthRaw = dimVal(row, 1, "0");
    const offset = Number.parseInt(nthRaw.replace(/[^\d]/g, ""), 10);
    if (!cName || !Number.isFinite(offset) || offset < 0 || offset > 5) continue;
    const active = metNum(row, 0);
    const total = metNum(row, 1);
    const entry = cohortCellsByName.get(cName) || { totalUsers: 0, byOffset: new Map<number, number>() };
    if (total > entry.totalUsers) entry.totalUsers = total;
    if (offset === 0 && active > entry.totalUsers) entry.totalUsers = active;
    entry.byOffset.set(offset, active);
    cohortCellsByName.set(cName, entry);
  }

  const cohorts: Ga4RetentionCohortRow[] = weeklyCohortsMeta.map((meta, idx) => {
    const bucket = cohortCellsByName.get(meta.name);
    const initialUsers = bucket?.totalUsers || bucket?.byOffset.get(0) || 0;
    const maxWeeksAvailable = Math.min(5, 5 - idx);
    const weeks = [];
    for (let w = 0; w <= maxWeeksAvailable; w++) {
      const active = bucket?.byOffset.get(w) ?? 0;
      weeks.push({
        weekOffset: w,
        activeUsers: active,
        retentionPct: initialUsers > 0 ? toPct(active, initialUsers) : 0,
      });
    }
    return {
      cohortName: meta.name,
      label: meta.label,
      startDate: meta.startDate,
      endDate: meta.endDate,
      initialUsers,
      weeks,
    };
  });

  const loyaltyByWeek = new Map<string, { newUsers: number; returningUsers: number }>();
  for (const row of reportMap.weeklyLoyalty.rows || []) {
    const yw = dimVal(row, 0, "");
    const seg = dimVal(row, 1, "").toLowerCase();
    const u = metNum(row, 0);
    if (!yw) continue;
    const entry = loyaltyByWeek.get(yw) || { newUsers: 0, returningUsers: 0 };
    if (seg === "new") entry.newUsers += u;
    else if (seg === "returning") entry.returningUsers += u;
    loyaltyByWeek.set(yw, entry);
  }

  const weeklyLoyalty: Ga4WeeklyLoyaltyPoint[] = Array.from(loyaltyByWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([yearWeek, counts]) => {
      const total = counts.newUsers + counts.returningUsers;
      const weekNum = yearWeek.length >= 6 ? `W${yearWeek.slice(4)}` : yearWeek;
      return {
        yearWeek,
        label: weekNum,
        newUsers: counts.newUsers,
        returningUsers: counts.returningUsers,
        totalUsers: total,
        returningSharePct: toPct(counts.returningUsers, total),
      };
    });

  const hasAnyCohortActivity = cohorts.some((c) => c.initialUsers > 0);
  const retention: Ga4RetentionReport = {
    cohorts,
    weeklyLoyalty,
    retentionNotice: hasAnyCohortActivity
      ? null
      : "GA4 returned 0 weekly cohort users for the last 6 weeks. Cohorts populate automatically once visitors record first-session activity over multiple weeks.",
  };

  return {
    pureGa4: true,
    connection: {
      ...baseConnection,
      connected: true,
      configured: true,
      fetchedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      errorCode: null,
      errorMessage: null,
    },
    tagConfig: runtime.tagConfig,
    tagDiagnostics,
    realtime,
    overview: {
      metrics: overviewMetrics,
      dailyTrend,
    },
    demographics,
    acquisition,
    technology,
    contentAndEvents,
    retention,
    reportWarnings,
  };
}

/**
 * Compact pure GA4 summary for the synced Analytics tab in AdminGoogleHubPage.
 */
export async function fetchPureGa4HubSummary(
  daysInput = 30,
  oauthAccessToken?: string,
  googleAccountEmail?: string | null
): Promise<PureGa4HubSummary> {
  const rangeKey: Ga4DateRangeKey =
    daysInput <= 7 ? "7d" : daysInput <= 14 ? "14d" : daysInput <= 30 ? "30d" : "90d";
  const full = await fetchPureGa4Dashboard(rangeKey, oauthAccessToken, googleAccountEmail);

  if (!full.connection.connected || !full.overview || !full.realtime) {
    return {
      connected: false,
      configured: full.connection.configured,
      credentialSource: full.connection.credentialSource,
      propertyId: full.connection.propertyId,
      measurementId: full.tagConfig.measurementId,
      gtmContainerId: full.tagConfig.gtmContainerId,
      googleAccountEmail: full.connection.googleAccountEmail || null,
      tokenExpired: Boolean(full.connection.tokenExpired),
      serviceAccountEmail: full.connection.serviceAccountEmail,
      fetchedAt: full.connection.fetchedAt,
      errorMessage: full.connection.errorMessage || null,
      realtimeActiveUsers: 0,
      activeUsers: 0,
      newUsers: 0,
      sessions: 0,
      screenPageViews: 0,
      engagementRatePct: 0,
      avgEngagementTimeSec: 0,
      keyEvents: 0,
      mobileSharePct: 0,
      topCountry: null,
      dailyTraffic: [],
      topPages: [],
      channelBreakdown: [],
      deviceBreakdown: [],
    };
  }

  const mobileDevice = (full.technology?.devices || []).find(
    (d) => d.label.toLowerCase() === "mobile"
  );

  return {
    connected: true,
    configured: true,
    credentialSource: full.connection.credentialSource,
    propertyId: full.connection.propertyId,
    measurementId: full.tagConfig.measurementId,
    gtmContainerId: full.tagConfig.gtmContainerId,
    googleAccountEmail: full.connection.googleAccountEmail || null,
    tokenExpired: false,
    serviceAccountEmail: full.connection.serviceAccountEmail,
    fetchedAt: full.connection.fetchedAt,
    errorMessage: null,
    realtimeActiveUsers: full.realtime.activeUsers,
    activeUsers: full.overview.metrics.activeUsers,
    newUsers: full.overview.metrics.newUsers,
    sessions: full.overview.metrics.sessions,
    screenPageViews: full.overview.metrics.screenPageViews,
    engagementRatePct: full.overview.metrics.engagementRatePct,
    avgEngagementTimeSec: full.overview.metrics.avgEngagementTimePerUserSec,
    keyEvents: full.overview.metrics.keyEvents,
    mobileSharePct: mobileDevice ? mobileDevice.sharePct : 0,
    topCountry: full.demographics?.countries[0]?.country || null,
    dailyTraffic: full.overview.dailyTrend.map((pt) => ({
      date: pt.label,
      pageViews: pt.screenPageViews,
      sessions: pt.sessions,
      activeUsers: pt.activeUsers,
    })),
    topPages: (full.contentAndEvents?.pages || []).slice(0, 10).map((p) => ({
      path: p.pagePath,
      title: p.pageTitle,
      views: p.screenPageViews,
      avgTimeSec: p.avgEngagementTimeSec,
    })),
    channelBreakdown: (full.acquisition?.channels || []).slice(0, 8).map((c) => ({
      channel: c.channel,
      sessions: c.sessions,
      activeUsers: c.activeUsers,
    })),
    deviceBreakdown: (full.technology?.devices || []).map((d) => ({
      device: d.label,
      activeUsers: d.activeUsers,
      sharePct: d.sharePct,
    })),
  };
}
