import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { useToast } from "../components/ToastContext";
import type { PromoCampaign } from "../lib/promoMarketingTypes";
import { getOrCreatePromoVisitorKey, saveActivePromoCode } from "../lib/promoSessionStorage";

function formatRemainingTime(expiresAt: string | null): string {
  if (!expiresAt) return "Ongoing offer";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Offer ended";
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `Ends in ${days}d ${hours}h`;
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `Ends in ${hours}h ${mins}m`;
}

export function PromoOffersPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [featured, setFeatured] = useState<PromoCampaign | null>(null);
  const [allPromos, setAllPromos] = useState<PromoCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [subEmail, setSubEmail] = useState("");
  const [subName, setSubName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [subscribedDone, setSubscribedDone] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (slug) {
          const [singleRes, listRes] = await Promise.all([
            fetch(`/api/public/promos/slug/${encodeURIComponent(slug)}`),
            fetch("/api/public/promos/active"),
          ]);
          if (singleRes.ok && active) {
            const singleData = await singleRes.json();
            setFeatured(singleData.promo || null);
            if (singleData.promo?.id) {
              fetch("/api/public/promos/event", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  campaignId: singleData.promo.id,
                  eventType: "PAGE_VIEW",
                  visitorKey: getOrCreatePromoVisitorKey(),
                  route: `/offers/${slug}`,
                }),
              }).catch(() => {});
            }
          } else if (active) {
            setFeatured(null);
          }
          if (listRes.ok && active) {
            const listData = await listRes.json();
            setAllPromos(
              (listData.promos || []).filter((p: PromoCampaign) => p.showLandingPage)
            );
          }
        } else {
          const res = await fetch("/api/public/promos/active");
          if (res.ok && active) {
            const data = await res.json();
            const list: PromoCampaign[] = (data.promos || []).filter(
              (p: PromoCampaign) => p.showLandingPage
            );
            setAllPromos(list);
            setFeatured(list[0] || null);
            if (list[0]?.id) {
              fetch("/api/public/promos/event", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  campaignId: list[0].id,
                  eventType: "PAGE_VIEW",
                  visitorKey: getOrCreatePromoVisitorKey(),
                  route: "/offers",
                }),
              }).catch(() => {});
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleApplyAndBrowse = (promo: PromoCampaign) => {
    saveActivePromoCode(promo.code);
    fetch("/api/public/promos/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campaignId: promo.id,
        eventType: "CLAIM",
        visitorKey: getOrCreatePromoVisitorKey(),
        route: slug ? `/offers/${slug}` : "/offers",
      }),
    }).catch(() => {});
    toast({
      title: `Code ${promo.code} Auto-Applied`,
      description: "Pick any verified pet sitter — your savings will appear in checkout.",
      type: "success",
    });
    navigate(promo.creative.ctaUrl?.startsWith("/") ? promo.creative.ctaUrl : "/search");
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    saveActivePromoCode(code);
    toast({
      title: `Copied ${code}`,
      description: "Saved to clipboard and queued for checkout.",
      type: "success",
    });
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subEmail.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/marketing-automation/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: subEmail.trim(),
          name: subName.trim() || undefined,
          source: "PROMO_PAGE",
          promoCode: featured?.code || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Subscription Error", description: data.error || "Please check your email.", type: "error" });
        return;
      }
      setSubscribedDone(true);
      setSubEmail("");
      setSubName("");
      toast({
        title: "Welcome Email Sent",
        description: data.message || "Check your inbox for your promo code & return booking link.",
        type: "success",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-6">
        <div className="h-72 rounded-3xl bg-slate-100 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!featured) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Tag className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          No Active Promotional Offer Found
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          This offer may have expired or been paused. Browse our verified local pet sitters or subscribe below to receive our next welcome discount.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            to="/search"
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            Browse Verified Sitters
          </Link>
        </div>
      </div>
    );
  }

  const accent = featured.creative.accentColor || "#059669";
  const ctaColor = featured.creative.ctaColor || "#2563EB";
  const isExpired = featured.computedState === "EXPIRED" || featured.computedState === "EXHAUSTED";

  return (
    <div className="bg-slate-50/70 min-h-[75vh] py-10 sm:py-14">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Hero Split Offer Card */}
        <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[420px] bg-slate-100">
            <img
              src={
                featured.creative.heroImageUrl ||
                "/src/assets/images/promo_offers_pet_sitter_1796735491159.jpg"
              }
              alt={featured.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-center">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 mb-3">
              <span className="uppercase tracking-[0.12em] font-extrabold" style={{ color: accent }}>
                {featured.creative.eyebrow || "SPECIAL OFFER"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {formatRemainingTime(featured.expiresAt)}
              </span>
            </div>

            <h1
              className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight mb-3"
              style={{ textWrap: "balance" } as React.CSSProperties}
            >
              {featured.creative.headlineHighlight && (
                <span style={{ color: accent }}>{featured.creative.headlineHighlight} </span>
              )}
              {featured.creative.headlineMain}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-6">
              {featured.creative.description}
            </p>

            {/* Code Box */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 mb-5">
              <div
                className="flex-1 px-4 py-3 rounded-xl border flex items-center justify-between gap-3"
                style={{
                  backgroundColor: `${accent}10`,
                  borderColor: `${accent}35`,
                }}
              >
                <div className="flex items-center gap-2 text-sm text-slate-900">
                  <Check className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>
                    Code{" "}
                    <strong className="font-mono font-extrabold tracking-wider">
                      {featured.code}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCode(featured.code)}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-950 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCode === featured.code ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={isExpired}
              onClick={() => handleApplyAndBrowse(featured)}
              className="w-full py-3.5 px-6 rounded-xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
              style={{ backgroundColor: ctaColor }}
            >
              <span>{isExpired ? "Offer Has Ended" : featured.creative.ctaLabel || "Apply Code & Find a Sitter"}</span>
              {!isExpired && <ArrowRight className="w-4 h-4" />}
            </button>

            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
              {featured.firstBookingOnly && <span>New customers only</span>}
              {featured.minBookingPhp > 0 && (
                <span className="tabular-nums">Min. booking ₱{featured.minBookingPhp.toLocaleString()}</span>
              )}
              {featured.expiresAt && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3.5 h-3.5" />
                  Valid until {new Date(featured.expiresAt).toLocaleDateString()}
                </span>
              )}
              <span>One promo or referral code per booking</span>
            </div>

            {featured.creative.termsText && (
              <p className="text-[11px] text-slate-400 mt-3">{featured.creative.termsText}</p>
            )}
          </div>
        </section>

        {/* Email Reminder Opt-In Strip */}
        <section className="bg-white rounded-3xl border border-slate-200 p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-2">
            <h2 className="text-xl font-extrabold text-slate-900">
              Not ready to book today? Send this code to your inbox.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              We will email your personal code{" "}
              <strong className="font-mono text-slate-900">{featured.code}</strong> right away and
              send a gentle reminder before the offer expires so you never lose your savings.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>One-click unsubscribe anytime · Zero spam</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            {subscribedDone ? (
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-emerald-950">You are subscribed!</h3>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    We sent your welcome email with code{" "}
                    <span className="font-mono font-bold">{featured.code}</span> and a quick link to
                    return whenever you are ready to book.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    placeholder="Your first name (optional)"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {submitting ? "Sending..." : "Email Me This Offer"}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Other Active Offers */}
        {allPromos.filter((p) => p.id !== featured.id).length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">More Active Pet Care Offers</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {allPromos
                .filter((p) => p.id !== featured.id)
                .map((p) => (
                  <Link
                    key={p.id}
                    to={`/offers/${p.slug}`}
                    className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span className="font-mono font-bold text-emerald-700">{p.code}</span>
                        <span>·</span>
                        <span>{formatRemainingTime(p.expiresAt)}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900">
                        {p.creative.headlineHighlight} {p.creative.headlineMain}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{p.creative.description}</p>
                    </div>
                    <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1">
                      View Offer <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
