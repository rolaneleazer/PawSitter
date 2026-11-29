export type TrendSourceType =
  | "google_trends"
  | "google_news"
  | "reddit"
  | "gemini_search";

export type TrendStatus = "NEW" | "DRAFTED" | "DISMISSED";

export type BlogPostStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type BlogCategoryKey =
  | "Pet Care News"
  | "Travel & Pet Sitting"
  | "Dog Health & Wellness"
  | "Cat Care & Behavior"
  | "Pet Nutrition & Safety"
  | "Local Pet Community";

export const BLOG_CATEGORIES: BlogCategoryKey[] = [
  "Pet Care News",
  "Travel & Pet Sitting",
  "Dog Health & Wellness",
  "Cat Care & Behavior",
  "Pet Nutrition & Safety",
  "Local Pet Community",
];

export const TREND_REGIONS: Array<{ code: string; label: string }> = [
  { code: "PH", label: "Philippines (PH)" },
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (UK)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "GLOBAL", label: "Global English" },
];

export const TREND_NICHE_PRESETS: Array<{
  id: string;
  label: string;
  query: string;
  category: BlogCategoryKey;
}> = [
  {
    id: "pet-sitting-travel",
    label: "Pet Sitting & Travel",
    query: "pet sitting dog boarding travel tips",
    category: "Travel & Pet Sitting",
  },
  {
    id: "dog-cat-health",
    label: "Dog & Cat Health",
    query: "dog cat health wellness vet tips",
    category: "Dog Health & Wellness",
  },
  {
    id: "philippines-pet-care",
    label: "Philippines Pet Care",
    query: "Philippines dog cat pet care Manila boarding",
    category: "Local Pet Community",
  },
  {
    id: "pet-nutrition-safety",
    label: "Pet Nutrition & Safety",
    query: "dog cat nutrition safe foods recall alert",
    category: "Pet Nutrition & Safety",
  },
  {
    id: "cat-behavior",
    label: "Cat Care & Indoor Living",
    query: "indoor cat behavior anxiety enrichment sitting",
    category: "Cat Care & Behavior",
  },
];

export interface CuratedBlogCover {
  id: string;
  label: string;
  category: BlogCategoryKey;
  url: string;
  defaultAlt: string;
}

export const CURATED_BLOG_COVERS: CuratedBlogCover[] = [
  {
    id: "pet-travel",
    label: "Pet Travel & Home Sitting",
    category: "Travel & Pet Sitting",
    url: "/src/assets/images/blog_cover_pet_travel_1795962043148.jpg",
    defaultAlt:
      "Happy golden retriever resting calmly near travel luggage in a sunlit living room prepared for an in-home pet sitter",
  },
  {
    id: "cat-wellness",
    label: "Cat Wellness & Cozy Home Care",
    category: "Cat Care & Behavior",
    url: "/src/assets/images/blog_cover_cat_wellness_1795962045227.jpg",
    defaultAlt:
      "Healthy tabby cat relaxing in warm morning sunlight beside indoor greenery in a calm home setting",
  },
  {
    id: "dog-walk",
    label: "Dog Walking & Outdoor Care",
    category: "Dog Health & Wellness",
    url: "/src/assets/images/blog_cover_dog_walk_1795962045097.jpg",
    defaultAlt:
      "Friendly dog walking happily on a leash along a sunlit neighborhood park path with a caring caregiver",
  },
  {
    id: "vet-nutrition",
    label: "Pet Nutrition & Healthy Meals",
    category: "Pet Nutrition & Safety",
    url: "/src/assets/images/blog_cover_vet_nutrition_1795962047081.jpg",
    defaultAlt:
      "Wholesome balanced dog and cat nutrition bowls arranged on a bright clean kitchen counter",
  },
];

export interface ScrapedTrendItem {
  id: number;
  source: TrendSourceType;
  sourceLabel: string;
  title: string;
  summary: string;
  url: string;
  region: string;
  topicQuery: string;
  engagementHint: string;
  intent: "BREAKING_NEWS" | "SEARCH_SPIKE" | "COMMUNITY_THREAD" | "EVERGREEN_QUESTION";
  status: TrendStatus;
  publishedAtHint?: string;
  createdAt: string;
}

