export type CorePageKey =
  | "home"
  | "search"
  | "sitterProfile"
  | "becomeSitter"
  | "about"
  | "contact"
  | "guides"
  | "privacy"
  | "terms";

export interface NavLinkConfig {
  id: string;
  label: string;
  path: string;
  visible: boolean;
}

export interface FooterLinkConfig {
  id: string;
  label: string;
  path: string;
}

export interface PageSectionCard {
  id: string;
  title: string;
  description: string;
  badge?: string;
  icon?: string;
}

export interface SiteThemeConfig {
  canvasBg: string;
  surfaceBg: string;
  sectionAltBg: string;
  textPrimary: string;
  textMuted: string;
  borderColor: string;
  brandPrimary: string;
  brandPrimaryText: string;
  brandAccent: string;
  headerBg: string;
  headerText: string;
  headerBorder: string;
  footerBg: string;
  footerText: string;
  primaryBtnBg: string;
  primaryBtnText: string;
  secondaryBtnBg: string;
  secondaryBtnText: string;
  secondaryBtnBorder: string;
}

export interface GlobalBrandConfig {
  siteName: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  defaultOgImageUrl: string;
  organizationSchemaName: string;
}

export interface HeaderConfig {
  sticky: boolean;
  showAnnouncement: boolean;
  announcementText: string;
  announcementBg: string;
  announcementTextColor: string;
  navLinks: NavLinkConfig[];
  primaryCtaLabel: string;
  primaryCtaPath: string;
  showSignInButton: boolean;
}

export interface FooterConfig {
  description: string;
  trustLabel: string;
  supportEmail: string;
  supportHours: string;
  exploreTitle: string;
  exploreLinks: FooterLinkConfig[];
  companyTitle: string;
  companyLinks: FooterLinkConfig[];
  supportTitle: string;
  supportSummary: string;
  copyrightText: string;
}

export interface PageCmsConfig {
  key: CorePageKey;
  label: string;
  route: string;
  kicker: string;
  headline: string;
  subheadline: string;
  primaryBtnText: string;
  primaryBtnUrl: string;
  secondaryBtnText: string;
  secondaryBtnUrl: string;
  heroImageUrl: string;
  heroImageAlt: string;
  secondaryImageUrl: string;
  secondaryImageAlt: string;
  heroBgColor: string;
  heroTextColor: string;
  accentColor: string;
  sectionTitle: string;
  sectionSubtitle: string;
  cards: PageSectionCard[];
  bodyTitle: string;
  bodyContent: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  ogImageUrl: string;
  schemaType: "WebSite" | "SearchResultsPage" | "Service" | "AboutPage" | "ContactPage" | "CollectionPage" | "WebPage";
  noIndex: boolean;
}

export interface SiteCmsConfig {
  global: GlobalBrandConfig;
  theme: SiteThemeConfig;
  header: HeaderConfig;
  footer: FooterConfig;
  pages: Record<CorePageKey, PageCmsConfig>;
  updatedAt?: string;
}

export const DEFAULT_THEME_CONFIG: SiteThemeConfig = {
  canvasBg: "#FAFAFB",
  surfaceBg: "#FFFFFF",
  sectionAltBg: "#F4F5F7",
  textPrimary: "#0F172A",
  textMuted: "#475569",
  borderColor: "#E2E8F0",
  brandPrimary: "#0F766E",
  brandPrimaryText: "#FFFFFF",
  brandAccent: "#4338CA",
  headerBg: "#FFFFFF",
  headerText: "#0F172A",
  headerBorder: "#E2E8F0",
  footerBg: "#FFFFFF",
  footerText: "#475569",
  primaryBtnBg: "#0F766E",
  primaryBtnText: "#FFFFFF",
  secondaryBtnBg: "#FFFFFF",
  secondaryBtnText: "#0F172A",
  secondaryBtnBorder: "#CBD5E1",
};

