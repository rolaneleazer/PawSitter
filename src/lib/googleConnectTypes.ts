export interface DiscoveredGa4Stream {
  streamId: string;
  displayName: string;
  measurementId: string;
  defaultUri: string;
}

export interface DiscoveredGa4Property {
  propertyId: string;
  resourceName: string;
  displayName: string;
  accountName: string;
  accountId: string;
  measurementId: string | null;
  defaultUri: string | null;
  webStreams: DiscoveredGa4Stream[];
}

export interface DiscoveredSearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

export interface DiscoveredGtmContainer {
  accountId: string;
  accountName: string;
  containerId: string;
  publicId: string; // e.g. GTM-XXXXXXX
  name: string;
  domainName: string[];
}

export interface GoogleDiscoveryResponse {
  connected: boolean;
  tokenExpired: boolean;
  googleAccountEmail: string | null;
  googleAccountName: string | null;
  ga4Properties: DiscoveredGa4Property[];
  searchConsoleSites: DiscoveredSearchConsoleSite[];
  gtmContainers: DiscoveredGtmContainer[];
  warnings: string[];
  discoveredAt: string;
  latencyMs: number;
}

export interface PureSearchConsoleSummary {
  totalClicks: number;
  totalImpressions: number;
  averageCtr: number;
  averagePosition: number;
  prevComparison: {
    clicksGrowthPct: number | null;
    impressionsGrowthPct: number | null;
    ctrDiff: number | null;
    positionImprovement: number | null;
  };
}

export interface PureSearchConsoleTimeSeriesPoint {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface PureSearchConsoleQueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface PureSearchConsolePageRow {
  page: string;
  path: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface PureSearchConsoleDeviceRow {
  device: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  share: number;
}

export interface PureSearchConsoleCountryRow {
  country: string;
  code: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  share: number;
}

export interface PureSearchConsoleSitemapRow {
  path: string;
  type: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  warnings: number;
  errors: number;
  submittedUrls: number;
  indexedUrls: number;
}

export interface PureSearchConsoleResponse {
  pureGoogle: true;
  connected: boolean;
  configured: boolean;
  tokenExpired: boolean;
  credentialSource: "GOOGLE_OAUTH" | "VAULT" | "ENV" | "NONE";
  googleAccountEmail: string | null;
  serviceAccountEmail?: string | null;
  reusedGa4ServiceAccount?: boolean;
  siteUrl: string;
  range: string;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  searchType: string;
  fetchedAt: string;
  latencyMs: number;
  errorCode: string | null;
  errorMessage: string | null;
  config: {
    site_url: string;
    verification_tag: string;
    is_verified: boolean;
    sitemap_url: string;
    target_country: string;
    last_synced_at: string;
  };
  summary: PureSearchConsoleSummary | null;
  timeSeries: PureSearchConsoleTimeSeriesPoint[];
  topQueries: PureSearchConsoleQueryRow[];
  topPages: PureSearchConsolePageRow[];
  deviceBreakdown: PureSearchConsoleDeviceRow[];
  countryBreakdown: PureSearchConsoleCountryRow[];
  sitemaps: PureSearchConsoleSitemapRow[];
  warnings: string[];
}
