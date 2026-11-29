import type { Request } from "express";
import { loadIntegrationSettings } from "./CentralizedIntegrationsService.ts";
import { resolveVaultSecret } from "./EncryptedVaultService.ts";
import {
  getGoogleServiceAccountAccessToken,
  parseAndValidateGa4ServiceAccount,
  type ParsedGa4ServiceAccount,
} from "./GoogleAnalyticsDataService.ts";
import type {
  DiscoveredGa4Property,
  DiscoveredGa4Stream,
  DiscoveredGtmContainer,
  DiscoveredSearchConsoleSite,
  GoogleDiscoveryResponse,
  PureSearchConsoleCountryRow,
  PureSearchConsoleDeviceRow,
  PureSearchConsolePageRow,
  PureSearchConsoleQueryRow,
  PureSearchConsoleResponse,
  PureSearchConsoleSitemapRow,
  PureSearchConsoleTimeSeriesPoint,
} from "../lib/googleConnectTypes.ts";

export const GOOGLE_CONNECT_SCOPES = [
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/tagmanager.readonly",
] as const;

const GA4_ADMIN_API_BASE = "https://analyticsadmin.googleapis.com/v1beta";
const SEARCH_CONSOLE_API_BASE = "https://www.googleapis.com/webmasters/v3";
const GTM_API_BASE = "https://www.googleapis.com/tagmanager/v2";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

const ISO3_TO_COUNTRY: Record<string, { name: string; iso2: string }> = {
  phl: { name: "Philippines", iso2: "PH" },
  usa: { name: "United States", iso2: "US" },
  sgp: { name: "Singapore", iso2: "SG" },
  can: { name: "Canada", iso2: "CA" },
  gbr: { name: "United Kingdom", iso2: "GB" },
  aus: { name: "Australia", iso2: "AU" },
  are: { name: "United Arab Emirates", iso2: "AE" },
  jpn: { name: "Japan", iso2: "JP" },
  kor: { name: "South Korea", iso2: "KR" },
  mys: { name: "Malaysia", iso2: "MY" },
  idn: { name: "Indonesia", iso2: "ID" },
  ind: { name: "India", iso2: "IN" },
  deu: { name: "Germany", iso2: "DE" },
  fra: { name: "France", iso2: "FR" },
  nzl: { name: "New Zealand", iso2: "NZ" },
  hkg: { name: "Hong Kong", iso2: "HK" },
  twn: { name: "Taiwan", iso2: "TW" },
  tha: { name: "Thailand", iso2: "TH" },
  vnm: { name: "Vietnam", iso2: "VN" },
  sau: { name: "Saudi Arabia", iso2: "SA" },
};

/**
 * Safely extracts the short-lived Google OAuth access token from the request header.
 * Never persisted on the server or logged.
 */
export function extractGoogleOAuthContext(req: Request): {
  oauthAccessToken: string | undefined;
  googleAccountEmail: string | null;
} {
  const rawToken = req.headers["x-google-access-token"];
  const tokenStr = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const trimmedToken = typeof tokenStr === "string" ? tokenStr.trim() : "";

  // Google OAuth2 access tokens are printable ASCII strings without whitespace
  const validToken =
    trimmedToken.length >= 20 && trimmedToken.length <= 4096 && !/\s/.test(trimmedToken)
      ? trimmedToken
      : undefined;

  const rawEmail = req.headers["x-google-account-email"];
  const emailStr = Array.isArray(rawEmail) ? rawEmail[0] : rawEmail;
  const trimmedEmail = typeof emailStr === "string" ? emailStr.trim().slice(0, 180) : "";
  const googleAccountEmail =
    trimmedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) ? trimmedEmail : null;

  return { oauthAccessToken: validToken, googleAccountEmail };
}

interface GoogleFetchResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
  tokenExpired: boolean;
}