export interface BlogSectionBlock {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  calloutTip?: string;
}

export interface BlogFaqItem {
  question: string;
  answer: string;
}

export interface BlogCitation {
  title: string;
  url: string;
  publisher?: string;
}

export interface BlogInternalLink {
  label: string;
  path: string;
  context?: string;
}

export interface BlogSocialCaptions {
  facebook: string;
  twitterThread: string;
  linkedin: string;
  reddit: string;
  instagramTiktok: string;
  whatsapp: string;
}

export interface ComplianceCheckItem {
  id: string;
  group: "adsense" | "seo";
  label: string;
  passed: boolean;
  currentValue: string;
  requirement: string;
  fixHint: string;
}

export interface ComplianceAuditReport {
  adsenseScore: number;
  seoScore: number;
  overallScore: number;
  gatePassed: boolean;
  passedCount: number;
  totalCount: number;
  failedCount: number;
  wordCount: number;
  readingTimeMin: number;
  checks: ComplianceCheckItem[];
}

export interface MarketingBlogPost {
  id: number;
  slug: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  category: BlogCategoryKey;
  excerpt: string;
  coverImageUrl: string;
  coverImageAlt: string;
  authorName: string;
  readingTimeMin: number;
  wordCount: number;
  sections: BlogSectionBlock[];
  keyTakeaways: string[];
  safetyDisclaimer: string;
  faqItems: BlogFaqItem[];
  internalLinks: BlogInternalLink[];
  citations: BlogCitation[];
  socialCaptions: BlogSocialCaptions;
  status: BlogPostStatus;
  sourceTrendId: number | null;
  adsenseScore: number;
  seoScore: number;
  compliancePassed: boolean;
  complianceReport: ComplianceAuditReport;
  viewCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BlogTrackedShareLink {
  id: number;
  platform: string;
  platformLabel: string;
  code: string;
  shortUrl: string;
  destinationUrl: string;
  shareActionUrl: string;
  clickCount: number;
  lastClickedAt: string | null;
}

export interface BlogShareKit {
  postId: number;
  slug: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  coverImageUrl: string;
  coverImageAlt: string;
  status: BlogPostStatus;
  totalTrackedClicks: number;
  platformLinks: BlogTrackedShareLink[];
  captions: BlogSocialCaptions;
}

export interface MarketingStudioOverview {
  stats: {
    totalTrends: number;
    newTrends: number;
    totalArticles: number;
    publishedArticles: number;
    draftArticles: number;
    gatePassingArticles: number;
    totalBlogViews: number;
    totalShareClicks: number;
  };
  connectors: Array<{
    id: TrendSourceType;
    name: string;
    active: boolean;
    mode: string;
    description: string;
  }>;
  trends: ScrapedTrendItem[];
  posts: MarketingBlogPost[];
}

export function slugifyBlogTitle(input: string): string {
  const base = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 78)
    .replace(/-+$/, "");
  return base || `pet-care-article-${Date.now().toString(36)}`;
}

export function isSafeHttpOrLocalAssetUrl(raw: string): boolean {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/src/assets/images/") || trimmed.startsWith("/assets/")) {
    return !trimmed.includes("..") && !/[\s"'<>]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSafeExternalCitationUrl(raw: string): boolean {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isValidInternalPath(raw: string): boolean {
  const trimmed = String(raw || "").trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  return /^\/[a-zA-Z0-9\-_/?=&%#]*$/.test(trimmed);
}

export function getDefaultCoverForCategory(category: string): CuratedBlogCover {
  const matched = CURATED_BLOG_COVERS.find((c) => c.category === category);
  return matched || CURATED_BLOG_COVERS[0];
}

// Prohibited Google AdSense policy terms (adult, gambling, illegal drugs, weapons, hate, spam bait)
const ADSENSE_PROHIBITED_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(porn|xxx|nsfw|escort\s+service|onlyfans\s+leak)\b/i, label: "Adult / explicit content" },
  { pattern: /\b(online\s+casino|slot\s+machine|sports\s+betting|gamble\s+now|betting\s+odds)\b/i, label: "Gambling promotion" },
  { pattern: /\b(buy\s+cocaine|heroin|methamphetamine|illegal\s+drugs|counterfeit\s+money)\b/i, label: "Illegal substances/goods" },
  { pattern: /\b(buy\s+guns|illegal\s+firearms|homemade\s+explosives|bomb\s+making)\b/i, label: "Weapons / dangerous instructions" },
  { pattern: /\b(miracle\s+cure|guaranteed\s+cure\s+for\s+cancer|100%\s+guaranteed\s+results)\b/i, label: "Unverified medical miracle claims" },
  { pattern: /\b(click\s+my\s+ads|click\s+the\s+banner|support\s+us\s+by\s+clicking\s+ads)\b/i, label: "AdSense click encouragement violation" },
  { pattern: /\b(pirated\s+download|cracked\s+software|free\s+hacked\s+account)\b/i, label: "Copyright / piracy violation" },
];