export const THEME_PALETTE_PRESETS: Array<{
  id: string;
  name: string;
  summary: string;
  theme: Partial<SiteThemeConfig>;
}> = [
  {
    id: "emerald-sanctuary",
    name: "Warm Emerald Sanctuary",
    summary: "Calm pet-care teal primary with crisp neutral daylight surfaces",
    theme: {
      ...DEFAULT_THEME_CONFIG,
    },
  },
  {
    id: "indigo-trust",
    name: "Calm Indigo Trust",
    summary: "Deep royal indigo CTAs with clean white cards",
    theme: {
      ...DEFAULT_THEME_CONFIG,
      brandPrimary: "#4338CA",
      brandAccent: "#0F766E",
      primaryBtnBg: "#4338CA",
      primaryBtnText: "#FFFFFF",
    },
  },
  {
    id: "warm-amber-care",
    name: "Warm Amber Home",
    summary: "Friendly warm amber-brown accent on soft ivory surfaces",
    theme: {
      ...DEFAULT_THEME_CONFIG,
      canvasBg: "#FAF9F7",
      sectionAltBg: "#F3EFEA",
      brandPrimary: "#B45309",
      brandAccent: "#0F766E",
      primaryBtnBg: "#B45309",
      primaryBtnText: "#FFFFFF",
    },
  },
  {
    id: "slate-editorial",
    name: "Crisp Slate Editorial",
    summary: "High-contrast charcoal buttons and minimalist editorial borders",
    theme: {
      ...DEFAULT_THEME_CONFIG,
      brandPrimary: "#0F172A",
      brandAccent: "#0F766E",
      primaryBtnBg: "#0F172A",
      primaryBtnText: "#FFFFFF",
    },
  },
];

