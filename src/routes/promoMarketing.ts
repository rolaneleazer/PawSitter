import { Router, type Request, type Response } from "express";
import { requireRole, type AuthRequest } from "../middleware/auth.ts";
import { verifySessionTokenAsync } from "../lib/server-auth.ts";
import { adminAuth } from "../lib/firebase-admin.ts";
import { db, pool } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { eq } from "drizzle-orm";
import {
  createPromoCampaign,
  deletePromoCampaign,
  getActiveStorefrontPromos,
  getPromoAnalytics,
  getPublicPromoBySlug,
  listAdminPromoCampaigns,
  recordPromoEvent,
  togglePromoCampaignStatus,
  updatePromoCampaign,
  validateCheckoutCode,
} from "../services/PromoCampaignService.ts";
import {
  createAutomationStep,
  deleteAutomationStep,
  getEmailAutomationDashboard,
  processDueEmailDeliveries,
  retryFailedDelivery,
  sendTestAutomationEmail,
  subscribeForReturnMarketing,
  trackEmailClick,
  unsubscribeByToken,
  updateAutomationStep,
  updateSubscriberStatus,
} from "../services/EmailMarketingAutomationService.ts";

// Lightweight in-memory rate limiter for public subscribe endpoint
const subscribeRateWindow = new Map<string, { count: number; resetAt: number }>();

function checkSubscribeRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = subscribeRateWindow.get(ip);
  if (!entry || now > entry.resetAt) {
    subscribeRateWindow.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count++;
  return true;
}

async function resolveOptionalUserId(req: Request): Promise<number | null> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.split("Bearer ")[1]?.trim();
    if (!token) return null;

    let uid: string | null = null;
    const sessionUser = await verifySessionTokenAsync(token);
    if (sessionUser?.uid) {
      uid = sessionUser.uid;
    } else {
      const fb = await adminAuth.verifyIdToken(token).catch(() => null);
      uid = fb?.uid || null;
    }
    if (!uid) return null;

    const found = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid)).limit(1);
    return found[0]?.id ?? null;
  } catch {
    return null;
  }
}

function getRequestOrigin(req: Request): string {
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "http";
  const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}

// =============================================================================
// 1. PUBLIC STOREFRONT PROMOS ROUTER (/api/public/promos)
// =============================================================================
export const publicPromoRouter = Router();

// GET /api/public/promos/active - Active storefront offers + optional user booking count for trigger targeting
publicPromoRouter.get("/active", async (req: Request, res: Response) => {
  try {
    const [promos, userId] = await Promise.all([
      getActiveStorefrontPromos(),
      resolveOptionalUserId(req),
    ]);

    let userBookingsCount = 0;
    if (userId && pool) {
      const bRes = await pool
        .query(`SELECT COUNT(*)::int AS cnt FROM bookings WHERE owner_id = $1 AND status != 'CANCELLED'`, [
          userId,
        ])
        .catch(() => ({ rows: [{ cnt: 0 }] }));
      userBookingsCount = Number(bRes.rows?.[0]?.cnt || 0);
    }

    res.json({
      promos,
      viewerContext: {
        isAuthenticated: Boolean(userId),
        userBookingsCount,
      },
    });
  } catch (err: any) {
    console.error("Fetch active promos error:", err);
    res.status(500).json({ error: "Failed to load active offers" });
  }
});

// GET /api/public/promos/slug/:slug - Public promo landing page payload
publicPromoRouter.get("/slug/:slug", async (req: Request, res: Response) => {
  try {
    const promo = await getPublicPromoBySlug(req.params.slug);
    if (!promo || !promo.showLandingPage) {
      return res.status(404).json({ error: "Offer not found" });
    }
    res.json({ promo });
  } catch (err: any) {
    console.error("Fetch promo by slug error:", err);
    res.status(500).json({ error: "Failed to load offer details" });
  }
});

