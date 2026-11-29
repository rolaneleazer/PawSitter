import crypto from "crypto";
import { db, pool } from "../db/index.ts";
import { auditLogs } from "../db/schema.ts";

let vaultTableReady = false;
let cacheLoaded = false;

interface CachedVaultRecord {
  secretKey: string;
  serviceId: string;
  label: string;
  plaintext: string;
  last4: string;
  lastVerifiedAt: string | null;
  lastVerifyStatus: string | null;
  lastVerifyMessage: string | null;
  lastVerifyLatencyMs: number | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface VaultSecretMetadata {
  secretKey: string;
  serviceId: string;
  label: string;
  last4: string;
  maskedPreview: string;
  lastVerifiedAt: string | null;
  lastVerifyStatus: string | null;
  lastVerifyMessage: string | null;
  lastVerifyLatencyMs: number | null;
  updatedBy: string | null;
  updatedAt: string;
}

const vaultCache = new Map<string, CachedVaultRecord>();

// Bootstrap infrastructure secrets that MUST stay strictly in server process.env
export const BOOTSTRAP_ONLY_SECRET_KEYS = new Set<string>([
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "POSTGRES_URL_NON_POOLING",
  "JWT_SECRET",
  "VAULT_ENCRYPTION_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
  "FIREBASE_PRIVATE_KEY",
]);

export function isBootstrapOnlySecret(key: string): boolean {
  return BOOTSTRAP_ONLY_SECRET_KEYS.has(key.trim().toUpperCase());
}

function getVaultMasterKey(): Buffer {
  const material =
    process.env.VAULT_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    "pawshield_super_secure_jwt_secret_key_2026_dev";
  return crypto
    .createHash("sha256")
    .update(`pawshield-aes-256-gcm-vault-v1:${material}`)
    .digest();
}

function encryptSecretValue(plaintext: string): {
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  last4: string;
} {
  const key = getVaultMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const trimmed = plaintext.trim();
  const last4 = trimmed.length >= 4 ? trimmed.slice(-4) : trimmed.slice(-2);
  return {
    ciphertextB64: encrypted.toString("base64"),
    ivB64: iv.toString("base64"),
    authTagB64: authTag.toString("base64"),
    last4,
  };
}

function decryptSecretValue(
  ciphertextB64: string,
  ivB64: string,
  authTagB64: string
): string | null {
  try {
    const key = getVaultMasterKey();
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(authTagB64, "base64");
    const ciphertext = Buffer.from(ciphertextB64, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (err: any) {
    console.warn("Vault decryption warning (key rotated or corrupted row):", err?.message || err);
    return null;
  }
}

export async function ensureEncryptedVaultTable(): Promise<void> {
  if (!pool || vaultTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS encrypted_integrations_vault (
      id SERIAL PRIMARY KEY,
      secret_key TEXT NOT NULL UNIQUE,
      service_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      ciphertext_b64 TEXT NOT NULL,
      iv_b64 TEXT NOT NULL,
      auth_tag_b64 TEXT NOT NULL,
      last4 TEXT NOT NULL DEFAULT '',
      last_verified_at TIMESTAMP,
      last_verify_status TEXT,
      last_verify_message TEXT,
      last_verify_latency_ms INTEGER,
      updated_by TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  vaultTableReady = true;
}

export async function refreshVaultCache(): Promise<void> {
  if (!pool) return;
  try {
    await ensureEncryptedVaultTable();
    const res = await pool.query(
      `SELECT secret_key, service_id, label, ciphertext_b64, iv_b64, auth_tag_b64, last4,
              last_verified_at, last_verify_status, last_verify_message, last_verify_latency_ms,
              updated_by, updated_at
       FROM encrypted_integrations_vault
       ORDER BY id ASC`
    );
    vaultCache.clear();
    for (const row of res.rows as any[]) {
      const secretKey = String(row.secret_key || "").trim().toUpperCase();
      if (!secretKey || isBootstrapOnlySecret(secretKey)) continue;
      const plaintext = decryptSecretValue(
        String(row.ciphertext_b64 || ""),
        String(row.iv_b64 || ""),
        String(row.auth_tag_b64 || "")
      );
      if (plaintext === null) continue;
      vaultCache.set(secretKey, {
        secretKey,
        serviceId: String(row.service_id || "custom-vault"),
        label: String(row.label || secretKey),
        plaintext,
        last4: String(row.last4 || ""),
        lastVerifiedAt: row.last_verified_at
          ? new Date(row.last_verified_at).toISOString()
          : null,
        lastVerifyStatus: row.last_verify_status ? String(row.last_verify_status) : null,
        lastVerifyMessage: row.last_verify_message ? String(row.last_verify_message) : null,
        lastVerifyLatencyMs:
          row.last_verify_latency_ms !== null && row.last_verify_latency_ms !== undefined
            ? Number(row.last_verify_latency_ms)
            : null,
        updatedBy: row.updated_by ? String(row.updated_by) : null,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
      });
    }
    cacheLoaded = true;
  } catch (err: any) {
    console.warn("refreshVaultCache warning:", err?.message || err);
  }
}

export async function ensureVaultLoaded(): Promise<void> {
  if (!cacheLoaded) {
    await refreshVaultCache();
  }
}

/**
 * Synchronous reader for cached Vault secret -> server process.env fallback.
 * Call ensureVaultLoaded() on startup and whenever secrets are mutated.
 */
export function getCachedVaultOrEnvSecret(secretKey: string): string {
  const normalized = secretKey.trim().toUpperCase();
  if (!isBootstrapOnlySecret(normalized)) {
    const entry = vaultCache.get(normalized);
    if (entry && entry.plaintext.trim()) {
      return entry.plaintext.trim();
    }
  }
  return (process.env[normalized] || "").trim();
}

/**
 * Async resolver with Vault priority -> process.env fallback.
 */
export async function resolveVaultSecret(secretKey: string): Promise<{
  value: string;
  source: "VAULT" | "ENV" | "NONE";
  last4: string | null;
  metadata: VaultSecretMetadata | null;
}> {
  const normalized = secretKey.trim().toUpperCase();
  if (!isBootstrapOnlySecret(normalized)) {
    await ensureVaultLoaded();
    const entry = vaultCache.get(normalized);
    if (entry && entry.plaintext.trim()) {
      return {
        value: entry.plaintext.trim(),
        source: "VAULT",
        last4: entry.last4,
        metadata: toPublicMetadata(entry),
      };
    }
  }
  const envVal = (process.env[normalized] || "").trim();
  if (envVal) {
    const last4 = envVal.length >= 4 ? envVal.slice(-4) : envVal.slice(-2);
    return {
      value: envVal,
      source: "ENV",
      last4,
      metadata: null,
    };
  }
  return {
    value: "",
    source: "NONE",
    last4: null,
    metadata: null,
  };
}

function toPublicMetadata(entry: CachedVaultRecord): VaultSecretMetadata {
  return {
    secretKey: entry.secretKey,
    serviceId: entry.serviceId,
    label: entry.label,
    last4: entry.last4,
    maskedPreview: entry.last4 ? `••••${entry.last4}` : "••••••••",
    lastVerifiedAt: entry.lastVerifiedAt,
    lastVerifyStatus: entry.lastVerifyStatus,
    lastVerifyMessage: entry.lastVerifyMessage,
    lastVerifyLatencyMs: entry.lastVerifyLatencyMs,
    updatedBy: entry.updatedBy,
    updatedAt: entry.updatedAt,
  };
}

export async function listVaultMetadata(serviceId?: string): Promise<VaultSecretMetadata[]> {
  await ensureVaultLoaded();
  const items: VaultSecretMetadata[] = [];
  for (const entry of vaultCache.values()) {
    if (!serviceId || entry.serviceId === serviceId) {
      items.push(toPublicMetadata(entry));
    }
  }
  return items;
}

export async function saveVaultSecret(params: {
  secretKey: string;
  serviceId: string;
  label: string;
  plaintextValue: string;
  actor: string;
}): Promise<VaultSecretMetadata> {
  const normalizedKey = params.secretKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,55}$/.test(normalizedKey)) {
    throw new Error(
      "Secret key name must be 3-56 characters using uppercase letters, numbers, and underscores."
    );
  }
  if (isBootstrapOnlySecret(normalizedKey)) {
    throw new Error(
      `Bootstrap key "${normalizedKey}" must be configured in server environment variables, not the database Vault.`
    );
  }
  const cleanValue = params.plaintextValue.trim();
  if (!cleanValue) {
    throw new Error(`Secret value for ${normalizedKey} cannot be empty.`);
  }
  if (cleanValue.length > 16384) {
    throw new Error("Secret value exceeds maximum allowed length (16384 characters).");
  }
  if (!pool) {
    throw new Error("Database connection is required to save encrypted Vault secrets.");
  }

  await ensureEncryptedVaultTable();
  const { ciphertextB64, ivB64, authTagB64, last4 } = encryptSecretValue(cleanValue);
  const label = (params.label || normalizedKey).trim().slice(0, 120);
  const serviceId = (params.serviceId || "custom-vault").trim().slice(0, 60);

  const res = await pool.query(
    `INSERT INTO encrypted_integrations_vault (
       secret_key, service_id, label, ciphertext_b64, iv_b64, auth_tag_b64, last4, updated_by, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (secret_key) DO UPDATE SET
       service_id = EXCLUDED.service_id,
       label = EXCLUDED.label,
       ciphertext_b64 = EXCLUDED.ciphertext_b64,
       iv_b64 = EXCLUDED.iv_b64,
       auth_tag_b64 = EXCLUDED.auth_tag_b64,
       last4 = EXCLUDED.last4,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING id, updated_at`,
    [normalizedKey, serviceId, label, ciphertextB64, ivB64, authTagB64, last4, params.actor]
  );

  const row = res.rows[0];
  const record: CachedVaultRecord = {
    secretKey: normalizedKey,
    serviceId,
    label,
    plaintext: cleanValue,
    last4,
    lastVerifiedAt: vaultCache.get(normalizedKey)?.lastVerifiedAt || null,
    lastVerifyStatus: vaultCache.get(normalizedKey)?.lastVerifyStatus || null,
    lastVerifyMessage: vaultCache.get(normalizedKey)?.lastVerifyMessage || null,
    lastVerifyLatencyMs: vaultCache.get(normalizedKey)?.lastVerifyLatencyMs ?? null,
    updatedBy: params.actor,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
  vaultCache.set(normalizedKey, record);
  cacheLoaded = true;

  // Write non-sensitive metadata audit log (NEVER logs plaintext)
  try {
    await db.insert(auditLogs).values({
      actorUid: params.actor,
      tableName: "encrypted_integrations_vault",
      recordId: Number(row?.id || 0),
      action: "VAULT_SECRET_SAVED",
      oldData: null,
      newData: { secretKey: normalizedKey, serviceId, last4 },
    });
  } catch {
    // Non-blocking audit
  }

  return toPublicMetadata(record);
}

export async function recordServiceVaultVerification(
  serviceId: string,
  verification: { status: string; message: string; latencyMs: number }
): Promise<void> {
  if (!pool) return;
  await ensureEncryptedVaultTable();
  const now = new Date();
  await pool.query(
    `UPDATE encrypted_integrations_vault
     SET last_verified_at = $1,
         last_verify_status = $2,
         last_verify_message = $3,
         last_verify_latency_ms = $4
     WHERE service_id = $5`,
    [
      now,
      verification.status.slice(0, 40),
      verification.message.slice(0, 400),
      Math.max(0, Math.round(verification.latencyMs)),
      serviceId,
    ]
  );

  const nowIso = now.toISOString();
  for (const [k, entry] of vaultCache.entries()) {
    if (entry.serviceId === serviceId) {
      vaultCache.set(k, {
        ...entry,
        lastVerifiedAt: nowIso,
        lastVerifyStatus: verification.status,
        lastVerifyMessage: verification.message,
        lastVerifyLatencyMs: Math.max(0, Math.round(verification.latencyMs)),
      });
    }
  }
}

export async function disconnectServiceVaultSecrets(
  serviceId: string,
  actor: string
): Promise<{ removedKeys: string[] }> {
  if (!pool) return { removedKeys: [] };
  await ensureEncryptedVaultTable();
  const res = await pool.query(
    "DELETE FROM encrypted_integrations_vault WHERE service_id = $1 RETURNING id, secret_key",
    [serviceId]
  );
  const removedKeys: string[] = [];
  for (const row of res.rows as any[]) {
    const key = String(row.secret_key || "").toUpperCase();
    if (key) {
      vaultCache.delete(key);
      removedKeys.push(key);
    }
  }

  if (removedKeys.length > 0) {
    try {
      await db.insert(auditLogs).values({
        actorUid: actor,
        tableName: "encrypted_integrations_vault",
        recordId: Number(res.rows[0]?.id || 0),
        action: "VAULT_SERVICE_DISCONNECTED",
        oldData: { serviceId, removedKeys },
        newData: null,
      });
    } catch {
      // Non-blocking audit
    }
  }

  return { removedKeys };
}

export async function deleteVaultSecretByKey(
  secretKey: string,
  actor: string
): Promise<boolean> {
  const normalizedKey = secretKey.trim().toUpperCase();
  if (!pool || !normalizedKey) return false;
  await ensureEncryptedVaultTable();
  const res = await pool.query(
    "DELETE FROM encrypted_integrations_vault WHERE secret_key = $1 RETURNING id, service_id",
    [normalizedKey]
  );
  vaultCache.delete(normalizedKey);
  if (res.rows.length > 0) {
    try {
      await db.insert(auditLogs).values({
        actorUid: actor,
        tableName: "encrypted_integrations_vault",
        recordId: Number(res.rows[0]?.id || 0),
        action: "VAULT_SECRET_DELETED",
        oldData: { secretKey: normalizedKey, serviceId: res.rows[0]?.service_id },
        newData: null,
      });
    } catch {
      // Non-blocking audit
    }
    return true;
  }
  return false;
}
