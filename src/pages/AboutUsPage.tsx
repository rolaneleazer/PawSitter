import { ShieldCheck, Heart, Award, CheckCircle2 } from "lucide-react";
import { Link } from "react-router";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { DEFAULT_MEDIA } from "../lib/defaultMedia";

export function AboutUsPage() {
  const { siteConfig } = useSiteConfig();
  const page = siteConfig.pages.about;
  const theme = siteConfig.theme;
  const heroPhoto = page.heroImageUrl || DEFAULT_MEDIA.aboutPetSafety;

  const renderIcon = (icon?: string) => {
    if (icon === "Award") return <Award className="w-6 h-6" style={{ color: theme.brandPrimary }} />;
    if (icon === "Heart") return <Heart className="w-6 h-6 text-rose-500" />;
    if (icon === "CheckCircle2") return <CheckCircle2 className="w-6 h-6" style={{ color: theme.brandPrimary }} />;
    return <ShieldCheck className="w-6 h-6" style={{ color: theme.brandPrimary }} />;
  };

  return (
    <div className="container mx-auto px-4 py-12 max-w-5xl space-y-12">
      {/* Header & Mission Story Photo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center border-b pb-10" style={{ borderColor: theme.borderColor }}>
        <div className="lg:col-span-7 space-y-4">
          {page.kicker && (
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: theme.brandPrimary }}>
              {page.kicker}
            </p>
          )}
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: theme.textPrimary }}>
            {page.headline}
          </h1>
          <p className="text-base leading-relaxed" style={{ color: theme.textMuted }}>
            {page.subheadline}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to={page.primaryBtnUrl || "/search"}
              className="px-5 py-2.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-90"
              style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
            >
              {page.primaryBtnText || "Find an Available Sitter"}
            </Link>
            <Link
              to={page.secondaryBtnUrl || "/become-a-sitter"}
              className="px-5 py-2.5 rounded-xl text-xs font-bold border transition-colors"
              style={{
                backgroundColor: theme.secondaryBtnBg,
                color: theme.secondaryBtnText,
                borderColor: theme.secondaryBtnBorder,
              }}
            >
              {page.secondaryBtnText || "Become a Caregiver"}
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl overflow-hidden border shadow-md aspect-[4/3]" style={{ borderColor: theme.borderColor }}>
            <img
              src={heroPhoto}
              alt={page.heroImageAlt || "Friendly pet caregiver welcoming a dog"}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      </div>

      {/* Mission Pillars */}
      <div>
        <div className="mb-6">
          <h2 className="text-2xl font-extrabold tracking-tight" style={{ color: theme.textPrimary }}>
            {page.sectionTitle}
          </h2>
          <p className="text-sm mt-1" style={{ color: theme.textMuted }}>
            {page.sectionSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {page.cards.map((card, idx) => (
            <div
              key={card.id || idx}
              className="p-6 rounded-2xl border shadow-xs space-y-3"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: theme.sectionAltBg }}
              >
                {renderIcon(card.icon)}
              </div>
              <h3 className="font-bold text-base" style={{ color: theme.textPrimary }}>
                {card.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
                {card.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Story Section */}
      <div
        className="p-8 rounded-2xl border space-y-4 text-sm leading-relaxed"
        style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor, color: theme.textMuted }}
      >
        <h2 className="text-xl font-bold" style={{ color: theme.textPrimary }}>
          {page.bodyTitle}
        </h2>
        <p className="whitespace-pre-line">{page.bodyContent}</p>
        <div className="pt-3 flex flex-wrap gap-5 text-xs font-semibold">
          <Link to="/search" className="hover:underline" style={{ color: theme.brandPrimary }}>
            Browse Available Sitters
          </Link>
          <Link to="/become-a-sitter" className="hover:underline" style={{ color: theme.brandPrimary }}>
            Apply as a Caregiver
          </Link>
          <Link to="/contact" className="hover:underline" style={{ color: theme.brandPrimary }}>
            Contact Pet Care Support
          </Link>
        </div>
      </div>
    </div>
  );
}
