import { Router, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  getEnvironmentHubOverview,
  testEnvironmentService,
  updateEnvironmentServiceConfig,
} from "../services/EnvironmentHubService.ts";
import {
  fetchLarkInboxMessages,
  getLarkInboxMessageDetail,
  listGlobalMailLogs,
  sendGlobalEmail,
  sendTestGlobalLarkEmail,
  testLarkImapConnection,
  testLarkSmtpConnection,
} from "../services/GlobalLarkMailService.ts";

export const environmentHubRouter = Router();

// All Environment & Global Lark Mail endpoints require authenticated ADMIN role
environmentHubRouter.use(requireAuth, requireRole(["ADMIN"]));

// GET /api/v1/admin/environment-hub/overview
environmentHubRouter.get("/overview", async (_req: AuthRequest, res: Response) => {
  try {
    const overview = await getEnvironmentHubOverview();
    res.json(overview);
  } catch (err: any) {
    console.error("Environment hub overview error:", err);
    res.status(500).json({ error: err?.message || "Failed to load environment hub." });
  }
});

// PUT /api/v1/admin/environment-hub/services/:serviceId
environmentHubRouter.put("/services/:serviceId", async (req: AuthRequest, res: Response) => {
  try {
    const serviceId = String(req.params.serviceId || "").trim();
    const values = req.body?.values && typeof req.body.values === "object" ? req.body.values : req.body;
    const actor = req.user?.email || req.user?.uid || "admin";
    const overview = await updateEnvironmentServiceConfig(serviceId, values, actor);
    res.json({ success: true, overview });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save service configuration." });
  }
});

// POST /api/v1/admin/environment-hub/services/:serviceId/test
environmentHubRouter.post("/services/:serviceId/test", async (req: AuthRequest, res: Response) => {
  try {
    const serviceId = String(req.params.serviceId || "").trim();
    const result = await testEnvironmentService(serviceId);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to test service connection." });
  }
});

// ============================================================================
// GLOBAL LARK MAIL ROUTES (SMTP SEND + IMAP RECEIVE + LOGS)
// ============================================================================

environmentHubRouter.post("/mail/test-smtp", async (_req: AuthRequest, res: Response) => {
  try {
    const result = await testLarkSmtpConnection();
    res.status(result.connected ? 200 : 400).json(result);
  } catch (err: any) {
    res.status(500).json({ connected: false, error: err?.message || "SMTP test failed." });
  }
});

environmentHubRouter.post("/mail/test-imap", async (_req: AuthRequest, res: Response) => {
  try {
    const result = await testLarkImapConnection();
    res.status(result.connected ? 200 : 400).json(result);
  } catch (err: any) {
    res.status(500).json({ connected: false, error: err?.message || "IMAP test failed." });
  }
});

environmentHubRouter.post("/mail/test-send", async (req: AuthRequest, res: Response) => {
  try {
    const to = typeof req.body?.to === "string" && req.body.to.trim() ? req.body.to.trim() : undefined;
    const result = await sendTestGlobalLarkEmail(to);
    res.status(result.sent ? 200 : 400).json(result);
  } catch (err: any) {
    res.status(500).json({ sent: false, error: err?.message || "Failed to send test email." });
  }
});

environmentHubRouter.post("/mail/send", async (req: AuthRequest, res: Response) => {
  try {
    const to = String(req.body?.to || "").trim();
    const subject = String(req.body?.subject || "").trim();
    const text = String(req.body?.text || "").trim();
    const inReplyTo = typeof req.body?.inReplyTo === "string" ? req.body.inReplyTo.trim() : undefined;
    const moduleSource =
      typeof req.body?.moduleSource === "string" && req.body.moduleSource.trim()
        ? req.body.moduleSource.trim()
        : "GLOBAL_MAIL_COMPOSER";

    if (!to || !subject || !text) {
      res.status(400).json({ sent: false, error: "Recipient, subject, and message body are required." });
      return;
    }

    const result = await sendGlobalEmail({
      to,
      subject,
      text,
      inReplyTo,
      moduleSource,
    });
    res.status(result.sent ? 200 : 400).json(result);
  } catch (err: any) {
    res.status(500).json({ sent: false, error: err?.message || "Failed to send email via Global Lark Mail." });
  }
});

environmentHubRouter.get("/mail/inbox", async (req: AuthRequest, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 25;
    const result = await fetchLarkInboxMessages(limit);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      connected: false,
      mailbox: "INBOX",
      totalMessages: 0,
      unseenMessages: 0,
      messages: [],
      error: err?.message || "Failed to fetch Lark IMAP inbox.",
    });
  }
});

environmentHubRouter.get("/mail/inbox/:uid", async (req: AuthRequest, res: Response) => {
  try {
    const uid = Number(req.params.uid);
    const result = await getLarkInboxMessageDetail(uid);
    res.status(result.found ? 200 : 404).json(result);
  } catch (err: any) {
    res.status(500).json({ found: false, error: err?.message || "Failed to read email message." });
  }
});

environmentHubRouter.get("/mail/logs", async (req: AuthRequest, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 40;
    const logs = await listGlobalMailLogs(limit);
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ logs: [], error: err?.message || "Failed to load mail delivery logs." });
  }
});