async function googleApiFetch<T = any>(
  url: string,
  accessToken: string,
  options?: { method?: "GET" | "POST"; body?: Record<string, unknown>; timeoutMs?: number }
): Promise<GoogleFetchResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 12_000);
  try {
    const resp = await fetch(url, {
      method: options?.method || "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(options?.body ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => null)) as any;
    if (!resp.ok) {
      const apiMsg =
        json?.error?.message ||
        json?.error_description ||
        (typeof json?.error === "string" ? json.error : null) ||
        `Google API returned HTTP ${resp.status}`;
      return {
        ok: false,
        status: resp.status,
        data: json,
        errorMessage: apiMsg,
        tokenExpired: resp.status === 401,
      };
    }
    return {
      ok: true,
      status: resp.status,
      data: json as T,
      errorMessage: null,
      tokenExpired: false,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorMessage:
        err?.name === "AbortError"
          ? "Timed out contacting Google API."
          : err?.message || "Network error contacting Google API.",
      tokenExpired: false,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizePropertyNumericId(resourceName: string): string {
  return String(resourceName || "")
    .replace(/^properties\//i, "")
    .replace(/[^\d]/g, "");
}

function extractUrlPath(fullUrl: string): string {
  try {
    const u = new URL(fullUrl);
    return `${u.pathname || "/"}${u.search || ""}`;
  } catch {
    return fullUrl || "/";
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Discovers all GA4 Properties (with Web Stream G- Measurement IDs),
 * verified Search Console sites, and Google Tag Manager containers
 * belonging to the signed-in Google account.
 */
export async function discoverGoogleResources(
  oauthAccessToken: string,
  fallbackEmail?: string | null
): Promise<GoogleDiscoveryResponse> {
  const startedAt = Date.now();
  const warnings: string[] = [];

  const [userInfoRes, ga4AccountsRes, gscSitesRes, gtmAccountsRes] = await Promise.all([
    googleApiFetch<{ email?: string; name?: string }>(GOOGLE_USERINFO_URL, oauthAccessToken, {
      timeoutMs: 8_000,
    }),
    googleApiFetch<{ accountSummaries?: any[] }>(
      `${GA4_ADMIN_API_BASE}/accountSummaries?pageSize=200`,
      oauthAccessToken
    ),
    googleApiFetch<{ siteEntry?: any[] }>(`${SEARCH_CONSOLE_API_BASE}/sites`, oauthAccessToken),
    googleApiFetch<{ account?: any[] }>(`${GTM_API_BASE}/accounts`, oauthAccessToken),
  ]);

  const anyTokenExpired =
    ga4AccountsRes.tokenExpired || gscSitesRes.tokenExpired || gtmAccountsRes.tokenExpired;

  if (anyTokenExpired) {
    return {
      connected: false,
      tokenExpired: true,
      googleAccountEmail: userInfoRes.data?.email || fallbackEmail || null,
      googleAccountName: userInfoRes.data?.name || null,
      ga4Properties: [],
      searchConsoleSites: [],
      gtmContainers: [],
      warnings: [
        "Your Google session token expired or was revoked. Click Sign in with Google again to refresh access.",
      ],
      discoveredAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
    };
  }

  const googleAccountEmail = userInfoRes.data?.email || fallbackEmail || null;
  const googleAccountName = userInfoRes.data?.name || null;

  // 1. Parse GA4 Properties + fetch Web Data Streams for Measurement IDs (up to 15 properties)
  const ga4Properties: DiscoveredGa4Property[] = [];
  if (ga4AccountsRes.ok) {
    const rawProps: Array<{
      propertyId: string;
      resourceName: string;
      displayName: string;
      accountName: string;
      accountId: string;
    }> = [];

    for (const acc of ga4AccountsRes.data?.accountSummaries || []) {
      const accountName = String(acc.displayName || acc.account || "GA4 Account");
      const accountId = String(acc.account || "").replace(/^accounts\//i, "");
      for (const prop of acc.propertySummaries || []) {
        const resourceName = String(prop.property || "");
        const propertyId = normalizePropertyNumericId(resourceName);
        if (!propertyId) continue;
        rawProps.push({
          propertyId,
          resourceName,
          displayName: String(prop.displayName || `Property ${propertyId}`),
          accountName,
          accountId,
        });
      }
    }

    const streamsToFetch = rawProps.slice(0, 15);
    const streamResults = await Promise.all(
      streamsToFetch.map((p) =>
        googleApiFetch<{ dataStreams?: any[] }>(
          `${GA4_ADMIN_API_BASE}/properties/${p.propertyId}/dataStreams`,
          oauthAccessToken,
          { timeoutMs: 8_000 }
        )
      )
    );

    rawProps.forEach((prop, idx) => {
      const streamRes = idx < streamResults.length ? streamResults[idx] : null;
      const webStreams: DiscoveredGa4Stream[] = [];
      if (streamRes?.ok && Array.isArray(streamRes.data?.dataStreams)) {
        for (const ds of streamRes.data.dataStreams) {
          if (ds.type === "WEB_DATA_STREAM" && ds.webStreamData?.measurementId) {
            webStreams.push({
              streamId: String(ds.name || ""),
              displayName: String(ds.displayName || "Web Stream"),
              measurementId: String(ds.webStreamData.measurementId).trim(),
              defaultUri: String(ds.webStreamData.defaultUri || "").trim(),
            });
          }
        }
      }
      ga4Properties.push({
        ...prop,
        measurementId: webStreams[0]?.measurementId || null,
        defaultUri: webStreams[0]?.defaultUri || null,
        webStreams,
      });
    });
  } else if (ga4AccountsRes.errorMessage) {
    warnings.push(`Google Analytics Admin API: ${ga4AccountsRes.errorMessage}`);
  }

  // 2. Parse Search Console verified sites
  const searchConsoleSites: DiscoveredSearchConsoleSite[] = [];
  if (gscSitesRes.ok) {
    for (const entry of gscSitesRes.data?.siteEntry || []) {
      const siteUrl = String(entry.siteUrl || "").trim();
      const permissionLevel = String(entry.permissionLevel || "siteUnverifiedUser");
      if (!siteUrl || permissionLevel === "siteUnverifiedUser") continue;
      searchConsoleSites.push({ siteUrl, permissionLevel });
    }
    searchConsoleSites.sort((a, b) => a.siteUrl.localeCompare(b.siteUrl));
  } else if (gscSitesRes.errorMessage) {
    warnings.push(`Google Search Console API: ${gscSitesRes.errorMessage}`);
  }

  // 3. Parse Google Tag Manager accounts & containers (up to 10 accounts)
  const gtmContainers: DiscoveredGtmContainer[] = [];
  if (gtmAccountsRes.ok) {
    const accounts = (gtmAccountsRes.data?.account || []).slice(0, 10);
    const containerResponses = await Promise.all(
      accounts.map((acc: any) =>
        googleApiFetch<{ container?: any[] }>(
          `${GTM_API_BASE}/accounts/${encodeURIComponent(String(acc.accountId || ""))}/containers`,
          oauthAccessToken,
          { timeoutMs: 8_000 }
        )
      )
    );

    accounts.forEach((acc: any, idx: number) => {
      const cRes = containerResponses[idx];
      if (!cRes?.ok || !Array.isArray(cRes.data?.container)) return;
      for (const c of cRes.data.container) {
        const publicId = String(c.publicId || "").trim();
        if (!publicId) continue;
        gtmContainers.push({
          accountId: String(acc.accountId || ""),
          accountName: String(acc.name || "Tag Manager Account"),
          containerId: String(c.containerId || ""),
          publicId,
          name: String(c.name || publicId),
          domainName: Array.isArray(c.domainName) ? c.domainName.map(String) : [],
        });
      }
    });
  } else if (gtmAccountsRes.errorMessage) {
    warnings.push(`Google Tag Manager API: ${gtmAccountsRes.errorMessage}`);
  }

  const connected = ga4AccountsRes.ok || gscSitesRes.ok || gtmAccountsRes.ok || userInfoRes.ok;

  return {
    connected,
    tokenExpired: false,
    googleAccountEmail,
    googleAccountName,
    ga4Properties,
    searchConsoleSites,
    gtmContainers,
    warnings,
    discoveredAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
  };
}

function getSearchConsoleDateRanges(rangeInput?: string): {
  key: string;
  label: string;
  days: number;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
} {
  const normalized = (rangeInput || "28d").toLowerCase();
  const days =
    normalized === "7d" ? 7 : normalized === "3m" || normalized === "90d" ? 90 : normalized === "12m" ? 365 : 28;
  const key = days === 7 ? "7d" : days === 90 ? "3m" : days === 365 ? "12m" : "28d";
  const label =
    key === "7d"
      ? "Last 7 Days"
      : key === "3m"
      ? "Last 3 Months"
      : key === "12m"
      ? "Last 12 Months"
      : "Last 28 Days";

  // Search Console data typically trails by 2 days
  const end = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const prevEnd = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const prevStart = new Date(prevEnd.getTime() - (days - 1) * 24 * 60 * 60 * 1000);

  const fmt = (d: Date) => d.toISOString().split("T")[0];
  return {
    key,
    label,
    days,
    startDate: fmt(start),
    endDate: fmt(end),
    prevStartDate: fmt(prevStart),
    prevEndDate: fmt(prevEnd),
  };
}

function normalizeSearchConsoleType(raw?: string): { apiType: string; label: string } {
  const upper = (raw || "WEB").toUpperCase();
  if (upper === "DISCOVER") return { apiType: "discover", label: "DISCOVER" };
  if (upper === "NEWS") return { apiType: "news", label: "NEWS" };
  if (upper === "IMAGE") return { apiType: "image", label: "IMAGE" };
  if (upper === "VIDEO") return { apiType: "video", label: "VIDEO" };
  return { apiType: "web", label: "WEB" };
}

const SEARCH_CONSOLE_READONLY_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

async function resolveSearchConsoleServiceAccount(): Promise<{
  source: "VAULT" | "ENV" | "NONE";
  parsedAccount: ParsedGa4ServiceAccount | null;
  reusedGa4ServiceAccount: boolean;
  parseError: string | null;
}> {
  const [gscSecret, ga4Secret] = await Promise.all([
    resolveVaultSecret("GSC_SERVICE_ACCOUNT_JSON"),
    resolveVaultSecret("GA4_SERVICE_ACCOUNT_JSON"),
  ]);

  const useGsc = Boolean(gscSecret.value && gscSecret.value.trim());
  const chosen = useGsc ? gscSecret : ga4Secret;
  if (!chosen.value || !chosen.value.trim()) {
    return {
      source: "NONE",
      parsedAccount: null,
      reusedGa4ServiceAccount: false,
      parseError: null,
    };
  }

  try {
    const parsedAccount = parseAndValidateGa4ServiceAccount(chosen.value);
    return {
      source: chosen.source === "VAULT" ? "VAULT" : "ENV",
      parsedAccount,
      reusedGa4ServiceAccount: !useGsc,
      parseError: null,
    };
  } catch (err: any) {
    return {
      source: chosen.source === "VAULT" ? "VAULT" : "ENV",
      parsedAccount: null,
      reusedGa4ServiceAccount: !useGsc,
      parseError: err?.message || "Invalid Google Service Account JSON.",
    };
  }
}

/**
 * Fetches 100% pure live Google Search Console performance telemetry & sitemaps
 * using either the signed-in Google OAuth token OR a manual Service Account JSON in Encrypted Vault.
 * Never fabricates mock metrics.
 */
export async function fetchLiveSearchConsoleData(params: {
  oauthAccessToken?: string;
  googleAccountEmail?: string | null;
  siteUrlOverride?: string;
  range?: string;
  searchType?: string;
}): Promise<PureSearchConsoleResponse> {
  const startedAt = Date.now();
  const [settings, saRuntime] = await Promise.all([
    loadIntegrationSettings(),
    params.oauthAccessToken
      ? Promise.resolve({
          source: "NONE" as const,
          parsedAccount: null,
          reusedGa4ServiceAccount: false,
          parseError: null,
        })
      : resolveSearchConsoleServiceAccount(),
  ]);

  const rangeSpec = getSearchConsoleDateRanges(params.range);
  const typeSpec = normalizeSearchConsoleType(params.searchType);
  const siteUrl = (params.siteUrlOverride || settings.googleSearchConsole.propertyUrl || "").trim();

  const useOAuth = Boolean(params.oauthAccessToken);
  const credentialSource: "GOOGLE_OAUTH" | "VAULT" | "ENV" | "NONE" = useOAuth
    ? "GOOGLE_OAUTH"
    : saRuntime.source;
  const serviceAccountEmail = saRuntime.parsedAccount?.clientEmail || null;

  const config = {
    site_url: siteUrl,
    verification_tag: settings.googleSearchConsole.verificationToken || "",
    is_verified: Boolean(siteUrl && (useOAuth || saRuntime.parsedAccount)),
    sitemap_url: settings.googleSearchConsole.sitemapUrl || "/sitemap.xml",
    target_country: settings.googleSearchConsole.targetCountry || "PH",
    last_synced_at: new Date().toISOString(),
  };

  const buildDisconnected = (
    errorCode: string,
    errorMessage: string | null,
    tokenExpired = false
  ): PureSearchConsoleResponse => ({
    pureGoogle: true,
    connected: false,
    configured: Boolean(siteUrl && (useOAuth || saRuntime.parsedAccount)),
    tokenExpired,
    credentialSource,
    googleAccountEmail: useOAuth ? params.googleAccountEmail || null : null,
    serviceAccountEmail,
    reusedGa4ServiceAccount: saRuntime.reusedGa4ServiceAccount,
    siteUrl,
    range: rangeSpec.key,
    rangeLabel: rangeSpec.label,
    startDate: rangeSpec.startDate,
    endDate: rangeSpec.endDate,
    searchType: typeSpec.label,
    fetchedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
    errorCode,
    errorMessage,
    config,
    summary: null,
    timeSeries: [],
    topQueries: [],
    topPages: [],
    deviceBreakdown: [],
    countryBreakdown: [],
    sitemaps: [],
    warnings: [],
  });

  if (!useOAuth && saRuntime.parseError) {
    return buildDisconnected("INVALID_SERVICE_ACCOUNT", saRuntime.parseError, false);
  }

  if (!useOAuth && !saRuntime.parsedAccount) {
    return buildDisconnected("NOT_CONFIGURED", null, false);
  }

  if (!siteUrl) {
    return buildDisconnected(
      "NO_SITE_SELECTED",
      useOAuth
        ? "Signed in with Google, but no Search Console property is selected yet. Pick one of your verified sites from the dropdown or enter it manually."
        : "Service Account JSON is saved, but no Search Console Property URL is set yet (e.g. sc-domain:thepetssitters.com or https://www.thepetssitters.com/).",
      false
    );
  }

  let activeAccessToken: string;
  try {
    activeAccessToken = useOAuth
      ? params.oauthAccessToken!
      : await getGoogleServiceAccountAccessToken(
          saRuntime.parsedAccount!,
          SEARCH_CONSOLE_READONLY_SCOPE
        );
  } catch (err: any) {
    return buildDisconnected(
      "OAUTH_ERROR",
      err?.message || "Failed to authenticate Service Account with Google Search Console.",
      false
    );
  }

  const encodedSite = encodeURIComponent(siteUrl);
  const queryUrl = `${SEARCH_CONSOLE_API_BASE}/sites/${encodedSite}/searchAnalytics/query`;
  const sitemapsUrl = `${SEARCH_CONSOLE_API_BASE}/sites/${encodedSite}/sitemaps`;

  const runQuery = (body: Record<string, unknown>) =>
    googleApiFetch<{ rows?: any[] }>(queryUrl, activeAccessToken, {
      method: "POST",
      body: {
        startDate: rangeSpec.startDate,
        endDate: rangeSpec.endDate,
        type: typeSpec.apiType,
        ...body,
      },
    });

  // First validate access via date-dimension series
  const dailyRes = await runQuery({ dimensions: ["date"], rowLimit: 500 });
  if (!dailyRes.ok) {
    if (dailyRes.tokenExpired && useOAuth) {
      return buildDisconnected(
        "TOKEN_EXPIRED",
        "Your Google Sign-In session expired. Click Sign in with Google to reconnect.",
        true
      );
    }
    const actorEmail = useOAuth
      ? params.googleAccountEmail || "your signed-in Google account"
      : serviceAccountEmail || "your Service Account";
    const errMsg =
      dailyRes.status === 403
        ? `Permission denied for Search Console property "${siteUrl}". Add "${actorEmail}" as a user in Google Search Console → Settings → Users and permissions.`
        : dailyRes.errorMessage || "Failed to query Google Search Console API.";
    return buildDisconnected("GSC_API_ERROR", errMsg, false);
  }

  // Run remaining live Search Console queries in parallel
  const [prevRes, queriesRes, pagesRes, devicesRes, countriesRes, sitemapsRes] = await Promise.all([
    googleApiFetch<{ rows?: any[] }>(queryUrl, activeAccessToken, {
      method: "POST",
      body: {
        startDate: rangeSpec.prevStartDate,
        endDate: rangeSpec.prevEndDate,
        type: typeSpec.apiType,
        rowLimit: 1,
      },
    }),
    typeSpec.apiType === "discover"
      ? Promise.resolve({ ok: true, status: 200, data: { rows: [] }, errorMessage: null, tokenExpired: false })
      : runQuery({ dimensions: ["query"], rowLimit: 25 }),
    runQuery({ dimensions: ["page"], rowLimit: 25 }),
    runQuery({ dimensions: ["device"], rowLimit: 10 }),
    runQuery({ dimensions: ["country"], rowLimit: 15 }),
    googleApiFetch<{ sitemap?: any[] }>(sitemapsUrl, activeAccessToken),
  ]);

  const warnings: string[] = [];
  if (!queriesRes.ok && queriesRes.errorMessage) warnings.push(`Queries: ${queriesRes.errorMessage}`);
  if (!pagesRes.ok && pagesRes.errorMessage) warnings.push(`Pages: ${pagesRes.errorMessage}`);
  if (!sitemapsRes.ok && sitemapsRes.errorMessage) warnings.push(`Sitemaps: ${sitemapsRes.errorMessage}`);

  // 1. Daily time series + aggregate totals
  const timeSeries: PureSearchConsoleTimeSeriesPoint[] = (dailyRes.data?.rows || [])
    .map((r: any) => ({
      date: String(r.keys?.[0] || ""),
      clicks: Math.round(Number(r.clicks || 0)),
      impressions: Math.round(Number(r.impressions || 0)),
      ctr: round2(Number(r.ctr || 0) * 100),
      position: round1(Number(r.position || 0)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalClicks = timeSeries.reduce((s, r) => s + r.clicks, 0);
  const totalImpressions = timeSeries.reduce((s, r) => s + r.impressions, 0);
  const averageCtr = totalImpressions > 0 ? round2((totalClicks / totalImpressions) * 100) : 0;
  const weightedPosSum = timeSeries.reduce((s, r) => s + r.position * r.impressions, 0);
  const averagePosition =
    totalImpressions > 0
      ? round1(weightedPosSum / totalImpressions)
      : timeSeries.length > 0
      ? round1(timeSeries.reduce((s, r) => s + r.position, 0) / timeSeries.length)
      : 0;

  // Previous period comparison
  const prevRow = prevRes.ok ? prevRes.data?.rows?.[0] : null;
  const prevClicks = prevRow ? Number(prevRow.clicks || 0) : 0;
  const prevImpressions = prevRow ? Number(prevRow.impressions || 0) : 0;
  const prevCtr = prevRow ? Number(prevRow.ctr || 0) * 100 : 0;
  const prevPos = prevRow ? Number(prevRow.position || 0) : 0;

  const summary = {
    totalClicks,
    totalImpressions,
    averageCtr,
    averagePosition,
    prevComparison: {
      clicksGrowthPct: prevClicks > 0 ? round1(((totalClicks - prevClicks) / prevClicks) * 100) : null,
      impressionsGrowthPct:
        prevImpressions > 0 ? round1(((totalImpressions - prevImpressions) / prevImpressions) * 100) : null,
      ctrDiff: prevRow ? round2(averageCtr - prevCtr) : null,
      positionImprovement: prevRow && averagePosition > 0 ? round1(averagePosition - prevPos) : null,
    },
  };

  // 2. Top Queries
  const topQueries: PureSearchConsoleQueryRow[] = (queriesRes.ok ? queriesRes.data?.rows || [] : []).map(
    (r: any) => ({
      query: String(r.keys?.[0] || ""),
      clicks: Math.round(Number(r.clicks || 0)),
      impressions: Math.round(Number(r.impressions || 0)),
      ctr: round2(Number(r.ctr || 0) * 100),
      position: round1(Number(r.position || 0)),
    })
  );

  // 3. Top Pages
  const topPages: PureSearchConsolePageRow[] = (pagesRes.ok ? pagesRes.data?.rows || [] : []).map(
    (r: any) => {
      const fullUrl = String(r.keys?.[0] || "/");
      return {
        page: fullUrl,
        path: extractUrlPath(fullUrl),
        clicks: Math.round(Number(r.clicks || 0)),
        impressions: Math.round(Number(r.impressions || 0)),
        ctr: round2(Number(r.ctr || 0) * 100),
        position: round1(Number(r.position || 0)),
      };
    }
  );

  // 4. Device Breakdown
  const rawDevices = devicesRes.ok ? devicesRes.data?.rows || [] : [];
  const totalDevClicks = rawDevices.reduce((s: number, r: any) => s + Number(r.clicks || 0), 0);
  const totalDevImpr = rawDevices.reduce((s: number, r: any) => s + Number(r.impressions || 0), 0);
  const deviceBreakdown: PureSearchConsoleDeviceRow[] = rawDevices.map((r: any) => {
    const rawName = String(r.keys?.[0] || "UNKNOWN").toLowerCase();
    const device = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    const clicks = Math.round(Number(r.clicks || 0));
    const impressions = Math.round(Number(r.impressions || 0));
    const share =
      totalDevClicks > 0
        ? round1((clicks / totalDevClicks) * 100)
        : totalDevImpr > 0
        ? round1((impressions / totalDevImpr) * 100)
        : 0;
    return {
      device,
      clicks,
      impressions,
      ctr: round2(Number(r.ctr || 0) * 100),
      position: round1(Number(r.position || 0)),
      share,
    };
  });

  // 5. Country Breakdown
  const rawCountries = countriesRes.ok ? countriesRes.data?.rows || [] : [];
  const totalCountryClicks = rawCountries.reduce((s: number, r: any) => s + Number(r.clicks || 0), 0);
  const totalCountryImpr = rawCountries.reduce((s: number, r: any) => s + Number(r.impressions || 0), 0);
  const countryBreakdown: PureSearchConsoleCountryRow[] = rawCountries.map((r: any) => {
    const code3 = String(r.keys?.[0] || "").toLowerCase();
    const mapped = ISO3_TO_COUNTRY[code3];
    const clicks = Math.round(Number(r.clicks || 0));
    const impressions = Math.round(Number(r.impressions || 0));
    const share =
      totalCountryClicks > 0
        ? round1((clicks / totalCountryClicks) * 100)
        : totalCountryImpr > 0
        ? round1((impressions / totalCountryImpr) * 100)
        : 0;
    return {
      country: mapped?.name || code3.toUpperCase() || "Unknown",
      code: mapped?.iso2 || code3.toUpperCase().slice(0, 3) || "--",
      clicks,
      impressions,
      ctr: round2(Number(r.ctr || 0) * 100),
      position: round1(Number(r.position || 0)),
      share,
    };
  });

  // 6. Submitted Sitemaps
  const sitemaps: PureSearchConsoleSitemapRow[] = (
    sitemapsRes.ok ? sitemapsRes.data?.sitemap || [] : []
  ).map((sm: any) => {
    const contents = Array.isArray(sm.contents) ? sm.contents : [];
    const submittedUrls = contents.reduce((s: number, c: any) => s + Number(c.submitted || 0), 0);
    const indexedUrls = contents.reduce((s: number, c: any) => s + Number(c.indexed || 0), 0);
    return {
      path: String(sm.path || ""),
      type: String(sm.type || (sm.isSitemapsIndex ? "Sitemap Index" : "Sitemap")),
      lastSubmitted: sm.lastSubmitted ? String(sm.lastSubmitted) : null,
      lastDownloaded: sm.lastDownloaded ? String(sm.lastDownloaded) : null,
      isPending: Boolean(sm.isPending),
      warnings: Number(sm.warnings || 0),
      errors: Number(sm.errors || 0),
      submittedUrls,
      indexedUrls,
    };
  });

  return {
    pureGoogle: true,
    connected: true,
    configured: true,
    tokenExpired: false,
    credentialSource,
    googleAccountEmail: useOAuth ? params.googleAccountEmail || null : null,
    serviceAccountEmail,
    reusedGa4ServiceAccount: saRuntime.reusedGa4ServiceAccount,
    siteUrl,
    range: rangeSpec.key,
    rangeLabel: rangeSpec.label,
    startDate: rangeSpec.startDate,
    endDate: rangeSpec.endDate,
    searchType: typeSpec.label,
    fetchedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
    errorCode: null,
    errorMessage: null,
    config: {
      ...config,
      is_verified: true,
    },
    summary,
    timeSeries,
    topQueries,
    topPages,
    deviceBreakdown,
    countryBreakdown,
    sitemaps,
    warnings,
  };
}
