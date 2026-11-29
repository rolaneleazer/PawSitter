import { Router, type Request, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  createManualCrmContact,
  deleteCrmContact,
  getAdminConversationDetail,
  getCrmContactDetail,
  getVisitorConversation,
  listAdminConversations,
  listCrmContacts,
  postAdminReply,
  postVisitorMessage,
  sendAdminEmailFollowUp,
  startVisitorLiveChat,
  updateConversationStatus,
  updateCrmContact,
} from "../services/LiveChatCrmService.ts";
import type { ChatConversationStatus } from "../lib/liveCrmIntegrationsTypes.ts";

export const publicLiveChatRouter = Router();
export const adminLiveInboxRouter = Router();
export const adminCrmRouter = Router();

function getRequestOrigin(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== "MY_APP_URL") {
    return process.env.APP_URL.replace(/\/+$/, "");
  }
  const protoHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
  const proto = protoHeader.split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] as string) || req.get("host") || "";
  if (host) return `${proto}://${host}`;
  return "https://pawshield.local";
}

function extractVisitorToken(req: Request): string {
  const headerToken = req.get("x-visitor-token");
  if (typeof headerToken === "string" && headerToken.trim()) return headerToken.trim();
  if (typeof req.query.token === "string" && req.query.token.trim()) return req.query.token.trim();
  if (typeof req.body?.visitorToken === "string" && req.body.visitorToken.trim()) {
    return req.body.visitorToken.trim();
  }
  return "";
}

// ============================================================================
// PUBLIC VISITOR LIVE CHAT ROUTES (/api/live-chat)
// ============================================================================

publicLiveChatRouter.post("/start", async (req: Request, res: Response) => {
  try {
    const result = await startVisitorLiveChat({
      fullName: String(req.body?.fullName || ""),
      mobileNumber: String(req.body?.mobileNumber || ""),
      email: String(req.body?.email || ""),
      interest: String(req.body?.interest || ""),
      initialMessage: typeof req.body?.initialMessage === "string" ? req.body.initialMessage : "",
      pagePath: typeof req.body?.pagePath === "string" ? req.body.pagePath : "/",
      appOrigin: getRequestOrigin(req),
    });
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to start live chat session." });
  }
});

publicLiveChatRouter.get("/conversations/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const visitorToken = extractVisitorToken(req);
    if (!Number.isInteger(id) || id <= 0 || !visitorToken) {
      res.status(401).json({ error: "Unauthorized chat session." });
      return;
    }
    const data = await getVisitorConversation(id, visitorToken);
    if (!data) {
      res.status(401).json({ error: "Chat session not found or expired." });
      return;
    }
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load conversation." });
  }
});

publicLiveChatRouter.post("/conversations/:id/messages", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const visitorToken = extractVisitorToken(req);
    if (!Number.isInteger(id) || id <= 0 || !visitorToken) {
      res.status(401).json({ error: "Unauthorized chat session." });
      return;
    }
    const message = await postVisitorMessage({
      conversationId: id,
      visitorToken,
      body: String(req.body?.body || ""),
      appOrigin: getRequestOrigin(req),
    });
    res.status(201).json({ message });
  } catch (err: any) {
    const status = err?.message?.includes("unauthorized") || err?.message?.includes("expired") ? 401 : 400;
    res.status(status).json({ error: err?.message || "Failed to send message." });
  }
});

// ============================================================================
// ADMIN LIVE INBOX ROUTES (/api/v1/admin/live-inbox)
// ============================================================================

adminLiveInboxRouter.get(
  "/conversations",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : "ALL";
      const search = typeof req.query.search === "string" ? req.query.search : "";
      const conversations = await listAdminConversations(status, search);
      const waitingCount = conversations.filter((c) => c.status === "WAITING_ADMIN").length;
      const unreadTotal = conversations.reduce((acc, c) => acc + c.unreadAdminCount, 0);
      res.json({ conversations, waitingCount, unreadTotal });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load live inbox." });
    }
  }
);

adminLiveInboxRouter.get(
  "/conversations/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid conversation ID." });
        return;
      }
      const detail = await getAdminConversationDetail(id);
      if (!detail) {
        res.status(404).json({ error: "Conversation not found." });
        return;
      }
      res.json(detail);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load conversation detail." });
    }
  }
);

adminLiveInboxRouter.post(
  "/conversations/:id/reply",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid conversation ID." });
        return;
      }
      const adminName = req.user?.name || req.user?.email || "Support Team";
      const result = await postAdminReply({
        conversationId: id,
        adminName,
        body: String(req.body?.body || ""),
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to send reply." });
    }
  }
);

adminLiveInboxRouter.post(
  "/conversations/:id/email-reply",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid conversation ID." });
        return;
      }
      const adminName = req.user?.name || req.user?.email || "Support Team";
      const result = await sendAdminEmailFollowUp({
        conversationId: id,
        adminName,
        subject: String(req.body?.subject || ""),
        body: String(req.body?.body || ""),
      });
      res.status(result.sent ? 200 : 400).json(result);
    } catch (err: any) {
      res.status(400).json({ sent: false, error: err?.message || "Failed to send email follow-up." });
    }
  }
);

adminLiveInboxRouter.patch(
  "/conversations/:id/status",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid conversation ID." });
        return;
      }
      const status = String(req.body?.status || "") as ChatConversationStatus;
      const updated = await updateConversationStatus(id, status);
      if (!updated) {
        res.status(404).json({ error: "Conversation not found." });
        return;
      }
      res.json({ conversation: updated });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to update conversation status." });
    }
  }
);

// ============================================================================
// ADMIN CUSTOMER CRM ROUTES (/api/v1/admin/crm)
// ============================================================================

adminCrmRouter.get(
  "/contacts",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const stage = typeof req.query.stage === "string" ? req.query.stage : "ALL";
      const search = typeof req.query.search === "string" ? req.query.search : "";
      const contacts = await listCrmContacts(stage, search);
      res.json({ contacts });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load CRM contacts." });
    }
  }
);

adminCrmRouter.get(
  "/contacts/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid contact ID." });
        return;
      }
      const detail = await getCrmContactDetail(id);
      if (!detail) {
        res.status(404).json({ error: "CRM contact not found." });
        return;
      }
      res.json(detail);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load CRM contact detail." });
    }
  }
);

adminCrmRouter.post(
  "/contacts",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const contact = await createManualCrmContact({
        fullName: String(req.body?.fullName || ""),
        mobileNumber: String(req.body?.mobileNumber || ""),
        email: String(req.body?.email || ""),
        interest: String(req.body?.interest || "Pet Boarding"),
        stage: req.body?.stage,
        notes: typeof req.body?.notes === "string" ? req.body.notes : "",
      });
      res.status(201).json({ contact });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to create CRM contact." });
    }
  }
);

adminCrmRouter.patch(
  "/contacts/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid contact ID." });
        return;
      }
      const updated = await updateCrmContact(id, {
        fullName: req.body?.fullName,
        mobileNumber: req.body?.mobileNumber,
        interest: req.body?.interest,
        stage: req.body?.stage,
        notes: req.body?.notes,
      });
      if (!updated) {
        res.status(404).json({ error: "CRM contact not found." });
        return;
      }
      res.json({ contact: updated });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to update CRM contact." });
    }
  }
);

adminCrmRouter.delete(
  "/contacts/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid contact ID." });
        return;
      }
      const deleted = await deleteCrmContact(id);
      if (!deleted) {
        res.status(404).json({ error: "CRM contact not found." });
        return;
      }
      res.json({ success: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete CRM contact." });
    }
  }
);
