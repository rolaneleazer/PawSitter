import { pool } from "../db/index.ts";
import {
  DEFAULT_PROMO_CREATIVE,
  DEFAULT_PROMO_TRIGGERS,
  type PromoAnalyticsSummary,
  type PromoCampaign,
  type PromoCodeValidationResult,
  type PromoCreativeConfig,
  type PromoEventType,
  type PromoTriggerConfig,
} from "../lib/promoMarketingTypes.ts";

let promoTablesInitialized = false;

export function validateSafePromoImageUrl(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (raw === undefined || raw === null || raw === "") {
    return { valid: true, value: DEFAULT_PROMO_CREATIVE.heroImageUrl };
  }
  if (typeof raw !== "string") {
    return { valid: false, value: "", error: "Image URL must be a string." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: DEFAULT_PROMO_CREATIVE.heroImageUrl };
  }
  // Allow safe raster data URI (client-resized upload up to 1.5MB)
  if (trimmed.startsWith("data:image/")) {
    const match = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed);
    if (!match) {
      return {
        valid: false,
        value: "",
        error: "Only JPEG, PNG, WebP, or GIF image uploads are supported.",
      };
    }
    if (trimmed.length > 2_000_000) {
      return {
        valid: false,
        value: "",
        error: "Uploaded image is too large (max ~1.5MB).",
      };
    }
    return { valid: true, value: trimmed };
  }
  // Safe local asset paths
  if (trimmed.startsWith("/assets/") || trimmed.startsWith("/src/assets/images/")) {
    if (trimmed.includes("..") || /[\s"'<>]/.test(trimmed)) {
      return { valid: false, value: "", error: "Invalid local asset path." };
    }
    return { valid: true, value: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, value: "", error: "Image URL must use https:// or http://." };
    }
    if (trimmed.length > 2048) {
      return { valid: false, value: "", error: "Image URL is too long." };
    }
    return { valid: true, value: trimmed };
  } catch {
    return {
      valid: false,
      value: "",
      error: "Please enter a valid https:// image URL or upload a JPEG/PNG/WebP image.",
    };
  }
}

export function validateSafeCtaUrl(raw: unknown): string {
  if (typeof raw !== "string") return "/search";
  const trimmed = raw.trim();
  if (!trimmed) return "/search";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.slice(0, 300);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed.slice(0, 500);
    }
  } catch {
    // fall through
  }
  return "/search";
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^#[0-9A-Fa-f]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
}

function normalizeSlug(raw: string, fallbackCode: string): string {
  const base = (raw || fallbackCode || "offer")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base || `offer-${Date.now()}`;
}

function computeCampaignState(row: any): PromoCampaign["computedState"] {
  if (row.status === "ARCHIVED") return "ARCHIVED";
  if (row.status === "PAUSED") return "PAUSED";
  const now = Date.now();
  const startsMs = row.starts_at ? new Date(row.starts_at).getTime() : 0;
  const expiresMs = row.expires_at ? new Date(row.expires_at).getTime() : null;
  if (startsMs && now < startsMs) return "SCHEDULED";
  if (expiresMs && now > expiresMs) return "EXPIRED";
  if (
    row.max_total_uses !== null &&
    row.max_total_uses !== undefined &&
    Number(row.current_uses || 0) >= Number(row.max_total_uses)
  ) {
    return "EXHAUSTED";
  }
  if (expiresMs && expiresMs - now <= 72 * 60 * 60 * 1000) {
    return "EXPIRING_SOON";
  }
  return "ACTIVE";
}

function mapCampaignRow(row: any): PromoCampaign {
  const creativeRaw =
    typeof row.creative_json === "string"
      ? JSON.parse(row.creative_json || "{}")
      : row.creative_json || {};
  const triggerRaw =
    typeof row.trigger_json === "string"
      ? JSON.parse(row.trigger_json || "{}")
      : row.trigger_json || {};
  const modalitiesRaw =
    typeof row.eligible_modalities === "string"
      ? JSON.parse(row.eligible_modalities || "[]")
      : Array.isArray(row.eligible_modalities)
      ? row.eligible_modalities
      : [];

  return {
    id: Number(row.id),
    code: String(row.code || ""),
    slug: String(row.slug || ""),
    name: String(row.name || ""),
    status: (row.status || "ACTIVE") as PromoCampaign["status"],
    discountType: (row.discount_type || "PERCENTAGE") as PromoCampaign["discountType"],
    discountValue: Number(row.discount_value || 0),
    maxDiscountPhp:
      row.max_discount_cents !== null && row.max_discount_cents !== undefined
        ? Math.round(Number(row.max_discount_cents) / 100)
        : null,
    minBookingPhp: Math.round(Number(row.min_booking_cents || 0) / 100),
    eligibleModalities: modalitiesRaw,
    firstBookingOnly: Boolean(row.first_booking_only),
    maxTotalUses:
      row.max_total_uses !== null && row.max_total_uses !== undefined
        ? Number(row.max_total_uses)
        : null,
    maxUsesPerUser: Number(row.max_uses_per_user || 1),
    currentUses: Number(row.current_uses || 0),
    startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : new Date().toISOString(),
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    showPopup: Boolean(row.show_popup),
    showBanner: Boolean(row.show_banner),
    showLandingPage: Boolean(row.show_landing_page),
    autoApplyOnClaim: Boolean(row.auto_apply_on_claim),
    collectEmailInPopup: Boolean(row.collect_email_in_popup),
    creative: {
      ...DEFAULT_PROMO_CREATIVE,
      ...creativeRaw,
    },
    triggers: {
      ...DEFAULT_PROMO_TRIGGERS,
      ...triggerRaw,
      allowedRoutes: Array.isArray(triggerRaw.allowedRoutes)
        ? triggerRaw.allowedRoutes
        : DEFAULT_PROMO_TRIGGERS.allowedRoutes,
    },
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    computedState: computeCampaignState(row),
  };
}