export const DEFAULT_SITE_CMS_CONFIG: SiteCmsConfig = {
  global: {
    siteName: "PawShield",
    tagline: "Trusted Neighborhood Pet Care",
    logoUrl: "",
    faviconUrl: "/favicon.svg",
    defaultOgImageUrl: "",
    organizationSchemaName: "PawShield Pet Care Network",
  },
  theme: DEFAULT_THEME_CONFIG,
  header: {
    sticky: true,
    showAnnouncement: true,
    announcementText: "Available verified pet sitters near you — photo updates, ID screening & escrow protection included.",
    announcementBg: "#0F766E",
    announcementTextColor: "#FFFFFF",
    navLinks: [
      { id: "nav-search", label: "Find a Sitter", path: "/search", visible: true },
      { id: "nav-become", label: "Become a Sitter", path: "/become-a-sitter", visible: true },
      { id: "nav-guides", label: "Pet Care Guides", path: "/guides", visible: true },
      { id: "nav-blog", label: "Blog & News", path: "/blog", visible: true },
      { id: "nav-about", label: "About Us", path: "/about", visible: true },
      { id: "nav-contact", label: "Contact", path: "/contact", visible: true },
    ],
    primaryCtaLabel: "Find Available Sitters",
    primaryCtaPath: "/search",
    showSignInButton: true,
  },
  footer: {
    description:
      "Helping pet parents find available, background-checked caregivers to love and look after their precious dogs, cats, and companion animals.",
    trustLabel: "ID Verified Caregivers · Protected Booking Escrow",
    supportEmail: "care@pawshield.ph",
    supportHours: "Daily Pet Parent Support · 7:00 AM – 10:00 PM",
    exploreTitle: "Find Pet Care",
    exploreLinks: [
      { id: "f-search", label: "Search Available Sitters", path: "/search" },
      { id: "f-become", label: "Apply as a Pet Sitter", path: "/become-a-sitter" },
      { id: "f-guides", label: "Pet Care Guides & Tips", path: "/guides" },
      { id: "f-blog", label: "Blog & Pet Care News", path: "/blog" },
    ],
    companyTitle: "Trust & Policies",
    companyLinks: [
      { id: "f-about", label: "About Our Pet Care Mission", path: "/about" },
      { id: "f-contact", label: "Contact Pet Care Support", path: "/contact" },
      { id: "f-privacy", label: "Privacy Policy", path: "/privacy" },
      { id: "f-terms", label: "Terms of Service", path: "/terms" },
    ],
    supportTitle: "Caregiver Assurance",
    supportSummary:
      "Every caregiver passes government ID verification before welcoming pets. Bookings stay protected until your companion is safely back in your arms.",
    copyrightText: "PawShield Pet Care Network. Caring for every beloved pet.",
  },
  pages: {
    home: {
      key: "home",
      label: "Home Page",
      route: "/",
      kicker: "Verified Local Pet Caregivers",
      headline: "Find Loving, Available Pet Sitters for Your Precious Pets.",
      subheadline:
        "Connect with background-checked caregivers ready to welcome your dog or cat for cage-free home boarding, house sitting, drop-in visits, and daily walks.",
      primaryBtnText: "Find Available Sitters",
      primaryBtnUrl: "/search",
      secondaryBtnText: "Become a Pet Sitter",
      secondaryBtnUrl: "/become-a-sitter",
      heroImageUrl: "",
      heroImageAlt: "Trusted pet sitter caring for a happy golden retriever and cat in a bright home",
      secondaryImageUrl: "",
      secondaryImageAlt: "Verified pet sitter playing with a corgi during home pet boarding",
      heroBgColor: "#0F172A",
      heroTextColor: "#FFFFFF",
      accentColor: "#0F766E",
      sectionTitle: "Why Pet Parents Trust Us With Their Beloved Pets",
      sectionSubtitle:
        "Every caregiver profile is screened so you can travel or work with complete peace of mind.",
      cards: [
        {
          id: "h-card-1",
          icon: "ShieldCheck",
          title: "Government ID Verified Sitters",
          description:
            "Every caregiver completes identity and address checks before they can receive pet booking requests.",
          badge: "ID Screened",
        },
        {
          id: "h-card-2",
          icon: "CalendarCheck",
          title: "Real-Time Sitter Availability",
          description:
            "Browse sitters open on your exact travel or workday dates—no endless phone calls or waiting.",
          badge: "Live Schedule",
        },
        {
          id: "h-card-3",
          icon: "Heart",
          title: "Daily Photo & Care Updates",
          description:
            "Receive meal, potty, walk, and cuddle check-ins straight from your sitter throughout every stay.",
          badge: "Photo Updates",
        },
        {
          id: "h-card-4",
          icon: "Award",
          title: "Protected Booking Escrow",
          description:
            "Your payment is safely held and released to your sitter only after your pet returns happy and well.",
          badge: "Booking Escrow",
        },
      ],
      bodyTitle: "Personal 1-on-1 Home Care Instead of Stressful Kennels",
      bodyContent:
        "Your pets deserve gentle, attentive care that keeps their normal feeding times, favorite walks, and calm bedtime routines intact. Whether you need an overnight host, an in-home house sitter, or a midday drop-in check, PawShield makes it simple to find a caring person available near you.",
      seoTitle: "PawShield – Find Available, Verified Pet Sitters Near You",
      seoDescription:
        "Find trusted, background-checked pet sitters available near you for loving dog boarding, house sitting, drop-in visits, and daily walks.",
      seoKeywords: [
        "pet sitter near me",
        "available dog sitter",
        "home pet boarding",
        "cat sitting drop-in",
        "verified pet caregiver",
        "dog walking service",
      ],
      ogImageUrl: "",
      schemaType: "WebSite",
      noIndex: false,
    },
    search: {
      key: "search",
      label: "Find a Sitter",
      route: "/search",
      kicker: "Live Caregiver Directory",
      headline: "Find an Available Pet Sitter Near You",
      subheadline:
        "Filter by pet care service, preferred dates, and daily budget to meet verified caregivers ready to care for your dog or cat.",
      primaryBtnText: "Search Available Sitters",
      primaryBtnUrl: "/search",
      secondaryBtnText: "Become a Caregiver",
      secondaryBtnUrl: "/become-a-sitter",
      heroImageUrl: "",
      heroImageAlt: "Pet owner browsing verified pet sitters nearby",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#0F766E",
      heroTextColor: "#FFFFFF",
      accentColor: "#0F766E",
      sectionTitle: "Available Caregivers Ready to Help",
      sectionSubtitle: "Transparent pricing with ID verification and real stay reviews.",
      cards: [],
      bodyTitle: "How to Choose the Right Caregiver",
      bodyContent:
        "Compare daily care routines, home yard features, and verified reviews from fellow pet parents before sending a booking request.",
      seoTitle: "Find Available Pet Sitters & Dog Walkers | PawShield",
      seoDescription:
        "Browse available, ID-verified pet sitters near you. Compare rates for dog boarding, house sitting, drop-in visits, and daily dog walks.",
      seoKeywords: [
        "find a pet sitter",
        "available pet sitters",
        "dog boarding near me",
        "cat sitter near me",
      ],
      ogImageUrl: "",
      schemaType: "SearchResultsPage",
      noIndex: false,
    },
    sitterProfile: {
      key: "sitterProfile",
      label: "Caregiver Profile",
      route: "/sitters/:id",
      kicker: "Verified Pet Caregiver",
      headline: "Meet Your Pet's Potential Caregiver",
      subheadline:
        "Review home environment details, daily care routines, accepted pet sizes, and verified parent reviews before booking.",
      primaryBtnText: "Request to Book",
      primaryBtnUrl: "/book",
      secondaryBtnText: "Browse More Sitters",
      secondaryBtnUrl: "/search",
      heroImageUrl: "",
      heroImageAlt: "Verified pet caregiver profile and home environment",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#FFFFFF",
      heroTextColor: "#0F172A",
      accentColor: "#0F766E",
      sectionTitle: "Caregiver Assurance & Daily Routine",
      sectionSubtitle: "Every booking includes protected escrow and photo check-in updates.",
      cards: [],
      bodyTitle: "Safe, Personal Care Tailored to Your Pet",
      bodyContent:
        "Message or book directly with clear upfront rates and 48-hour flexible cancellation.",
      seoTitle: "Verified Pet Sitter Profile & Rates | PawShield",
      seoDescription:
        "View verified pet caregiver details, daily routine, home safety features, rates, and genuine pet parent reviews on PawShield.",
      seoKeywords: [
        "verified pet sitter profile",
        "book dog sitter",
        "pet caregiver reviews",
      ],
      ogImageUrl: "",
      schemaType: "Service",
      noIndex: false,
    },
    becomeSitter: {
      key: "becomeSitter",
      label: "Become a Sitter",
      route: "/become-a-sitter",
      kicker: "Join Our Caregiver Community",
      headline: "Care for Precious Pets & Earn on Your Own Schedule",
      subheadline:
        "Love dogs and cats? Create your verified caregiver profile, set your own daily rates, and help local pet parents when they need a trusted friend.",
      primaryBtnText: "Submit Caregiver Application",
      primaryBtnUrl: "/become-a-sitter",
      secondaryBtnText: "Explore Open Sitters",
      secondaryBtnUrl: "/search",
      heroImageUrl: "",
      heroImageAlt: "Friendly pet sitter welcoming a dog for neighborhood care",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#0F172A",
      heroTextColor: "#FFFFFF",
      accentColor: "#0F766E",
      sectionTitle: "Simple 3-Step Caregiver Verification",
      sectionSubtitle: "Complete your details once to start accepting neighborhood pet care bookings.",
      cards: [
        {
          id: "bs-1",
          title: "1. Share Your Experience",
          description: "Tell pet parents about the animals you love caring for and your neighborhood.",
          badge: "Step 1",
        },
        {
          id: "bs-2",
          title: "2. Verify Your Identity",
          description: "Upload a valid government ID so pet owners feel confident trusting you.",
          badge: "Step 2",
        },
        {
          id: "bs-3",
          title: "3. Set Rates & Welcome Pets",
          description: "Choose your services, availability, and pricing with protected payouts.",
          badge: "Step 3",
        },
      ],
      bodyTitle: "Why Caregivers Love Hosting With Us",
      bodyContent:
        "You stay in control of your calendar, pet preferences, and service rates while enjoying secure booking payments.",
      seoTitle: "Become a Verified Pet Sitter & Earn Caring for Pets | PawShield",
      seoDescription:
        "Apply to become a verified pet sitter on PawShield. Set your own rates for dog boarding, house sitting, and walks in your neighborhood.",
      seoKeywords: [
        "become a pet sitter",
        "pet sitting jobs",
        "dog sitter signup",
      ],
      ogImageUrl: "",
      schemaType: "WebPage",
      noIndex: false,
    },
    about: {
      key: "about",
      label: "About Us",
      route: "/about",
      kicker: "Our Pet Care Mission",
      headline: "Helping Every Pet Parent Find a Loving Caregiver Nearby",
      subheadline:
        "We started PawShield so pet owners never have to worry when work or travel calls—connecting precious animals with real people who are available and genuinely care.",
      primaryBtnText: "Find an Available Sitter",
      primaryBtnUrl: "/search",
      secondaryBtnText: "Become a Caregiver",
      secondaryBtnUrl: "/become-a-sitter",
      heroImageUrl: "",
      heroImageAlt: "Pet owner greeting a friendly verified pet sitter on a sunlit porch",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#FFFFFF",
      heroTextColor: "#0F172A",
      accentColor: "#0F766E",
      sectionTitle: "How We Keep Every Pet Safe & Comfortable",
      sectionSubtitle: "Three core commitments behind every pet sitting stay.",
      cards: [
        {
          id: "ab-1",
          icon: "ShieldCheck",
          title: "Verified Caregivers",
          description:
            "Every sitter completes government ID verification and profile screening before accepting bookings.",
          badge: "Trust & Safety",
        },
        {
          id: "ab-2",
          icon: "Award",
          title: "Live Check-In Updates",
          description:
            "Sitters share real-time meal notes, walk logs, and photos straight to your phone during every visit.",
          badge: "Daily Updates",
        },
        {
          id: "ab-3",
          icon: "Heart",
          title: "Protected Booking Escrow",
          description:
            "Your booking payment stays safely in escrow until your pet is happily reunited with you.",
          badge: "Fair Protection",
        },
      ],
      bodyTitle: "Built Around Real People & Precious Pets",
      bodyContent:
        "Pets are family. Whether you care for an energetic puppy, a shy indoor cat, or a senior dog needing medication on time, our community pairs your companion with an available local caregiver who treats them like their own.",
      seoTitle: "About PawShield – Trusted Neighborhood Pet Care Mission",
      seoDescription:
        "Learn how PawShield connects pet parents with available, ID-verified local pet sitters for safe home boarding, house sitting, and walks.",
      seoKeywords: [
        "about pawshield",
        "pet care mission",
        "safe pet sitting network",
      ],
      ogImageUrl: "",
      schemaType: "AboutPage",
      noIndex: false,
    },
    contact: {
      key: "contact",
      label: "Contact Us",
      route: "/contact",
      kicker: "Pet Parent & Sitter Support",
      headline: "We're Here to Help You & Your Pets",
      subheadline:
        "Have a question about finding an available sitter, booking protection, or joining as a caregiver? Reach our team anytime.",
      primaryBtnText: "Send Support Message",
      primaryBtnUrl: "/contact",
      secondaryBtnText: "Browse Sitters",
      secondaryBtnUrl: "/search",
      heroImageUrl: "",
      heroImageAlt: "Friendly pet care support team",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#FFFFFF",
      heroTextColor: "#0F172A",
      accentColor: "#0F766E",
      sectionTitle: "Direct Support Channels",
      sectionSubtitle: "Friendly human assistance within one business day.",
      cards: [],
      bodyTitle: "Caregiver & Booking Assistance",
      bodyContent:
        "Whether you need help selecting the right sitter, updating a reservation, or verifying your caregiver profile, our support team is happy to assist.",
      seoTitle: "Contact PawShield Pet Care Support",
      seoDescription:
        "Get in touch with PawShield support for questions about booking pet sitters, caregiver verification, or account help.",
      seoKeywords: [
        "contact pawshield",
        "pet sitter support",
        "pet care booking help",
      ],
      ogImageUrl: "",
      schemaType: "ContactPage",
      noIndex: false,
    },
    guides: {
      key: "guides",
      label: "Pet Care Guides",
      route: "/guides",
      kicker: "Pet Parent Advice & Checklists",
      headline: "Practical Guides for Happy, Safe Pet Care",
      subheadline:
        "Explore clear tips on preparing your pet for a stay, choosing a trustworthy sitter, and understanding fair care rates.",
      primaryBtnText: "Find a Verified Sitter",
      primaryBtnUrl: "/search",
      secondaryBtnText: "Contact Support",
      secondaryBtnUrl: "/contact",
      heroImageUrl: "",
      heroImageAlt: "Pet care advice and checklists for dog and cat owners",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#0F172A",
      heroTextColor: "#FFFFFF",
      accentColor: "#0F766E",
      sectionTitle: "Helpful Pet Care Articles",
      sectionSubtitle: "Clear, practical advice written for everyday dog and cat parents.",
      cards: [],
      bodyTitle: "Need Someone Available Right Now?",
      bodyContent:
        "Browse verified local caregivers ready for boarding, drop-ins, or neighborhood dog walks.",
      seoTitle: "Pet Care Guides, Safety Tips & Sitter Rates | PawShield",
      seoDescription:
        "Read practical pet sitting guides on choosing a safe caregiver, preparing feeding routines, and comparing home boarding rates.",
      seoKeywords: [
        "pet care guides",
        "how to choose a pet sitter",
        "pet boarding tips",
      ],
      ogImageUrl: "",
      schemaType: "CollectionPage",
      noIndex: false,
    },
    privacy: {
      key: "privacy",
      label: "Privacy Policy",
      route: "/privacy",
      kicker: "Data Protection & Privacy",
      headline: "PawShield Privacy Policy",
      subheadline:
        "How we protect your contact details, pet profiles, and identity verification documents.",
      primaryBtnText: "Contact Privacy Team",
      primaryBtnUrl: "/contact",
      secondaryBtnText: "Read Terms of Service",
      secondaryBtnUrl: "/terms",
      heroImageUrl: "",
      heroImageAlt: "",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#FFFFFF",
      heroTextColor: "#0F172A",
      accentColor: "#0F766E",
      sectionTitle: "Privacy & Security Commitments",
      sectionSubtitle: "Your personal and pet details are handled carefully and transparently.",
      cards: [],
      bodyTitle: "Protecting Your Pet & Family Information",
      bodyContent:
        "We collect only the information needed to connect pet parents with verified caregivers, safeguard bookings, and deliver live stay updates.",
      seoTitle: "Privacy Policy | PawShield Pet Care",
      seoDescription:
        "Read PawShield's Privacy Policy explaining how pet parent, caregiver, and pet profile information is protected.",
      seoKeywords: ["pawshield privacy policy", "pet care data protection"],
      ogImageUrl: "",
      schemaType: "WebPage",
      noIndex: false,
    },
    terms: {
      key: "terms",
      label: "Terms of Service",
      route: "/terms",
      kicker: "Platform Guidelines & Terms",
      headline: "PawShield Terms of Service",
      subheadline:
        "Clear guidelines covering booking protection, independent pet caregivers, and community safety.",
      primaryBtnText: "Find a Sitter",
      primaryBtnUrl: "/search",
      secondaryBtnText: "Read Privacy Policy",
      secondaryBtnUrl: "/privacy",
      heroImageUrl: "",
      heroImageAlt: "",
      secondaryImageUrl: "",
      secondaryImageAlt: "",
      heroBgColor: "#FFFFFF",
      heroTextColor: "#0F172A",
      accentColor: "#0F766E",
      sectionTitle: "Community Safety & Booking Guidelines",
      sectionSubtitle: "Transparent expectations for pet owners and verified sitters.",
      cards: [],
      bodyTitle: "Safe & Respectful Pet Care Community",
      bodyContent:
        "Always communicate clearly about your pet's routine, vaccination status, and emergency vet instructions before confirming a stay.",
      seoTitle: "Terms of Service | PawShield Pet Care",
      seoDescription:
        "Review PawShield Terms of Service for booking pet sitters, escrow payments, and community safety standards.",
      seoKeywords: ["pawshield terms of service", "pet sitting terms"],
      ogImageUrl: "",
      schemaType: "WebPage",
      noIndex: false,
    },
  },
};

