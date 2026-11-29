import { ShieldCheck, FileCheck, Scale, Lock, Ban } from "lucide-react";
import { Link } from "react-router";
import { useSiteConfig } from "../lib/SiteConfigContext";

export function TermsOfServicePage() {
  const { siteConfig } = useSiteConfig();
  const page = siteConfig.pages.terms;
  const theme = siteConfig.theme;
  const brandName = siteConfig.global.siteName || "PawShield";
  const supportEmail = siteConfig.footer.supportEmail || "care@pawshield.ph";
  const lastUpdated = "November 2026";

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <div className="border-b pb-8 mb-8" style={{ borderColor: theme.borderColor }}>
        {page.kicker && (
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider mb-2" style={{ color: theme.brandPrimary }}>
            <Scale className="w-4 h-4" />
            <span>{page.kicker}</span>
          </div>
        )}
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: theme.textPrimary }}>
          {page.headline}
        </h1>
        <p className="text-sm mt-2" style={{ color: theme.textMuted }}>
          {page.subheadline} · Last Updated: {lastUpdated}
        </p>
      </div>

      <div className="space-y-8 text-sm leading-relaxed" style={{ color: theme.textMuted }}>
        <section
          className="p-6 rounded-2xl border"
          style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
        >
          <h2 className="text-base font-bold mb-2 flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <FileCheck className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>1. {page.bodyTitle || "Safe & Respectful Pet Care Community"}</span>
          </h2>
          <p>{page.bodyContent}</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <ShieldCheck className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>2. How {brandName} Connects Pet Parents & Independent Caregivers</span>
          </h2>
          <p>
            {brandName} helps pet owners discover and book verified, independent neighborhood caregivers for boarding, house sitting, drop-in visits, and dog walking. Caregivers manage their own availability, rates, and pet acceptance preferences.
          </p>
        </section>

        <section className="bg-amber-50/70 p-6 rounded-2xl border border-amber-200 space-y-3">
          <h2 className="text-base font-bold text-amber-950 flex items-center gap-2">
            <Ban className="w-4 h-4 text-amber-700" />
            <span>3. Veterinary & Booking Protection Clarifications</span>
          </h2>
          <p className="text-amber-900 leading-relaxed">
            {brandName} facilitates secure booking escrow and caregiver screening but is not an insurance company. Pet owners should share complete medical, dietary, and emergency veterinary contact instructions before every stay begins.
          </p>
        </section>

        <section
          className="p-6 rounded-2xl border space-y-3"
          style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
        >
          <h2 className="text-base font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <Lock className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>4. Safe On-Platform Payments & Anti-Scam Rules</span>
          </h2>
          <p>
            Keep all booking confirmations and payments inside {brandName} so escrow protection remains active until your pet returns safely. Our team will never ask for your banking password or one-time PINs.
          </p>
        </section>

        <div
          className="pt-6 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
          style={{ borderColor: theme.borderColor }}
        >
          <p>
            Questions? Reach us at{" "}
            <a href={`mailto:${supportEmail}`} className="font-semibold underline" style={{ color: theme.brandPrimary }}>
              {supportEmail}
            </a>
          </p>
          <div className="flex items-center gap-3 font-semibold">
            <Link
              to={page.primaryBtnUrl || "/search"}
              className="px-4 py-2 rounded-xl"
              style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
            >
              {page.primaryBtnText || "Find a Sitter"}
            </Link>
            <Link
              to={page.secondaryBtnUrl || "/privacy"}
              className="px-4 py-2 rounded-xl border"
              style={{
                backgroundColor: theme.secondaryBtnBg,
                color: theme.secondaryBtnText,
                borderColor: theme.secondaryBtnBorder,
              }}
            >
              {page.secondaryBtnText || "Read Privacy Policy"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
