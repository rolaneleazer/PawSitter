import React, { useState } from "react";
import { Link } from "react-router";
import { Mail, ShieldCheck, Globe, Clock, CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { useAuth } from "../lib/AuthContext";
import { useCurrency } from "../lib/CurrencyContext";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { saveActivePromoCode } from "../lib/promoSessionStorage";

export function Footer() {
  const { user, dbUser } = useAuth();
  const { currencyConfig } = useCurrency();
  const { siteConfig } = useSiteConfig();
  const { footer, theme } = siteConfig;
  const isSitterOrAdmin = dbUser?.role === "PET_SITTER" || dbUser?.role === "ADMIN";

  const [subEmail, setSubEmail] = useState("");
  const [subLoading, setSubLoading] = useState(false);
  const [subStatus, setSubStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleFooterSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = subEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) {
      setSubStatus({ type: "error", text: "Please enter a valid email address." });
      return;
    }
    setSubLoading(true);
    setSubStatus(null);
    try {
      const token =
        (user && typeof user.getIdToken === "function" ? await user.getIdToken().catch(() => "") : "") ||
        localStorage.getItem("pawshield_token") ||
        "";
      const res = await fetch("/api/marketing-automation/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          email: cleaned,
          name: dbUser?.name || user?.displayName || "",
          source: "FOOTER_FORM",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubStatus({ type: "error", text: json?.error || "Unable to subscribe right now." });
        return;
      }
      if (json?.promoCode) {
        saveActivePromoCode(json.promoCode);
      }
      setSubEmail("");
      setSubStatus({
        type: "success",
        text: json?.message || "Subscribed! Watch your inbox for welcome offers and booking reminders.",
      });
    } catch {
      setSubStatus({ type: "error", text: "Network error. Please try again in a moment." });
    } finally {
      setSubLoading(false);
    }
  };

  return (
    <footer
      className="border-t text-sm mt-auto transition-colors"
      style={{
        backgroundColor: theme.footerBg,
        color: theme.footerText,
        borderColor: theme.borderColor,
      }}
    >
      <div className="container mx-auto px-4 py-12 max-w-6xl">
        {/* Return Marketing Email Subscription Strip */}
        <div
          className="mb-10 rounded-2xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
          style={{
            borderColor: theme.borderColor,
            backgroundColor: theme.sectionAltBg,
          }}
        >
          <div className="max-w-xl">
            <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>
              Unlock exclusive booking promos &amp; pet care reminders
            </h3>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: theme.footerText }}>
              Subscribe to receive your instant welcome discount code plus helpful return reminders when you&apos;re ready to book a verified sitter.
            </p>
          </div>
          <div className="w-full lg:w-auto lg:min-w-[360px]">
            <form onSubmit={handleFooterSubscribe} className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="footer-marketing-email" className="sr-only">
                Email address for offers and return reminders
              </label>
              <input
                id="footer-marketing-email"
                type="email"
                required
                value={subEmail}
                onChange={(e) => {
                  setSubEmail(e.target.value);
                  if (subStatus) setSubStatus(null);
                }}
                placeholder="Enter your email address"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-xs bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                style={{ borderColor: theme.borderColor }}
              />
              <button
                type="submit"
                disabled={subLoading}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                style={{
                  backgroundColor: theme.primaryBtnBg,
                  color: theme.primaryBtnText,
                }}
              >
                {subLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Joining...</span>
                  </>
                ) : (
                  <>
                    <span>Get Offers</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
            {subStatus && (
              <p
                className={`mt-2 text-xs flex items-center gap-1.5 ${
                  subStatus.type === "success" ? "text-emerald-700 font-medium" : "text-rose-600"
                }`}
              >
                {subStatus.type === "success" && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{subStatus.text}</span>
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
          {/* Brand Column */}
          <div className="space-y-3">
            <BrandLogo showTagline={true} size="md" />
            <p className="text-xs leading-relaxed pt-1" style={{ color: theme.footerText }}>
              {footer.description}
            </p>
            <div className="flex items-center gap-2 text-xs pt-1" style={{ color: theme.textPrimary }}>
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: theme.brandPrimary }} />
              <span className="font-medium">{footer.trustLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: theme.footerText }}>
              <Globe className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span>
                Currency: <strong style={{ color: theme.textPrimary }}>{currencyConfig.code} ({currencyConfig.symbol})</strong>
              </span>
            </div>
          </div>

          {/* Explore Links */}
          <div>
            <h4
              className="font-semibold mb-3 text-xs uppercase tracking-wider"
              style={{ color: theme.textPrimary }}
            >
              {footer.exploreTitle}
            </h4>
            <ul className="space-y-2.5 text-xs">
              {footer.exploreLinks.map((lnk) => (
                <li key={lnk.id}>
                  <Link
                    to={lnk.path}
                    className="hover:underline transition-colors"
                    style={{ color: theme.footerText }}
                  >
                    {lnk.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/offers"
                  className="hover:underline transition-colors font-medium"
                  style={{ color: theme.brandPrimary }}
                >
                  Special Offers &amp; Promos
                </Link>
              </li>
              {user && isSitterOrAdmin && (
                <>
                  <li>
                    <Link to="/sitter/rates" className="hover:underline transition-colors">
                      Sitter Rate Card
                    </Link>
                  </li>
                  <li>
                    <Link to="/sitter/inbox" className="hover:underline transition-colors">
                      Sitter Inbox & Schedule
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Trust & Company Links */}
          <div>
            <h4
              className="font-semibold mb-3 text-xs uppercase tracking-wider"
              style={{ color: theme.textPrimary }}
            >
              {footer.companyTitle}
            </h4>
            <ul className="space-y-2.5 text-xs">
              {footer.companyLinks.map((lnk) => (
                <li key={lnk.id}>
                  <Link
                    to={lnk.path}
                    className="hover:underline transition-colors"
                    style={{ color: theme.footerText }}
                  >
                    {lnk.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Caregiver Assurance & Support */}
          <div>
            <h4
              className="font-semibold mb-3 text-xs uppercase tracking-wider"
              style={{ color: theme.textPrimary }}
            >
              {footer.supportTitle}
            </h4>
            <p className="text-xs leading-relaxed mb-3" style={{ color: theme.footerText }}>
              {footer.supportSummary}
            </p>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <a
                  href={`mailto:${footer.supportEmail}`}
                  className="font-medium hover:underline"
                  style={{ color: theme.brandPrimary }}
                >
                  {footer.supportEmail}
                </a>
              </div>
              <div className="flex items-center gap-2 text-[11px]" style={{ color: theme.footerText }}>
                <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span>{footer.supportHours}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div
          className="border-t pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs"
          style={{ borderColor: theme.borderColor, color: theme.footerText }}
        >
          <p>
            © {new Date().getFullYear()} {footer.copyrightText}
          </p>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <Link to="/search" className="hover:underline">Find Sitters</Link>
            <Link to="/offers" className="hover:underline">Offers</Link>
            <Link to="/guides" className="hover:underline">Pet Care Guides</Link>
            <Link to="/blog" className="hover:underline">Blog &amp; News</Link>
            <Link to="/about" className="hover:underline">About</Link>
            <Link to="/contact" className="hover:underline">Contact</Link>
            <Link to="/privacy" className="hover:underline">Privacy</Link>
            <Link to="/terms" className="hover:underline">Terms</Link>
            <a href="/sitemap.xml" className="hover:underline opacity-80">
              Sitemap
            </a>
            <a href="/rss.xml" className="hover:underline opacity-80">
              RSS
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