const CLICKBAIT_TITLE_PATTERNS = [
  /!{2,}/,
  /\?{2,}/,
  /\b(SHOCKING|UNBELIEVABLE|YOU WON'T BELIEVE|CLICK HERE|DOCTORS HATE|SECRET TRICK)\b/i,
];

function countWords(text: string): number {
  const cleaned = String(text || "")
    .replace(/[^a-zA-Z0-9'\-\u00C0-\u024F\s]/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export interface BlogComplianceInput {
  title: string;
  seoTitle: string;
  slug: string;
  metaDescription: string;
  focusKeyword: string;
  excerpt: string;
  coverImageUrl: string;
  coverImageAlt: string;
  sections: BlogSectionBlock[];
  keyTakeaways: string[];
  safetyDisclaimer: string;
  faqItems: BlogFaqItem[];
  internalLinks: BlogInternalLink[];
  citations: BlogCitation[];
}

/**
 * Deterministic 14-Point Google AdSense Safety & Technical SEO Publish Gate.
 * Used identically on client (live meter) and server (mandatory publish gate).
 */
export function evaluateBlogCompliance(input: BlogComplianceInput): ComplianceAuditReport {
  const title = String(input.title || "").trim();
  const seoTitle = String(input.seoTitle || "").trim();
  const slug = String(input.slug || "").trim();
  const metaDescription = String(input.metaDescription || "").trim();
  const focusKeyword = String(input.focusKeyword || "").trim();
  const excerpt = String(input.excerpt || "").trim();
  const coverImageUrl = String(input.coverImageUrl || "").trim();
  const coverImageAlt = String(input.coverImageAlt || "").trim();
  const safetyDisclaimer = String(input.safetyDisclaimer || "").trim();

  const sections = Array.isArray(input.sections) ? input.sections : [];
  const keyTakeaways = Array.isArray(input.keyTakeaways)
    ? input.keyTakeaways.filter((k) => typeof k === "string" && k.trim().length > 0)
    : [];
  const faqItems = Array.isArray(input.faqItems)
    ? input.faqItems.filter(
        (f) =>
          f &&
          typeof f.question === "string" &&
          typeof f.answer === "string" &&
          f.question.trim().length >= 10 &&
          f.answer.trim().length >= 25
      )
    : [];
  const internalLinks = Array.isArray(input.internalLinks)
    ? input.internalLinks.filter(
        (l) => l && typeof l.label === "string" && l.label.trim().length >= 2 && isValidInternalPath(l.path)
      )
    : [];
  const validCitations = Array.isArray(input.citations)
    ? input.citations.filter(
        (c) => c && typeof c.title === "string" && c.title.trim().length >= 3 && isSafeExternalCitationUrl(c.url)
      )
    : [];

  // Aggregate article text & word counts
  const sectionTexts = sections.map((s) => {
    const pText = Array.isArray(s.paragraphs) ? s.paragraphs.join(" ") : "";
    const bText = Array.isArray(s.bullets) ? s.bullets.join(" ") : "";
    const tipText = s.calloutTip || "";
    return `${s.heading || ""} ${pText} ${bText} ${tipText}`.trim();
  });

  const faqText = faqItems.map((f) => `${f.question} ${f.answer}`).join(" ");
  const fullBodyText = [
    excerpt,
    keyTakeaways.join(" "),
    sectionTexts.join(" "),
    faqText,
    safetyDisclaimer,
  ]
    .filter(Boolean)
    .join(" ");

  const wordCount = countWords(fullBodyText);
  const readingTimeMin = Math.max(1, Math.round(wordCount / 215));
  const fullTextWithTitle = `${title} ${seoTitle} ${metaDescription} ${fullBodyText}`;

  // Check 1: AdSense Content Depth (>= 900 words)
  const depthPassed = wordCount >= 900;

  // Check 2: AdSense Prohibited Policy Terms
  const matchedProhibited = ADSENSE_PROHIBITED_PATTERNS.filter((p) =>
    p.pattern.test(fullTextWithTitle)
  ).map((p) => p.label);
  const prohibitedPassed = matchedProhibited.length === 0;

  // Check 3: Editorial Title (non-clickbait, not ALL CAPS)
  const lettersOnly = title.replace(/[^a-zA-Z]/g, "");
  const uppercaseRatio =
    lettersOnly.length > 0
      ? lettersOnly.replace(/[^A-Z]/g, "").length / lettersOnly.length
      : 0;
  const hasClickbait = CLICKBAIT_TITLE_PATTERNS.some((rx) => rx.test(title) || rx.test(seoTitle));
  const editorialTitlePassed =
    title.length >= 20 && title.length <= 105 && uppercaseRatio < 0.65 && !hasClickbait;

  // Check 4: Pet-Care / Veterinary Informational Disclaimer
  const disclaimerPassed =
    safetyDisclaimer.length >= 45 &&
    /(vet|veterinarian|informational|educational|professional|guidance|medical)/i.test(
      safetyDisclaimer
    );

  // Check 5: Verified Source Citations (>= 2 valid HTTPS links)
  const citationsPassed = validCitations.length >= 2;

  // Check 6: Ad-Spacing & Scannable H2 Section Structure (>= 4 substantive H2s, avg >= 80 words)
  const validSections = sections.filter(
    (s) =>
      typeof s.heading === "string" &&
      s.heading.trim().length >= 5 &&
      Array.isArray(s.paragraphs) &&
      s.paragraphs.some((p) => typeof p === "string" && p.trim().length >= 30)
  );
  const sectionWordTotal = sectionTexts.reduce((acc, txt) => acc + countWords(txt), 0);
  const avgWordsPerSection =
    validSections.length > 0 ? Math.round(sectionWordTotal / validSections.length) : 0;
  const structurePassed = validSections.length >= 4 && avgWordsPerSection >= 80;

  // Check 7: SEO Title Length (30-60 chars)
  const seoTitleLen = seoTitle.length;
  const seoTitlePassed = seoTitleLen >= 30 && seoTitleLen <= 60;

  // Check 8: Meta Description Length (120-160 chars)
  const metaDescLen = metaDescription.length;
  const metaDescPassed = metaDescLen >= 120 && metaDescLen <= 160;

  // Check 9: Focus Keyword in Title or SEO Title
  const kwLower = focusKeyword.toLowerCase();
  const kwInTitlePassed =
    kwLower.length >= 3 &&
    (title.toLowerCase().includes(kwLower) || seoTitle.toLowerCase().includes(kwLower));

  // Check 10: Focus Keyword in Intro & Natural Density (0.25% - 3.2%)
  const openingText = `${excerpt} ${sectionTexts[0] || ""}`.toLowerCase();
  const kwInOpening = kwLower.length >= 3 && openingText.includes(kwLower);
  let kwOccurrences = 0;
  if (kwLower.length >= 3) {
    const escapedKw = kwLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = fullBodyText.toLowerCase().match(new RegExp(escapedKw, "g"));
    kwOccurrences = matches ? matches.length : 0;
  }
  const kwWords = Math.max(1, countWords(focusKeyword));
  const densityPct =
    wordCount > 0 ? Number((((kwOccurrences * kwWords) / wordCount) * 100).toFixed(2)) : 0;
  const kwDensityPassed = kwInOpening && densityPct >= 0.25 && densityPct <= 3.2;

  // Check 11: Clean SEO URL Slug
  const cleanSlugPassed =
    slug.length >= 3 && slug.length <= 85 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);

  // Check 12: Internal Marketplace Linking (>= 1 valid internal path)
  const internalLinksPassed = internalLinks.length >= 1;

  // Check 13: FAQPage Structured Data Readiness (>= 3 valid FAQs)
  const faqPassed = faqItems.length >= 3;

  // Check 14: Cover Image + Descriptive Alt Text
  const coverMediaPassed =
    isSafeHttpOrLocalAssetUrl(coverImageUrl) && coverImageAlt.length >= 15;

  const checks: ComplianceCheckItem[] = [
    // --- ADSENSE COMPLIANCE (6) ---
    {
      id: "adsense-original-depth",
      group: "adsense",
      label: "Substantive Original Content Depth",
      passed: depthPassed,
      currentValue: `${wordCount.toLocaleString()} words`,
      requirement: "At least 900 words",
      fixHint: "Expand your H2 sections with practical examples, checklists, and clear advice to exceed 900 words and avoid thin-content flags.",
    },
    {
      id: "adsense-prohibited-terms",
      group: "adsense",
      label: "AdSense Publisher Policy Safety",
      passed: prohibitedPassed,
      currentValue: prohibitedPassed ? "Clean" : matchedProhibited.join(", "),
      requirement: "Zero prohibited or unsafe policy triggers",
      fixHint: `Remove policy-violating phrasing (${matchedProhibited.join(", ") || "unsafe terms"}) to keep monetization safe.`,
    },
    {
      id: "adsense-title-editorial",
      group: "adsense",
      label: "Trustworthy Non-Clickbait Headline",
      passed: editorialTitlePassed,
      currentValue: `${title.length} chars`,
      requirement: "20–105 chars, sentence/title case, no sensational bait",
      fixHint: "Write a clear, informative headline without ALL CAPS shouting, multiple exclamation marks, or clickbait phrasing.",
    },
    {
      id: "adsense-safety-disclaimer",
      group: "adsense",
      label: "Pet-Care & Veterinary Safety Disclaimer",
      passed: disclaimerPassed,
      currentValue: safetyDisclaimer.length > 0 ? `${safetyDisclaimer.length} chars` : "Missing",
      requirement: "Informational / veterinary consultation notice (>= 45 chars)",
      fixHint: "Include an editorial safety disclaimer clarifying that the article is informational and not a substitute for licensed veterinary care.",
    },
    {
      id: "adsense-verified-sources",
      group: "adsense",
      label: "Verified Source Citations (E-E-A-T)",
      passed: citationsPassed,
      currentValue: `${validCitations.length} verified link(s)`,
      requirement: "At least 2 reputable external HTTPS references",
      fixHint: "Add at least 2 credible HTTPS reference sources (e.g., veterinary associations, ASPCA, official travel advisories) to strengthen authority.",
    },
    {
      id: "adsense-layout-structure",
      group: "adsense",
      label: "Ad-Friendly H2 Section Spacing",
      passed: structurePassed,
      currentValue: `${validSections.length} H2s · ${avgWordsPerSection}w avg`,
      requirement: "At least 4 H2 sections averaging >= 80 words each",
      fixHint: "Structure the article into at least 4 well-developed H2 sections with substantive paragraphs for clean readability and ad spacing.",
    },
    // --- TECHNICAL SEO (8) ---
    {
      id: "seo-title-length",
      group: "seo",
      label: "SEO Title Tag Length",
      passed: seoTitlePassed,
      currentValue: `${seoTitleLen} chars`,
      requirement: "30–60 characters for optimal Google SERP display",
      fixHint:
        seoTitleLen < 30
          ? "Lengthen the SEO Title to 30–60 characters with your main topic and benefit."
          : "Trim the SEO Title to 60 characters or fewer so Google does not truncate it.",
    },
    {
      id: "seo-meta-description",
      group: "seo",
      label: "Meta Description Snippet Length",
      passed: metaDescPassed,
      currentValue: `${metaDescLen} chars`,
      requirement: "120–160 characters for high search click-through rate",
      fixHint:
        metaDescLen < 120
          ? "Expand your meta description to 120–160 characters summarizing what pet parents will learn."
          : "Tighten your meta description to 160 characters or fewer so it displays cleanly.",
    },
    {
      id: "seo-focus-keyword-title",
      group: "seo",
      label: "Primary Focus Keyword in Title",
      passed: kwInTitlePassed,
      currentValue: focusKeyword || "Not set",
      requirement: "Exact focus keyword appears in Headline or SEO Title",
      fixHint: "Include your target focus keyword naturally in the article Title or SEO Title.",
    },
    {
      id: "seo-focus-keyword-density",
      group: "seo",
      label: "Intro Keyword Placement & Natural Density",
      passed: kwDensityPassed,
      currentValue: `${kwInOpening ? "In intro" : "Missing in intro"} · ${densityPct}%`,
      requirement: "Present in intro/opening section & 0.25%–3.2% natural density",
      fixHint: !kwInOpening
        ? "Mention the exact focus keyword naturally inside the excerpt or first section."
        : densityPct < 0.25
        ? "Weave the focus keyword naturally into 2–4 paragraphs across the article."
        : "Reduce repetitive use of the focus keyword to stay under 3.2% and prevent keyword stuffing.",
    },
    {
      id: "seo-clean-slug",
      group: "seo",
      label: "Clean Keyword-Rich URL Slug",
      passed: cleanSlugPassed,
      currentValue: `/blog/${slug || ""}`,
      requirement: "Lowercase hyphen-separated slug (3–85 chars)",
      fixHint: "Use only lowercase letters, numbers, and hyphens in the URL slug.",
    },
    {
      id: "seo-internal-links",
      group: "seo",
      label: "Internal Marketplace SEO Links",
      passed: internalLinksPassed,
      currentValue: `${internalLinks.length} internal link(s)`,
      requirement: "At least 1 internal link (e.g., /search, /guides, /become-a-sitter)",
      fixHint: "Add at least one internal link pointing readers to /search, /guides, or /become-a-sitter to drive bookings and pass SEO equity.",
    },
    {
      id: "seo-faq-schema",
      group: "seo",
      label: "FAQPage Rich Snippet Q&A",
      passed: faqPassed,
      currentValue: `${faqItems.length} FAQ item(s)`,
      requirement: "At least 3 complete Q&A items for Google FAQ schema",
      fixHint: "Add at least 3 helpful frequently asked questions with clear answers (>= 25 chars each).",
    },
    {
      id: "seo-cover-media",
      group: "seo",
      label: "Cover Image & Descriptive Alt Text",
      passed: coverMediaPassed,
      currentValue: coverImageUrl ? `Alt: ${coverImageAlt.length} chars` : "Missing image",
      requirement: "Valid cover image + descriptive alt text (>= 15 chars)",
      fixHint: "Select an editorial cover image and write descriptive alt text (>= 15 chars) for Google Images and OpenGraph cards.",
    },
  ];

  const adsenseChecks = checks.filter((c) => c.group === "adsense");
  const seoChecks = checks.filter((c) => c.group === "seo");
  const adsensePassedCount = adsenseChecks.filter((c) => c.passed).length;
  const seoPassedCount = seoChecks.filter((c) => c.passed).length;

  const adsenseScore = Math.round((adsensePassedCount / adsenseChecks.length) * 100);
  const seoScore = Math.round((seoPassedCount / seoChecks.length) * 100);
  const passedCount = adsensePassedCount + seoPassedCount;
  const totalCount = checks.length;
  const failedCount = totalCount - passedCount;
  const overallScore = Math.round((passedCount / totalCount) * 100);
  const gatePassed = failedCount === 0;

  return {
    adsenseScore,
    seoScore,
    overallScore,
    gatePassed,
    passedCount,
    totalCount,
    failedCount,
    wordCount,
    readingTimeMin,
    checks,
  };
}
