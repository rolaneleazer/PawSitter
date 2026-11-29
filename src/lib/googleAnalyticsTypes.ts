export type Ga4DateRangeKey =
  | "today"
  | "yesterday"
  | "7d"
  | "14d"
  | "28d"
  | "30d"
  | "this_month"
  | "last_month"
  | "this_year"
  | "90d"
  | "custom";

export type Ga4CredentialSource = "GOOGLE_OAUTH" | "VAULT" | "ENV" | "NONE";

export interface Ga4ConnectionInfo {
  connected: boolean;
  configured: boolean;
  credentialSource: Ga4CredentialSource;
  propertyId: string;
  googleAccountEmail?: string | null;
  tokenExpired?: boolean;
  serviceAccountEmail: string | null;
  projectId: string | null;
  keyLast4: string | null;
  range: Ga4DateRangeKey;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  resolvedStartDate: string;
  resolvedEndDate: string;
  fetchedAt: string;
  latencyMs: number;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface Ga4TagConfig {
  enabled: boolean;
  propertyId: string;
  measurementId: string;
  gtmContainerId: string;
  customEventsEnabled: boolean;
  trackFirstPartyEvents: boolean;
}

export interface Ga4TagDiagnosticCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface Ga4TagDiagnostics {
  measurementIdValid: boolean;
  gtmIdValid: boolean;
  propertyIdValid: boolean;
  gtagInjectionActive: boolean;
  gtmInjectionActive: boolean;
  customEventsCatalog: Array<{
    eventName: string;
    category: string;
    description: string;
    active: boolean;
  }>;
  checks: Ga4TagDiagnosticCheck[];
  checkedAt: string;
}

export interface Ga4RealtimeSnapshot {
  activeUsers: number;
  screenPageViews: number;
  eventCount: number;
  byCountry: Array<{ country: string; activeUsers: number }>;
  byDevice: Array<{ device: string; activeUsers: number; sharePct: number }>;
  byPage: Array<{ page: string; activeUsers: number; views: number }>;
  byEvent: Array<{ eventName: string; eventCount: number }>;
}

export interface Ga4OverviewMetrics {
  activeUsers: number;
  newUsers: number;
  returningUsers: number;
  totalUsers: number;
  sessions: number;
  engagedSessions: number;
  engagementRatePct: number;
  bounceRatePct: number;
  screenPageViews: number;
  avgSessionDurationSec: number;
  avgEngagementTimePerUserSec: number;
  eventCount: number;
  keyEvents: number;
  keyEventRatePct: number;
}

export interface Ga4DailyTrendPoint {
  rawDate: string;
  isoDate: string;
  label: string;
  activeUsers: number;
  newUsers: number;
  sessions: number;
  screenPageViews: number;
  engagedSessions: number;
  eventCount: number;
  keyEvents: number;
}

export interface Ga4CountryRow {
  country: string;
  activeUsers: number;
  sessions: number;
  engagedSessions: number;
  screenPageViews: number;
  sharePct: number;
}

export interface Ga4CityRow {
  city: string;
  country: string;
  activeUsers: number;
  sessions: number;
  screenPageViews: number;
  sharePct: number;
}

export interface Ga4DemographicSlice {
  label: string;
  activeUsers: number;
  sessions: number;
  sharePct: number;
}

export interface Ga4DemographicsReport {
  countries: Ga4CountryRow[];
  cities: Ga4CityRow[];
  genders: Ga4DemographicSlice[];
  ageBrackets: Ga4DemographicSlice[];
  interests: Ga4DemographicSlice[];
  signalsThresholdNotice: string | null;
}

export interface Ga4ChannelRow {
  channel: string;
  newUsers: number;
  sessions: number;
  activeUsers: number;
  engagementRatePct: number;
  keyEvents: number;
  sharePct: number;
}

export interface Ga4FirstUserChannelRow {
  channel: string;
  newUsers: number;
  activeUsers: number;
  sessions: number;
  sharePct: number;
}

export interface Ga4SourceMediumRow {
  sourceMedium: string;
  sessions: number;
  activeUsers: number;
  engagementRatePct: number;
  keyEvents: number;
}

export interface Ga4ReferrerRow {
  referrer: string;
  sessions: number;
  activeUsers: number;
  screenPageViews: number;
  isAiSearch: boolean;
}

export interface Ga4CampaignRow {
  campaign: string;
  sourceMedium: string;
  sessions: number;
  activeUsers: number;
  keyEvents: number;
}

export interface Ga4AcquisitionReport {
  firstUserChannels: Ga4FirstUserChannelRow[];
  channels: Ga4ChannelRow[];
  sourceMediums: Ga4SourceMediumRow[];
  referrers: Ga4ReferrerRow[];
  campaigns: Ga4CampaignRow[];
}

export interface Ga4TechSlice {
  label: string;
  activeUsers: number;
  sessions: number;
  engagementRatePct: number;
  sharePct: number;
}

export interface Ga4PlatformDeviceRow {
  platform: string;
  deviceCategory: string;
  label: string;
  activeUsers: number;
  sessions: number;
  sharePct: number;
}

export interface Ga4TechnologyReport {
  platformDevices: Ga4PlatformDeviceRow[];
  devices: Ga4TechSlice[];
  platforms: Ga4TechSlice[];
  operatingSystems: Ga4TechSlice[];
  browsers: Ga4TechSlice[];
  screenResolutions: Ga4TechSlice[];
}

export interface Ga4PageRow {
  pagePath: string;
  pageTitle: string;
  screenPageViews: number;
  activeUsers: number;
  avgEngagementTimeSec: number;
  bounceRatePct: number;
  eventCount: number;
  sharePct: number;
}

export interface Ga4LandingPageRow {
  landingPage: string;
  sessions: number;
  activeUsers: number;
  newUsers: number;
  engagementRatePct: number;
  avgSessionDurationSec: number;
  keyEvents: number;
}

export interface Ga4EventRow {
  eventName: string;
  eventCount: number;
  totalUsers: number;
  keyEvents: number;
  eventsPerUser: number;
  isClickOrInteraction: boolean;
}

export interface Ga4ContentAndEventsReport {
  pages: Ga4PageRow[];
  landingPages: Ga4LandingPageRow[];
  events: Ga4EventRow[];
  totalClicksAndInteractions: number;
  totalKeyEvents: number;
}

export interface Ga4RetentionCohortCell {
  weekOffset: number;
  activeUsers: number;
  retentionPct: number;
}

export interface Ga4RetentionCohortRow {
  cohortName: string;
  label: string;
  startDate: string;
  endDate: string;
  initialUsers: number;
  weeks: Ga4RetentionCohortCell[];
}

export interface Ga4WeeklyLoyaltyPoint {
  yearWeek: string;
  label: string;
  newUsers: number;
  returningUsers: number;
  totalUsers: number;
  returningSharePct: number;
}

export interface Ga4RetentionReport {
  cohorts: Ga4RetentionCohortRow[];
  weeklyLoyalty: Ga4WeeklyLoyaltyPoint[];
  retentionNotice: string | null;
}

export interface PureGa4DashboardResponse {
  pureGa4: true;
  connection: Ga4ConnectionInfo;
  tagConfig: Ga4TagConfig;
  tagDiagnostics: Ga4TagDiagnostics;
  realtime: Ga4RealtimeSnapshot | null;
  overview: {
    metrics: Ga4OverviewMetrics;
    dailyTrend: Ga4DailyTrendPoint[];
  } | null;
  demographics: Ga4DemographicsReport | null;
  acquisition: Ga4AcquisitionReport | null;
  technology: Ga4TechnologyReport | null;
  contentAndEvents: Ga4ContentAndEventsReport | null;
  retention: Ga4RetentionReport | null;
  reportWarnings: string[];
}

export interface PureGa4HubSummary {
  connected: boolean;
  configured: boolean;
  credentialSource: Ga4CredentialSource;
  propertyId: string;
  measurementId: string;
  gtmContainerId: string;
  googleAccountEmail?: string | null;
  tokenExpired?: boolean;
  serviceAccountEmail: string | null;
  fetchedAt: string;
  errorMessage: string | null;
  realtimeActiveUsers: number;
  activeUsers: number;
  newUsers: number;
  sessions: number;
  screenPageViews: number;
  engagementRatePct: number;
  avgEngagementTimeSec: number;
  keyEvents: number;
  mobileSharePct: number;
  topCountry: string | null;
  dailyTraffic: Array<{ date: string; pageViews: number; sessions: number; activeUsers: number }>;
  topPages: Array<{ path: string; title: string; views: number; avgTimeSec: number }>;
  channelBreakdown: Array<{ channel: string; sessions: number; activeUsers: number }>;
  deviceBreakdown: Array<{ device: string; activeUsers: number; sharePct: number }>;
}
