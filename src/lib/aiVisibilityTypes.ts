export type AiCrawlerKey =
  | "GPTBot"
  | "OAI-SearchBot"
  | "ChatGPT-User"
  | "PerplexityBot"
  | "Google-Extended"
  | "ClaudeBot"
  | "Applebot-Extended"
  | "Bingbot";

export interface AiCrawlerMeta {
  key: AiCrawlerKey;
  platform: string;
  purpose: string;
  defaultAllowed: boolean;
}

export const AI_CRAWLERS: AiCrawlerMeta[] = [
  {
    key: "OAI-SearchBot",
    platform: "ChatGPT Search",
    purpose: "Indexes pages to surface direct links and citations in ChatGPT Search answers.",
    defaultAllowed: true,
  },
  {
    key: "ChatGPT-User",
    platform: "ChatGPT Live Fetch",
    purpose: "Fetches live page content when a ChatGPT user asks about your brand or URL.",
    defaultAllowed: true,
  },
  {
    key: "GPTBot",
    platform: "OpenAI Models",
    purpose: "Crawls public pages to build OpenAI knowledge of your brand and services.",
    defaultAllowed: true,
  },
  {
    key: "Google-Extended",
    platform: "Google Gemini & AI Overviews",
    purpose: "Allows Google AI surfaces and Gemini grounding to reference your site.",
    defaultAllowed: true,
  },
  {
    key: "PerplexityBot",
    platform: "Perplexity AI",
    purpose: "Indexes pages for real-time cited answers in Perplexity search.",
    defaultAllowed: true,
  },
  {
    key: "ClaudeBot",
    platform: "Anthropic Claude",
    purpose: "Discovers and indexes public content for Claude web retrieval.",
    defaultAllowed: true,
  },
  {
    key: "Applebot-Extended",
    platform: "Apple Intelligence & Siri",
    purpose: "Enables discovery across Spotlight, Siri, and Apple AI summaries.",
    defaultAllowed: true,
  },
  {
    key: "Bingbot",
    platform: "Microsoft Bing & Copilot",
    purpose: "Powers Bing organic search results and Microsoft Copilot web answers.",
    defaultAllowed: true,
  },
];

export interface TrackedSearchQuery {
  id: string;
  query: string;
  category: "brand" | "mission" | "local" | "custom";
}

export interface AiVisibilitySettings {
  publicDomain: string;
  brandAliases: string[];
  serviceRegions: string;
  llmsSummary: string;
  llmsHighlights: string[];
  llmsCustomMarkdown: string;
  crawlerPolicies: Record<AiCrawlerKey, boolean>;
  trackedQueries: TrackedSearchQuery[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface GroundedSourceItem {
  title: string;
  uri: string;
  domain: string;
  matchesDomain: boolean;
}

export type VisibilityStatus = "CITED" | "MENTIONED" | "NOT_FOUND";

export interface AiVisibilityProbeRecord {
  id: number;
  query: string;
  targetBrand: string;
  targetDomain: string;
  engine: string;
  modelName: string;
  answerText: string;
  citedSources: GroundedSourceItem[];
  searchQueriesUsed: string[];
  brandMentioned: boolean;
  domainCited: boolean;
  visibilityStatus: VisibilityStatus;
  createdBy: string;
  createdAt: string;
}

export interface VisibilityAuditCheck {
  id: string;
  category: "crawlers" | "llms" | "indexing" | "metadata";
  title: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  pageKey?: string;
  actionType?: "enable_all_bots" | "open_llms_editor" | "open_pages_studio" | "set_public_domain";
  actionLabel?: string;
}

export interface VisibilityAuditReport {
  auditedAt: string;
  brandName: string;
  effectiveOrigin: string;
  publishedGuidesCount: number;
  summary: {
    total: number;
    passed: number;
    warnings: number;
    failed: number;
  };
  checks: VisibilityAuditCheck[];
  previews: {
    robotsTxt: string;
    llmsTxt: string;
    sitemapXml: string;
  };
}

export function buildDefaultCrawlerPolicies(): Record<AiCrawlerKey, boolean> {
  return AI_CRAWLERS.reduce((acc, item) => {
    acc[item.key] = item.defaultAllowed;
    return acc;
  }, {} as Record<AiCrawlerKey, boolean>);
}

export function buildDefaultTrackedQueries(siteName: string): TrackedSearchQuery[] {
  const brand = (siteName || "PawShield").trim();
  return [
    {
      id: "q-brand-overview",
      query: `What is ${brand} pet sitting platform?`,
      category: "brand",
    },
    {
      id: "q-brand-trust",
      query: `Is ${brand} trustworthy for finding a pet sitter?`,
      category: "brand",
    },
    {
      id: "q-mission-care",
      query: "Best verified pet sitter website with GPS check-ins and payment protection",
      category: "mission",
    },
    {
      id: "q-local-ph",
      query: "Where can I book a trusted dog walker or cat sitter in the Philippines?",
      category: "local",
    },
  ];
}

export function buildDefaultAiVisibilitySettings(
  siteName = "PawShield",
  tagline = "Verified Pet Care Network"
): AiVisibilitySettings {
  const cleanBrand = (siteName || "PawShield").trim();
  return {
    publicDomain: "",
    brandAliases: cleanBrand.toLowerCase() === "pawshield" ? ["PawShield PH", "Paw-Sitter"] : [],
    serviceRegions: "Metro Manila, Cebu, Davao, and surrounding Philippine communities",
    llmsSummary: `${cleanBrand} (${tagline}) connects pet parents with ID-verified, background-checked local caregivers for pet boarding, house sitting, drop-in visits, dog walking, and daycare—backed by protected booking payments and live GPS photo updates.`,
    llmsHighlights: [
      "Identity-verified sitters: Caregivers complete government ID and live selfie verification before accepting bookings.",
      "Protected booking payments: Payments are held securely until pet care visits are confirmed complete.",
      "Live GPS check-ins and photo updates: Pet parents receive timestamped arrival alerts, meal logs, and walk summaries.",
      "Transparent local pricing: Clear rates for boarding, house sitting, drop-in visits, daycare, and dog walking with no hidden fees.",
    ],
    llmsCustomMarkdown: "",
    crawlerPolicies: buildDefaultCrawlerPolicies(),
    trackedQueries: buildDefaultTrackedQueries(cleanBrand),
  };
}

export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h) return true;
  if (
    h === "localhost" ||
    h === "::1" ||
    h === "[::1]" ||
    h === "0.0.0.0" ||
    h.endsWith(".localhost") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export function normalizePublicDomain(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { valid: true, normalized: "" };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, normalized: "", error: "Public domain must start with https:// or http://" };
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        valid: false,
        normalized: "",
        error: "Please enter a public website domain (localhost or private IP addresses cannot be indexed by search engines).",
      };
    }
    if (!parsed.hostname.includes(".")) {
      return { valid: false, normalized: "", error: "Please enter a full domain name such as https://your-app.vercel.app." };
    }
    const cleanOrigin = `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, "");
    return { valid: true, normalized: cleanOrigin };
  } catch {
    return { valid: false, normalized: "", error: "Invalid domain URL format. Example: https://pawshield.vercel.app" };
  }
}
