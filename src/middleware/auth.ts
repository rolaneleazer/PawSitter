import type { Request, Response, NextFunction } from "express";
import { adminAuth } from "../lib/firebase-admin.ts";
import type { DecodedIdToken } from "firebase-admin/auth";
import { db } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { eq } from "drizzle-orm";
import { verifySessionTokenAsync } from "../lib/server-auth.ts";

export interface AuthRequest extends Request {
  user?: DecodedIdToken | any;
  dbUser?: any;
}
export const AuthRequest = {};

async function resolveDbUserWithRetry(decodedToken: any) {
  const superAdmins = ["rolanmolano77@gmail.com", "gitstackitsolution@gmail.com", "admin@pawshield.com"];
  const userEmail = (decodedToken.email || "").toLowerCase();

  const runLookup = async () => {
    const dbUserResults = await db
      .select()
      .from(users)
      .where(eq(users.uid, decodedToken.uid))
      .limit(1);

    if (dbUserResults.length > 0) {
      const found = dbUserResults[0];
      if (superAdmins.includes(userEmail) && found.role !== "ADMIN") {
        await db.update(users).set({ role: "ADMIN" }).where(eq(users.id, found.id));
        found.role = "ADMIN";
      }
      return found;
    }

    // Check if user was pre-provisioned in database by email
    const emailMatch = userEmail
      ? await db.select().from(users).where(eq(users.email, userEmail)).limit(1)
      : [];

    if (emailMatch.length > 0) {
      const isSuperAdmin = superAdmins.includes(userEmail);
      const updated = await db
        .update(users)
        .set({
          uid: decodedToken.uid,
          name: decodedToken.name || emailMatch[0].name,
          role: isSuperAdmin ? "ADMIN" : emailMatch[0].role,
        })
        .where(eq(users.id, emailMatch[0].id))
        .returning();
      return updated[0];
    }

    // Create DB record for newly verified account
    const newRole = superAdmins.includes(userEmail) ? "ADMIN" : "PET_OWNER";
    const inserted = await db
      .insert(users)
      .values({
        uid: decodedToken.uid,
        email: userEmail || "no-email@example.com",
        name: decodedToken.name || null,
        role: newRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { role: newRole },
      })
      .returning();
    return inserted[0];
  };

  try {
    return await runLookup();
  } catch (firstErr) {
    // One brief retry to absorb serverless Postgres / Cloud SQL cold-start wakeups
    await new Promise((r) => setTimeout(r, 350));
    return await runLookup();
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  let token: string | null = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split("Bearer ")[1]?.trim() || null;
  } else if (req.query.token && typeof req.query.token === "string") {
    token = req.query.token.trim();
  }

  if (!token) {
    return res.status(401).json({ error: "Unauthorized: Missing token" });
  }

  let decodedToken: any = null;

  // Prefer fast local HMAC session token verification first (survives offline/serverless
  // cold starts without external Google cert round-trips), then fall back to Firebase ID token.
  const sessionUser = await verifySessionTokenAsync(token);
  if (sessionUser) {
    decodedToken = {
      uid: sessionUser.uid,
      email: sessionUser.email,
      name: sessionUser.name,
      authSource: "session",
    };
  } else {
    try {
      const fbDecoded = await adminAuth.verifyIdToken(token);
      decodedToken = { ...fbDecoded, authSource: "firebase" };
    } catch {
      return res.status(401).json({ error: "Unauthorized: Invalid or expired token" });
    }
  }

  try {
    req.user = decodedToken;
    req.dbUser = await resolveDbUserWithRetry(decodedToken);

    // Check if user account is suspended
    if (req.dbUser?.isSuspended) {
      const isStatusEndpoint =
        req.path === "/me" || req.path === "/auth/me" || req.path.includes("notifications");
      if (!isStatusEndpoint) {
        return res.status(403).json({
          error: "Account Suspended",
          isSuspended: true,
          suspensionReason:
            req.dbUser.suspensionReason || "Your account has been suspended by administration.",
          suspendedAt: req.dbUser.suspendedAt,
        });
      }
    }

    next();
  } catch (error) {
    console.error("Database lookup error during authentication:", error);
    // Return 503 (never 401) for transient DB issues so valid user sessions are never wiped
    return res.status(503).json({
      error: "Temporary service interruption while verifying your profile. Please retry.",
      retryable: true,
    });
  }
};

export const requireRole = (roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(403).json({ error: "Forbidden: Insufficient privileges" });
    }
    if (req.dbUser.role === "ADMIN" || roles.includes(req.dbUser.role)) {
      return next();
    }
    return res.status(403).json({ error: "Forbidden: Insufficient privileges" });
  };
};
