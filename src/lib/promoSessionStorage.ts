const ACTIVE_CODE_KEY = "pawshield_active_promo_code";
const VISITOR_KEY = "pawshield_promo_visitor_id";
const DISMISS_PREFIX = "pawshield_promo_dismissed_";

export function getOrCreatePromoVisitorKey(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return "v_anon";
  }
}

export function getSavedPromoCode(): string {
  try {
    return (localStorage.getItem(ACTIVE_CODE_KEY) || "").trim().toUpperCase();
  } catch {
    return "";
  }
}

export function saveActivePromoCode(code: string): void {
  try {
    const clean = code.trim().toUpperCase();
    if (clean) {
      localStorage.setItem(ACTIVE_CODE_KEY, clean);
      window.dispatchEvent(new CustomEvent("pawshield:promo-code-changed", { detail: { code: clean } }));
    } else {
      localStorage.removeItem(ACTIVE_CODE_KEY);
      window.dispatchEvent(new CustomEvent("pawshield:promo-code-changed", { detail: { code: "" } }));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSavedPromoCode(): void {
  saveActivePromoCode("");
}

export function markPromoDismissed(campaignId: number, frequencyDays: number): void {
  try {
    const key = `${DISMISS_PREFIX}${campaignId}`;
    if (frequencyDays <= 0) {
      sessionStorage.setItem(key, String(Date.now()));
    } else {
      const expiresAt = Date.now() + frequencyDays * 24 * 60 * 60 * 1000;
      localStorage.setItem(key, String(expiresAt));
    }
  } catch {
    // ignore
  }
}

export function isPromoDismissed(campaignId: number, frequencyDays: number): boolean {
  try {
    const key = `${DISMISS_PREFIX}${campaignId}`;
    if (frequencyDays <= 0) {
      return Boolean(sessionStorage.getItem(key));
    }
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt)) return false;
    return Date.now() < expiresAt;
  } catch {
    return false;
  }
}
