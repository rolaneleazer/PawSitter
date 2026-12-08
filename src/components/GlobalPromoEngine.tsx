import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "./ToastContext";
import { PromoPopupCard, PromoTopBanner } from "./PromoDisplayRenderer";
import type { PromoCampaign } from "../lib/promoMarketingTypes";
import {
  getOrCreatePromoVisitorKey,
  isPromoDismissed,
  markPromoDismissed,
  saveActivePromoCode,
} from "../lib/promoSessionStorage";

interface ViewerContext {
  isAuthenticated: boolean;
  userBookingsCount: number;
}

function routeMatchesAllowed(pathname: string, allowedRoutes: string[]): boolean {
  if (!allowedRoutes || allowedRoutes.length === 0) return true;
  if (allowedRoutes.includes("*")) return true;
  return allowedRoutes.some((r) => {
    if (r === "/") return pathname === "/";
    return pathname === r || pathname.startsWith(`${r}/`);
  });
}

function viewerMatchesAudience(
  audience: PromoCampaign["triggers"]["audience"],
  viewer: ViewerContext
): boolean {
  switch (audience) {
    case "ALL_VISITORS":
      return true;
    case "NEW_GUESTS":
      return !viewer.isAuthenticated;
    case "NEW_REGISTERED_NO_BOOKINGS":
      return viewer.isAuthenticated && viewer.userBookingsCount === 0;
    case "RETURNING_USERS":
      return viewer.isAuthenticated && viewer.userBookingsCount > 0;
    default:
      return true;
  }
}

