export type PromoDiscountType = "PERCENTAGE" | "FIXED";
export type PromoStatus = "ACTIVE" | "PAUSED" | "ARCHIVED";
export type PromoAudience =
  | "ALL_VISITORS"
  | "NEW_GUESTS"
  | "NEW_REGISTERED_NO_BOOKINGS"
  | "RETURNING_USERS";

export type PromoEventType =
  | "IMPRESSION"
  | "CLAIM"
  | "BANNER_CLICK"
  | "PAGE_VIEW"
  | "DISMISS";

export interface PromoCreativeConfig {
  eyebrow: string;
  headlineHighlight: string;
  headlineMain: string;
  description: string;
  codeBadgeText: string;
  ctaLabel: string;
  ctaUrl: string;
  termsText: string;
  heroImageUrl: string;
  accentColor: string;
  ctaColor: string;
  bannerText: string;
  bannerCtaLabel: string;
  emailPromptLabel: string;
  emailPlaceholder: string;
}

export interface PromoTriggerConfig {
  audience: PromoAudience;
  delaySeconds: number;
  scrollPercent: number;
  exitIntent: boolean;
  allowedRoutes: string[]; // e.g. ["/", "/search", "/guides", "/blog"] or ["*"]
  frequencyDays: number; // 0 = once per session, >0 = once every N days
}

export interface PromoCampaign {
  id: number;
  code: string;
  slug: string;
  name: string;
  status: PromoStatus;
  discountType: PromoDiscountType;
  discountValue: number; // percentage (1-95) OR fixed PHP pesos (stored in cents in DB, exposed as PHP pesos or cents cleanly)
  maxDiscountPhp: number | null;
  minBookingPhp: number;
  eligibleModalities: string[]; // empty = all modalities
  firstBookingOnly: boolean;
  maxTotalUses: number | null;
  maxUsesPerUser: number;
  currentUses: number;
  startsAt: string;
  expiresAt: string | null;
  showPopup: boolean;
  showBanner: boolean;
  showLandingPage: boolean;
  autoApplyOnClaim: boolean;
  collectEmailInPopup: boolean;
  creative: PromoCreativeConfig;
  triggers: PromoTriggerConfig;
  createdAt: string;
  updatedAt: string;
  computedState?: "ACTIVE" | "SCHEDULED" | "EXPIRING_SOON" | "EXPIRED" | "PAUSED" | "EXHAUSTED" | "ARCHIVED";
}

export interface PromoCodeValidationResult {
  valid: boolean;
  code: string;
  codeType: "PROMO" | "REFERRAL";
  label: string;
  description: string;
  discountType: PromoDiscountType;
  discountValue: number;
  discountCents: number;
  originalTotalCents: number;
  finalTotalCents: number;
  promoCampaignId?: number | null;
  referrerUserId?: number | null;
  referrerName?: string | null;
  error?: string;
}

export interface PromoRedemptionRecord {
  id: number;
  bookingId: number | null;
  userId: number | null;
  userName: string;
  userEmail: string;
  promoCampaignId: number | null;
  codeUsed: string;
  codeType: "PROMO" | "REFERRAL";
  originalTotalCents: number;
  discountCents: number;
  finalTotalCents: number;
  createdAt: string;
}

export interface PromoCampaignFunnelRow {
  campaignId: number;
  code: string;
  name: string;
  status: string;
  impressions: number;
  bannerClicks: number;
  pageViews: number;
  claims: number;
  dismissals: number;
  redemptions: number;
  conversionRatePct: number;
  totalDiscountCents: number;
  influencedRevenueCents: number;
}

export interface PromoAnalyticsSummary {
  kpis: {
    activeCampaignsCount: number;
    totalImpressions: number;
    totalClaims: number;
    totalRedemptions: number;
    referralRedemptions: number;
    claimToBookingRatePct: number;
    totalDiscountGrantedCents: number;
    influencedRevenueCents: number;
  };
  campaignBreakdown: PromoCampaignFunnelRow[];
  dailySeries: Array<{
    date: string;
    impressions: number;
    claims: number;
    redemptions: number;
    discountPhp: number;
  }>;
  recentRedemptions: PromoRedemptionRecord[];
}