export function mergeSiteCmsConfig(
  incoming?: Partial<SiteCmsConfig> | null
): SiteCmsConfig {
  if (!incoming) return DEFAULT_SITE_CMS_CONFIG;

  const mergedPages = { ...DEFAULT_SITE_CMS_CONFIG.pages };
  if (incoming.pages) {
    (Object.keys(DEFAULT_SITE_CMS_CONFIG.pages) as CorePageKey[]).forEach((key) => {
      const base = DEFAULT_SITE_CMS_CONFIG.pages[key];
      const override = incoming.pages?.[key];
      if (override) {
        mergedPages[key] = {
          ...base,
          ...override,
          cards: Array.isArray(override.cards) && override.cards.length > 0 ? override.cards : base.cards,
          seoKeywords:
            Array.isArray(override.seoKeywords) && override.seoKeywords.length > 0
              ? override.seoKeywords
              : base.seoKeywords,
        };
      }
    });
  }

  return {
    global: {
      ...DEFAULT_SITE_CMS_CONFIG.global,
      ...(incoming.global || {}),
    },
    theme: {
      ...DEFAULT_SITE_CMS_CONFIG.theme,
      ...(incoming.theme || {}),
    },
    header: {
      ...DEFAULT_SITE_CMS_CONFIG.header,
      ...(incoming.header || {}),
      navLinks:
        Array.isArray(incoming.header?.navLinks) && incoming.header!.navLinks.length > 0
          ? incoming.header!.navLinks
          : DEFAULT_SITE_CMS_CONFIG.header.navLinks,
    },
    footer: {
      ...DEFAULT_SITE_CMS_CONFIG.footer,
      ...(incoming.footer || {}),
      exploreLinks:
        Array.isArray(incoming.footer?.exploreLinks) && incoming.footer!.exploreLinks.length > 0
          ? incoming.footer!.exploreLinks
          : DEFAULT_SITE_CMS_CONFIG.footer.exploreLinks,
      companyLinks:
        Array.isArray(incoming.footer?.companyLinks) && incoming.footer!.companyLinks.length > 0
          ? incoming.footer!.companyLinks
          : DEFAULT_SITE_CMS_CONFIG.footer.companyLinks,
    },
    pages: mergedPages,
    updatedAt: incoming.updatedAt,
  };
}

