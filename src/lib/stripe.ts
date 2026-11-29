import Stripe from "stripe";
import { getCachedVaultOrEnvSecret } from "../services/EncryptedVaultService.ts";

let stripeClient: Stripe | null = null;
let lastStripeKey = "";

export function isStripeConfigured(): boolean {
  const key = getCachedVaultOrEnvSecret("STRIPE_SECRET_KEY");
  return Boolean(key && key.startsWith("sk_") && key !== "sk_test_...");
}

export function getStripe(): Stripe | null {
  const key = getCachedVaultOrEnvSecret("STRIPE_SECRET_KEY");
  if (!key || !key.startsWith("sk_") || key === "sk_test_...") {
    stripeClient = null;
    lastStripeKey = "";
    return null;
  }
  if (!stripeClient || lastStripeKey !== key) {
    stripeClient = new Stripe(key, { apiVersion: "2024-06-20" as any });
    lastStripeKey = key;
  }
  return stripeClient;
}
