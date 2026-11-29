export type SocialPlatform =
  | "reddit"
  | "threads"
  | "facebook"
  | "instagram"
  | "tiktok"
  | "youtube_shorts"
  | "x"
  | "linkedin";

export type PostFormat = "POST" | "THREAD" | "VIDEO_SCRIPT" | "CAROUSEL" | "REPLY";

export type ThreadIntent = "HIGH_INTENT_LEAD" | "COMMUNITY_QUESTION" | "TRENDING_TOPIC";

export type LeadStatus = "NEW" | "REPLIED" | "CONVERTED" | "ARCHIVED";

export type CampaignStatus = "DRAFT" | "READY" | "POSTED";

export type VoiceAngle =
  | "warm_pet_parent"
  | "trust_safety_expert"
  | "local_community_story"
  | "actionable_checklist";

export interface SocialPlatformMeta {
  id: SocialPlatform;
  label: string;
  domainFilter: string;
  composeUrl: string;
  defaultFormat: PostFormat;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: "reddit",
    label: "Reddit",
    domainFilter: "site:reddit.com",
    composeUrl: "https://www.reddit.com/submit",
    defaultFormat: "POST",
  },
  {
    id: "threads",
    label: "Threads",
    domainFilter: "site:threads.net OR site:threads.com",
    composeUrl: "https://www.threads.net/",
    defaultFormat: "THREAD",
  },
  {
    id: "facebook",
    label: "Facebook",
    domainFilter: "site:facebook.com",
    composeUrl: "https://www.facebook.com/",
    defaultFormat: "POST",
  },
  {
    id: "instagram",
    label: "Instagram",
    domainFilter: "site:instagram.com",
    composeUrl: "https://www.instagram.com/",
    defaultFormat: "CAROUSEL",
  },
  {
    id: "tiktok",
    label: "TikTok",
    domainFilter: "site:tiktok.com",
    composeUrl: "https://www.tiktok.com/upload",
    defaultFormat: "VIDEO_SCRIPT",
  },
  {
    id: "youtube_shorts",
    label: "YouTube Shorts",
    domainFilter: "site:youtube.com/shorts OR site:youtube.com",
    composeUrl: "https://studio.youtube.com/",
    defaultFormat: "VIDEO_SCRIPT",
  },
  {
    id: "x",
    label: "X (Twitter)",
    domainFilter: "site:x.com OR site:twitter.com",
    composeUrl: "https://x.com/compose/post",
    defaultFormat: "THREAD",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    domainFilter: "site:linkedin.com",
    composeUrl: "https://www.linkedin.com/feed/",
    defaultFormat: "POST",
  },
];

export const DISCOVERY_PRESETS: Array<{
  id: string;
  label: string;
  query: string;
  intentHint: string;
}> = [
  {
    id: "seeking-sitter",
    label: "Pet Owners Seeking a Sitter",
    query: "looking for trusted pet sitter OR dog boarding recommendation Philippines",
    intentHint: "High-intent pet parents actively needing care",
  },
  {
    id: "holiday-boarding",
    label: "Holiday & Travel Pet Care",
    query: "leaving dog OR cat while traveling pet boarding tips",
    intentHint: "Seasonal travel care anxieties and solutions",
  },
  {
    id: "walker-safety",
    label: "Dog Walking & Cat Sitting Safety",
    query: "pet sitter safety checklist OR dog walker trust tips",
    intentHint: "Safety questions matching PawShield verification & GPS check-ins",
  },
  {
    id: "become-sitter",
    label: "Pet Lovers Seeking Side Income",
    query: "how to become a pet sitter OR dog walker side hustle",
    intentHint: "Potential verified caregivers for /become-a-sitter",
  },
];

