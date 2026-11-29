import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { pool } from "../db/index.ts";
import { loadIntegrationSettings } from "./CentralizedIntegrationsService.ts";
import { loadActiveSiteCmsConfig } from "./AiVisibilityService.ts";
import { resolveVaultSecret } from "./EncryptedVaultService.ts";
import type {
  GlobalMailLogItem,
  LarkMailEnvelope,
  LarkMailMessageDetail,
} from "../lib/environmentHubTypes.ts";

let mailLogTableReady = false;

export async function ensureGlobalMailLogsTable(): Promise<void> {
  if (!pool || mailLogTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS global_mail_logs (
      id SERIAL PRIMARY KEY,
      module_source TEXT NOT NULL DEFAULT 'GLOBAL',
      direction TEXT NOT NULL DEFAULT 'OUTBOUND',
      from_email TEXT NOT NULL DEFAULT '',
      to_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'SENT',
      message_id TEXT,
      error_message TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  mailLogTableReady = true;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function getLarkSmtpPassword(): Promise<{ value: string; source: "VAULT" | "ENV" | "NONE" }> {
  const res = await resolveVaultSecret("SMTP_PASS");
  return { value: res.value, source: res.source };
}

async function getLarkImapPassword(): Promise<{ value: string; source: "VAULT" | "ENV" | "NONE" }> {
  const imap = await resolveVaultSecret("IMAP_PASS");
  if (imap.value) {
    return { value: imap.value, source: imap.source };
  }
  const smtp = await resolveVaultSecret("SMTP_PASS");
  return { value: smtp.value, source: smtp.source };
}

async function recordGlobalMailLog(entry: {
  moduleSource: string;
  direction: "OUTBOUND" | "INBOUND";
  fromEmail: string;
  toEmail: string;
  subject: string;
  status: "SENT" | "FAILED";
  messageId?: string | null;
  errorMessage?: string | null;
}): Promise<void> {
  if (!pool) return;
  try {
    await ensureGlobalMailLogsTable();
    await pool.query(
      `INSERT INTO global_mail_logs (
        module_source, direction, from_email, to_email, subject, status, message_id, error_message
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        entry.moduleSource.slice(0, 60),
        entry.direction,
        entry.fromEmail.slice(0, 180),
        entry.toEmail.slice(0, 180),
        entry.subject.slice(0, 260),
        entry.status,
        entry.messageId ? entry.messageId.slice(0, 200) : null,
        entry.errorMessage ? entry.errorMessage.slice(0, 500) : null,
      ]
    );
  } catch (err: any) {
    console.warn("recordGlobalMailLog warning:", err?.message || err);
  }
}

export async function listGlobalMailLogs(limit = 40): Promise<GlobalMailLogItem[]> {
  if (!pool) return [];
  await ensureGlobalMailLogsTable();
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const res = await pool.query(
    `SELECT id, module_source, direction, from_email, to_email, subject, status, message_id, error_message, created_at
     FROM global_mail_logs
     ORDER BY id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map((row: any) => ({
    id: Number(row.id),
    moduleSource: String(row.module_source || "GLOBAL"),
    direction: row.direction === "INBOUND" ? "INBOUND" : "OUTBOUND",
    fromEmail: String(row.from_email || ""),
    toEmail: String(row.to_email || ""),
    subject: String(row.subject || ""),
    status: row.status === "FAILED" ? "FAILED" : "SENT",
    messageId: row.message_id ? String(row.message_id) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function getGlobalMailConfig() {
  const [settings, smtpSecret, imapSecret] = await Promise.all([
    loadIntegrationSettings(),
    getLarkSmtpPassword(),
    getLarkImapPassword(),
  ]);
  const smtp = settings.smtp;
  return {
    enabled: smtp.enabled,
    smtpHost: smtp.host || process.env.SMTP_HOST?.trim() || "smtp.larksuite.com",
    smtpPort: smtp.port || Number(process.env.SMTP_PORT) || 465,
    smtpSecure: smtp.secure,
    imapEnabled: smtp.imapEnabled,
    imapHost: smtp.imapHost || process.env.IMAP_HOST?.trim() || "imap.larksuite.com",
    imapPort: smtp.imapPort || Number(process.env.IMAP_PORT) || 993,
    imapSecure: smtp.imapSecure,
    imapMailbox: smtp.imapMailbox || "INBOX",
    userEmail: smtp.userEmail || process.env.SMTP_USER?.trim() || "info@git-stack.org",
    fromName: smtp.fromName || "PawShield Live Support",
    notifyToEmail: smtp.notifyToEmail || smtp.userEmail || "info@git-stack.org",
    smtpPassConfigured: Boolean(smtpSecret.value),
    smtpPassSource: smtpSecret.source,
    imapPassConfigured: Boolean(imapSecret.value),
    imapPassSource: imapSecret.source,
  };
}

export async function sendGlobalEmail(params: {
  to?: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  inReplyTo?: string;
  references?: string;
  moduleSource?: string;
}): Promise<{ sent: boolean; messageId?: string; smtpHost: string; error?: string }> {
  const cfg = await getGlobalMailConfig();
  const { value: pass } = await getLarkSmtpPassword();
  const recipient = (params.to || cfg.notifyToEmail || cfg.userEmail || "").trim();
  const moduleSource = params.moduleSource || "GLOBAL";

  if (!cfg.enabled) {
    const error = "Global Lark Mail SMTP is currently paused in Environment & API Keys.";
    await recordGlobalMailLog({
      moduleSource,
      direction: "OUTBOUND",
      fromEmail: cfg.userEmail,
      toEmail: recipient,
      subject: params.subject,
      status: "FAILED",
      errorMessage: error,
    });
    return { sent: false, smtpHost: cfg.smtpHost, error };
  }

  if (!pass) {
    const error =
      "Lark Mail Authorization Code is not configured. Paste it in the Global Lark Mail Vault and click Update & Verify.";
    await recordGlobalMailLog({
      moduleSource,
      direction: "OUTBOUND",
      fromEmail: cfg.userEmail,
      toEmail: recipient,
      subject: params.subject,
      status: "FAILED",
      errorMessage: error,
    });
    return { sent: false, smtpHost: cfg.smtpHost, error };
  }

  if (!cfg.userEmail || !recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    const error = "Valid sender email and recipient email address are required.";
    await recordGlobalMailLog({
      moduleSource,
      direction: "OUTBOUND",
      fromEmail: cfg.userEmail,
      toEmail: recipient,
      subject: params.subject,
      status: "FAILED",
      errorMessage: error,
    });
    return { sent: false, smtpHost: cfg.smtpHost, error };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure || cfg.smtpPort === 465,
      auth: {
        user: cfg.userEmail,
        pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 12000,
    });

    const info = await transporter.sendMail({
      from: `"${cfg.fromName.replace(/"/g, "")}" <${cfg.userEmail}>`,
      to: recipient,
      replyTo: params.replyTo || cfg.userEmail,
      inReplyTo: params.inReplyTo || undefined,
      references: params.references || params.inReplyTo || undefined,
      subject: params.subject.trim().slice(0, 260),
      text: params.text,
      html:
        params.html ||
        `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; line-height: 1.6; white-space: pre-wrap;">${escapeHtmlText(
          params.text
        )}</div>`,
    });

    await recordGlobalMailLog({
      moduleSource,
      direction: "OUTBOUND",
      fromEmail: cfg.userEmail,
      toEmail: recipient,
      subject: params.subject,
      status: "SENT",
      messageId: info.messageId || null,
    });

    return {
      sent: true,
      messageId: info.messageId,
      smtpHost: cfg.smtpHost,
    };
  } catch (err: any) {
    const errorMsg =
      err?.message ||
      "Lark SMTP delivery failed. Verify host (smtp.larksuite.com), port 465 SSL, account email, and SMTP_PASS.";
    console.error("Global Lark SMTP send error:", errorMsg);
    await recordGlobalMailLog({
      moduleSource,
      direction: "OUTBOUND",
      fromEmail: cfg.userEmail,
      toEmail: recipient,
      subject: params.subject,
      status: "FAILED",
      errorMessage: errorMsg,
    });
    return {
      sent: false,
      smtpHost: cfg.smtpHost,
      error: errorMsg,
    };
  }
}

export async function sendTestGlobalLarkEmail(targetEmail?: string) {
  const cfg = await getGlobalMailConfig();
  const site = await loadActiveSiteCmsConfig();
  const to = (targetEmail || cfg.notifyToEmail || cfg.userEmail).trim();
  const subject = `[${site.global.siteName}] Global Lark Mail SMTP Verification`;
  const text = [
    `Hello from ${site.global.siteName}!`,
    "",
    "Your Global Lark Mail SMTP & IMAP service is verified and ready for all platform modules.",
    `Sending Server (SMTP): ${cfg.smtpHost}:${cfg.smtpPort} (SSL: ${cfg.smtpSecure ? "On" : "Off"})`,
    `Receiving Server (IMAP): ${cfg.imapHost}:${cfg.imapPort} (SSL: ${cfg.imapSecure ? "On" : "Off"})`,
    `Global Account: ${cfg.userEmail}`,
    `Sent At: ${new Date().toISOString()}`,
    "",
    "Live Chat customer alerts, backoffice email replies, and future modules can now send and receive through this shared Lark Mail hub.",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 8px; color: #0f766e;">${escapeHtmlText(site.global.siteName)} — Global Lark Mail Verified</h2>
      <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Your shared Lark Mail SMTP connection is active and ready to deliver Live Chat alerts and backoffice email replies.</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #64748b;">SMTP Server</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(cfg.smtpHost)}:${cfg.smtpPort}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">IMAP Server</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(cfg.imapHost)}:${cfg.imapPort}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Global Account</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(cfg.userEmail)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Timestamp</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtmlText(new Date().toISOString())}</td></tr>
      </table>
    </div>
  `;

  return sendGlobalEmail({
    to,
    subject,
    text,
    html,
    moduleSource: "ENVIRONMENT_TEST",
  });
}

export async function testLarkSmtpConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  host: string;
  port: number;
  userEmail: string;
  message: string;
  error?: string;
}> {
  const startedAt = Date.now();
  const cfg = await getGlobalMailConfig();
  const { value: pass } = await getLarkSmtpPassword();

  if (!cfg.enabled) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      userEmail: cfg.userEmail,
      message: "SMTP sending is disabled in configuration.",
      error: "Enable SMTP sending to verify connectivity.",
    };
  }

  if (!pass) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      userEmail: cfg.userEmail,
      message: "Awaiting Lark Mail Authorization Code.",
      error:
        "Paste your Lark Mail third-party Authorization Code in the Global Lark Mail Vault above and click Update & Verify.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure || cfg.smtpPort === 465,
      auth: {
        user: cfg.userEmail,
        pass,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
    });
    await transporter.verify();
    return {
      connected: true,
      latencyMs: Date.now() - startedAt,
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      userEmail: cfg.userEmail,
      message: `Authenticated with ${cfg.smtpHost}:${cfg.smtpPort} (SSL) as ${cfg.userEmail}.`,
    };
  } catch (err: any) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      userEmail: cfg.userEmail,
      message: "SMTP handshake failed.",
      error: err?.message || "Unable to connect or authenticate with Lark SMTP server.",
    };
  }
}

function createImapClient(cfg: Awaited<ReturnType<typeof getGlobalMailConfig>>, pass: string) {
  return new ImapFlow({
    host: cfg.imapHost,
    port: cfg.imapPort,
    secure: cfg.imapSecure || cfg.imapPort === 993,
    auth: {
      user: cfg.userEmail,
      pass,
    },
    logger: false,
    connectionTimeout: 9000,
    greetingTimeout: 9000,
    socketTimeout: 12000,
  });
}

export async function testLarkImapConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  host: string;
  port: number;
  mailbox: string;
  totalMessages?: number;
  unseenMessages?: number;
  message: string;
  error?: string;
}> {
  const startedAt = Date.now();
  const cfg = await getGlobalMailConfig();
  const { value: pass } = await getLarkImapPassword();

  if (!cfg.imapEnabled) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.imapHost,
      port: cfg.imapPort,
      mailbox: cfg.imapMailbox,
      message: "IMAP receiving is disabled in configuration.",
      error: "Enable IMAP receiving to inspect incoming mail.",
    };
  }

  if (!pass) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.imapHost,
      port: cfg.imapPort,
      mailbox: cfg.imapMailbox,
      message: "Awaiting Lark Mail Authorization Code.",
      error:
        "Paste your Lark Mail third-party Authorization Code in the Global Lark Mail Vault above and click Update & Verify.",
    };
  }

  const client = createImapClient(cfg, pass);
  try {
    await client.connect();
    const status = await client.status(cfg.imapMailbox || "INBOX", {
      messages: true,
      unseen: true,
    });
    await client.logout().catch(() => {});
    const totalMessages = status && typeof status === "object" ? Number(status.messages ?? 0) : 0;
    const unseenMessages = status && typeof status === "object" ? Number(status.unseen ?? 0) : 0;
    return {
      connected: true,
      latencyMs: Date.now() - startedAt,
      host: cfg.imapHost,
      port: cfg.imapPort,
      mailbox: cfg.imapMailbox || "INBOX",
      totalMessages,
      unseenMessages,
      message: `Connected to ${cfg.imapHost}:${cfg.imapPort} (${cfg.imapMailbox}) · ${totalMessages} messages (${unseenMessages} unread).`,
    };
  } catch (err: any) {
    try {
      client.close();
    } catch {
      // ignore
    }
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      host: cfg.imapHost,
      port: cfg.imapPort,
      mailbox: cfg.imapMailbox || "INBOX",
      message: "IMAP handshake failed.",
      error: err?.message || "Unable to connect or authenticate with Lark IMAP server.",
    };
  }
}

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) => {
      try {
        return String.fromCharCode(parseInt(hex, 16));
      } catch {
        return "";
      }
    });
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractReadableTextFromRawEmail(rawSource: string): string {
  const splitIdx = rawSource.search(/\r?\n\r?\n/);
  if (splitIdx === -1) return rawSource.trim().slice(0, 12000);

  const headerPart = rawSource.slice(0, splitIdx);
  const bodyPart = rawSource.slice(splitIdx).trim();

  const boundaryMatch = headerPart.match(/boundary="?([^"\r\n;]+)"?/i);
  if (boundaryMatch && boundaryMatch[1]) {
    const boundary = boundaryMatch[1];
    const parts = bodyPart.split(`--${boundary}`);
    let plainTextCandidate = "";
    let htmlCandidate = "";

    for (const part of parts) {
      if (!part || part.trim() === "--") continue;
      const pSplit = part.search(/\r?\n\r?\n/);
      if (pSplit === -1) continue;
      const pHeaders = part.slice(0, pSplit);
      let pBody = part.slice(pSplit).trim();
      const encoding = (pHeaders.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i)?.[1] || "")
        .trim()
        .toLowerCase();

      if (encoding === "base64") {
        try {
          pBody = Buffer.from(pBody.replace(/\s+/g, ""), "base64").toString("utf8");
        } catch {
          // keep raw
        }
      } else if (encoding === "quoted-printable") {
        pBody = decodeQuotedPrintable(pBody);
      }

      if (/Content-Type:\s*text\/plain/i.test(pHeaders) && !plainTextCandidate) {
        plainTextCandidate = pBody.trim();
      } else if (/Content-Type:\s*text\/html/i.test(pHeaders) && !htmlCandidate) {
        htmlCandidate = stripHtmlToPlainText(pBody);
      }
    }

    if (plainTextCandidate) return plainTextCandidate.slice(0, 12000);
    if (htmlCandidate) return htmlCandidate.slice(0, 12000);
  }

  const topEncoding = (headerPart.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i)?.[1] || "")
    .trim()
    .toLowerCase();
  let decoded = bodyPart;
  if (topEncoding === "base64") {
    try {
      decoded = Buffer.from(bodyPart.replace(/\s+/g, ""), "base64").toString("utf8");
    } catch {
      // keep raw
    }
  } else if (topEncoding === "quoted-printable") {
    decoded = decodeQuotedPrintable(bodyPart);
  }

  if (/Content-Type:\s*text\/html/i.test(headerPart)) {
    return stripHtmlToPlainText(decoded).slice(0, 12000);
  }
  return decoded.trim().slice(0, 12000);
}

export async function fetchLarkInboxMessages(limit = 25): Promise<{
  connected: boolean;
  mailbox: string;
  totalMessages: number;
  unseenMessages: number;
  messages: LarkMailEnvelope[];
  error?: string;
}> {
  const cfg = await getGlobalMailConfig();
  const { value: pass } = await getLarkImapPassword();
  const mailbox = cfg.imapMailbox || "INBOX";

  if (!cfg.imapEnabled) {
    return {
      connected: false,
      mailbox,
      totalMessages: 0,
      unseenMessages: 0,
      messages: [],
      error: "IMAP receiving is currently disabled. Enable IMAP in Global Lark Mail Configuration.",
    };
  }

  if (!pass) {
    return {
      connected: false,
      mailbox,
      totalMessages: 0,
      unseenMessages: 0,
      messages: [],
      error:
        "Enter your Lark Mail Authorization Code in the SMTP & IMAP Vault tab and click Update & Verify.",
    };
  }

  const client = createImapClient(cfg, pass);
  try {
    await client.connect();
    const lock = await client.getMailboxLock(mailbox);
    try {
      const box = client.mailbox;
      const total = box && typeof box !== "boolean" ? Number(box.exists || 0) : 0;
      if (total === 0) {
        return {
          connected: true,
          mailbox,
          totalMessages: 0,
          unseenMessages: 0,
          messages: [],
        };
      }

      const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 40);
      const startSeq = Math.max(1, total - safeLimit + 1);
      const range = `${startSeq}:${total}`;

      const envelopes: LarkMailEnvelope[] = [];
      let unseenCount = 0;

      for await (const msg of client.fetch(range, {
        uid: true,
        envelope: true,
        flags: true,
        size: true,
      })) {
        const fromEntry = msg.envelope?.from?.[0];
        const toEntry = msg.envelope?.to?.[0];
        const seen = Boolean(msg.flags?.has("\\Seen"));
        if (!seen) unseenCount += 1;

        envelopes.push({
          uid: Number(msg.uid),
          messageId: String(msg.envelope?.messageId || ""),
          fromName: String(fromEntry?.name || fromEntry?.address || "Unknown Sender"),
          fromEmail: String(fromEntry?.address || ""),
          toEmail: String(toEntry?.address || cfg.userEmail),
          subject: String(msg.envelope?.subject || "(No Subject)"),
          date: msg.envelope?.date
            ? new Date(msg.envelope.date).toISOString()
            : new Date().toISOString(),
          seen,
          sizeBytes: Number(msg.size || 0),
        });
      }

      envelopes.sort((a, b) => b.uid - a.uid);

      return {
        connected: true,
        mailbox,
        totalMessages: total,
        unseenMessages: unseenCount,
        messages: envelopes,
      };
    } finally {
      lock.release();
    }
  } catch (err: any) {
    return {
      connected: false,
      mailbox,
      totalMessages: 0,
      unseenMessages: 0,
      messages: [],
      error: err?.message || "Failed to fetch incoming Lark Mail messages via IMAP.",
    };
  } finally {
    await client.logout().catch(() => {
      try {
        client.close();
      } catch {
        // ignore
      }
    });
  }
}

export async function getLarkInboxMessageDetail(
  uid: number
): Promise<{ found: boolean; message?: LarkMailMessageDetail; error?: string }> {
  const cfg = await getGlobalMailConfig();
  const { value: pass } = await getLarkImapPassword();
  const mailbox = cfg.imapMailbox || "INBOX";

  if (!Number.isInteger(uid) || uid <= 0) {
    return { found: false, error: "Invalid email UID." };
  }
  if (!cfg.imapEnabled || !pass) {
    return {
      found: false,
      error: "Lark IMAP is not connected. Save your Authorization Code in Global Lark Mail Vault.",
    };
  }

  const client = createImapClient(cfg, pass);
  try {
    await client.connect();
    const lock = await client.getMailboxLock(mailbox);
    try {
      const msg = await client.fetchOne(
        String(uid),
        {
          uid: true,
          envelope: true,
          flags: true,
          size: true,
          source: true,
        },
        { uid: true }
      );

      if (!msg) {
        return { found: false, error: "Email message not found in mailbox." };
      }

      const rawText = msg.source ? msg.source.toString("utf8") : "";
      const textBody = extractReadableTextFromRawEmail(rawText);
      const fromEntry = msg.envelope?.from?.[0];
      const replyToEntry = msg.envelope?.replyTo?.[0] || fromEntry;
      const toEntry = msg.envelope?.to?.[0];

      return {
        found: true,
        message: {
          uid: Number(msg.uid),
          messageId: String(msg.envelope?.messageId || ""),
          fromName: String(fromEntry?.name || fromEntry?.address || "Unknown Sender"),
          fromEmail: String(fromEntry?.address || ""),
          replyToEmail: String(replyToEntry?.address || fromEntry?.address || ""),
          toEmail: String(toEntry?.address || cfg.userEmail),
          subject: String(msg.envelope?.subject || "(No Subject)"),
          date: msg.envelope?.date
            ? new Date(msg.envelope.date).toISOString()
            : new Date().toISOString(),
          seen: Boolean(msg.flags?.has("\\Seen")),
          sizeBytes: Number(msg.size || 0),
          textBody: textBody || "(Empty message body)",
          inReplyTo: msg.envelope?.inReplyTo ? String(msg.envelope.inReplyTo) : undefined,
        },
      };
    } finally {
      lock.release();
    }
  } catch (err: any) {
    return {
      found: false,
      error: err?.message || "Failed to read email message from Lark IMAP.",
    };
  } finally {
    await client.logout().catch(() => {
      try {
        client.close();
      } catch {
        // ignore
      }
    });
  }
}