export function GlobalPromoEngine() {
  const { user, dbUser } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [promos, setPromos] = useState<PromoCampaign[]>([]);
  const [viewer, setViewer] = useState<ViewerContext>({
    isAuthenticated: false,
    userBookingsCount: 0,
  });
  const [bannerDismissedIds, setBannerDismissedIds] = useState<number[]>([]);
  const [activePopup, setActivePopup] = useState<PromoCampaign | null>(null);
  const [popupEmail, setPopupEmail] = useState("");
  const [submittingPopup, setSubmittingPopup] = useState(false);

  const triggeredPopupIdsRef = useRef<Set<number>>(new Set());
  const loggedImpressionsRef = useRef<Set<string>>(new Set());

  const isSuppressedRoute =
    location.pathname.startsWith("/admin") ||
    location.pathname.startsWith("/book/") ||
    location.pathname.startsWith("/sitter/");

  // Capture ?promo=CODE or ?ref=CODE from any URL automatically
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const promoParam = params.get("promo");
    const refParam = params.get("ref");
    if (promoParam && promoParam.trim()) {
      const clean = promoParam.trim().toUpperCase();
      saveActivePromoCode(clean);
      toast({
        title: `Promo Code ${clean} Ready`,
        description: "Your discount code will auto-apply at checkout.",
        type: "success",
      });
    } else if (refParam && refParam.trim()) {
      const clean = refParam.trim().toUpperCase();
      saveActivePromoCode(clean);
      fetch("/api/referrals/track-click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean }),
      }).catch(() => {});
      toast({
        title: `Referral Code ${clean} Saved`,
        description: "Your referral welcome discount will auto-apply at checkout.",
        type: "success",
      });
    }
  }, [location.search, toast]);

  // Fetch active storefront campaigns once (or when auth state changes)
  useEffect(() => {
    let active = true;
    const loadActivePromos = async () => {
      try {
        const token = user ? await user.getIdToken().catch(() => null) : null;
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/public/promos/active", { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        setPromos(Array.isArray(data.promos) ? data.promos : []);
        if (data.viewerContext) {
          setViewer(data.viewerContext);
        }
      } catch {
        // silent fail
      }
    };
    loadActivePromos();
    return () => {
      active = false;
    };
  }, [user?.uid, dbUser?.id]);

  const recordEvent = async (campaignId: number, eventType: string) => {
    const key = `${campaignId}:${eventType}`;
    if (eventType === "IMPRESSION" && loggedImpressionsRef.current.has(key)) return;
    if (eventType === "IMPRESSION") loggedImpressionsRef.current.add(key);

    try {
      const token = user ? await user.getIdToken().catch(() => null) : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      await fetch("/api/public/promos/event", {
        method: "POST",
        headers,
        body: JSON.stringify({
          campaignId,
          eventType,
          visitorKey: getOrCreatePromoVisitorKey(),
          route: location.pathname,
        }),
      });
    } catch {
      // silent
    }
  };

  // Pick top matching Top Banner campaign
  const activeBanner = useMemo(() => {
    if (isSuppressedRoute) return null;
    if (dbUser?.role === "ADMIN") return null;
    return (
      promos.find(
        (p) =>
          p.showBanner &&
          !bannerDismissedIds.includes(p.id) &&
          viewerMatchesAudience(p.triggers.audience, viewer) &&
          routeMatchesAllowed(location.pathname, p.triggers.allowedRoutes)
      ) || null
    );
  }, [promos, bannerDismissedIds, viewer, location.pathname, isSuppressedRoute, dbUser?.role]);

  // Evaluate Popup Trigger Rules (Dwell Delay, Scroll Depth, Desktop Exit Intent)
  useEffect(() => {
    if (isSuppressedRoute || dbUser?.role === "ADMIN" || activePopup) return;

    const candidate = promos.find(
      (p) =>
        p.showPopup &&
        !triggeredPopupIdsRef.current.has(p.id) &&
        !isPromoDismissed(p.id, p.triggers.frequencyDays) &&
        viewerMatchesAudience(p.triggers.audience, viewer) &&
        routeMatchesAllowed(location.pathname, p.triggers.allowedRoutes)
    );
    if (!candidate) return;

    const openPopup = () => {
      if (triggeredPopupIdsRef.current.has(candidate.id)) return;
      triggeredPopupIdsRef.current.add(candidate.id);
      setActivePopup(candidate);
      recordEvent(candidate.id, "IMPRESSION");
    };

    const delayMs = Math.max(3, candidate.triggers.delaySeconds || 10) * 1000;
    const timer = window.setTimeout(openPopup, delayMs);

    const handleScroll = () => {
      if (!candidate.triggers.scrollPercent || candidate.triggers.scrollPercent <= 0) return;
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;
      const pct = (scrollTop / docHeight) * 100;
      if (pct >= candidate.triggers.scrollPercent) {
        openPopup();
      }
    };

    const handleMouseLeave = (e: MouseEvent) => {
      if (!candidate.triggers.exitIntent) return;
      if (e.clientY <= 4) {
        openPopup();
      }
    };

    if (candidate.triggers.scrollPercent > 0) {
      window.addEventListener("scroll", handleScroll, { passive: true });
    }
    if (candidate.triggers.exitIntent) {
      document.addEventListener("mouseleave", handleMouseLeave);
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [promos, viewer, location.pathname, isSuppressedRoute, dbUser?.role, activePopup]);

  const handlePopupClose = () => {
    if (!activePopup) return;
    markPromoDismissed(activePopup.id, activePopup.triggers.frequencyDays);
    recordEvent(activePopup.id, "DISMISS");
    setActivePopup(null);
  };

  const handlePopupClaim = async () => {
    if (!activePopup) return;
    setSubmittingPopup(true);
    try {
      const trimmedEmail = popupEmail.trim();
      if (activePopup.collectEmailInPopup && trimmedEmail) {
        const subRes = await fetch("/api/marketing-automation/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: trimmedEmail,
            source: "PROMO_POPUP",
            promoCode: activePopup.code,
          }),
        });
        const subData = await subRes.json().catch(() => ({}));
        if (!subRes.ok) {
          toast({
            title: "Check your email",
            description: subData.error || "Please enter a valid email address.",
            type: "error",
          });
          setSubmittingPopup(false);
          return;
        }
      }

      if (activePopup.autoApplyOnClaim) {
        saveActivePromoCode(activePopup.code);
      }
      await recordEvent(activePopup.id, "CLAIM");
      markPromoDismissed(activePopup.id, Math.max(1, activePopup.triggers.frequencyDays));

      toast({
        title: `Code ${activePopup.code} Applied`,
        description: trimmedEmail
          ? "Check your inbox for your welcome offer — your code is ready at checkout."
          : "Your discount code will auto-apply at checkout.",
        type: "success",
      });

      const targetUrl = activePopup.creative.ctaUrl || "/search";
      setActivePopup(null);
      setPopupEmail("");

      if (targetUrl.startsWith("/")) {
        navigate(targetUrl);
      } else {
        window.location.href = targetUrl;
      }
    } finally {
      setSubmittingPopup(false);
    }
  };

  const handleBannerClaim = () => {
    if (!activeBanner) return;
    if (activeBanner.autoApplyOnClaim) {
      saveActivePromoCode(activeBanner.code);
    }
    recordEvent(activeBanner.id, "BANNER_CLICK");
    toast({
      title: `Code ${activeBanner.code} Saved`,
      description: "Your promo code will auto-apply during booking checkout.",
      type: "success",
    });
    if (activeBanner.showLandingPage && activeBanner.slug) {
      navigate(`/offers/${activeBanner.slug}`);
    } else {
      navigate(activeBanner.creative.ctaUrl || "/search");
    }
  };

  return (
    <>
      {activeBanner && (
        <PromoTopBanner
          campaign={activeBanner}
          onClaim={handleBannerClaim}
          onDismiss={() => setBannerDismissedIds((prev) => [...prev, activeBanner.id])}
        />
      )}

      {activePopup && (
        <div
          className="fixed inset-0 z-[65] bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label={activePopup.name}
          onClick={(e) => {
            if (e.target === e.currentTarget) handlePopupClose();
          }}
        >
          <PromoPopupCard
            campaign={activePopup}
            email={popupEmail}
            onEmailChange={setPopupEmail}
            submitting={submittingPopup}
            onClaim={handlePopupClaim}
            onClose={handlePopupClose}
          />
        </div>
      )}
    </>
  );
}
