export const CHAT_INTEREST_OPTIONS = [
  "Pet Boarding",
  "House Sitting",
  "Dog Walking",
  "Cat Care",
  "Become a Sitter",
] as const;

export type ChatInterestOption = (typeof CHAT_INTEREST_OPTIONS)[number];

export type CrmStage = "NEW" | "CONTACTED" | "QUALIFIED" | "BOOKED" | "CLOSED";

export const CRM_STAGE_OPTIONS: Array<{ id: CrmStage; label: string }> = [
  { id: "NEW", label: "New Lead" },
  { id: "CONTACTED", label: "Contacted" },
  { id: "QUALIFIED", label: "Qualified" },
  { id: "BOOKED", label: "Booked" },
  { id: "CLOSED", label: "Closed" },
];

export type ChatConversationStatus = "OPEN" | "WAITING_ADMIN" | "RESOLVED";

export interface CrmContactRecord {
  id: number;
  fullName: string;
  mobileNumber: string;
  email: string;
  interest: string;
  stage: CrmStage;
  source: "LIVE_CHAT" | "MANUAL";
  notes: string;
  tags: string[];
  conversationCount?: number;
  latestConversationId?: number | null;
  latestMessagePreview?: string;
  latestMessageAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: number;
  conversationId: number;
  senderRole: "CUSTOMER" | "ADMIN" | "SYSTEM";
  senderName: string;
  body: string;
  createdAt: string;
}

export interface ChatConversationRecord {
  id: number;
  crmContactId: number;
  customerName: string;
  customerMobile: string;
  customerEmail: string;
  interest: string;
  crmStage: CrmStage;
  status: ChatConversationStatus;
  unreadAdminCount: number;
  pagePath: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  lastEmailNotifiedAt: string | null;
  emailNotificationStatus: string;
  createdAt: string;
}

