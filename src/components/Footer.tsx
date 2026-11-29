import React from "react";
import { Link } from "react-router";
import { Mail, ShieldCheck, Globe, Clock } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { useAuth } from "../lib/AuthContext";
import { useCurrency } from "../lib/CurrencyContext";
import { useSiteConfig } from "../lib/SiteConfigContext";

export function Footer() {
  const { user, dbUser } = useAuth();
  const { currencyConfig } = useCurrency();
  const { siteConfig } = useSiteConfig();
  const { footer, theme } = siteConfig;
  const isSitterOrAdmin = dbUser?.role === "PET_SITTER" || dbUser?.role === "ADMIN";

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
