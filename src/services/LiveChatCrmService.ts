import crypto from "crypto";
import type http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { eq } from "drizzle-orm";
import { db, pool } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { adminAuth } from "../lib/firebase-admin.ts";
import { verifySessionTokenAsync } from "../lib/server-auth.ts";
import {
  CHAT_INTEREST_OPTIONS,
  type ChatConversationRecord,
  type ChatConversationStatus,
  type ChatMessageRecord,
  type CrmContactRecord,
  type CrmStage,
} from "../lib/liveCrmIntegrationsTypes.ts";
import { loadIntegrationSettings, sendLarkSmtpEmail } from "./CentralizedIntegrationsService.ts";
import { loadActiveSiteCmsConfig } from "./AiVisibilityService.ts";

let liveChatTablesReady = false;

export async function ensureLiveChatCrmTables(): Promise<void> {
  if (!pool || liveChatTablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS crm_contacts (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      interest TEXT NOT NULL DEFAULT 'Pet Boarding',
      stage TEXT NOT NULL DEFAULT 'NEW',
      source TEXT NOT NULL DEFAULT 'LIVE_CHAT',
      notes TEXT DEFAULT '',
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chat_conversations (
      id SERIAL PRIMARY KEY,
      crm_contact_id INTEGER NOT NULL REFERENCES crm_contacts(id) ON DELETE CASCADE,
      visitor_token_hash TEXT NOT NULL,
      interest TEXT NOT NULL DEFAULT 'Pet Boarding',
      status TEXT NOT NULL DEFAULT 'WAITING_ADMIN',
      unread_admin_count INTEGER NOT NULL DEFAULT 1,
      page_path TEXT DEFAULT '/',
      last_message_preview TEXT DEFAULT '',
      last_message_at TIMESTAMP DEFAULT NOW(),
      last_email_notified_at TIMESTAMP,
      email_notification_status TEXT DEFAULT 'PENDING',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  liveChatTablesReady = true;
}

// ============================================================================
// REAL-TIME WEBSOCKET HUB (Server-Authoritative Room & Admin Inbox Broadcaster)
// ============================================================================

const visitorSocketsByConversation = new Map<number, Set<WebSocket>>();
const adminInboxSockets = new Set<WebSocket>();
let wssInstance: WebSocketServer | null = null;

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function safeSendWs(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket
    }
  }
}

export function broadcastChatEvent(conversationId: number, event: { type: string; data: unknown }) {
  const room = visitorSocketsByConversation.get(conversationId);
  if (room) {
    for (const sock of room) {
      safeSendWs(sock, event);
    }
  }
  for (const adminSock of adminInboxSockets) {
    safeSendWs(adminSock, event);
  }
}

async function verifyAdminWsToken(token: string): Promise<boolean> {
  if (!token) return false;
  let uid = "";
  let email = "";
  const sessionUser = await verifySessionTokenAsync(token);
  if (sessionUser) {
    uid = sessionUser.uid;
    email = (sessionUser.email || "").toLowerCase();
  } else {
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
      email = (decoded.email || "").toLowerCase();
    } catch {
      return false;
    }
  }
  const superAdmins = ["rolanmolano77@gmail.com", "gitstackitsolution@gmail.com", "admin@pawshield.com"];
  if (superAdmins.includes(email)) return true;

  try {
    const found = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return found.length > 0 && found[0].role === "ADMIN" && !found[0].isSuspended;
  } catch {
    return false;
  }
}

async function verifyVisitorWsToken(conversationId: number, token: string): Promise<boolean> {
  if (!pool || !Number.isInteger(conversationId) || conversationId <= 0 || !token) return false;
  await ensureLiveChatCrmTables();
  const res = await pool.query(
    "SELECT visitor_token_hash FROM chat_conversations WHERE id = $1 LIMIT 1",
    [conversationId]
  );
  if (res.rows.length === 0) return false;
  return res.rows[0].visitor_token_hash === hashToken(token);
}

