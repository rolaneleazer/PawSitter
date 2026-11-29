import { Router, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  connectAndVerifyVaultService,
  deleteCustomVaultKey,
  disconnectVaultService,
  getEnvironmentHubOverview,
  saveCustomVaultKey,
  testAllActiveServices,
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

// POST /api/v1/admin/environment-hub/services/:serviceId/connect
// Encrypts write-only Vault secrets (AES-256-GCM), saves non-secret fields, and verifies live connectivity
environmentHubRouter.post(
  "/services/:serviceId/connect",
  async (req: AuthRequest, res: Response) => {
    try {
      const serviceId = String(req.params.serviceId || "").trim();
      const values =
        req.body?.values && typeof req.body.values === "object" ? req.body.values : undefined;
      const secrets =
        req.body?.secrets && typeof req.body.secrets === "object" ? req.body.secrets : undefined;
      const actor = req.user?.email || req.user?.uid || "admin";
      const result = await connectAndVerifyVaultService(serviceId, { values, secrets }, actor);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to connect and verify service." });
    }
  }
);

// POST /api/v1/admin/environment-hub/services/:serviceId/disconnect
// Erases all Vault-stored secrets for the service
environmentHubRouter.post(
  "/services/:serviceId/disconnect",
  async (req: AuthRequest, res: Response) => {
    try {
      const serviceId = String(req.params.serviceId || "").trim();
      const actor = req.user?.email || req.user?.uid || "admin";
      const result = await disconnectVaultService(serviceId, actor);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to disconnect service from Vault." });
    }
  }
);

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

// POST /api/v1/admin/environment-hub/test-all-active
environmentHubRouter.post("/test-all-active", async (_req: AuthRequest, res: Response) => {
  try {
    const result = await testAllActiveServices();
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to test active integrations." });
  }
});

// POST /api/v1/admin/environment-hub/custom-keys
environmentHubRouter.post("/custom-keys", async (req: AuthRequest, res: Response) => {
  try {
    const secretKey = String(req.body?.secretKey || "").trim();
    const label = typeof req.body?.label === "string" ? req.body.label.trim() : undefined;
    const plaintextValue = String(req.body?.plaintextValue || "");
    const actor = req.user?.email || req.user?.uid || "admin";
    const result = await saveCustomVaultKey({ secretKey, label, plaintextValue }, actor);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save custom Vault key." });
  }
});

// DELETE /api/v1/admin/environment-hub/custom-keys/:secretKey
environmentHubRouter.delete(
  "/custom-keys/:secretKey",
  async (req: AuthRequest, res: Response) => {
    try {
      const secretKey = String(req.params.secretKey || "").trim();
      const actor = req.user?.email || req.user?.uid || "admin";
      const result = await deleteCustomVaultKey(secretKey, actor);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to remove custom Vault key." });
    }
  }
);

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