export type EmailAutomationTriggerType = "INSTANT_WELCOME" | "RETURN_REMINDER";

export interface EmailAutomationStep {
  id: number;
  stepKey: string;
  title: string;
  triggerType: EmailAutomationTriggerType;
  delayHours: number;
  subjectTemplate: string;
  preheader: string;
  bodyTemplate: string;
  ctaLabel: string;
  ctaPath: string;
  attachedPromoCode: string;
  skipIfBooked: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  sentCount?: number;
  clickedCount?: number;
  queuedCount?: number;
  failedCount?: number;
}

export interface MarketingSubscriber {
  id: number;
  email: string;
  name: string;
  status: "SUBSCRIBED" | "UNSUBSCRIBED";
  source: "PROMO_POPUP" | "FOOTER_FORM" | "PROMO_PAGE" | "MANUAL";
  promoCodeClaimed: string;
  userId: number | null;
  convertedBookingId: number | null;
  emailsSentCount: number;
  totalClicks: number;
  lastEmailedAt: string | null;
  createdAt: string;
}

export interface EmailAutomationDelivery {
  id: number;
  subscriberId: number;
  stepId: number | null;
  stepTitle: string;
  triggerType: string;
  recipientEmail: string;
  subject: string;
  promoCode: string;
  status: "QUEUED" | "SENT" | "FAILED" | "SKIPPED";
  scheduledFor: string;
  sentAt: string | null;
  clickedAt: string | null;
  clickCount: number;
  errorMessage: string | null;
  smtpMessageId: string | null;
  createdAt: string;
}

export interface EmailAutomationDashboardPayload {
  kpis: {
    totalSubscribers: number;
    activeSubscribers: number;
    unsubscribedCount: number;
    totalEmailsSent: number;
    queuedEmails: number;
    failedEmails: number;
    deliveryRatePct: number;
    totalClicks: number;
    clickThroughRatePct: number;
    convertedSubscribers: number;
  };
  steps: EmailAutomationStep[];
  subscribers: MarketingSubscriber[];
  deliveries: EmailAutomationDelivery[];
  smtpReady: boolean;
  smtpUserEmail: string;
}

export const DEFAULT_PROMO_HERO_IMAGES = [
  {
    label: "Cozy Smiling Puppy (Popup Default)",
    url: "/src/assets/images/promo_popup_happy_puppy_1796735491311.jpg",
  },
  {
    label: "Pet Sitter & Golden Retriever (Offers Page)",
    url: "/src/assets/images/promo_offers_pet_sitter_1796735491159.jpg",
  },
];

export const DEFAULT_PROMO_CREATIVE: PromoCreativeConfig = {
  eyebrow: "LIMITED-TIME OFFER",
  headlineHighlight: "50% off",
  headlineMain: "your first service",
  description:
    "Save 50% (up to ₱350) on your first booking — boarding, house sitting, drop-ins, dog walking, and more.",
  codeBadgeText: "auto-applied at checkout",
  ctaLabel: "Get Started",
  ctaUrl: "/search",
  termsText: "Offer valid for 30 days. New customers only. One code per booking. Terms apply.",
  heroImageUrl: "/src/assets/images/promo_popup_happy_puppy_1796735491311.jpg",
  accentColor: "#059669",
  ctaColor: "#2563EB",
  bannerText: "Limited-time welcome offer: Save 50% (up to ₱350) on your first pet care booking",
  bannerCtaLabel: "Claim Offer",
  emailPromptLabel: "Send this code to my email & unlock return offers (optional)",
  emailPlaceholder: "you@example.com",
};

export const DEFAULT_PROMO_TRIGGERS: PromoTriggerConfig = {
  audience: "NEW_GUESTS",
  delaySeconds: 10,
  scrollPercent: 0,
  exitIntent: true,
  allowedRoutes: ["/", "/search", "/guides", "/blog"],
  frequencyDays: 3,
};

export const ALL_SERVICE_MODALITIES = [
  { value: "BOARDING", label: "Pet Boarding" },
  { value: "HOUSE_SITTING", label: "House Sitting" },
  { value: "DROP_IN", label: "Drop-In Visits" },
  { value: "DAY_CARE", label: "Pet Day Care" },
  { value: "DOG_WALKING", label: "Dog Walking" },
];