export const POST_FORMAT_OPTIONS: Array<{
  id: PostFormat;
  label: string;
  description: string;
}> = [
  { id: "POST", label: "Single Post", description: "Story-driven post for Facebook, Reddit, or LinkedIn" },
  { id: "THREAD", label: "Multi-Part Thread", description: "Numbered 4–6 post sequence for Threads or X" },
  { id: "CAROUSEL", label: "Carousel Slides", description: "Slide-by-slide outline + caption for Instagram or LinkedIn" },
  { id: "VIDEO_SCRIPT", label: "Short Video Script", description: "Hook + 45–60s scene script for TikTok or YouTube Shorts" },
];

export const VOICE_ANGLE_OPTIONS: Array<{
  id: VoiceAngle;
  label: string;
}> = [
  { id: "warm_pet_parent", label: "Warm Pet Parent" },
  { id: "trust_safety_expert", label: "Safety & Trust Guide" },
  { id: "local_community_story", label: "Local Community Story" },
  { id: "actionable_checklist", label: "Actionable Checklist" },
];

export interface DiscoveredThreadItem {
  id?: number;
  platform: SocialPlatform;
  sourceEngine: "gemini_search" | "reddit_public" | "apify" | "scrapecreators";
  title: string;
  snippet: string;
  url: string;
  communityOrAuthor: string;
  intent: ThreadIntent;
  engagementHint?: string;
  status?: LeadStatus;
  notes?: string;
  createdAt?: string;
}

export interface GeneratedPostPayload {
  title: string;
  hook: string;
  blocks: string[];
  callToAction: string;
  hashtags: string[];
  firstComment: string;
  postingTip: string;
}

export interface GeneratedReplyAngle {
  angle: string;
  label: string;
  replyText: string;
  whyItWorks: string;
}

export interface TrackedShortLinkRecord {
  id: number;
  code: string;
  label: string;
  platform: SocialPlatform;
  destinationPath: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  clickCount: number;
  lastClickedAt: string | null;
  createdAt: string;
}

export interface SocialCampaignRecord {
  id: number;
  platform: SocialPlatform;
  format: PostFormat;
  title: string;
  hook: string;
  contentBlocks: string[];
  callToAction: string;
  hashtags: string[];
  firstComment: string;
  postingTip: string;
  destinationPath: string;
  trackedLinkId: number | null;
  trackedLinkCode: string | null;
  trackedLinkClicks: number;
  sourceThreadId: number | null;
  status: CampaignStatus;
  publishedUrl: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocialConnectorStatus {
  id: string;
  name: string;
  active: boolean;
  mode: string;
  description: string;
}

export interface SocialGrowthOverview {
  brandName: string;
  tagline: string;
  effectiveOrigin: string;
  connectors: SocialConnectorStatus[];
  stats: {
    savedLeads: number;
    repliedLeads: number;
    totalCampaigns: number;
    postedCampaigns: number;
    totalTrackedLinks: number;
    totalClicks: number;
  };
  clicksByPlatform: Array<{ platform: SocialPlatform; clicks: number; links: number }>;
  destinations: Array<{ path: string; label: string; category: "core" | "guide" }>;
}

export function isValidExternalHttpUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Guarantees tracked short links ONLY redirect to safe internal PawShield routes
 * (blocks open-redirect payloads like "//evil.com" or "https://evil.com").
 */
export function sanitizeInternalDestinationPath(raw: string | undefined | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/search";
  }
  const allowedPrefixes = ["/", "/search", "/become-a-sitter", "/guides", "/about", "/contact", "/sitters/"];
  const basePath = trimmed.split("?")[0].split("#")[0];
  const isAllowed = allowedPrefixes.some((prefix) =>
    prefix === "/" ? basePath === "/" : basePath === prefix || basePath.startsWith(`${prefix}/`) || basePath.startsWith(prefix)
  );
  if (!isAllowed) {
    return "/search";
  }
  return trimmed.slice(0, 200);
}

export function getPlatformLabel(platform: SocialPlatform): string {
  return SOCIAL_PLATFORMS.find((p) => p.id === platform)?.label || platform;
}

export function getPlatformComposeUrl(platform: SocialPlatform): string {
  return SOCIAL_PLATFORMS.find((p) => p.id === platform)?.composeUrl || "https://www.google.com";
}
