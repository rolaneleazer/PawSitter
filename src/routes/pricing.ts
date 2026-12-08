import { Router, type Response } from "express";
import { PricingEngine, QuoteRequest } from "../services/PricingEngine.ts";
import { validateCheckoutCode } from "../services/PromoCampaignService.ts";
import { verifySessionTokenAsync } from "../lib/server-auth.ts";
import { adminAuth } from "../lib/firebase-admin.ts";
import { db } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { eq } from "drizzle-orm";

export const pricingRouter = Router();

async function resolveOptionalUserId(req: any): Promise<number | null> {
  try {
    const authHeader = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.split("Bearer ")[1]?.trim();
    if (!token) return null;
    let uid: string | null = null;
    const sessionUser = await verifySessionTokenAsync(token);
    if (sessionUser?.uid) uid = sessionUser.uid;
    else {
      const fb = await adminAuth.verifyIdToken(token).catch(() => null);
      uid = fb?.uid || null;
    }
    if (!uid) return null;
    const rows = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0]?.id ?? null;
  } catch {
    return null;
  }
}

// POST /api/pricing/quote (publicly accessible for rate estimation + optional promo/referral discount)
pricingRouter.post("/quote", async (req: any, res: Response) => {
  try {
    const {
      sitterId,
      modality,
      startTime,
      endTime,
      petIds = [],
      isHoliday,
      isRushHour,
      promoCode,
    } = req.body;

    if (!sitterId || !modality || !startTime || !endTime) {
      return res.status(400).json({ error: "Missing required fields (sitterId, modality, startTime, endTime)" });
    }

    const request: QuoteRequest = {
      sitterId: Number(sitterId),
      modality,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      petIds: Array.isArray(petIds) ? petIds : [],
      isHoliday: !!isHoliday,
      isRushHour: !!isRushHour
    };

    const quote = await PricingEngine.calculateQuote(request);

    if (promoCode && typeof promoCode === "string" && promoCode.trim()) {
      const userId = await resolveOptionalUserId(req);
      const promoValidation = await validateCheckoutCode({
        code: promoCode.trim(),
        subtotalCents: quote.totals.calculatedBaseTotal,
        ownerFeeCents: quote.totals.calculatedOwnerFee,
        modality,
        userId,
      });

      const discountCents = promoValidation.valid ? promoValidation.discountCents : 0;
      const finalOwnerCharge = Math.max(0, quote.totals.calculatedTotalOwnerCharge - discountCents);

      return res.json({
        ...quote,
        promo: promoValidation,
        totals: {
          ...quote.totals,
          discountCents,
          originalTotalOwnerCharge: quote.totals.calculatedTotalOwnerCharge,
          calculatedTotalOwnerCharge: finalOwnerCharge,
        },
      });
    }

    res.json(quote);
  } catch (error: any) {
    console.error("Pricing quote error:", error);
    if (error.message.includes("not found") || error.message.includes("does not offer")) {
      return res.status(404).json({ error: error.message });
    }
    if (error.message.includes("time must be")) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: "Failed to calculate quote", cause: error.message });
  }
});
