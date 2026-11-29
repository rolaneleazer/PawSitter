import { ShieldCheck, Lock, Eye, Cookie, FileText } from "lucide-react";
import { Link } from "react-router";
import { useSiteConfig } from "../lib/SiteConfigContext";

export function PrivacyPolicyPage() {
  const { siteConfig } = useSiteConfig();
  const page = siteConfig.pages.privacy;
  const theme = siteConfig.theme;
  const brandName = siteConfig.global.siteName || "PawShield";
  const supportEmail = siteConfig.footer.supportEmail || "care@pawshield.ph";
  const lastUpdated = "November 2026";

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <div className="border-b pb-8 mb-8" style={{ borderColor: theme.borderColor }}>
        {page.kicker && (
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider mb-2" style={{ color: theme.brandPrimary }}>
            <ShieldCheck className="w-4 h-4" />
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
            <Lock className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>1. {page.bodyTitle || "Protecting Your Pet & Family Information"}</span>
          </h2>
          <p>{page.bodyContent}</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <Eye className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>2. Information We Collect</span>
          </h2>
          <p>We collect only the details needed to deliver safe pet care bookings on {brandName}:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Account details: your name, email address, phone number, and Pet Parent or Caregiver role.</li>
            <li>Pet profiles: pet name, breed, age, feeding routine, vaccination notes, and vet contact info.</li>
            <li>Caregiver verification: government-issued ID documents used strictly to confirm caregiver identity.</li>
            <li>Booking details: dates, service type, care instructions, and live stay check-in updates.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <Cookie className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>3. Cookies & Essential Site Preferences</span>
          </h2>
          <p>
            We use essential browser storage and cookies to keep you signed in, remember your currency preference, and help the site load smoothly. Optional analytics or partner ad preferences can be adjusted anytime via your browser settings.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <FileText className="w-4 h-4" style={{ color: theme.brandPrimary }} />
            <span>4. Your Access, Correction & Deletion Rights</span>
          </h2>
          <p>
            You may request a copy of your personal data, update inaccurate pet or profile records, or request deletion of your account at any time by contacting our support desk.
          </p>
        </section>

        <section
          className="p-6 rounded-2xl border space-y-3"
          style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
        >
          <h2 className="text-base font-bold" style={{ color: theme.textPrimary }}>
            5. Privacy Inquiries
          </h2>
          <p className="text-xs">
            Questions about how {brandName} safeguards your personal and pet information? Email us at{" "}
            <a href={`mailto:${supportEmail}`} className="font-semibold underline" style={{ color: theme.brandPrimary }}>
              {supportEmail}
            </a>
            .
          </p>
          <div className="pt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <Link
              to={page.primaryBtnUrl || "/contact"}
              className="px-4 py-2 rounded-xl"
              style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
            >
              {page.primaryBtnText || "Contact Privacy Team"}
            </Link>
            <Link
              to={page.secondaryBtnUrl || "/terms"}
              className="px-4 py-2 rounded-xl border"
              style={{
                backgroundColor: theme.secondaryBtnBg,
                color: theme.secondaryBtnText,
                borderColor: theme.secondaryBtnBorder,
              }}
            >
              {page.secondaryBtnText || "Read Terms of Service"}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