// POST /api/public/promos/event - Track impression / claim / banner click / page view / dismiss
publicPromoRouter.post("/event", async (req: Request, res: Response) => {
  try {
    const { campaignId, eventType, visitorKey, route } = req.body || {};
    const userId = await resolveOptionalUserId(req);
    await recordPromoEvent({
      campaignId: Number(campaignId),
      eventType,
      visitorKey,
      userId,
      route,
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to log promo event" });
  }
});

// POST /api/public/promos/validate - Unified checkout validator for Promo OR Referral code (one code per booking)
publicPromoRouter.post("/validate", async (req: Request, res: Response) => {
  try {
    const { code, subtotalCents, ownerFeeCents = 0, modality } = req.body || {};
    const userId = await resolveOptionalUserId(req);
    const result = await validateCheckoutCode({
      code: String(code || ""),
      subtotalCents: Number(subtotalCents || 0),
      ownerFeeCents: Number(ownerFeeCents || 0),
      modality: modality ? String(modality) : undefined,
      userId,
    });
    res.json(result);
  } catch (err: any) {
    console.error("Validate promo code error:", err);
    res.status(500).json({ valid: false, error: "Unable to validate code right now." });
  }
});

// =============================================================================
// 2. PUBLIC MARKETING AUTOMATION ROUTER (/api/marketing-automation)
// =============================================================================
export const publicMarketingAutomationRouter = Router();

// POST /api/marketing-automation/subscribe - Subscribe from Promo Popup, Footer, or Offers Page
publicMarketingAutomationRouter.post("/subscribe", async (req: Request, res: Response) => {
  try {
    const ip =
      ((req.headers["x-forwarded-for"] as string) || "").split(",")[0]?.trim() ||
      req.socket?.remoteAddress ||
      "unknown";
    if (!checkSubscribeRateLimit(ip)) {
      return res.status(429).json({ error: "Too many subscription requests. Please try again later." });
    }

    const { email, name, source, promoCode } = req.body || {};
    const userId = await resolveOptionalUserId(req);
    const result = await subscribeForReturnMarketing({
      email,
      name,
      source,
      promoCode,
      userId,
      reqOrigin: getRequestOrigin(req),
    });

    res.json({
      success: true,
      ...result,
      message: result.welcomeEmailSent
        ? "Subscribed! Check your inbox for your welcome offer & return link."
        : "You're subscribed! Your welcome offer has been unlocked.",
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Could not complete subscription." });
  }
});

// GET /api/marketing-automation/click/:token - Track return click & redirect safely to internal app path
publicMarketingAutomationRouter.get("/click/:token", async (req: Request, res: Response) => {
  try {
    const trackingToken = String(req.params.token || "").trim();
    await trackEmailClick(trackingToken).catch(() => {});

    const rawTo = String(req.query.to || "/search").trim();
    const safeTo = rawTo.startsWith("/") && !rawTo.startsWith("//") ? rawTo : "/search";
    const promo = String(req.query.promo || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");

    const sep = safeTo.includes("?") ? "&" : "?";
    const redirectUrl = promo ? `${safeTo}${sep}promo=${encodeURIComponent(promo)}` : safeTo;
    res.redirect(302, redirectUrl);
  } catch {
    res.redirect(302, "/search");
  }
});

// GET /api/marketing-automation/unsubscribe?token=... - Signed one-click unsubscribe
publicMarketingAutomationRouter.get("/unsubscribe", async (req: Request, res: Response) => {
  try {
    const token = String(req.query.token || "").trim();
    const result = await unsubscribeByToken(token);
    if (req.headers.accept?.includes("application/json")) {
      return res.json(result);
    }
    const statusText = result.success
      ? `You have been unsubscribed (${result.email}) and will no longer receive automated marketing emails.`
      : "This unsubscribe link is invalid or has already been processed.";
    res.status(result.success ? 200 : 400).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Email Preferences</title></head>
<body style="margin:0;padding:40px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#0f172a;">
  <div style="max-width:460px;margin:48px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;text-align:center;">
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">${result.success ? "Unsubscribed Successfully" : "Invalid Link"}</h1>
    <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.6;">${statusText.replace(/</g, "&lt;")}</p>
    <a href="/" style="display:inline-block;padding:10px 20px;background:#0f172a;color:#fff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Return to Home</a>
  </div>
</body>
</html>`);
  } catch {
    res.status(500).send("Unable to process unsubscribe request.");
  }
});

// =============================================================================
// 3. ADMIN PROMO STUDIO & EMAIL AUTOMATION ROUTER (/api/v1/admin/promos)
// =============================================================================
export const adminPromoMarketingRouter = Router();
adminPromoMarketingRouter.use(requireRole(["ADMIN"]));

// GET /api/v1/admin/promos - List all promo campaigns
adminPromoMarketingRouter.get("/", async (_req: AuthRequest, res: Response) => {
  try {
    const campaigns = await listAdminPromoCampaigns();
    res.json({ campaigns });
  } catch (err: any) {
    console.error("Admin list promos error:", err);
    res.status(500).json({ error: "Failed to fetch promo campaigns", cause: err.message });
  }
});

// POST /api/v1/admin/promos - Create a new promo campaign
adminPromoMarketingRouter.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const campaign = await createPromoCampaign(req.body);
    res.status(201).json({ campaign });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create promo campaign" });
  }
});

// PUT /api/v1/admin/promos/:id - Update promo campaign (rules, schedule, creative, triggers)
adminPromoMarketingRouter.put("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid campaign ID" });
    }
    const campaign = await updatePromoCampaign(id, req.body);
    res.json({ campaign });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update promo campaign" });
  }
});

// PATCH /api/v1/admin/promos/:id/status - Toggle ACTIVE / PAUSED / ARCHIVED
adminPromoMarketingRouter.patch("/:id/status", async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    const status = req.body?.status;
    if (!["ACTIVE", "PAUSED", "ARCHIVED"].includes(status)) {
      return res.status(400).json({ error: "Invalid status value" });
    }
    const campaign = await togglePromoCampaignStatus(id, status);
    res.json({ campaign });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update campaign status" });
  }
});

// DELETE /api/v1/admin/promos/:id
adminPromoMarketingRouter.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    await deletePromoCampaign(id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete promo campaign" });
  }
});

// GET /api/v1/admin/promos/analytics - Real-time usage & conversion funnel analytics
adminPromoMarketingRouter.get("/analytics", async (_req: AuthRequest, res: Response) => {
  try {
    const analytics = await getPromoAnalytics();
    res.json(analytics);
  } catch (err: any) {
    console.error("Promo analytics error:", err);
    res.status(500).json({ error: "Failed to load promo analytics" });
  }
});

// --- EMAIL RETURN MARKETING AUTOMATION & MONITORING ---

// GET /api/v1/admin/promos/email-automation/dashboard
adminPromoMarketingRouter.get("/email-automation/dashboard", async (_req: AuthRequest, res: Response) => {
  try {
    const data = await getEmailAutomationDashboard();
    res.json(data);
  } catch (err: any) {
    console.error("Email automation dashboard error:", err);
    res.status(500).json({ error: "Failed to load email automation monitor" });
  }
});

// POST /api/v1/admin/promos/email-automation/steps
adminPromoMarketingRouter.post("/email-automation/steps", async (req: AuthRequest, res: Response) => {
  try {
    const step = await createAutomationStep(req.body);
    res.status(201).json({ step });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create automation step" });
  }
});

// PUT /api/v1/admin/promos/email-automation/steps/:id
adminPromoMarketingRouter.put("/email-automation/steps/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    const step = await updateAutomationStep(id, req.body);
    res.json({ step });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update automation step" });
  }
});

// DELETE /api/v1/admin/promos/email-automation/steps/:id
adminPromoMarketingRouter.delete("/email-automation/steps/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    await deleteAutomationStep(id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete automation step" });
  }
});

// POST /api/v1/admin/promos/email-automation/process-queue - Run due scheduled return reminders now
adminPromoMarketingRouter.post("/email-automation/process-queue", async (req: AuthRequest, res: Response) => {
  try {
    const summary = await processDueEmailDeliveries(getRequestOrigin(req));
    res.json({ success: true, ...summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to process scheduled email queue" });
  }
});

// POST /api/v1/admin/promos/email-automation/test-send
adminPromoMarketingRouter.post("/email-automation/test-send", async (req: AuthRequest, res: Response) => {
  try {
    const { stepId, recipientEmail } = req.body || {};
    const result = await sendTestAutomationEmail({
      stepId: Number(stepId),
      recipientEmail: String(recipientEmail || ""),
      reqOrigin: getRequestOrigin(req),
    });
    if (!result.success) {
      return res.status(400).json({ error: result.error || "Test email failed" });
    }
    res.json({ success: true, messageId: result.messageId });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to send test email" });
  }
});

// POST /api/v1/admin/promos/email-automation/deliveries/:id/retry
adminPromoMarketingRouter.post(
  "/email-automation/deliveries/:id/retry",
  async (req: AuthRequest, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      const sent = await retryFailedDelivery(id, getRequestOrigin(req));
      res.json({ success: sent });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Retry failed" });
    }
  }
);

// PATCH /api/v1/admin/promos/email-automation/subscribers/:id/status
adminPromoMarketingRouter.patch(
  "/email-automation/subscribers/:id/status",
  async (req: AuthRequest, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      const status = req.body?.status === "UNSUBSCRIBED" ? "UNSUBSCRIBED" : "SUBSCRIBED";
      await updateSubscriberStatus(id, status);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: "Failed to update subscriber status" });
    }
  }
);