export function attachLiveChatWebSocketServer(server: http.Server): void {
  if (wssInstance) return;
  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on("upgrade", async (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      if (reqUrl.pathname !== "/ws/live-chat") {
        return; // Let other handlers (if any) handle non-live-chat upgrades
      }

      const role = reqUrl.searchParams.get("role") || "";
      const token = reqUrl.searchParams.get("token") || "";
      const conversationId = Number(reqUrl.searchParams.get("conversationId") || 0);

      let authorized = false;
      if (role === "admin") {
        authorized = await verifyAdminWsToken(token);
      } else if (role === "visitor") {
        authorized = await verifyVisitorWsToken(conversationId, token);
      }

      if (!authorized) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        if (role === "admin") {
          adminInboxSockets.add(ws);
          safeSendWs(ws, { type: "ws:connected", data: { role: "admin" } });
          ws.on("close", () => adminInboxSockets.delete(ws));
        } else {
          if (!visitorSocketsByConversation.has(conversationId)) {
            visitorSocketsByConversation.set(conversationId, new Set());
          }
          visitorSocketsByConversation.get(conversationId)!.add(ws);
          safeSendWs(ws, { type: "ws:connected", data: { role: "visitor", conversationId } });
          ws.on("close", () => {
            const set = visitorSocketsByConversation.get(conversationId);
            if (set) {
              set.delete(ws);
              if (set.size === 0) visitorSocketsByConversation.delete(conversationId);
            }
          });
        }
      });
    } catch {
      socket.destroy();
    }
  });
}

// ============================================================================
// ROW MAPPERS
// ============================================================================