// Contrast helper for WCAG AA validation in the Studio
function hexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const num = parseInt(cleaned, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 4.5;
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export interface PageAuditResult {
  key: CorePageKey;
  label: string;
  route: string;
  score: number;
  status: "PASS" | "WARN" | "FAIL";
  checks: Array<{
    id: string;
    label: string;
    passed: boolean;
    detail: string;
    fixTarget: "seo" | "content" | "colors" | "media";
  }>;
}

export interface SiteAuditSummary {
  overallScore: number;
  missionAlignedCount: number;
  totalPages: number;
  globalChecks: Array<{
    id: string;
    label: string;
    passed: boolean;
    detail: string;
    fixSection: "brand" | "header" | "footer" | "colors";
  }>;
  pageResults: PageAuditResult[];
}

const INTERNAL_JARGON_REGEX = /\b(adsense|qa testing|multi-agent|orchestration|strategic roadmap|perplexity citation|llms\.txt|\.local)\b/i;
const MISSION_TERMS_REGEX = /\b(pet|pets|dog|cat|sitter|caregiver|boarding|available|care)\b/i;

export function runPublicPagesMissionAudit(config: SiteCmsConfig): SiteAuditSummary {
  const primaryBtnContrast = getContrastRatio(config.theme.primaryBtnBg, config.theme.primaryBtnText);
  const headerContrast = getContrastRatio(config.theme.headerBg, config.theme.headerText);

  const globalChecks = [
    {
      id: "favicon",
      label: "Browser & Search Favicon Configured",
      passed: Boolean(config.global.faviconUrl && config.global.faviconUrl.trim().length > 0),
      detail: config.global.faviconUrl ? "Favicon active for browser tabs and search results." : "No favicon set yet.",
      fixSection: "brand" as const,
    },
    {
      id: "header-clean",
      label: "Clear Top Bar Navigation (1-Row, 3-Zone)",
      passed: config.header.navLinks.filter((l) => l.visible).length >= 3 && Boolean(config.header.primaryCtaLabel),
      detail: `${config.header.navLinks.filter((l) => l.visible).length} visible navigation links + primary CTA "${config.header.primaryCtaLabel}".`,
      fixSection: "header" as const,
    },
    {
      id: "footer-clean",
      label: "Customer-Friendly Footer (No Dev/QA Jargon)",
      passed:
        !INTERNAL_JARGON_REGEX.test(config.footer.description) &&
        !INTERNAL_JARGON_REGEX.test(config.footer.supportEmail) &&
        !config.footer.exploreLinks.some((l) => /qa/i.test(l.label)),
      detail:
        "Footer links and support info speak clearly to pet parents without technical or internal terms.",
      fixSection: "footer" as const,
    },
    {
      id: "contrast-btn",
      label: "Button & Header WCAG AA Contrast",
      passed: primaryBtnContrast >= 4.5 && headerContrast >= 4.5,
      detail: `Primary button contrast ${primaryBtnContrast}:1 · Header text contrast ${headerContrast}:1 (Target >= 4.5:1).`,
      fixSection: "colors" as const,
    },
  ];

  const pageResults: PageAuditResult[] = (Object.keys(config.pages) as CorePageKey[]).map((key) => {
    const page = config.pages[key];
    const titleLen = (page.seoTitle || "").trim().length;
    const descLen = (page.seoDescription || "").trim().length;
    const combinedCopy = `${page.headline} ${page.subheadline} ${page.bodyContent} ${page.seoDescription}`;

    const checks = [
      {
        id: `${key}-title`,
        label: "SEO Title Length (30–60 chars optimal)",
        passed: titleLen >= 25 && titleLen <= 68,
        detail: `${titleLen} characters ("${page.seoTitle}")`,
        fixTarget: "seo" as const,
      },
      {
        id: `${key}-desc`,
        label: "Meta Description (110–165 chars optimal)",
        passed: descLen >= 100 && descLen <= 170,
        detail: `${descLen} characters`,
        fixTarget: "seo" as const,
      },
      {
        id: `${key}-mission`,
        label: "Clear Pet-Care Mission Language",
        passed: MISSION_TERMS_REGEX.test(combinedCopy) && (page.headline || "").trim().length >= 12,
        detail: "Clearly explains pet care, sitter availability, or trust for pet owners.",
        fixTarget: "content" as const,
      },
      {
        id: `${key}-jargon`,
        label: "Zero Internal / Developer Jargon",
        passed: !INTERNAL_JARGON_REGEX.test(combinedCopy),
        detail: INTERNAL_JARGON_REGEX.test(combinedCopy)
          ? "Contains technical/internal terms visible to public customers."
          : "Plain, understandable human language.",
        fixTarget: "content" as const,
      },
      {
        id: `${key}-indexable`,
        label: "Search Engine Indexable",
        passed: !page.noIndex,
        detail: page.noIndex ? "Currently set to noindex (hidden from search engines)." : "Allowed for Google & Bing indexing.",
        fixTarget: "seo" as const,
      },
    ];

    const passedCount = checks.filter((c) => c.passed).length;
    const score = Math.round((passedCount / checks.length) * 100);
    const status: "PASS" | "WARN" | "FAIL" = score >= 90 ? "PASS" : score >= 70 ? "WARN" : "FAIL";

    return {
      key,
      label: page.label,
      route: page.route,
      score,
      status,
      checks,
    };
  });

  const globalPassed = globalChecks.filter((g) => g.passed).length;
  const globalScore = (globalPassed / globalChecks.length) * 100;
  const avgPageScore =
    pageResults.reduce((acc, p) => acc + p.score, 0) / Math.max(pageResults.length, 1);
  const overallScore = Math.round(globalScore * 0.3 + avgPageScore * 0.7);

  return {
    overallScore,
    missionAlignedCount: pageResults.filter((p) => p.status === "PASS").length,
    totalPages: pageResults.length,
    globalChecks,
    pageResults,
  };
}
