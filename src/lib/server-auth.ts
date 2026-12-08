import crypto from "crypto";
import { pool } from "../db/index.ts";

// Durable server-side JWT signing secret:
// 1. Uses process.env.JWT_SECRET whenever configured (recommended for production).
// 2. Otherwise atomically generates & persists a cryptographically random 256-bit key
//    in PostgreSQL (app_runtime_secrets) so all serverless containers (Vercel / Cloud Run)
//    and cold-started instances share the exact same signing key without expiring sessions
//    every minute.
// 3. Falls back to an in-memory random 256-bit key only if no database is available.
const FALLBACK_EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
let cachedDbSecret: string | null = null;
let secretLoadPromise: Promise<string> | null = null;

async function loadOrCreatePersistedSecret(): Promise<string> {
  if (cachedDbSecret) return cachedDbSecret;
  if (!pool) return FALLBACK_EPHEMERAL_SECRET;

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_runtime_secrets (
        secret_key TEXT PRIMARY KEY,
        secret_value TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const generated = crypto.randomBytes(32).toString("hex");
    await pool.query(
      `INSERT INTO app_runtime_secrets (secret_key, secret_value)
       VALUES ($1, $2)
       ON CONFLICT (secret_key) DO NOTHING`,
      ["jwt_session_secret", generated]
    );

    const res = await pool.query(
      `SELECT secret_value FROM app_runtime_secrets WHERE secret_key = $1 LIMIT 1`,
      ["jwt_session_secret"]
    );

    const stored = res.rows?.[0]?.secret_value;
    if (typeof stored === "string" && stored.length >= 32) {
      cachedDbSecret = stored;
      return stored;
    }
  } catch (err) {
    console.warn("[server-auth] Unable to load persisted session key from DB, using fallback:", err);
  }

  return FALLBACK_EPHEMERAL_SECRET;
}

export async function getJwtSecret(): Promise<string> {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (cachedDbSecret) {
    return cachedDbSecret;
  }
  if (!secretLoadPromise) {
    secretLoadPromise = loadOrCreatePersistedSecret().finally(() => {
      secretLoadPromise = null;
    });
  }
  return secretLoadPromise;
}

function getSyncJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  return cachedDbSecret || FALLBACK_EPHEMERAL_SECRET;
}

// Warm up persisted secret at server boot so cold starts resolve immediately
if (!process.env.JWT_SECRET?.trim() && pool) {
  getJwtSecret().catch(() => {});
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) {
    // Legacy empty-hash seed fallback is disabled in production
    if (process.env.NODE_ENV === "production") {
      return false;
    }
    return safeEqual(password, "123");
  }

  // If plain text fallback for legacy accounts
  if (!storedHash.includes(":")) {
    return safeEqual(storedHash, password);
  }

  try {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
    return safeEqual(key, hash);
  } catch {
    return false;
  }
}

export interface SessionTokenPayload {
  id: number;
  uid: string;
  email: string;
  role: string;
  name?: string;
}

function signTokenWithSecret(payload: SessionTokenPayload, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 30 * 24 * 60 * 60; // 30 days
  const data = Buffer.from(JSON.stringify({ ...payload, iat: now, exp })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(`${header}.${data}`).digest("base64url");
  return `${header}.${data}.${signature}`;
}

function verifyTokenWithSecret(token: string, secret: string): SessionTokenPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, data, signature] = parts;
    const expectedSig = crypto.createHmac("sha256", secret).update(`${header}.${data}`).digest("base64url");
    if (!safeEqual(signature, expectedSig)) return null;

    const payload = JSON.parse(Buffer.from(data, "base64url").toString());
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) return null;

    return payload;
  } catch {
    return null;
  }
}

export async function generateSessionTokenAsync(payload: SessionTokenPayload): Promise<string> {
  const secret = await getJwtSecret();
  return signTokenWithSecret(payload, secret);
}

export async function verifySessionTokenAsync(token: string): Promise<SessionTokenPayload | null> {
  const secret = await getJwtSecret();
  return verifyTokenWithSecret(token, secret);
}

export function generateSessionToken(payload: SessionTokenPayload): string {
  return signTokenWithSecret(payload, getSyncJwtSecret());
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  return verifyTokenWithSecret(token, getSyncJwtSecret());
}

export function sanitizeAuthUser<T extends Record<string, any>>(user: T): Omit<T, "passwordHash" | "password_hash"> {
  if (!user || typeof user !== "object") return user;
  const { passwordHash: _ph, password_hash: _ph2, ...safe } = user;
  return safe as Omit<T, "passwordHash" | "password_hash">;
}