function mapContactRow(row: any): CrmContactRecord {
  return {
    id: Number(row.id),
    fullName: String(row.full_name || ""),
    mobileNumber: String(row.mobile_number || ""),
    email: String(row.email || ""),
    interest: String(row.interest || "Pet Boarding"),
    stage: (row.stage || "NEW") as CrmStage,
    source: row.source === "MANUAL" ? "MANUAL" : "LIVE_CHAT",
    notes: String(row.notes || ""),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    conversationCount:
      row.conversation_count !== undefined ? Number(row.conversation_count || 0) : undefined,
    latestConversationId:
      row.latest_conversation_id !== undefined && row.latest_conversation_id !== null
        ? Number(row.latest_conversation_id)
        : null,
    latestMessagePreview:
      row.latest_message_preview !== undefined ? String(row.latest_message_preview || "") : undefined,
    latestMessageAt: row.latest_message_at ? new Date(row.latest_message_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapMessageRow(row: any): ChatMessageRecord {
  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    senderRole: row.sender_role as ChatMessageRecord["senderRole"],
    senderName: String(row.sender_name || ""),
    body: String(row.body || ""),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function mapConversationRow(row: any): ChatConversationRecord {
  return {
    id: Number(row.id),
    crmContactId: Number(row.crm_contact_id),
    customerName: String(row.full_name || row.customer_name || ""),
    customerMobile: String(row.mobile_number || row.customer_mobile || ""),
    customerEmail: String(row.email || row.customer_email || ""),
    interest: String(row.interest || "Pet Boarding"),
    crmStage: (row.crm_stage || row.stage || "NEW") as CrmStage,
    status: (row.status || "WAITING_ADMIN") as ChatConversationStatus,
    unreadAdminCount: Number(row.unread_admin_count || 0),
    pagePath: String(row.page_path || "/"),
    lastMessagePreview: String(row.last_message_preview || ""),
    lastMessageAt: row.last_message_at
      ? new Date(row.last_message_at).toISOString()
      : new Date().toISOString(),
    lastEmailNotifiedAt: row.last_email_notified_at
      ? new Date(row.last_email_notified_at).toISOString()
      : null,
    emailNotificationStatus: String(row.email_notification_status || "PENDING"),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function notifyAdminByLarkEmail(params: {
  conversationId: number;
  customerName: string;
  customerMobile: string;
  customerEmail: string;
  interest: string;
  messageBody: string;
  appOrigin: string;
  isNewChat: boolean;
}) {
  const settings = await loadIntegrationSettings();
  const shouldSend = params.isNewChat
    ? settings.smtp.notifyOnNewChat
    : settings.smtp.notifyOnCustomerReply;
  if (!shouldSend) return;

  const site = await loadActiveSiteCmsConfig();
  const cleanOrigin = params.appOrigin.replace(/\/+$/, "");
  const inboxLink = `${cleanOrigin}/admin/live-inbox?conversation=${params.conversationId}`;
  const crmLink = `${cleanOrigin}/admin/crm`;

  const subject = params.isNewChat
    ? `[${site.global.siteName} Live Chat] New inquiry from ${params.customerName} (${params.interest})`
    : `[${site.global.siteName} Live Chat] New reply from ${params.customerName}`;

  const text = [
    `New Live Chat ${params.isNewChat ? "Inquiry" : "Message"} on ${site.global.siteName}`,
    "--------------------------------------------------",
    `Customer Name: ${params.customerName}`,
    `Mobile Number: ${params.customerMobile}`,
    `Email Address: ${params.customerEmail}`,
    `Interest: ${params.interest}`,
    "",
    "Message:",
    params.messageBody,
    "",
    `Log in to Backoffice Inbox to reply: ${inboxLink}`,
    `Manage in CRM: ${crmLink}`,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px;">
      <p style="margin: 0 0 6px; font-size: 12px; color: #0f766e; font-weight: 700;">${escapeHtml(site.global.siteName)} · Live Chat Backoffice Alert</p>
      <h2 style="margin: 0 0 16px; font-size: 18px; color: #0f172a;">${params.isNewChat ? "New Customer Started a Live Chat" : "New Customer Reply"}</h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #64748b; width: 130px;">Full Name</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.customerName)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Mobile Number</td><td style="padding: 6px 0;">${escapeHtml(params.customerMobile)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Email Address</td><td style="padding: 6px 0;">${escapeHtml(params.customerEmail)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Interest</td><td style="padding: 6px 0; font-weight: 600; color: #0f766e;">${escapeHtml(params.interest)}</td></tr>
      </table>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; font-size: 14px; line-height: 1.5; margin-bottom: 20px;">
        ${escapeHtml(params.messageBody)}
      </div>
      <a href="${escapeHtml(inboxLink)}" style="display: inline-block; background: #0f766e; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 13px; padding: 11px 18px; border-radius: 10px;">
        Log In &amp; Reply in Backoffice Inbox
      </a>
      <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
        This customer has been automatically saved to your <a href="${escapeHtml(crmLink)}" style="color: #0f766e;">CRM pipeline</a>.
      </p>
    </div>
  `;

  const result = await sendLarkSmtpEmail({ subject, text, html });
  const statusLabel = result.sent
    ? "SENT"
    : result.error?.includes("SMTP_PASS")
    ? "SMTP_PASS_MISSING"
    : "FAILED";

  if (pool) {
    await pool.query(
      `UPDATE chat_conversations
       SET last_email_notified_at = CASE WHEN $1 = 'SENT' THEN NOW() ELSE last_email_notified_at END,
           email_notification_status = $1
       WHERE id = $2`,
      [statusLabel, params.conversationId]
    );
  }
}

// ============================================================================
// PUBLIC VISITOR LIVE CHAT OPERATIONS
// ============================================================================

export async function startVisitorLiveChat(params: {
  fullName: string;
  mobileNumber: string;
  email: string;
  interest: string;
  initialMessage?: string;
  pagePath?: string;
  appOrigin: string;
}): Promise<{
  conversation: ChatConversationRecord;
  messages: ChatMessageRecord[];
  visitorToken: string;
}> {
  await ensureLiveChatCrmTables();

  const fullName = (params.fullName || "").trim().slice(0, 120);
  const mobileNumber = (params.mobileNumber || "").trim().slice(0, 40);
  const email = (params.email || "").trim().toLowerCase().slice(0, 160);
  const interest = CHAT_INTEREST_OPTIONS.includes(params.interest as any)
    ? params.interest
    : CHAT_INTEREST_OPTIONS[0];
  const pagePath =
    typeof params.pagePath === "string" && params.pagePath.startsWith("/")
      ? params.pagePath.slice(0, 180)
      : "/";

  if (fullName.length < 2) throw new Error("Please enter your full name.");
  if (mobileNumber.length < 7) throw new Error("Please enter a valid mobile number.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  // 1. Auto-create or update CRM contact immediately
  const contactRes = await pool.query(
    `INSERT INTO crm_contacts (full_name, mobile_number, email, interest, stage, source, tags)
     VALUES ($1, $2, $3, $4, 'NEW', 'LIVE_CHAT', $5)
     ON CONFLICT (email) DO UPDATE
     SET full_name = EXCLUDED.full_name,
         mobile_number = EXCLUDED.mobile_number,
         interest = EXCLUDED.interest,
         updated_at = NOW()
     RETURNING *`,
    [fullName, mobileNumber, email, interest, JSON.stringify([interest])]
  );
  const contact = mapContactRow(contactRes.rows[0]);

  // 2. Create scoped conversation + random visitor token
  const visitorToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashToken(visitorToken);
  const firstBody =
    (params.initialMessage || "").trim().slice(0, 1500) ||
    `Hi! I'm interested in ${interest}. Please let me know how we can get started.`;

  const convInsert = await pool.query(
    `INSERT INTO chat_conversations (
      crm_contact_id, visitor_token_hash, interest, status, unread_admin_count,
      page_path, last_message_preview, last_message_at, email_notification_status
    ) VALUES ($1, $2, $3, 'WAITING_ADMIN', 1, $4, $5, NOW(), 'SENDING')
    RETURNING *`,
    [contact.id, tokenHash, interest, pagePath, firstBody.slice(0, 180)]
  );

  const convId = Number(convInsert.rows[0].id);

  // 3. Insert customer's initial message + friendly system acknowledgment
  const msgInsert = await pool.query(
    `INSERT INTO chat_messages (conversation_id, sender_role, sender_name, body)
     VALUES ($1, 'CUSTOMER', $2, $3)
     RETURNING *`,
    [convId, fullName, firstBody]
  );
  const initialMsg = mapMessageRow(msgInsert.rows[0]);

  const conversation: ChatConversationRecord = {
    ...mapConversationRow(convInsert.rows[0]),
    customerName: contact.fullName,
    customerMobile: contact.mobileNumber,
    customerEmail: contact.email,
    crmStage: contact.stage,
  };

  broadcastChatEvent(convId, { type: "chat:conversation_updated", data: conversation });
  broadcastChatEvent(convId, { type: "chat:message", data: initialMsg });

  // Send Lark Mail SMTP alert asynchronously so the customer enters chat immediately
  notifyAdminByLarkEmail({
    conversationId: convId,
    customerName: fullName,
    customerMobile: mobileNumber,
    customerEmail: email,
    interest,
    messageBody: firstBody,
    appOrigin: params.appOrigin,
    isNewChat: true,
  }).catch((err) => console.warn("Async Lark email alert error:", err?.message || err));

  return {
    conversation,
    messages: [initialMsg],
    visitorToken,
  };
}

export async function getVisitorConversation(
  conversationId: number,
  visitorToken: string
): Promise<{ conversation: ChatConversationRecord; messages: ChatMessageRecord[] } | null> {
  await ensureLiveChatCrmTables();
  const convRes = await pool.query(
    `SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
     FROM chat_conversations c
     JOIN crm_contacts ct ON ct.id = c.crm_contact_id
     WHERE c.id = $1 AND c.visitor_token_hash = $2
     LIMIT 1`,
    [conversationId, hashToken(visitorToken)]
  );
  if (convRes.rows.length === 0) return null;

  const msgRes = await pool.query(
    "SELECT * FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC LIMIT 200",
    [conversationId]
  );

  return {
    conversation: mapConversationRow(convRes.rows[0]),
    messages: msgRes.rows.map(mapMessageRow),
  };
}

export async function postVisitorMessage(params: {
  conversationId: number;
  visitorToken: string;
  body: string;
  appOrigin: string;
}): Promise<ChatMessageRecord> {
  await ensureLiveChatCrmTables();
  const body = (params.body || "").trim().slice(0, 2000);
  if (!body) throw new Error("Message cannot be empty.");

  const convRes = await pool.query(
    `SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
     FROM chat_conversations c
     JOIN crm_contacts ct ON ct.id = c.crm_contact_id
     WHERE c.id = $1 AND c.visitor_token_hash = $2
     LIMIT 1`,
    [params.conversationId, hashToken(params.visitorToken)]
  );
  if (convRes.rows.length === 0) {
    throw new Error("Chat session expired or unauthorized.");
  }
  const convRow = convRes.rows[0];

  const inserted = await pool.query(
    `INSERT INTO chat_messages (conversation_id, sender_role, sender_name, body)
     VALUES ($1, 'CUSTOMER', $2, $3)
     RETURNING *`,
    [params.conversationId, convRow.full_name, body]
  );
  const message = mapMessageRow(inserted.rows[0]);

  const updatedConvRes = await pool.query(
    `UPDATE chat_conversations
     SET status = 'WAITING_ADMIN',
         unread_admin_count = unread_admin_count + 1,
         last_message_preview = $1,
         last_message_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [body.slice(0, 180), params.conversationId]
  );

  const updatedConv: ChatConversationRecord = {
    ...mapConversationRow(updatedConvRes.rows[0]),
    customerName: String(convRow.full_name),
    customerMobile: String(convRow.mobile_number),
    customerEmail: String(convRow.email),
    crmStage: convRow.crm_stage as CrmStage,
  };

  broadcastChatEvent(params.conversationId, { type: "chat:message", data: message });
  broadcastChatEvent(params.conversationId, { type: "chat:conversation_updated", data: updatedConv });

  // Throttle follow-up email alerts to at most once every 5 minutes per thread
  const lastNotified = convRow.last_email_notified_at
    ? new Date(convRow.last_email_notified_at).getTime()
    : 0;
  if (Date.now() - lastNotified > 5 * 60 * 1000) {
    notifyAdminByLarkEmail({
      conversationId: params.conversationId,
      customerName: String(convRow.full_name),
      customerMobile: String(convRow.mobile_number),
      customerEmail: String(convRow.email),
      interest: String(convRow.interest),
      messageBody: body,
      appOrigin: params.appOrigin,
      isNewChat: false,
    }).catch((err) => console.warn("Follow-up Lark email error:", err?.message || err));
  }

  return message;
}

// ============================================================================
// ADMIN LIVE INBOX OPERATIONS
// ============================================================================

export async function listAdminConversations(
  status?: string,
  search?: string
): Promise<ChatConversationRecord[]> {
  await ensureLiveChatCrmTables();
  const params: any[] = [];
  let sql = `
    SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
    FROM chat_conversations c
    JOIN crm_contacts ct ON ct.id = c.crm_contact_id
    WHERE 1=1
  `;

  if (status && status !== "ALL") {
    params.push(status);
    sql += ` AND c.status = $${params.length}`;
  }
  if (search && search.trim()) {
    params.push(`%${search.trim().toLowerCase()}%`);
    sql += ` AND (LOWER(ct.full_name) LIKE $${params.length} OR LOWER(ct.email) LIKE $${params.length} OR LOWER(c.interest) LIKE $${params.length} OR LOWER(c.last_message_preview) LIKE $${params.length})`;
  }

  sql += " ORDER BY c.last_message_at DESC, c.id DESC LIMIT 100";
  const res = await pool.query(sql, params);
  return res.rows.map(mapConversationRow);
}

export async function getAdminConversationDetail(
  conversationId: number
): Promise<{ conversation: ChatConversationRecord; messages: ChatMessageRecord[] } | null> {
  await ensureLiveChatCrmTables();
  await pool.query("UPDATE chat_conversations SET unread_admin_count = 0 WHERE id = $1", [
    conversationId,
  ]);
  const convRes = await pool.query(
    `SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
     FROM chat_conversations c
     JOIN crm_contacts ct ON ct.id = c.crm_contact_id
     WHERE c.id = $1
     LIMIT 1`,
    [conversationId]
  );
  if (convRes.rows.length === 0) return null;

  const msgRes = await pool.query(
    "SELECT * FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC LIMIT 300",
    [conversationId]
  );

  return {
    conversation: mapConversationRow(convRes.rows[0]),
    messages: msgRes.rows.map(mapMessageRow),
  };
}

export async function postAdminReply(params: {
  conversationId: number;
  adminName: string;
  body: string;
}): Promise<{ message: ChatMessageRecord; conversation: ChatConversationRecord }> {
  await ensureLiveChatCrmTables();
  const body = (params.body || "").trim().slice(0, 2000);
  if (!body) throw new Error("Reply cannot be empty.");

  const check = await pool.query(
    `SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
     FROM chat_conversations c
     JOIN crm_contacts ct ON ct.id = c.crm_contact_id
     WHERE c.id = $1 LIMIT 1`,
    [params.conversationId]
  );
  if (check.rows.length === 0) throw new Error("Conversation not found.");
  const row = check.rows[0];

  const inserted = await pool.query(
    `INSERT INTO chat_messages (conversation_id, sender_role, sender_name, body)
     VALUES ($1, 'ADMIN', $2, $3)
     RETURNING *`,
    [params.conversationId, params.adminName || "Support Team", body]
  );
  const message = mapMessageRow(inserted.rows[0]);

  const updatedConvRes = await pool.query(
    `UPDATE chat_conversations
     SET status = 'OPEN',
         unread_admin_count = 0,
         last_message_preview = $1,
         last_message_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [body.slice(0, 180), params.conversationId]
  );

  // Move CRM lead from NEW -> CONTACTED automatically on first admin reply
  if (row.crm_stage === "NEW") {
    await pool.query(
      "UPDATE crm_contacts SET stage = 'CONTACTED', updated_at = NOW() WHERE id = $1",
      [row.crm_contact_id]
    );
  }

  const conversation: ChatConversationRecord = {
    ...mapConversationRow(updatedConvRes.rows[0]),
    customerName: String(row.full_name),
    customerMobile: String(row.mobile_number),
    customerEmail: String(row.email),
    crmStage: row.crm_stage === "NEW" ? "CONTACTED" : (row.crm_stage as CrmStage),
  };

  broadcastChatEvent(params.conversationId, { type: "chat:message", data: message });
  broadcastChatEvent(params.conversationId, { type: "chat:conversation_updated", data: conversation });

  return { message, conversation };
}

export async function updateConversationStatus(
  conversationId: number,
  status: ChatConversationStatus
): Promise<ChatConversationRecord | null> {
  await ensureLiveChatCrmTables();
  const allowed: ChatConversationStatus[] = ["OPEN", "WAITING_ADMIN", "RESOLVED"];
  if (!allowed.includes(status)) throw new Error("Invalid conversation status");

  const updated = await pool.query(
    "UPDATE chat_conversations SET status = $1, unread_admin_count = CASE WHEN $1 = 'RESOLVED' THEN 0 ELSE unread_admin_count END WHERE id = $2 RETURNING id",
    [status, conversationId]
  );
  if (updated.rows.length === 0) return null;

  const detail = await getAdminConversationDetail(conversationId);
  if (detail) {
    broadcastChatEvent(conversationId, {
      type: "chat:conversation_updated",
      data: detail.conversation,
    });
    return detail.conversation;
  }
  return null;
}

// ============================================================================
// CRM MODULE OPERATIONS
// ============================================================================

export async function listCrmContacts(
  stage?: string,
  search?: string
): Promise<CrmContactRecord[]> {
  await ensureLiveChatCrmTables();
  const params: any[] = [];
  let sql = `
    SELECT ct.*,
      (SELECT COUNT(*) FROM chat_conversations c WHERE c.crm_contact_id = ct.id) AS conversation_count,
      (SELECT c.id FROM chat_conversations c WHERE c.crm_contact_id = ct.id ORDER BY c.last_message_at DESC LIMIT 1) AS latest_conversation_id,
      (SELECT c.last_message_preview FROM chat_conversations c WHERE c.crm_contact_id = ct.id ORDER BY c.last_message_at DESC LIMIT 1) AS latest_message_preview,
      (SELECT c.last_message_at FROM chat_conversations c WHERE c.crm_contact_id = ct.id ORDER BY c.last_message_at DESC LIMIT 1) AS latest_message_at
    FROM crm_contacts ct
    WHERE 1=1
  `;

  if (stage && stage !== "ALL") {
    params.push(stage);
    sql += ` AND ct.stage = $${params.length}`;
  }
  if (search && search.trim()) {
    params.push(`%${search.trim().toLowerCase()}%`);
    sql += ` AND (LOWER(ct.full_name) LIKE $${params.length} OR LOWER(ct.email) LIKE $${params.length} OR LOWER(ct.mobile_number) LIKE $${params.length} OR LOWER(ct.interest) LIKE $${params.length})`;
  }

  sql += " ORDER BY ct.updated_at DESC, ct.id DESC LIMIT 150";
  const res = await pool.query(sql, params);
  return res.rows.map(mapContactRow);
}

export async function getCrmContactDetail(contactId: number): Promise<{
  contact: CrmContactRecord;
  conversations: ChatConversationRecord[];
  messages: ChatMessageRecord[];
} | null> {
  await ensureLiveChatCrmTables();
  const contactRes = await pool.query("SELECT * FROM crm_contacts WHERE id = $1 LIMIT 1", [
    contactId,
  ]);
  if (contactRes.rows.length === 0) return null;

  const convsRes = await pool.query(
    `SELECT c.*, ct.full_name, ct.mobile_number, ct.email, ct.stage AS crm_stage
     FROM chat_conversations c
     JOIN crm_contacts ct ON ct.id = c.crm_contact_id
     WHERE c.crm_contact_id = $1
     ORDER BY c.last_message_at DESC`,
    [contactId]
  );
  const convIds = convsRes.rows.map((r: any) => Number(r.id));

  let messages: ChatMessageRecord[] = [];
  if (convIds.length > 0) {
    const msgRes = await pool.query(
      "SELECT * FROM chat_messages WHERE conversation_id = ANY($1::int[]) ORDER BY created_at ASC, id ASC LIMIT 300",
      [convIds]
    );
    messages = msgRes.rows.map(mapMessageRow);
  }

  return {
    contact: mapContactRow(contactRes.rows[0]),
    conversations: convsRes.rows.map(mapConversationRow),
    messages,
  };
}

export async function createManualCrmContact(params: {
  fullName: string;
  mobileNumber: string;
  email: string;
  interest: string;
  stage?: CrmStage;
  notes?: string;
}): Promise<CrmContactRecord> {
  await ensureLiveChatCrmTables();
  const fullName = (params.fullName || "").trim().slice(0, 120);
  const mobileNumber = (params.mobileNumber || "").trim().slice(0, 40);
  const email = (params.email || "").trim().toLowerCase().slice(0, 160);
  const interest = (params.interest || "Pet Boarding").trim().slice(0, 80);
  const allowedStages: CrmStage[] = ["NEW", "CONTACTED", "QUALIFIED", "BOOKED", "CLOSED"];
  const stage: CrmStage = params.stage && allowedStages.includes(params.stage) ? params.stage : "NEW";

  if (!fullName) throw new Error("Customer full name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Valid email address is required.");

  const res = await pool.query(
    `INSERT INTO crm_contacts (full_name, mobile_number, email, interest, stage, source, notes, tags)
     VALUES ($1, $2, $3, $4, $5, 'MANUAL', $6, $7)
     ON CONFLICT (email) DO UPDATE
     SET full_name = EXCLUDED.full_name,
         mobile_number = EXCLUDED.mobile_number,
         interest = EXCLUDED.interest,
         stage = EXCLUDED.stage,
         notes = EXCLUDED.notes,
         updated_at = NOW()
     RETURNING *`,
    [fullName, mobileNumber, email, interest, stage, (params.notes || "").slice(0, 1500), JSON.stringify([interest])]
  );
  return mapContactRow(res.rows[0]);
}

export async function updateCrmContact(
  id: number,
  updates: {
    fullName?: string;
    mobileNumber?: string;
    interest?: string;
    stage?: CrmStage;
    notes?: string;
  }
): Promise<CrmContactRecord | null> {
  await ensureLiveChatCrmTables();
  const curRes = await pool.query("SELECT * FROM crm_contacts WHERE id = $1 LIMIT 1", [id]);
  if (curRes.rows.length === 0) return null;
  const cur = curRes.rows[0];

  const allowedStages: CrmStage[] = ["NEW", "CONTACTED", "QUALIFIED", "BOOKED", "CLOSED"];
  const nextStage =
    updates.stage && allowedStages.includes(updates.stage) ? updates.stage : cur.stage;

  const res = await pool.query(
    `UPDATE crm_contacts
     SET full_name = $1,
         mobile_number = $2,
         interest = $3,
         stage = $4,
         notes = $5,
         updated_at = NOW()
     WHERE id = $6
     RETURNING *`,
    [
      typeof updates.fullName === "string" && updates.fullName.trim()
        ? updates.fullName.trim().slice(0, 120)
        : cur.full_name,
      typeof updates.mobileNumber === "string"
        ? updates.mobileNumber.trim().slice(0, 40)
        : cur.mobile_number,
      typeof updates.interest === "string" && updates.interest.trim()
        ? updates.interest.trim().slice(0, 80)
        : cur.interest,
      nextStage,
      typeof updates.notes === "string" ? updates.notes.slice(0, 2000) : cur.notes,
      id,
    ]
  );
  return mapContactRow(res.rows[0]);
}

export async function deleteCrmContact(id: number): Promise<boolean> {
  await ensureLiveChatCrmTables();
  const res = await pool.query("DELETE FROM crm_contacts WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

export async function sendAdminEmailFollowUp(params: {
  conversationId: number;
  adminName: string;
  subject: string;
  body: string;
}): Promise<{
  sent: boolean;
  messageId?: string;
  error?: string;
  chatMessage?: ChatMessageRecord;
}> {
  await ensureLiveChatCrmTables();
  const detail = await getAdminConversationDetail(params.conversationId);
  if (!detail) {
    throw new Error("Conversation not found.");
  }

  const subject = (params.subject || `Re: Your ${detail.conversation.interest} inquiry`).trim().slice(0, 220);
  const body = (params.body || "").trim().slice(0, 4000);
  if (!body) throw new Error("Email reply message cannot be empty.");

  const { sendGlobalEmail } = await import("./GlobalLarkMailService.ts");
  const mailResult = await sendGlobalEmail({
    to: detail.conversation.customerEmail,
    subject,
    text: [
      `Hi ${detail.conversation.customerName},`,
      "",
      body,
      "",
      `— ${params.adminName}`,
    ].join("\n"),
    moduleSource: "LIVE_CHAT_EMAIL_REPLY",
  });

  if (!mailResult.sent) {
    return {
      sent: false,
      error: mailResult.error || "Failed to dispatch email reply via Global Lark Mail.",
    };
  }

  const transcriptText = `[Email Follow-Up Sent via Lark Mail]\nSubject: ${subject}\n\n${body}`;
  const msgRes = await pool.query(
    `INSERT INTO chat_messages (conversation_id, sender_role, sender_name, body)
     VALUES ($1, 'ADMIN', $2, $3)
     RETURNING *`,
    [params.conversationId, params.adminName.slice(0, 80), transcriptText]
  );

  await pool.query(
    `UPDATE chat_conversations
     SET status = CASE WHEN status = 'WAITING_ADMIN' THEN 'OPEN' ELSE status END,
         unread_admin_count = 0,
         last_message_preview = $1,
         last_message_at = NOW()
     WHERE id = $2`,
    [`[Email] ${body.slice(0, 150)}`, params.conversationId]
  );

  await pool.query(
    `UPDATE crm_contacts
     SET stage = CASE WHEN stage = 'NEW' THEN 'CONTACTED' ELSE stage END,
         updated_at = NOW()
     WHERE id = $1`,
    [detail.conversation.crmContactId]
  );

  const chatMessage = mapMessageRow(msgRes.rows[0]);
  broadcastChatEvent(params.conversationId, {
    type: "chat:message",
    data: { conversationId: params.conversationId, message: chatMessage },
  });

  return {
    sent: true,
    messageId: mailResult.messageId,
    chatMessage,
  };
}