export interface CentralizedIntegrationSettings {
  smtp: {
    enabled: boolean;
    host: string;
    port: number;
    secure: boolean;
    userEmail: string;
    fromName: string;
    notifyToEmail: string;
    notifyOnNewChat: boolean;
    notifyOnCustomerReply: boolean;
    imapEnabled: boolean;
    imapHost: string;
    imapPort: number;
    imapSecure: boolean;
    imapMailbox: string;
  };
  googleAnalytics: {
    enabled: boolean;
    propertyId: string;
    measurementId: string;
    gtmContainerId: string;
    customEventsEnabled: boolean;
    trackFirstPartyEvents: boolean;
  };
  googleSearchConsole: {
    propertyUrl: string;
    verificationToken: string;
    sitemapUrl: string;
    targetCountry: string;
  };
  googleTrends: {
    defaultGeo: string;
    trackedKeywords: string[];
  };
  liveChat: {
    enabled: boolean;
    welcomeHeading: string;
    welcomeSubtext: string;
    responseTimeHint: string;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export interface PublicIntegrationConfig {
  googleAnalytics: {
    enabled: boolean;
    measurementId: string;
    gtmContainerId: string;
    customEventsEnabled: boolean;
    trackFirstPartyEvents: boolean;
  };
  googleSearchConsole: {
    verificationToken: string;
  };
  liveChat: {
    enabled: boolean;
    welcomeHeading: string;
    welcomeSubtext: string;
    responseTimeHint: string;
  };
}

export interface TrendKeywordMetric {
  keyword: string;
  interestScore: number;
  direction: "RISING" | "STEADY" | "SEASONAL";
  summary: string;
}

export interface TrendSeriesPoint {
  period: string;
  petBoarding: number;
  dogWalking: number;
  catCare: number;
  petSitter: number;
}

export interface RegionalDailyTrendItem {
  title: string;
  approxTraffic: string;
  pubDate: string;
  link: string;
}

export interface GoogleTrendsSnapshot {
  geo: string;
  refreshedAt: string;
  sourceLabel: string;
  aiInsightMarkdown: string;
  keywords: TrendKeywordMetric[];
  series: TrendSeriesPoint[];
  risingQueries: string[];
  regionalDailyTrends: RegionalDailyTrendItem[];
  sources: Array<{ title: string; uri: string }>;
}

export const DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS: CentralizedIntegrationSettings = {
  smtp: {
    enabled: true,
    host: "smtp.larksuite.com",
    port: 465,
    secure: true,
    userEmail: "info@git-stack.org",
    fromName: "PawShield Live Support",
    notifyToEmail: "info@git-stack.org",
    notifyOnNewChat: true,
    notifyOnCustomerReply: true,
    imapEnabled: true,
    imapHost: "imap.larksuite.com",
    imapPort: 993,
    imapSecure: true,
    imapMailbox: "INBOX",
  },
  googleAnalytics: {
    enabled: true,
    propertyId: "",
    measurementId: "",
    gtmContainerId: "",
    customEventsEnabled: true,
    trackFirstPartyEvents: true,
  },
  googleSearchConsole: {
    propertyUrl: "",
    verificationToken: "",
    sitemapUrl: "/sitemap.xml",
    targetCountry: "PH",
  },
  googleTrends: {
    defaultGeo: "PH",
    trackedKeywords: [
      "pet boarding near me",
      "dog walker Philippines",
      "cat sitter Manila",
      "verified pet sitter",
    ],
  },
  liveChat: {
    enabled: true,
    welcomeHeading: "Chat Live with Our Pet Care Team",
    welcomeSubtext: "Share your details below so we can help you find a verified sitter or answer your booking question.",
    responseTimeHint: "Usually replies in a few minutes",
  },
};

export function mergeIntegrationSettings(
  raw: Partial<CentralizedIntegrationSettings> | null | undefined
): CentralizedIntegrationSettings {
  const def = DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS;
  if (!raw || typeof raw !== "object") return def;

  const keywords = Array.isArray(raw.googleTrends?.trackedKeywords)
    ? raw.googleTrends!.trackedKeywords
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .slice(0, 10)
        .map((k) => k.trim().slice(0, 80))
    : def.googleTrends.trackedKeywords;

  return {
    smtp: {
      enabled: typeof raw.smtp?.enabled === "boolean" ? raw.smtp.enabled : def.smtp.enabled,
      host: typeof raw.smtp?.host === "string" && raw.smtp.host.trim() ? raw.smtp.host.trim().slice(0, 140) : def.smtp.host,
      port: Number(raw.smtp?.port) > 0 && Number(raw.smtp?.port) <= 65535 ? Number(raw.smtp?.port) : def.smtp.port,
      secure: typeof raw.smtp?.secure === "boolean" ? raw.smtp.secure : def.smtp.secure,
      userEmail: typeof raw.smtp?.userEmail === "string" ? raw.smtp.userEmail.trim().slice(0, 160) : def.smtp.userEmail,
      fromName: typeof raw.smtp?.fromName === "string" && raw.smtp.fromName.trim() ? raw.smtp.fromName.trim().slice(0, 100) : def.smtp.fromName,
      notifyToEmail: typeof raw.smtp?.notifyToEmail === "string" ? raw.smtp.notifyToEmail.trim().slice(0, 160) : def.smtp.notifyToEmail,
      notifyOnNewChat: typeof raw.smtp?.notifyOnNewChat === "boolean" ? raw.smtp.notifyOnNewChat : def.smtp.notifyOnNewChat,
      notifyOnCustomerReply: typeof raw.smtp?.notifyOnCustomerReply === "boolean" ? raw.smtp.notifyOnCustomerReply : def.smtp.notifyOnCustomerReply,
      imapEnabled: typeof raw.smtp?.imapEnabled === "boolean" ? raw.smtp.imapEnabled : def.smtp.imapEnabled,
      imapHost: typeof raw.smtp?.imapHost === "string" && raw.smtp.imapHost.trim() ? raw.smtp.imapHost.trim().slice(0, 140) : def.smtp.imapHost,
      imapPort: Number(raw.smtp?.imapPort) > 0 && Number(raw.smtp?.imapPort) <= 65535 ? Number(raw.smtp?.imapPort) : def.smtp.imapPort,
      imapSecure: typeof raw.smtp?.imapSecure === "boolean" ? raw.smtp.imapSecure : def.smtp.imapSecure,
      imapMailbox: typeof raw.smtp?.imapMailbox === "string" && raw.smtp.imapMailbox.trim() ? raw.smtp.imapMailbox.trim().slice(0, 80) : def.smtp.imapMailbox,
    },
    googleAnalytics: {
      enabled: typeof raw.googleAnalytics?.enabled === "boolean" ? raw.googleAnalytics.enabled : def.googleAnalytics.enabled,
      propertyId:
        typeof raw.googleAnalytics?.propertyId === "string"
          ? raw.googleAnalytics.propertyId.replace(/[^\d]/g, "").slice(0, 20)
          : "",
      measurementId: typeof raw.googleAnalytics?.measurementId === "string" ? raw.googleAnalytics.measurementId.trim().slice(0, 40) : "",
      gtmContainerId: typeof raw.googleAnalytics?.gtmContainerId === "string" ? raw.googleAnalytics.gtmContainerId.trim().slice(0, 40) : "",
      customEventsEnabled:
        typeof raw.googleAnalytics?.customEventsEnabled === "boolean"
          ? raw.googleAnalytics.customEventsEnabled
          : true,
      trackFirstPartyEvents: typeof raw.googleAnalytics?.trackFirstPartyEvents === "boolean" ? raw.googleAnalytics.trackFirstPartyEvents : true,
    },
    googleSearchConsole: {
      propertyUrl: typeof raw.googleSearchConsole?.propertyUrl === "string" ? raw.googleSearchConsole.propertyUrl.trim().slice(0, 200) : "",
      verificationToken: typeof raw.googleSearchConsole?.verificationToken === "string" ? raw.googleSearchConsole.verificationToken.trim().slice(0, 200) : "",
      sitemapUrl: typeof raw.googleSearchConsole?.sitemapUrl === "string" && raw.googleSearchConsole.sitemapUrl.trim() ? raw.googleSearchConsole.sitemapUrl.trim().slice(0, 200) : "/sitemap.xml",
      targetCountry: typeof raw.googleSearchConsole?.targetCountry === "string" && raw.googleSearchConsole.targetCountry.trim() ? raw.googleSearchConsole.targetCountry.trim().slice(0, 10) : "PH",
    },
    googleTrends: {
      defaultGeo: typeof raw.googleTrends?.defaultGeo === "string" && raw.googleTrends.defaultGeo.trim() ? raw.googleTrends.defaultGeo.trim().toUpperCase().slice(0, 6) : "PH",
      trackedKeywords: keywords.length > 0 ? keywords : def.googleTrends.trackedKeywords,
    },
    liveChat: {
      enabled: typeof raw.liveChat?.enabled === "boolean" ? raw.liveChat.enabled : true,
      welcomeHeading: typeof raw.liveChat?.welcomeHeading === "string" && raw.liveChat.welcomeHeading.trim() ? raw.liveChat.welcomeHeading.trim().slice(0, 120) : def.liveChat.welcomeHeading,
      welcomeSubtext: typeof raw.liveChat?.welcomeSubtext === "string" && raw.liveChat.welcomeSubtext.trim() ? raw.liveChat.welcomeSubtext.trim().slice(0, 260) : def.liveChat.welcomeSubtext,
      responseTimeHint: typeof raw.liveChat?.responseTimeHint === "string" && raw.liveChat.responseTimeHint.trim() ? raw.liveChat.responseTimeHint.trim().slice(0, 80) : def.liveChat.responseTimeHint,
    },
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}
