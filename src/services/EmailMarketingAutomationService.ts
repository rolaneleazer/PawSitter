import crypto from "crypto";
import { pool } from "../db/index.ts";
import { sendGlobalEmail, getGlobalMailConfig } from "./GlobalLarkMailService.ts";
import type {
  EmailAutomationDashboardPayload,
  EmailAutomationDelivery,
  EmailAutomationStep,
  MarketingSubscriber,
} from "../lib/promoMarketingTypes.ts";

let emailAutomationInitialized = false;
let backgroundWorkerStarted = false;

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function sanitizeInternalPath(rawPath: string | null | undefined): string {
  const p = String(rawPath || "/search").trim();
  if (p.startsWith("/") && !p.startsWith("//")) {
    return p.slice(0, 240);
  }
  return "/search";
}

function resolveAppOrigin(reqOrigin?: string): string {
  const configured = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  if (reqOrigin && /^https?:\/\//i.test(reqOrigin)) return reqOrigin.replace(/\/+$/, "");
  return "http://localhost:3000";
}

function interpolateTemplate(
  template: string,
  vars: { name: string; email: string; promoCode: string; siteName: string }
): string {
  return String(template || "")
    .replace(/\{\{\s*name\s*\}\}/gi, vars.name || "Pet Parent")
    .replace(/\{\{\s*email\s*\}\}/gi, vars.email)
    .replace(/\{\{\s*promo_code\s*\}\}/gi, vars.promoCode || "PAW50")
    .replace(/\{\{\s*site_name\s*\}\}/gi, vars.siteName);
}

function buildBrandedMarketingEmailHtml(params: {
  siteName: string;
  preheader: string;
  heading: string;
  bodyText: string;
  promoCode: string;
  ctaLabel: string;
  trackedCtaUrl: string;
  unsubscribeUrl: string;
}): string {
  const paragraphs = params.bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;color:#334155;font-size:15px;line-height:1.65;">${escapeHtml(
          p
        ).replace(/\n/g, "<br/>")}</p>`
    )
    .join("");

  const promoBlock = params.promoCode
    ? `
      <div style="margin:22px 0;padding:18px 20px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:14px;text-align:center;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#047857;margin-bottom:6px;">
          Your Personal Promo Code
        </div>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:800;letter-spacing:0.08em;color:#064e3b;">
          ${escapeHtml(params.promoCode)}
        </div>
        <div style="font-size:12px;color:#065f46;margin-top:6px;">
          Auto-applied when you click the button below
        </div>
      </div>`
    : "";

  return `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;background:#0f172a;color:#ffffff;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.01em;">${escapeHtml(params.siteName)}</div>
              <div style="font-size:12px;color:#94a3b8;margin-top:4px;">Verified Pet Sitters &amp; Loving Home Care</div>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px 24px;">
              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a;font-weight:800;">
                ${escapeHtml(params.heading)}
              </h1>
              ${paragraphs}
              ${promoBlock}
              <div style="margin:26px 0 8px;text-align:center;">
                <a href="${escapeHtml(params.trackedCtaUrl)}"
                   style="display:inline-block;padding:13px 28px;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;border-radius:10px;">
                  ${escapeHtml(params.ctaLabel)}
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
              <p style="margin:0 0 6px;font-size:12px;color:#64748b;">
                You received this email because you subscribed to offers from ${escapeHtml(params.siteName)}.
              </p>
              <a href="${escapeHtml(params.unsubscribeUrl)}" style="font-size:12px;color:#475569;text-decoration:underline;">
                Unsubscribe from marketing emails
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function mapStepRow(row: any): EmailAutomationStep {
  return {
    id: Number(row.id),
    stepKey: String(row.step_key || ""),
    title: String(row.title || ""),
    triggerType:
      row.trigger_type === "INSTANT_WELCOME" ? "INSTANT_WELCOME" : "RETURN_REMINDER",
    delayHours: Number(row.delay_hours || 0),
    subjectTemplate: String(row.subject_template || ""),
    preheader: String(row.preheader || ""),
    bodyTemplate: String(row.body_template || ""),
    ctaLabel: String(row.cta_label || "Find a Sitter"),
    ctaPath: String(row.cta_path || "/search"),
    attachedPromoCode: String(row.attached_promo_code || ""),
    skipIfBooked: Boolean(row.skip_if_booked),
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function ensureEmailAutomationTables(): Promise<void> {
  if (emailAutomationInitialized || !pool) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS marketing_subscribers (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      status TEXT NOT NULL DEFAULT 'SUBSCRIBED',
      source TEXT NOT NULL DEFAULT 'FOOTER_FORM',
      promo_code_claimed TEXT,
      user_id INTEGER,
      unsubscribe_token TEXT NOT NULL UNIQUE,
      converted_booking_id INTEGER,
      last_emailed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS email_automation_steps (
      id SERIAL PRIMARY KEY,
      step_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'RETURN_REMINDER',
      delay_hours INTEGER NOT NULL DEFAULT 0,
      subject_template TEXT NOT NULL,
      preheader TEXT NOT NULL DEFAULT '',
      body_template TEXT NOT NULL,
      cta_label TEXT NOT NULL DEFAULT 'Book a Trusted Sitter',
      cta_path TEXT NOT NULL DEFAULT '/search',
      attached_promo_code TEXT NOT NULL DEFAULT 'PAW50',
      skip_if_booked BOOLEAN NOT NULL DEFAULT true,
      is_active BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS email_automation_deliveries (
      id SERIAL PRIMARY KEY,
      subscriber_id INTEGER REFERENCES marketing_subscribers(id) ON DELETE CASCADE,
      step_id INTEGER REFERENCES email_automation_steps(id) ON DELETE SET NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      promo_code TEXT,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      sent_at TIMESTAMPTZ,
      clicked_at TIMESTAMPTZ,
      click_count INTEGER NOT NULL DEFAULT 0,
      tracking_token TEXT NOT NULL UNIQUE,
      error_message TEXT,
      smtp_message_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_email_deliveries_status_sched
      ON email_automation_deliveries(status, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_email_deliveries_subscriber
      ON email_automation_deliveries(subscriber_id, created_at DESC);
  `);

  const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM email_automation_steps`);
  if (Number(countRes.rows?.[0]?.cnt || 0) === 0) {
    const defaultSteps = [
      {
        stepKey: "welcome_instant",
        title: "Instant Welcome & Promo Code",
        triggerType: "INSTANT_WELCOME",
        delayHours: 0,
        subjectTemplate: "Welcome to {{site_name}} — Here is your {{promo_code}} welcome offer",
        preheader: "Your welcome discount is unlocked and ready to auto-apply at checkout.",
        bodyTemplate:
          "Hi {{name}},\n\nThank you for subscribing to {{site_name}}! Whenever you need trusted boarding, house sitting, drop-in visits, or daily dog walks, our ID-verified caregivers are ready to care for your pet like family.\n\nUse your code {{promo_code}} at checkout — or click below to auto-apply it right away.",
        ctaLabel: "Apply Code & Browse Sitters",
        ctaPath: "/search",
        attachedPromoCode: "PAW50",
        skipIfBooked: false,
        isActive: true,
        sortOrder: 1,
      },
      {
        stepKey: "return_reminder_48h",
        title: "48-Hour Return Reminder",
        triggerType: "RETURN_REMINDER",
        delayHours: 48,
        subjectTemplate: "Still looking for a trusted sitter? Your {{promo_code}} savings are waiting",
        preheader: "Come back and meet verified local pet sitters near you.",
        bodyTemplate:
          "Hi {{name}},\n\nJust a quick reminder that your welcome code {{promo_code}} is still active and ready to save you money on your first booking.\n\nBrowse caregiver profiles, read verified pet parent reviews, and schedule a meet-and-greet in minutes.",
        ctaLabel: "Return & Find a Sitter",
        ctaPath: "/search",
        attachedPromoCode: "PAW50",
        skipIfBooked: true,
        isActive: true,
        sortOrder: 2,
      },
      {
        stepKey: "return_reminder_day5",
        title: "Day 5 Expiring Offer Nudge",
        triggerType: "RETURN_REMINDER",
        delayHours: 120,
        subjectTemplate: "Don't miss out — redeem {{promo_code}} before this offer ends",
        preheader: "Book your pet's next stay with verified caregivers and instant savings.",
        bodyTemplate:
          "Hi {{name}},\n\nPlanning a weekend getaway, office day, or holiday trip? Lock in a trusted sitter early and save with code {{promo_code}}.\n\nClick below to return directly to our verified sitter directory with your discount automatically applied.",
        ctaLabel: "Claim My Discount Now",
        ctaPath: "/offers/first-booking-50",
        attachedPromoCode: "PAW50",
        skipIfBooked: true,
        isActive: true,
        sortOrder: 3,
      },
    ];

    for (const s of defaultSteps) {
      await pool.query(
        `INSERT INTO email_automation_steps (
          step_key, title, trigger_type, delay_hours, subject_template, preheader,
          body_template, cta_label, cta_path, attached_promo_code, skip_if_booked, is_active, sort_order
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (step_key) DO NOTHING`,
        [
          s.stepKey,
          s.title,
          s.triggerType,
          s.delayHours,
          s.subjectTemplate,
          s.preheader,
          s.bodyTemplate,
          s.ctaLabel,
          s.ctaPath,
          s.attachedPromoCode,
          s.skipIfBooked,
          s.isActive,
          s.sortOrder,
        ]
      );
    }
  }

  emailAutomationInitialized = true;
}

async function getBrandName(): Promise<string> {
  try {
    const res = await pool.query(
      `SELECT config_json FROM site_settings WHERE config_key = 'GLOBAL_SITE_CONFIG' LIMIT 1`
    );
    const cfg = res.rows?.[0]?.config_json;
    const parsed = typeof cfg === "string" ? JSON.parse(cfg) : cfg;
    return parsed?.global?.siteName || "The Pet Sitters";
  } catch {
    return "The Pet Sitters";
  }
}

async function subscriberHasBooking(subscriber: {
  user_id?: number | null;
  email: string;
  converted_booking_id?: number | null;
}): Promise<boolean> {
  if (subscriber.converted_booking_id) return true;
  try {
    const res = await pool.query(
      `SELECT b.id FROM bookings b
       LEFT JOIN users u ON u.id = b.owner_id
       WHERE b.status != 'CANCELLED'
         AND (b.owner_id = $1 OR LOWER(u.email) = LOWER($2))
       LIMIT 1`,
      [subscriber.user_id || -1, subscriber.email]
    );
    return res.rows.length > 0;
  } catch {
    return false;
  }
}

async function dispatchDeliveryRow(deliveryId: number, reqOrigin?: string): Promise<boolean> {
  const res = await pool.query(
    `SELECT d.*, s.email AS sub_email, s.name AS sub_name, s.status AS sub_status,
            s.user_id AS sub_user_id, s.unsubscribe_token, s.promo_code_claimed, s.converted_booking_id,
            st.title AS step_title, st.preheader, st.body_template, st.cta_label, st.cta_path,
            st.attached_promo_code, st.skip_if_booked
     FROM email_automation_deliveries d
     JOIN marketing_subscribers s ON s.id = d.subscriber_id
     LEFT JOIN email_automation_steps st ON st.id = d.step_id
     WHERE d.id = $1
     LIMIT 1`,
    [deliveryId]
  );

  if (res.rows.length === 0) return false;
  const row = res.rows[0];

  if (row.sub_status === "UNSUBSCRIBED") {
    await pool.query(
      `UPDATE email_automation_deliveries SET status = 'SKIPPED', error_message = 'Subscriber opted out' WHERE id = $1`,
      [deliveryId]
    );
    return false;
  }

  if (row.skip_if_booked) {
    const booked = await subscriberHasBooking({
      user_id: row.sub_user_id,
      email: row.sub_email,
      converted_booking_id: row.converted_booking_id,
    });
    if (booked) {
      await pool.query(
        `UPDATE email_automation_deliveries SET status = 'SKIPPED', error_message = 'Skipped: subscriber already booked' WHERE id = $1`,
        [deliveryId]
      );
      return false;
    }
  }

  const siteName = await getBrandName();
  const origin = resolveAppOrigin(reqOrigin);
  const promoCode = (row.promo_code || row.attached_promo_code || row.promo_code_claimed || "").trim().toUpperCase();
  const vars = {
    name: row.sub_name || "Pet Parent",
    email: row.sub_email,
    promoCode,
    siteName,
  };

  const subject = interpolateTemplate(row.subject || "Welcome from {{site_name}}", vars);
  const preheader = interpolateTemplate(row.preheader || "", vars);
  const bodyText = interpolateTemplate(
    row.body_template || "Come back and book a trusted pet sitter with code {{promo_code}}.",
    vars
  );
  const ctaPath = sanitizeInternalPath(row.cta_path || "/search");
  const trackedCtaUrl = `${origin}/api/marketing-automation/click/${encodeURIComponent(
    row.tracking_token
  )}?to=${encodeURIComponent(ctaPath)}${promoCode ? `&promo=${encodeURIComponent(promoCode)}` : ""}`;
  const unsubscribeUrl = `${origin}/api/marketing-automation/unsubscribe?token=${encodeURIComponent(
    row.unsubscribe_token
  )}`;

  const html = buildBrandedMarketingEmailHtml({
    siteName,
    preheader,
    heading: subject,
    bodyText,
    promoCode,
    ctaLabel: row.cta_label || "Return & Book Now",
    trackedCtaUrl,
    unsubscribeUrl,
  });

  const text = `${subject}\n\n${bodyText}${
    promoCode ? `\n\nPromo Code: ${promoCode}` : ""
  }\n\nBook here: ${trackedCtaUrl}\n\nUnsubscribe: ${unsubscribeUrl}`;

  const mailRes = await sendGlobalEmail({
    to: row.sub_email,
    subject,
    text,
    html,
    moduleSource: "EMAIL_AUTOMATION",
  });

  if (mailRes.sent) {
    await pool.query(
      `UPDATE email_automation_deliveries
       SET status = 'SENT', sent_at = NOW(), error_message = NULL, smtp_message_id = $1
       WHERE id = $2`,
      [mailRes.messageId || null, deliveryId]
    );
    await pool.query(
      `UPDATE marketing_subscribers SET last_emailed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [row.subscriber_id]
    );
    return true;
  }

  await pool.query(
    `UPDATE email_automation_deliveries
     SET status = 'FAILED', error_message = $1
     WHERE id = $2`,
    [mailRes.error || "SMTP delivery failed", deliveryId]
  );
  return false;
}

/**
 * Subscribe a visitor from Promo Popup, Footer Form, or Promo Landing Page.
 * Immediately sends active INSTANT_WELCOME step(s) and queues active RETURN_REMINDER step(s).
 */
export async function subscribeForReturnMarketing(params: {
  email: string;
  name?: string;
  source?: "PROMO_POPUP" | "FOOTER_FORM" | "PROMO_PAGE" | "MANUAL";
  promoCode?: string;
  userId?: number | null;
  reqOrigin?: string;
}): Promise<{
  subscriber: MarketingSubscriber;
  alreadySubscribed: boolean;
  welcomeEmailSent: boolean;
  welcomeEmailError?: string;
  scheduledRemindersCount: number;
}> {
  await ensureEmailAutomationTables();

  const cleanEmail = String(params.email || "").trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }

  const cleanName = String(params.name || "").trim().slice(0, 80) || null;
  const cleanPromo = String(params.promoCode || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32) || null;
  const validSources = ["PROMO_POPUP", "FOOTER_FORM", "PROMO_PAGE", "MANUAL"];
  const source = validSources.includes(params.source || "") ? params.source! : "FOOTER_FORM";

  // Link existing registered user by email if userId not passed
  let resolvedUserId = params.userId || null;
  if (!resolvedUserId) {
    const uRes = await pool
      .query(`SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`, [cleanEmail])
      .catch(() => ({ rows: [] }));
    if (uRes.rows.length > 0) {
      resolvedUserId = Number(uRes.rows[0].id);
    }
  }

  const existing = await pool.query(
    `SELECT * FROM marketing_subscribers WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanEmail]
  );

  let subscriberRow: any;
  let alreadySubscribed = false;

  if (existing.rows.length > 0) {
    alreadySubscribed = existing.rows[0].status === "SUBSCRIBED";
    const updated = await pool.query(
      `UPDATE marketing_subscribers
       SET status = 'SUBSCRIBED',
           name = COALESCE($1, name),
           promo_code_claimed = COALESCE($2, promo_code_claimed),
           user_id = COALESCE($3, user_id),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [cleanName, cleanPromo, resolvedUserId, existing.rows[0].id]
    );
    subscriberRow = updated.rows[0];
  } else {
    const unsubToken = crypto.randomBytes(24).toString("hex");
    const inserted = await pool.query(
      `INSERT INTO marketing_subscribers (
        email, name, status, source, promo_code_claimed, user_id, unsubscribe_token
      ) VALUES ($1, $2, 'SUBSCRIBED', $3, $4, $5, $6)
      RETURNING *`,
      [cleanEmail, cleanName, source, cleanPromo, resolvedUserId, unsubToken]
    );
    subscriberRow = inserted.rows[0];
  }

  // Enqueue active sequence steps (skip duplicate steps already created for this subscriber)
  const stepsRes = await pool.query(
    `SELECT * FROM email_automation_steps WHERE is_active = true ORDER BY sort_order ASC, id ASC`
  );
  const siteName = await getBrandName();

  let welcomeEmailSent = false;
  let welcomeEmailError: string | undefined;
  let scheduledRemindersCount = 0;

  for (const step of stepsRes.rows) {
    const existingDelivery = await pool.query(
      `SELECT id, status FROM email_automation_deliveries
       WHERE subscriber_id = $1 AND step_id = $2
       LIMIT 1`,
      [subscriberRow.id, step.id]
    );
    // Avoid spamming duplicate reminders if already subscribed & already received this step
    if (existingDelivery.rows.length > 0 && alreadySubscribed) {
      continue;
    }

    const promoForEmail = cleanPromo || step.attached_promo_code || "";
    const subject = interpolateTemplate(step.subject_template, {
      name: subscriberRow.name || "Pet Parent",
      email: cleanEmail,
      promoCode: promoForEmail,
      siteName,
    });
    const trackingToken = crypto.randomBytes(18).toString("hex");
    const delayMs = Math.max(0, Number(step.delay_hours || 0)) * 3600 * 1000;
    const scheduledFor = new Date(Date.now() + delayMs).toISOString();

    const delInsert = await pool.query(
      `INSERT INTO email_automation_deliveries (
        subscriber_id, step_id, recipient_email, subject, promo_code, status, scheduled_for, tracking_token
      ) VALUES ($1, $2, $3, $4, $5, 'QUEUED', $6, $7)
      RETURNING id`,
      [
        subscriberRow.id,
        step.id,
        cleanEmail,
        subject,
        promoForEmail || null,
        scheduledFor,
        trackingToken,
      ]
    );

    const deliveryId = Number(delInsert.rows[0].id);

    if (step.trigger_type === "INSTANT_WELCOME" || Number(step.delay_hours || 0) === 0) {
      const sent = await dispatchDeliveryRow(deliveryId, params.reqOrigin);
      if (sent) {
        welcomeEmailSent = true;
      } else {
        const errCheck = await pool.query(
          `SELECT error_message FROM email_automation_deliveries WHERE id = $1`,
          [deliveryId]
        );
        welcomeEmailError = errCheck.rows?.[0]?.error_message || undefined;
      }
    } else {
      scheduledRemindersCount++;
    }
  }

  return {
    subscriber: {
      id: Number(subscriberRow.id),
      email: subscriberRow.email,
      name: subscriberRow.name || "",
      status: subscriberRow.status,
      source: subscriberRow.source,
      promoCodeClaimed: subscriberRow.promo_code_claimed || "",
      userId: subscriberRow.user_id ? Number(subscriberRow.user_id) : null,
      convertedBookingId: subscriberRow.converted_booking_id
        ? Number(subscriberRow.converted_booking_id)
        : null,
      emailsSentCount: welcomeEmailSent ? 1 : 0,
      totalClicks: 0,
      lastEmailedAt: subscriberRow.last_emailed_at
        ? new Date(subscriberRow.last_emailed_at).toISOString()
        : null,
      createdAt: subscriberRow.created_at
        ? new Date(subscriberRow.created_at).toISOString()
        : new Date().toISOString(),
    },
    alreadySubscribed,
    welcomeEmailSent,
    welcomeEmailError,
    scheduledRemindersCount,
  };
}

/**
 * Mark subscriber as converted when a booking completes and skip pending skip_if_booked reminders.
 */
export async function markSubscriberConvertedOnBooking(params: {
  bookingId: number;
  userId?: number | null;
  email?: string | null;
}): Promise<void> {
  await ensureEmailAutomationTables();
  if (!params.userId && !params.email) return;

  try {
    const subRes = await pool.query(
      `UPDATE marketing_subscribers
       SET converted_booking_id = COALESCE(converted_booking_id, $1),
           user_id = COALESCE(user_id, $2),
           updated_at = NOW()
       WHERE user_id = $2 OR ($3::text IS NOT NULL AND LOWER(email) = LOWER($3))
       RETURNING id`,
      [params.bookingId, params.userId || -1, params.email || null]
    );
    for (const row of subRes.rows) {
      await pool.query(
        `UPDATE email_automation_deliveries d
         SET status = 'SKIPPED', error_message = 'Converted: booking completed'
         FROM email_automation_steps st
         WHERE d.step_id = st.id
           AND d.subscriber_id = $1
           AND d.status = 'QUEUED'
           AND st.skip_if_booked = true`,
        [row.id]
      );
    }
  } catch (err) {
    console.warn("Subscriber conversion sync note:", err);
  }
}

export async function processDueEmailDeliveries(reqOrigin?: string): Promise<{
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
}> {
  await ensureEmailAutomationTables();
  const due = await pool.query(
    `SELECT id FROM email_automation_deliveries
     WHERE status = 'QUEUED' AND scheduled_for <= NOW()
     ORDER BY scheduled_for ASC
     LIMIT 30`
  );

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const row of due.rows) {
    await dispatchDeliveryRow(Number(row.id), reqOrigin);
    const check = await pool.query(
      `SELECT status FROM email_automation_deliveries WHERE id = $1`,
      [row.id]
    );
    const st = check.rows?.[0]?.status;
    if (st === "SENT") sent++;
    else if (st === "SKIPPED") skipped++;
    else failed++;
  }

  return { processed: due.rows.length, sent, failed, skipped };
}

export function startEmailAutomationBackgroundWorker(): void {
  if (backgroundWorkerStarted || process.env.VERCEL === "1") return;
  backgroundWorkerStarted = true;
  setInterval(() => {
    processDueEmailDeliveries().catch((err) => {
      console.warn("[EmailAutomationWorker] tick error:", err?.message || err);
    });
  }, 5 * 60 * 1000);
}

export async function trackEmailClick(trackingToken: string): Promise<boolean> {
  await ensureEmailAutomationTables();
  if (!trackingToken || trackingToken.length < 10) return false;
  const res = await pool.query(
    `UPDATE email_automation_deliveries
     SET click_count = click_count + 1,
         clicked_at = COALESCE(clicked_at, NOW())
     WHERE tracking_token = $1
     RETURNING id`,
    [trackingToken]
  );
  return res.rows.length > 0;
}

export async function unsubscribeByToken(token: string): Promise<{
  success: boolean;
  email?: string;
}> {
  await ensureEmailAutomationTables();
  if (!token || token.length < 16) return { success: false };

  const res = await pool.query(
    `UPDATE marketing_subscribers
     SET status = 'UNSUBSCRIBED', updated_at = NOW()
     WHERE unsubscribe_token = $1
     RETURNING id, email`,
    [token]
  );
  if (res.rows.length === 0) return { success: false };

  await pool.query(
    `UPDATE email_automation_deliveries
     SET status = 'SKIPPED', error_message = 'Subscriber unsubscribed'
     WHERE subscriber_id = $1 AND status = 'QUEUED'`,
    [res.rows[0].id]
  );

  return { success: true, email: res.rows[0].email };
}

export async function getEmailAutomationDashboard(): Promise<EmailAutomationDashboardPayload> {
  await ensureEmailAutomationTables();

  const [stepsRes, stepStatsRes, subsRes, deliveriesRes, smtpCfg] = await Promise.all([
    pool.query(`SELECT * FROM email_automation_steps ORDER BY sort_order ASC, id ASC`),
    pool.query(`
      SELECT step_id,
        COUNT(*) FILTER (WHERE status = 'SENT')::int AS sent_count,
        COUNT(*) FILTER (WHERE click_count > 0)::int AS clicked_count,
        COUNT(*) FILTER (WHERE status = 'QUEUED')::int AS queued_count,
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed_count
      FROM email_automation_deliveries
      GROUP BY step_id
    `),
    pool.query(`
      SELECT s.*,
        (SELECT COUNT(*)::int FROM email_automation_deliveries d WHERE d.subscriber_id = s.id AND d.status = 'SENT') AS emails_sent_count,
        (SELECT COALESCE(SUM(d.click_count), 0)::int FROM email_automation_deliveries d WHERE d.subscriber_id = s.id) AS total_clicks
      FROM marketing_subscribers s
      ORDER BY s.created_at DESC
      LIMIT 200
    `),
    pool.query(`
      SELECT d.*, st.title AS step_title, st.trigger_type
      FROM email_automation_deliveries d
      LEFT JOIN email_automation_steps st ON st.id = d.step_id
      ORDER BY d.created_at DESC
      LIMIT 150
    `),
    getGlobalMailConfig().catch(() => ({
      enabled: false,
      smtpPassConfigured: false,
      userEmail: "",
    })),
  ]);

  const stepStatMap = new Map<number, any>();
  for (const r of stepStatsRes.rows) {
    stepStatMap.set(Number(r.step_id), r);
  }

  const steps: EmailAutomationStep[] = stepsRes.rows.map((row: any) => {
    const base = mapStepRow(row);
    const stat = stepStatMap.get(base.id) || {};
    return {
      ...base,
      sentCount: Number(stat.sent_count || 0),
      clickedCount: Number(stat.clicked_count || 0),
      queuedCount: Number(stat.queued_count || 0),
      failedCount: Number(stat.failed_count || 0),
    };
  });

  const subscribers: MarketingSubscriber[] = subsRes.rows.map((r: any) => ({
    id: Number(r.id),
    email: r.email,
    name: r.name || "",
    status: r.status === "UNSUBSCRIBED" ? "UNSUBSCRIBED" : "SUBSCRIBED",
    source: r.source || "FOOTER_FORM",
    promoCodeClaimed: r.promo_code_claimed || "",
    userId: r.user_id ? Number(r.user_id) : null,
    convertedBookingId: r.converted_booking_id ? Number(r.converted_booking_id) : null,
    emailsSentCount: Number(r.emails_sent_count || 0),
    totalClicks: Number(r.total_clicks || 0),
    lastEmailedAt: r.last_emailed_at ? new Date(r.last_emailed_at).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));

  const deliveries: EmailAutomationDelivery[] = deliveriesRes.rows.map((r: any) => ({
    id: Number(r.id),
    subscriberId: Number(r.subscriber_id),
    stepId: r.step_id ? Number(r.step_id) : null,
    stepTitle: r.step_title || "Automated Email",
    triggerType: r.trigger_type || "RETURN_REMINDER",
    recipientEmail: r.recipient_email,
    subject: r.subject,
    promoCode: r.promo_code || "",
    status: r.status,
    scheduledFor: r.scheduled_for ? new Date(r.scheduled_for).toISOString() : new Date().toISOString(),
    sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
    clickedAt: r.clicked_at ? new Date(r.clicked_at).toISOString() : null,
    clickCount: Number(r.click_count || 0),
    errorMessage: r.error_message || null,
    smtpMessageId: r.smtp_message_id || null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));

  const totalSubscribers = subscribers.length;
  const activeSubscribers = subscribers.filter((s) => s.status === "SUBSCRIBED").length;
  const unsubscribedCount = subscribers.filter((s) => s.status === "UNSUBSCRIBED").length;
  const convertedSubscribers = subscribers.filter((s) => Boolean(s.convertedBookingId)).length;

  const totalEmailsSent = deliveries.filter((d) => d.status === "SENT").length;
  const queuedEmails = deliveries.filter((d) => d.status === "QUEUED").length;
  const failedEmails = deliveries.filter((d) => d.status === "FAILED").length;
  const totalAttempted = totalEmailsSent + failedEmails;
  const deliveryRatePct =
    totalAttempted > 0 ? Number(((totalEmailsSent / totalAttempted) * 100).toFixed(1)) : 100;
  const totalClicks = deliveries.reduce((acc, d) => acc + d.clickCount, 0);
  const clickedDeliveries = deliveries.filter((d) => d.clickCount > 0).length;
  const clickThroughRatePct =
    totalEmailsSent > 0 ? Number(((clickedDeliveries / totalEmailsSent) * 100).toFixed(1)) : 0;

  return {
    kpis: {
      totalSubscribers,
      activeSubscribers,
      unsubscribedCount,
      totalEmailsSent,
      queuedEmails,
      failedEmails,
      deliveryRatePct,
      totalClicks,
      clickThroughRatePct,
      convertedSubscribers,
    },
    steps,
    subscribers,
    deliveries,
    smtpReady: Boolean((smtpCfg as any).enabled && (smtpCfg as any).smtpPassConfigured),
    smtpUserEmail: String((smtpCfg as any).userEmail || ""),
  };
}

export async function updateAutomationStep(id: number, input: any): Promise<EmailAutomationStep> {
  await ensureEmailAutomationTables();
  const title = String(input.title || "").trim();
  const subjectTemplate = String(input.subjectTemplate || "").trim();
  const bodyTemplate = String(input.bodyTemplate || "").trim();
  if (!title || !subjectTemplate || !bodyTemplate) {
    throw new Error("Step title, subject, and body template are required.");
  }
  const triggerType =
    input.triggerType === "INSTANT_WELCOME" ? "INSTANT_WELCOME" : "RETURN_REMINDER";
  const delayHours =
    triggerType === "INSTANT_WELCOME"
      ? 0
      : Math.max(1, Math.min(720, Math.floor(Number(input.delayHours || 24))));

  const res = await pool.query(
    `UPDATE email_automation_steps SET
      title = $1,
      trigger_type = $2,
      delay_hours = $3,
      subject_template = $4,
      preheader = $5,
      body_template = $6,
      cta_label = $7,
      cta_path = $8,
      attached_promo_code = $9,
      skip_if_booked = $10,
      is_active = $11,
      updated_at = NOW()
     WHERE id = $12
     RETURNING *`,
    [
      title.slice(0, 120),
      triggerType,
      delayHours,
      subjectTemplate.slice(0, 200),
      String(input.preheader || "").trim().slice(0, 200),
      bodyTemplate.slice(0, 4000),
      String(input.ctaLabel || "Return & Book Now").trim().slice(0, 60),
      sanitizeInternalPath(input.ctaPath),
      String(input.attachedPromoCode || "").trim().toUpperCase().slice(0, 32),
      Boolean(input.skipIfBooked),
      Boolean(input.isActive),
      id,
    ]
  );

  if (res.rows.length === 0) throw new Error("Automation step not found.");
  return mapStepRow(res.rows[0]);
}

export async function createAutomationStep(input: any): Promise<EmailAutomationStep> {
  await ensureEmailAutomationTables();
  const title = String(input.title || "").trim();
  const subjectTemplate = String(input.subjectTemplate || "").trim();
  const bodyTemplate = String(input.bodyTemplate || "").trim();
  if (!title || !subjectTemplate || !bodyTemplate) {
    throw new Error("Step title, subject, and email body are required.");
  }
  const triggerType =
    input.triggerType === "INSTANT_WELCOME" ? "INSTANT_WELCOME" : "RETURN_REMINDER";
  const delayHours =
    triggerType === "INSTANT_WELCOME"
      ? 0
      : Math.max(1, Math.min(720, Math.floor(Number(input.delayHours || 72))));
  const stepKey = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const maxSort = await pool.query(`SELECT COALESCE(MAX(sort_order), 0)::int AS m FROM email_automation_steps`);
  const nextOrder = Number(maxSort.rows?.[0]?.m || 0) + 1;

  const res = await pool.query(
    `INSERT INTO email_automation_steps (
      step_key, title, trigger_type, delay_hours, subject_template, preheader,
      body_template, cta_label, cta_path, attached_promo_code, skip_if_booked, is_active, sort_order
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    RETURNING *`,
    [
      stepKey,
      title.slice(0, 120),
      triggerType,
      delayHours,
      subjectTemplate.slice(0, 200),
      String(input.preheader || "").trim().slice(0, 200),
      bodyTemplate.slice(0, 4000),
      String(input.ctaLabel || "Return & Book Now").trim().slice(0, 60),
      sanitizeInternalPath(input.ctaPath),
      String(input.attachedPromoCode || "").trim().toUpperCase().slice(0, 32),
      Boolean(input.skipIfBooked ?? true),
      Boolean(input.isActive ?? true),
      nextOrder,
    ]
  );
  return mapStepRow(res.rows[0]);
}

export async function deleteAutomationStep(id: number): Promise<void> {
  await ensureEmailAutomationTables();
  await pool.query(`DELETE FROM email_automation_steps WHERE id = $1`, [id]);
}

export async function retryFailedDelivery(deliveryId: number, reqOrigin?: string): Promise<boolean> {
  await ensureEmailAutomationTables();
  await pool.query(
    `UPDATE email_automation_deliveries SET status = 'QUEUED', error_message = NULL WHERE id = $1`,
    [deliveryId]
  );
  return dispatchDeliveryRow(deliveryId, reqOrigin);
}

export async function sendTestAutomationEmail(params: {
  stepId: number;
  recipientEmail: string;
  reqOrigin?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  await ensureEmailAutomationTables();
  const cleanEmail = String(params.recipientEmail || "").trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    return { success: false, error: "Please enter a valid recipient email address." };
  }

  const stepRes = await pool.query(
    `SELECT * FROM email_automation_steps WHERE id = $1 LIMIT 1`,
    [params.stepId]
  );
  if (stepRes.rows.length === 0) {
    return { success: false, error: "Automation step not found." };
  }
  const step = stepRes.rows[0];
  const siteName = await getBrandName();
  const origin = resolveAppOrigin(params.reqOrigin);
  const promoCode = String(step.attached_promo_code || "PAW50").trim().toUpperCase();
  const vars = { name: "Test Pet Parent", email: cleanEmail, promoCode, siteName };

  const subject = `[Test] ${interpolateTemplate(step.subject_template, vars)}`;
  const preheader = interpolateTemplate(step.preheader || "", vars);
  const bodyText = interpolateTemplate(step.body_template, vars);
  const ctaPath = sanitizeInternalPath(step.cta_path || "/search");
  const ctaUrl = `${origin}${ctaPath}${promoCode ? `?promo=${encodeURIComponent(promoCode)}` : ""}`;

  const html = buildBrandedMarketingEmailHtml({
    siteName,
    preheader,
    heading: subject,
    bodyText,
    promoCode,
    ctaLabel: step.cta_label || "Return & Book Now",
    trackedCtaUrl: ctaUrl,
    unsubscribeUrl: `${origin}/`,
  });

  const mailRes = await sendGlobalEmail({
    to: cleanEmail,
    subject,
    text: `${subject}\n\n${bodyText}\n\nCode: ${promoCode}\nLink: ${ctaUrl}`,
    html,
    moduleSource: "EMAIL_AUTOMATION_TEST",
  });
  return {
    success: mailRes.sent,
    messageId: mailRes.messageId,
    error: mailRes.error,
  };
}

export async function updateSubscriberStatus(
  id: number,
  status: "SUBSCRIBED" | "UNSUBSCRIBED"
): Promise<void> {
  await ensureEmailAutomationTables();
  await pool.query(
    `UPDATE marketing_subscribers SET status = $1, updated_at = NOW() WHERE id = $2`,
    [status, id]
  );
  if (status === "UNSUBSCRIBED") {
    await pool.query(
      `UPDATE email_automation_deliveries SET status = 'SKIPPED', error_message = 'Unsubscribed by admin' WHERE subscriber_id = $1 AND status = 'QUEUED'`,
      [id]
    );
  }
}