export async function ensurePromoTables(): Promise<void> {
  if (promoTablesInitialized || !pool) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS promo_campaigns (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      discount_type TEXT NOT NULL DEFAULT 'PERCENTAGE',
      discount_value NUMERIC(10, 2) NOT NULL DEFAULT 50,
      max_discount_cents INTEGER,
      min_booking_cents INTEGER NOT NULL DEFAULT 0,
      eligible_modalities JSONB NOT NULL DEFAULT '[]'::jsonb,
      first_booking_only BOOLEAN NOT NULL DEFAULT true,
      max_total_uses INTEGER,
      max_uses_per_user INTEGER NOT NULL DEFAULT 1,
      current_uses INTEGER NOT NULL DEFAULT 0,
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      show_popup BOOLEAN NOT NULL DEFAULT true,
      show_banner BOOLEAN NOT NULL DEFAULT true,
      show_landing_page BOOLEAN NOT NULL DEFAULT true,
      auto_apply_on_claim BOOLEAN NOT NULL DEFAULT true,
      collect_email_in_popup BOOLEAN NOT NULL DEFAULT true,
      creative_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      trigger_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER,
      user_id INTEGER,
      promo_campaign_id INTEGER REFERENCES promo_campaigns(id) ON DELETE SET NULL,
      referrer_user_id INTEGER,
      code_used TEXT NOT NULL,
      code_type TEXT NOT NULL DEFAULT 'PROMO',
      original_total_cents INTEGER NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      final_total_cents INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS promo_events (
      id SERIAL PRIMARY KEY,
      promo_campaign_id INTEGER REFERENCES promo_campaigns(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      visitor_key TEXT,
      user_id INTEGER,
      route TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_promo_events_campaign ON promo_events(promo_campaign_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_promo_redemptions_campaign ON promo_redemptions(promo_campaign_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id, code_used);
  `);

  // Seed default welcome promo campaign if table is empty
  const existing = await pool.query(`SELECT COUNT(*)::int AS cnt FROM promo_campaigns`);
  if (Number(existing.rows?.[0]?.cnt || 0) === 0) {
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await pool.query(
      `INSERT INTO promo_campaigns (
        code, slug, name, status, discount_type, discount_value, max_discount_cents,
        min_booking_cents, eligible_modalities, first_booking_only, max_total_uses,
        max_uses_per_user, starts_at, expires_at, show_popup, show_banner, show_landing_page,
        auto_apply_on_claim, collect_email_in_popup, creative_json, trigger_json
      ) VALUES (
        $1, $2, $3, 'ACTIVE', 'PERCENTAGE', 50, 35000,
        0, '[]'::jsonb, true, 500,
        1, NOW(), $4, true, true, true,
        true, true, $5::jsonb, $6::jsonb
      ) ON CONFLICT (code) DO NOTHING`,
      [
        "PAW50",
        "first-booking-50",
        "New Pet Parent 50% Welcome Offer",
        thirtyDaysFromNow,
        JSON.stringify(DEFAULT_PROMO_CREATIVE),
        JSON.stringify(DEFAULT_PROMO_TRIGGERS),
      ]
    );
  }

  promoTablesInitialized = true;
}

export async function listAdminPromoCampaigns(): Promise<PromoCampaign[]> {
  await ensurePromoTables();
  const res = await pool.query(
    `SELECT * FROM promo_campaigns ORDER BY CASE status WHEN 'ACTIVE' THEN 1 WHEN 'PAUSED' THEN 2 ELSE 3 END, created_at DESC`
  );
  return res.rows.map(mapCampaignRow);
}

export async function getActiveStorefrontPromos(): Promise<PromoCampaign[]> {
  await ensurePromoTables();
  const res = await pool.query(
    `SELECT * FROM promo_campaigns
     WHERE status = 'ACTIVE'
       AND starts_at <= NOW()
       AND (expires_at IS NULL OR expires_at > NOW())
       AND (max_total_uses IS NULL OR current_uses < max_total_uses)
     ORDER BY created_at DESC`
  );
  return res.rows.map(mapCampaignRow);
}

export async function getPublicPromoBySlug(slug: string): Promise<PromoCampaign | null> {
  await ensurePromoTables();
  const cleanSlug = slug.trim().toLowerCase();
  const res = await pool.query(
    `SELECT * FROM promo_campaigns
     WHERE (LOWER(slug) = $1 OR UPPER(code) = UPPER($1))
       AND status != 'ARCHIVED'
     LIMIT 1`,
    [cleanSlug]
  );
  if (res.rows.length === 0) return null;
  return mapCampaignRow(res.rows[0]);
}

function sanitizeCampaignPayload(input: any): {
  error?: string;
  data?: {
    code: string;
    slug: string;
    name: string;
    status: string;
    discountType: "PERCENTAGE" | "FIXED";
    discountValue: number;
    maxDiscountCents: number | null;
    minBookingCents: number;
    eligibleModalities: string[];
    firstBookingOnly: boolean;
    maxTotalUses: number | null;
    maxUsesPerUser: number;
    startsAt: Date;
    expiresAt: Date | null;
    showPopup: boolean;
    showBanner: boolean;
    showLandingPage: boolean;
    autoApplyOnClaim: boolean;
    collectEmailInPopup: boolean;
    creative: PromoCreativeConfig;
    triggers: PromoTriggerConfig;
  };
} {
  const code = normalizeCode(String(input.code || ""));
  if (!code || code.length < 3) {
    return { error: "Promo code must be at least 3 alphanumeric characters (e.g. PAW50)." };
  }
  const name = String(input.name || "").trim();
  if (!name) {
    return { error: "Campaign name is required." };
  }
  const discountType: "PERCENTAGE" | "FIXED" =
    input.discountType === "FIXED" ? "FIXED" : "PERCENTAGE";
  const discountValue = Number(input.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return { error: "Discount value must be greater than zero." };
  }
  if (discountType === "PERCENTAGE" && discountValue > 95) {
    return { error: "Percentage discount cannot exceed 95%." };
  }

  const maxDiscountPhp =
    input.maxDiscountPhp === "" || input.maxDiscountPhp === null || input.maxDiscountPhp === undefined
      ? null
      : Number(input.maxDiscountPhp);
  if (maxDiscountPhp !== null && (!Number.isFinite(maxDiscountPhp) || maxDiscountPhp < 0)) {
    return { error: "Max discount cap must be a valid positive amount." };
  }

  const minBookingPhp = Number(input.minBookingPhp || 0);
  if (!Number.isFinite(minBookingPhp) || minBookingPhp < 0) {
    return { error: "Minimum booking amount must be 0 or greater." };
  }

  const maxTotalUses =
    input.maxTotalUses === "" || input.maxTotalUses === null || input.maxTotalUses === undefined
      ? null
      : Math.floor(Number(input.maxTotalUses));
  if (maxTotalUses !== null && (!Number.isFinite(maxTotalUses) || maxTotalUses < 1)) {
    return { error: "Total usage limit must be at least 1 or left blank for unlimited." };
  }

  const maxUsesPerUser = Math.max(1, Math.floor(Number(input.maxUsesPerUser || 1)));

  const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
  if (isNaN(startsAt.getTime())) {
    return { error: "Invalid start date/time." };
  }
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && isNaN(expiresAt.getTime())) {
    return { error: "Invalid expiration date/time." };
  }
  if (expiresAt && expiresAt <= startsAt) {
    return { error: "Expiration date (Active Until) must be after the start date." };
  }

  const rawCreative = input.creative || {};
  const imgCheck = validateSafePromoImageUrl(rawCreative.heroImageUrl);
  if (!imgCheck.valid) {
    return { error: imgCheck.error };
  }

  const creative: PromoCreativeConfig = {
    eyebrow: String(rawCreative.eyebrow ?? DEFAULT_PROMO_CREATIVE.eyebrow).trim().slice(0, 60),
    headlineHighlight: String(
      rawCreative.headlineHighlight ?? DEFAULT_PROMO_CREATIVE.headlineHighlight
    )
      .trim()
      .slice(0, 60),
    headlineMain: String(rawCreative.headlineMain ?? DEFAULT_PROMO_CREATIVE.headlineMain)
      .trim()
      .slice(0, 80),
    description: String(rawCreative.description ?? DEFAULT_PROMO_CREATIVE.description)
      .trim()
      .slice(0, 320),
    codeBadgeText: String(rawCreative.codeBadgeText ?? DEFAULT_PROMO_CREATIVE.codeBadgeText)
      .trim()
      .slice(0, 80),
    ctaLabel: String(rawCreative.ctaLabel ?? DEFAULT_PROMO_CREATIVE.ctaLabel).trim().slice(0, 40) || "Get Started",
    ctaUrl: validateSafeCtaUrl(rawCreative.ctaUrl ?? DEFAULT_PROMO_CREATIVE.ctaUrl),
    termsText: String(rawCreative.termsText ?? DEFAULT_PROMO_CREATIVE.termsText).trim().slice(0, 240),
    heroImageUrl: imgCheck.value,
    accentColor: sanitizeHexColor(rawCreative.accentColor, DEFAULT_PROMO_CREATIVE.accentColor),
    ctaColor: sanitizeHexColor(rawCreative.ctaColor, DEFAULT_PROMO_CREATIVE.ctaColor),
    bannerText: String(rawCreative.bannerText ?? DEFAULT_PROMO_CREATIVE.bannerText)
      .trim()
      .slice(0, 180),
    bannerCtaLabel:
      String(rawCreative.bannerCtaLabel ?? DEFAULT_PROMO_CREATIVE.bannerCtaLabel)
        .trim()
        .slice(0, 32) || "Claim Offer",
    emailPromptLabel: String(
      rawCreative.emailPromptLabel ?? DEFAULT_PROMO_CREATIVE.emailPromptLabel
    )
      .trim()
      .slice(0, 120),
    emailPlaceholder: String(
      rawCreative.emailPlaceholder ?? DEFAULT_PROMO_CREATIVE.emailPlaceholder
    )
      .trim()
      .slice(0, 80),
  };

  const rawTriggers = input.triggers || {};
  const validAudiences = [
    "ALL_VISITORS",
    "NEW_GUESTS",
    "NEW_REGISTERED_NO_BOOKINGS",
    "RETURNING_USERS",
  ];
  const audience = validAudiences.includes(rawTriggers.audience)
    ? rawTriggers.audience
    : DEFAULT_PROMO_TRIGGERS.audience;
  const delaySeconds = Math.max(0, Math.min(180, Math.floor(Number(rawTriggers.delaySeconds ?? 10))));
  const scrollPercent = Math.max(0, Math.min(100, Math.floor(Number(rawTriggers.scrollPercent ?? 0))));
  const frequencyDays = Math.max(0, Math.min(365, Math.floor(Number(rawTriggers.frequencyDays ?? 3))));
  const allowedRoutes = Array.isArray(rawTriggers.allowedRoutes)
    ? rawTriggers.allowedRoutes
        .map((r: any) => String(r || "").trim())
        .filter((r: string) => r === "*" || r.startsWith("/"))
        .slice(0, 20)
    : DEFAULT_PROMO_TRIGGERS.allowedRoutes;

  const triggers: PromoTriggerConfig = {
    audience,
    delaySeconds,
    scrollPercent,
    exitIntent: Boolean(rawTriggers.exitIntent ?? true),
    allowedRoutes: allowedRoutes.length > 0 ? allowedRoutes : ["/", "/search"],
    frequencyDays,
  };

  const validModalities = ["BOARDING", "HOUSE_SITTING", "DROP_IN", "DAY_CARE", "DOG_WALKING"];
  const eligibleModalities = Array.isArray(input.eligibleModalities)
    ? input.eligibleModalities.filter((m: any) => validModalities.includes(String(m)))
    : [];

  const status = ["ACTIVE", "PAUSED", "ARCHIVED"].includes(input.status) ? input.status : "ACTIVE";

  return {
    data: {
      code,
      slug: normalizeSlug(String(input.slug || ""), code),
      name,
      status,
      discountType,
      discountValue,
      maxDiscountCents: maxDiscountPhp !== null ? Math.round(maxDiscountPhp * 100) : null,
      minBookingCents: Math.round(minBookingPhp * 100),
      eligibleModalities,
      firstBookingOnly: Boolean(input.firstBookingOnly),
      maxTotalUses,
      maxUsesPerUser,
      startsAt,
      expiresAt,
      showPopup: Boolean(input.showPopup ?? true),
      showBanner: Boolean(input.showBanner ?? true),
      showLandingPage: Boolean(input.showLandingPage ?? true),
      autoApplyOnClaim: Boolean(input.autoApplyOnClaim ?? true),
      collectEmailInPopup: Boolean(input.collectEmailInPopup ?? true),
      creative,
      triggers,
    },
  };
}

export async function createPromoCampaign(input: any): Promise<PromoCampaign> {
  await ensurePromoTables();
  const checked = sanitizeCampaignPayload(input);
  if (checked.error || !checked.data) {
    throw new Error(checked.error || "Invalid promo campaign configuration.");
  }
  const d = checked.data;

  const dup = await pool.query(
    `SELECT id, code, slug FROM promo_campaigns WHERE UPPER(code) = $1 OR LOWER(slug) = $2 LIMIT 1`,
    [d.code, d.slug]
  );
  if (dup.rows.length > 0) {
    throw new Error(`Promo code "${d.code}" or landing slug "/offers/${d.slug}" already exists.`);
  }

  const res = await pool.query(
    `INSERT INTO promo_campaigns (
      code, slug, name, status, discount_type, discount_value, max_discount_cents,
      min_booking_cents, eligible_modalities, first_booking_only, max_total_uses,
      max_uses_per_user, starts_at, expires_at, show_popup, show_banner, show_landing_page,
      auto_apply_on_claim, collect_email_in_popup, creative_json, trigger_json
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9::jsonb, $10, $11,
      $12, $13, $14, $15, $16, $17,
      $18, $19, $20::jsonb, $21::jsonb
    ) RETURNING *`,
    [
      d.code,
      d.slug,
      d.name,
      d.status,
      d.discountType,
      d.discountValue,
      d.maxDiscountCents,
      d.minBookingCents,
      JSON.stringify(d.eligibleModalities),
      d.firstBookingOnly,
      d.maxTotalUses,
      d.maxUsesPerUser,
      d.startsAt.toISOString(),
      d.expiresAt ? d.expiresAt.toISOString() : null,
      d.showPopup,
      d.showBanner,
      d.showLandingPage,
      d.autoApplyOnClaim,
      d.collectEmailInPopup,
      JSON.stringify(d.creative),
      JSON.stringify(d.triggers),
    ]
  );
  return mapCampaignRow(res.rows[0]);
}

export async function updatePromoCampaign(id: number, input: any): Promise<PromoCampaign> {
  await ensurePromoTables();
  const existing = await pool.query(`SELECT * FROM promo_campaigns WHERE id = $1 LIMIT 1`, [id]);
  if (existing.rows.length === 0) {
    throw new Error("Promo campaign not found.");
  }

  const checked = sanitizeCampaignPayload(input);
  if (checked.error || !checked.data) {
    throw new Error(checked.error || "Invalid promo campaign configuration.");
  }
  const d = checked.data;

  const dup = await pool.query(
    `SELECT id FROM promo_campaigns WHERE (UPPER(code) = $1 OR LOWER(slug) = $2) AND id != $3 LIMIT 1`,
    [d.code, d.slug, id]
  );
  if (dup.rows.length > 0) {
    throw new Error(`Another campaign already uses code "${d.code}" or slug "${d.slug}".`);
  }

  const res = await pool.query(
    `UPDATE promo_campaigns SET
      code = $1,
      slug = $2,
      name = $3,
      status = $4,
      discount_type = $5,
      discount_value = $6,
      max_discount_cents = $7,
      min_booking_cents = $8,
      eligible_modalities = $9::jsonb,
      first_booking_only = $10,
      max_total_uses = $11,
      max_uses_per_user = $12,
      starts_at = $13,
      expires_at = $14,
      show_popup = $15,
      show_banner = $16,
      show_landing_page = $17,
      auto_apply_on_claim = $18,
      collect_email_in_popup = $19,
      creative_json = $20::jsonb,
      trigger_json = $21::jsonb,
      updated_at = NOW()
     WHERE id = $22
     RETURNING *`,
    [
      d.code,
      d.slug,
      d.name,
      d.status,
      d.discountType,
      d.discountValue,
      d.maxDiscountCents,
      d.minBookingCents,
      JSON.stringify(d.eligibleModalities),
      d.firstBookingOnly,
      d.maxTotalUses,
      d.maxUsesPerUser,
      d.startsAt.toISOString(),
      d.expiresAt ? d.expiresAt.toISOString() : null,
      d.showPopup,
      d.showBanner,
      d.showLandingPage,
      d.autoApplyOnClaim,
      d.collectEmailInPopup,
      JSON.stringify(d.creative),
      JSON.stringify(d.triggers),
      id,
    ]
  );
  return mapCampaignRow(res.rows[0]);
}

export async function togglePromoCampaignStatus(
  id: number,
  status: "ACTIVE" | "PAUSED" | "ARCHIVED"
): Promise<PromoCampaign> {
  await ensurePromoTables();
  const res = await pool.query(
    `UPDATE promo_campaigns SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [status, id]
  );
  if (res.rows.length === 0) {
    throw new Error("Promo campaign not found.");
  }
  return mapCampaignRow(res.rows[0]);
}

export async function deletePromoCampaign(id: number): Promise<void> {
  await ensurePromoTables();
  await pool.query(`DELETE FROM promo_campaigns WHERE id = $1`, [id]);
}

export async function recordPromoEvent(params: {
  campaignId: number;
  eventType: PromoEventType;
  visitorKey?: string | null;
  userId?: number | null;
  route?: string | null;
}): Promise<void> {
  await ensurePromoTables();
  const allowed: PromoEventType[] = ["IMPRESSION", "CLAIM", "BANNER_CLICK", "PAGE_VIEW", "DISMISS"];
  if (!allowed.includes(params.eventType)) return;
  if (!Number.isInteger(params.campaignId) || params.campaignId <= 0) return;

  await pool.query(
    `INSERT INTO promo_events (promo_campaign_id, event_type, visitor_key, user_id, route)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      params.campaignId,
      params.eventType,
      params.visitorKey ? String(params.visitorKey).slice(0, 80) : null,
      params.userId || null,
      params.route ? String(params.route).slice(0, 160) : null,
    ]
  );
}

/**
 * Unified server-side checkout code validator (Promo Code OR Referral Code — strictly 1 code per booking).
 */
export async function validateCheckoutCode(params: {
  code: string;
  subtotalCents: number;
  ownerFeeCents?: number;
  modality?: string;
  userId?: number | null;
}): Promise<PromoCodeValidationResult> {
  await ensurePromoTables();
  const cleanCode = normalizeCode(params.code || "");
  const originalTotalCents = Math.max(0, Math.round(params.subtotalCents + (params.ownerFeeCents || 0)));

  if (!cleanCode) {
    return {
      valid: false,
      code: "",
      codeType: "PROMO",
      label: "",
      description: "",
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountCents: 0,
      originalTotalCents,
      finalTotalCents: originalTotalCents,
      error: "Please enter a promo or referral code.",
    };
  }

  // 1. Check promo_campaigns first
  const promoRes = await pool.query(
    `SELECT * FROM promo_campaigns WHERE UPPER(code) = $1 LIMIT 1`,
    [cleanCode]
  );

  if (promoRes.rows.length > 0) {
    const campaign = mapCampaignRow(promoRes.rows[0]);
    const now = Date.now();
    const startsMs = new Date(campaign.startsAt).getTime();
    const expiresMs = campaign.expiresAt ? new Date(campaign.expiresAt).getTime() : null;

    const fail = (error: string): PromoCodeValidationResult => ({
      valid: false,
      code: campaign.code,
      codeType: "PROMO",
      label: campaign.name,
      description: "",
      discountType: campaign.discountType,
      discountValue: campaign.discountValue,
      discountCents: 0,
      originalTotalCents,
      finalTotalCents: originalTotalCents,
      promoCampaignId: campaign.id,
      error,
    });

    if (campaign.status !== "ACTIVE") {
      return fail(`Promo code "${campaign.code}" is currently inactive.`);
    }
    if (now < startsMs) {
      return fail(`Promo code "${campaign.code}" starts on ${new Date(startsMs).toLocaleDateString()}.`);
    }
    if (expiresMs && now > expiresMs) {
      return fail(`Promo code "${campaign.code}" expired on ${new Date(expiresMs).toLocaleDateString()}.`);
    }
    if (campaign.maxTotalUses !== null && campaign.currentUses >= campaign.maxTotalUses) {
      return fail(`Promo code "${campaign.code}" has reached its maximum redemption limit.`);
    }
    if (
      campaign.eligibleModalities.length > 0 &&
      params.modality &&
      !campaign.eligibleModalities.includes(params.modality)
    ) {
      return fail(`Promo code "${campaign.code}" is not eligible for ${params.modality.replace("_", " ")} bookings.`);
    }
    const minBookingCents = Math.round(campaign.minBookingPhp * 100);
    if (minBookingCents > 0 && params.subtotalCents < minBookingCents) {
      return fail(
        `Promo code "${campaign.code}" requires a minimum booking subtotal of ₱${campaign.minBookingPhp.toLocaleString()}.`
      );
    }

    if (params.userId) {
      if (campaign.firstBookingOnly) {
        const priorBookings = await pool.query(
          `SELECT COUNT(*)::int AS cnt FROM bookings WHERE owner_id = $1 AND status != 'CANCELLED'`,
          [params.userId]
        );
        if (Number(priorBookings.rows?.[0]?.cnt || 0) > 0) {
          return fail(`Promo code "${campaign.code}" is valid for first-time bookings only.`);
        }
      }
      const userUses = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM promo_redemptions WHERE user_id = $1 AND promo_campaign_id = $2`,
        [params.userId, campaign.id]
      );
      if (Number(userUses.rows?.[0]?.cnt || 0) >= campaign.maxUsesPerUser) {
        return fail(`You have already used promo code "${campaign.code}" the maximum allowed times.`);
      }
    }

    let discountCents = 0;
    if (campaign.discountType === "PERCENTAGE") {
      discountCents = Math.round((params.subtotalCents * campaign.discountValue) / 100);
      if (campaign.maxDiscountPhp !== null && campaign.maxDiscountPhp > 0) {
        discountCents = Math.min(discountCents, Math.round(campaign.maxDiscountPhp * 100));
      }
    } else {
      discountCents = Math.round(campaign.discountValue * 100);
    }
    discountCents = Math.max(0, Math.min(discountCents, originalTotalCents));
    const finalTotalCents = Math.max(0, originalTotalCents - discountCents);

    const summaryDesc =
      campaign.discountType === "PERCENTAGE"
        ? `${campaign.discountValue}% off${campaign.maxDiscountPhp ? ` (up to ₱${campaign.maxDiscountPhp.toLocaleString()})` : ""}`
        : `₱${campaign.discountValue.toLocaleString()} off`;

    return {
      valid: true,
      code: campaign.code,
      codeType: "PROMO",
      label: campaign.name,
      description: summaryDesc,
      discountType: campaign.discountType,
      discountValue: campaign.discountValue,
      discountCents,
      originalTotalCents,
      finalTotalCents,
      promoCampaignId: campaign.id,
    };
  }

  // 2. Fallback: check Referral Codes (`referrals` table, e.g. PAW-...)
  const refRes = await pool
    .query(
      `SELECT r.*, u.name AS referrer_name, u.email AS referrer_email
       FROM referrals r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE UPPER(r.referral_code) = $1
       LIMIT 1`,
      [cleanCode]
    )
    .catch(() => ({ rows: [] }));

  if (refRes.rows.length > 0) {
    const ref = refRes.rows[0];
    if (params.userId && Number(ref.user_id) === Number(params.userId)) {
      return {
        valid: false,
        code: cleanCode,
        codeType: "REFERRAL",
        label: "Referral Code",
        description: "",
        discountType: "FIXED",
        discountValue: 0,
        discountCents: 0,
        originalTotalCents,
        finalTotalCents: originalTotalCents,
        error: "You cannot use your own referral code on your own booking.",
      };
    }

    if (params.userId) {
      const priorRefUse = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM promo_redemptions WHERE user_id = $1 AND code_type = 'REFERRAL'`,
        [params.userId]
      );
      if (Number(priorRefUse.rows?.[0]?.cnt || 0) > 0) {
        return {
          valid: false,
          code: cleanCode,
          codeType: "REFERRAL",
          label: "Referral Code",
          description: "",
          discountType: "FIXED",
          discountValue: 0,
          discountCents: 0,
          originalTotalCents,
          finalTotalCents: originalTotalCents,
          error: "Referral welcome discounts can only be claimed once per account.",
        };
      }
    }

    // Standard referral welcome reward: 15% off up to ₱250
    const rawDiscount = Math.round(params.subtotalCents * 0.15);
    const discountCents = Math.max(0, Math.min(rawDiscount, 25000, originalTotalCents));
    const finalTotalCents = Math.max(0, originalTotalCents - discountCents);
    const referrerName = ref.referrer_name || "A PawShield Member";

    return {
      valid: true,
      code: String(ref.referral_code).toUpperCase(),
      codeType: "REFERRAL",
      label: `Referred by ${referrerName}`,
      description: "15% referral discount (up to ₱250)",
      discountType: "PERCENTAGE",
      discountValue: 15,
      discountCents,
      originalTotalCents,
      finalTotalCents,
      referrerUserId: Number(ref.user_id),
      referrerName,
    };
  }

  return {
    valid: false,
    code: cleanCode,
    codeType: "PROMO",
    label: "",
    description: "",
    discountType: "PERCENTAGE",
    discountValue: 0,
    discountCents: 0,
    originalTotalCents,
    finalTotalCents: originalTotalCents,
    error: `Code "${cleanCode}" is not recognized. Check spelling or browse active offers.`,
  };
}

/**
 * Atomically records a checkout promo or referral redemption and increments campaign usage counters.
 */
export async function recordCheckoutCodeRedemption(params: {
  bookingId: number;
  userId: number;
  userEmail?: string | null;
  validation: PromoCodeValidationResult;
}): Promise<void> {
  await ensurePromoTables();
  const v = params.validation;
  if (!v.valid || v.discountCents <= 0) return;

  if (v.codeType === "PROMO" && v.promoCampaignId) {
    const incRes = await pool.query(
      `UPDATE promo_campaigns
       SET current_uses = current_uses + 1, updated_at = NOW()
       WHERE id = $1
         AND status = 'ACTIVE'
         AND (max_total_uses IS NULL OR current_uses < max_total_uses)
       RETURNING id`,
      [v.promoCampaignId]
    );
    if (incRes.rows.length === 0) {
      throw new Error(`Promo code "${v.code}" just reached its maximum usage limit.`);
    }
  }

  await pool.query(
    `INSERT INTO promo_redemptions (
      booking_id, user_id, promo_campaign_id, referrer_user_id,
      code_used, code_type, original_total_cents, discount_cents, final_total_cents
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      params.bookingId,
      params.userId,
      v.promoCampaignId || null,
      v.referrerUserId || null,
      v.code,
      v.codeType,
      v.originalTotalCents,
      v.discountCents,
      v.finalTotalCents,
    ]
  );

  // Attribute referral reward if a referral code was used
  if (v.codeType === "REFERRAL" && v.referrerUserId) {
    try {
      await pool.query(
        `INSERT INTO referral_attributions (referrer_user_id, referred_user_id, referral_code, status, reward_php)
         VALUES ($1, $2, $3, 'QUALIFIED', 250)
         ON CONFLICT DO NOTHING`,
        [v.referrerUserId, params.userId, v.code]
      );
      await pool.query(
        `UPDATE referrals
         SET reward_balance_php = COALESCE(reward_balance_php, 0) + 250
         WHERE user_id = $1`,
        [v.referrerUserId]
      );
    } catch (refErr) {
      console.warn("Referral attribution note:", refErr);
    }
  }
}

export async function getPromoAnalytics(): Promise<PromoAnalyticsSummary> {
  await ensurePromoTables();

  const [campaignsRes, eventsAggRes, redemptionsAggRes, recentRes, dailyEventsRes, dailyRedemptionsRes] =
    await Promise.all([
      pool.query(`SELECT * FROM promo_campaigns ORDER BY created_at DESC`),
      pool.query(`
        SELECT promo_campaign_id,
          COUNT(*) FILTER (WHERE event_type = 'IMPRESSION')::int AS impressions,
          COUNT(*) FILTER (WHERE event_type = 'CLAIM')::int AS claims,
          COUNT(*) FILTER (WHERE event_type = 'BANNER_CLICK')::int AS banner_clicks,
          COUNT(*) FILTER (WHERE event_type = 'PAGE_VIEW')::int AS page_views,
          COUNT(*) FILTER (WHERE event_type = 'DISMISS')::int AS dismissals
        FROM promo_events
        GROUP BY promo_campaign_id
      `),
      pool.query(`
        SELECT promo_campaign_id,
          code_type,
          COUNT(*)::int AS redemptions,
          COALESCE(SUM(discount_cents), 0)::bigint AS total_discount_cents,
          COALESCE(SUM(final_total_cents), 0)::bigint AS influenced_revenue_cents
        FROM promo_redemptions
        GROUP BY promo_campaign_id, code_type
      `),
      pool.query(`
        SELECT pr.*, u.name AS user_name, u.email AS user_email
        FROM promo_redemptions pr
        LEFT JOIN users u ON u.id = pr.user_id
        ORDER BY pr.created_at DESC
        LIMIT 50
      `),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
          COUNT(*) FILTER (WHERE event_type = 'IMPRESSION')::int AS impressions,
          COUNT(*) FILTER (WHERE event_type = 'CLAIM')::int AS claims
        FROM promo_events
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY day
        ORDER BY day ASC
      `),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
          COUNT(*)::int AS redemptions,
          COALESCE(SUM(discount_cents), 0)::bigint AS discount_cents
        FROM promo_redemptions
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY day
        ORDER BY day ASC
      `),
    ]);

  const eventsByCampaign = new Map<number, any>();
  for (const row of eventsAggRes.rows) {
    eventsByCampaign.set(Number(row.promo_campaign_id), row);
  }

  const redemptionsByCampaign = new Map<number, { count: number; discount: number; revenue: number }>();
  let totalRedemptions = 0;
  let referralRedemptions = 0;
  let totalDiscountGrantedCents = 0;
  let influencedRevenueCents = 0;

  for (const row of redemptionsAggRes.rows) {
    const cnt = Number(row.redemptions || 0);
    const disc = Number(row.total_discount_cents || 0);
    const rev = Number(row.influenced_revenue_cents || 0);
    totalRedemptions += cnt;
    totalDiscountGrantedCents += disc;
    influencedRevenueCents += rev;
    if (row.code_type === "REFERRAL") {
      referralRedemptions += cnt;
    } else if (row.promo_campaign_id) {
      const cid = Number(row.promo_campaign_id);
      const prev = redemptionsByCampaign.get(cid) || { count: 0, discount: 0, revenue: 0 };
      redemptionsByCampaign.set(cid, {
        count: prev.count + cnt,
        discount: prev.discount + disc,
        revenue: prev.revenue + rev,
      });
    }
  }

  let totalImpressions = 0;
  let totalClaims = 0;
  let activeCampaignsCount = 0;

  const campaignBreakdown = campaignsRes.rows.map((row: any) => {
    const c = mapCampaignRow(row);
    if (c.computedState === "ACTIVE" || c.computedState === "EXPIRING_SOON") {
      activeCampaignsCount++;
    }
    const ev = eventsByCampaign.get(c.id) || {};
    const red = redemptionsByCampaign.get(c.id) || { count: 0, discount: 0, revenue: 0 };
    const impressions = Number(ev.impressions || 0);
    const claims = Number(ev.claims || 0);
    const bannerClicks = Number(ev.banner_clicks || 0);
    const pageViews = Number(ev.page_views || 0);
    const dismissals = Number(ev.dismissals || 0);
    totalImpressions += impressions;
    totalClaims += claims;
    const denom = claims > 0 ? claims : impressions;
    const conversionRatePct = denom > 0 ? Number(((red.count / denom) * 100).toFixed(1)) : 0;

    return {
      campaignId: c.id,
      code: c.code,
      name: c.name,
      status: c.computedState || c.status,
      impressions,
      bannerClicks,
      pageViews,
      claims,
      dismissals,
      redemptions: red.count,
      conversionRatePct,
      totalDiscountCents: red.discount,
      influencedRevenueCents: red.revenue,
    };
  });

  // Build 14-day daily chart series
  const evDayMap = new Map<string, { impressions: number; claims: number }>();
  for (const r of dailyEventsRes.rows) {
    evDayMap.set(r.day, { impressions: Number(r.impressions || 0), claims: Number(r.claims || 0) });
  }
  const redDayMap = new Map<string, { redemptions: number; discountPhp: number }>();
  for (const r of dailyRedemptionsRes.rows) {
    redDayMap.set(r.day, {
      redemptions: Number(r.redemptions || 0),
      discountPhp: Math.round(Number(r.discount_cents || 0) / 100),
    });
  }

  const dailySeries = [];
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    const ev = evDayMap.get(key) || { impressions: 0, claims: 0 };
    const rd = redDayMap.get(key) || { redemptions: 0, discountPhp: 0 };
    dailySeries.push({
      date: key.slice(5),
      impressions: ev.impressions,
      claims: ev.claims,
      redemptions: rd.redemptions,
      discountPhp: rd.discountPhp,
    });
  }

  const claimToBookingRatePct =
    totalClaims > 0 ? Number(((totalRedemptions / totalClaims) * 100).toFixed(1)) : 0;

  return {
    kpis: {
      activeCampaignsCount,
      totalImpressions,
      totalClaims,
      totalRedemptions,
      referralRedemptions,
      claimToBookingRatePct,
      totalDiscountGrantedCents,
      influencedRevenueCents,
    },
    campaignBreakdown,
    dailySeries,
    recentRedemptions: recentRes.rows.map((r: any) => ({
      id: Number(r.id),
      bookingId: r.booking_id ? Number(r.booking_id) : null,
      userId: r.user_id ? Number(r.user_id) : null,
      userName: r.user_name || "Guest / Pet Parent",
      userEmail: r.user_email || "",
      promoCampaignId: r.promo_campaign_id ? Number(r.promo_campaign_id) : null,
      codeUsed: String(r.code_used || ""),
      codeType: r.code_type === "REFERRAL" ? "REFERRAL" : "PROMO",
      originalTotalCents: Number(r.original_total_cents || 0),
      discountCents: Number(r.discount_cents || 0),
      finalTotalCents: Number(r.final_total_cents || 0),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    })),
  };
}
