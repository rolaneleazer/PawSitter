import { Router, type Request, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  getPublicIntegrationConfig,
  getServerSecretsReadiness,
  getUnifiedGoogleHubOverview,
  loadIntegrationSettings,
  recordSiteAnalyticsEvent,
  refreshLiveGoogleTrendsSnapshot,
  saveIntegrationSettings,
  sendTestLarkSmtpEmail,
} from "../services/CentralizedIntegrationsService.ts";

export const publicIntegrationsRouter = Router();
export const adminIntegrationsRouter = Router();
export const adminGoogleHubRouter = Router();

// ============================================================================
// PUBLIC INTEGRATIONS CONFIG & FIRST-PARTY TELEMETRY (/api/public/integrations)
// ============================================================================

publicIntegrationsRouter.get("/config", async (_req: Request, res: Response) => {
  try {
    const config = await getPublicIntegrationConfig();
    res.json({ config });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load public integration config." });
  }
});

publicIntegrationsRouter.post("/events", async (req: Request, res: Response) => {
  try {
    const pagePath = typeof req.body?.pagePath === "string" ? req.body.pagePath : "/";
    const ip =
      ((req.headers["x-forwarded-for"] as string) || "").split(",")[0].trim() ||
      req.ip ||
      "anonymous";
    const ua = String(req.get("user-agent") || "");
    const deviceType = /mobile|android|iphone|ipad/i.test(ua) ? "mobile" : "desktop";

    await recordSiteAnalyticsEvent({
      eventType: typeof req.body?.eventType === "string" ? req.body.eventType : "pageview",
      pagePath,
      referrerHost: typeof req.body?.referrerHost === "string" ? req.body.referrerHost : "",
      utmSource: typeof req.body?.utmSource === "string" ? req.body.utmSource : "",
      utmMedium: typeof req.body?.utmMedium === "string" ? req.body.utmMedium : "",
      utmCampaign: typeof req.body?.utmCampaign === "string" ? req.body.utmCampaign : "",
      deviceType,
      ipOrSessionKey: `${ip}:${ua.slice(0, 60)}`,
    });
    res.status(204).end();
  } catch {
    res.status(204).end();
  }
});

// ============================================================================
// CENTRALIZED SETUP & LARK SMTP ADMIN ROUTES (/api/v1/admin/integrations)
// ============================================================================

adminIntegrationsRouter.get(
  "/settings",
  requireAuth,
  requireRole(["ADMIN"]),
  async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await loadIntegrationSettings();
      const secretsReadiness = getServerSecretsReadiness();
      res.json({ settings, secretsReadiness });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load centralized setup settings." });
    }
  }
);

adminIntegrationsRouter.put(
  "/settings",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const settings = await saveIntegrationSettings(req.body || {}, actor);
      const secretsReadiness = getServerSecretsReadiness();
      res.json({ settings, secretsReadiness });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to save integration settings." });
    }
  }
);

adminIntegrationsRouter.post(
  "/smtp/test",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const targetEmail =
        typeof req.body?.to === "string" && req.body.to.trim() ? req.body.to.trim() : undefined;
      const result = await sendTestLarkSmtpEmail(targetEmail);
      res.status(result.sent ? 200 : 400).json(result);
    } catch (err: any) {
      res.status(500).json({
        sent: false,
        error: err?.message || "Failed to execute Lark SMTP test email.",
      });
    }
  }
);

// ============================================================================
// UNIFIED GOOGLE ANALYTICS, SEARCH CONSOLE & TRENDS HUB (/api/v1/admin/google-hub)
// ============================================================================

adminGoogleHubRouter.get(
  "/overview",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const days = Number(req.query.days) || 30;
      const geo = typeof req.query.geo === "string" ? req.query.geo : undefined;
      const { extractGoogleOAuthContext } = await import("../services/GoogleAccountConnectorService.ts");
      const { oauthAccessToken, googleAccountEmail } = extractGoogleOAuthContext(req);
      const overview = await getUnifiedGoogleHubOverview({
        days,
        geo,
        oauthAccessToken,
        googleAccountEmail,
      });
      res.json(overview);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load unified Google hub." });
    }
  }
);

adminGoogleHubRouter.post(
  "/trends/refresh",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const geo = typeof req.body?.geo === "string" ? req.body.geo : undefined;
      const keywords = Array.isArray(req.body?.keywords)
        ? req.body.keywords.filter((k: unknown) => typeof k === "string")
        : undefined;
      const snapshot = await refreshLiveGoogleTrendsSnapshot({ geo, keywords, actor });
      res.json({ snapshot });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to refresh live Google Trends." });
    }
  }
);
