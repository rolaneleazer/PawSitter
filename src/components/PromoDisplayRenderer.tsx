import React, { useState } from "react";
import { Check, Mail, PawPrint, Tag, X } from "lucide-react";
import type { PromoCampaign } from "../lib/promoMarketingTypes";

interface PromoPopupCardProps {
  campaign: Pick<
    PromoCampaign,
    "code" | "collectEmailInPopup" | "autoApplyOnClaim" | "creative"
  >;
  email?: string;
  onEmailChange?: (val: string) => void;
  submitting?: boolean;
  onClaim: () => void;
  onClose?: () => void;
  isPreview?: boolean;
}

export function PromoPopupCard({
  campaign,
  email = "",
  onEmailChange,
  submitting = false,
  onClaim,
  onClose,
  isPreview = false,
}: PromoPopupCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const { creative, code, collectEmailInPopup } = campaign;
  const accentColor = creative.accentColor || "#059669";
  const ctaColor = creative.ctaColor || "#2563EB";

  return (
    <div
      className={`w-full max-w-[440px] bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden ${
        isPreview ? "mx-auto" : ""
      }`}
    >
      {/* Top Pet Hero Banner with Circular Dismiss Button */}
      <div className="relative h-48 sm:h-52 w-full bg-slate-100 overflow-hidden">
        {creative.heroImageUrl && !imgFailed ? (
          <img
            src={creative.heroImageUrl}
            alt={creative.headlineMain || "Special pet care offer"}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-2 text-white"
            style={{
              background: `linear-gradient(135deg, ${accentColor}, #0F172A)`,
            }}
          >
            <PawPrint className="w-10 h-10 opacity-85" />
            <span className="text-sm font-semibold tracking-tight opacity-90">
              Verified Pet Care Offer
            </span>
          </div>
        )}

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close promotional offer"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-slate-950 shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      {/* Centered Editorial Body */}
      <div className="px-6 sm:px-8 pt-6 pb-7 text-center">
        {creative.eyebrow && (
          <p
            className="text-[11px] font-extrabold tracking-[0.12em] uppercase mb-2"
            style={{ color: accentColor }}
          >
            {creative.eyebrow}
          </p>
        )}

        <h2
          className="text-2xl sm:text-[28px] font-extrabold tracking-tight leading-tight text-slate-900 mb-2.5"
          style={{ textWrap: "balance" } as React.CSSProperties}
        >
          {creative.headlineHighlight && (
            <span style={{ color: accentColor }}>{creative.headlineHighlight} </span>
          )}
          <span>{creative.headlineMain}</span>
        </h2>

        {creative.description && (
          <p className="text-sm text-slate-600 leading-relaxed max-w-sm mx-auto mb-5">
            {creative.description}
          </p>
        )}

        {/* Code Auto-Apply Strip */}
        <div
          className="w-full rounded-xl px-4 py-2.5 mb-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-medium border"
          style={{
            backgroundColor: `${accentColor}12`,
            borderColor: `${accentColor}30`,
            color: "#0F172A",
          }}
        >
          <Check className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
          <span>
            Code <strong className="font-mono font-extrabold tracking-wide">{code}</strong>
            {creative.codeBadgeText ? ` · ${creative.codeBadgeText}` : ""}
          </span>
        </div>

        {/* Optional Email Capture for Automated Welcome + Return Marketing */}
        {collectEmailInPopup && (
          <div className="mb-4 text-left">
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5 text-center">
              {creative.emailPromptLabel || "Get this code & future pet-care deals by email (optional)"}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                value={email}
                onChange={(e) => onEmailChange?.(e.target.value)}
                disabled={isPreview}
                placeholder={creative.emailPlaceholder || "you@example.com"}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
              />
            </div>
          </div>
        )}

        {/* Primary CTA Button */}
        <button
          type="button"
          onClick={onClaim}
          disabled={submitting}
          className="w-full py-3.5 px-6 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
          style={{ backgroundColor: ctaColor }}
        >
          {submitting ? "Applying Offer..." : creative.ctaLabel || "Get Started"}
        </button>

        {creative.termsText && (
          <p className="text-[11px] text-slate-400 mt-3.5 leading-relaxed">
            {creative.termsText}
          </p>
        )}
      </div>
    </div>
  );
}

interface PromoTopBannerProps {
  campaign: Pick<PromoCampaign, "code" | "slug" | "creative">;
  onClaim: () => void;
  onDismiss?: () => void;
}

export function PromoTopBanner({ campaign, onClaim, onDismiss }: PromoTopBannerProps) {
  const accentColor = campaign.creative.accentColor || "#059669";
  return (
    <div
      className="w-full text-white text-xs py-2 px-4"
      style={{ backgroundColor: "#0F172A" }}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center justify-center flex-1 min-w-0 gap-2.5 flex-wrap sm:flex-nowrap">
          <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
          <p className="truncate font-medium text-slate-100">
            {campaign.creative.bannerText ||
              `${campaign.creative.headlineHighlight} ${campaign.creative.headlineMain}`}
          </p>
          <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-white/10 text-emerald-300 whitespace-nowrap shrink-0">
            {campaign.code}
          </span>
          <button
            type="button"
            onClick={onClaim}
            className="px-3 py-1 rounded-md text-[11px] font-bold text-white whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
            style={{ backgroundColor: accentColor }}
          >
            {campaign.creative.bannerCtaLabel || "Claim Offer"}
          </button>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss announcement"
            className="text-slate-400 hover:text-white p-1 rounded shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
