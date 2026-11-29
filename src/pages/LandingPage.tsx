import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import {
  Search,
  Heart,
  ShieldCheck,
  Star,
  CalendarCheck,
  Home,
  Award,
  Footprints,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
} from "lucide-react";
import { AdSenseUnit } from "../components/AdSenseUnit";
import { useAdSense } from "../lib/AdSenseContext";
import { useHomePage } from "../lib/HomePageContext";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { DEFAULT_MEDIA } from "../lib/defaultMedia";
import { useAuth } from "../lib/AuthContext";

export function LandingPage() {
  const navigate = useNavigate();
  const { dbUser } = useAuth();
  const { config: adConfig } = useAdSense();
  const { config } = useHomePage();
  const { siteConfig } = useSiteConfig();

  const [searchLocation, setSearchLocation] = useState("");
  const [searchService, setSearchService] = useState("BOARDING");
  const [expandedFaqId, setExpandedFaqId] = useState<string | null>("faq-1");

  if (dbUser?.role === "PET_SITTER") {
    return <Navigate to="/sitter/dashboard" replace />;
  }

  const page = siteConfig.pages.home;
  const theme = siteConfig.theme;
  const heroPhoto = page.heroImageUrl || config.heroImageUrl || DEFAULT_MEDIA.heroPetCaregiver;
  const servicesPhoto =
    page.secondaryImageUrl || config.servicesImageUrl || DEFAULT_MEDIA.servicesPetBoarding;

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchLocation.trim()) params.set("location", searchLocation.trim());
    if (searchService) params.set("service", searchService);
    navigate(`/search?${params.toString()}`);
  };

  const renderCardIcon = (iconName?: string) => {
    switch (iconName) {
      case "Star":
        return <Star className="w-6 h-6 text-amber-500" />;
      case "CalendarCheck":
        return <CalendarCheck className="w-6 h-6" style={{ color: theme.brandPrimary }} />;
      case "Heart":
        return <Heart className="w-6 h-6 text-rose-500" />;
      case "Award":
        return <Award className="w-6 h-6" style={{ color: theme.brandAccent }} />;
      case "CheckCircle2":
        return <CheckCircle2 className="w-6 h-6 text-emerald-600" />;
      case "ShieldCheck":
      default:
        return <ShieldCheck className="w-6 h-6" style={{ color: theme.brandPrimary }} />;
    }
  };

  const featureCards =
    page.cards && page.cards.length > 0 ? page.cards : config.featureCards || [];
  const serviceCards = config.serviceCards || [];
  const testimonials = config.testimonials || [];
  const faqs = config.faqs || [];

  const faqSchemaData = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-64px)] relative">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchemaData) }}
      />

      {/* Hero Section */}
      <section
        className="relative overflow-hidden transition-colors"
        style={{
          backgroundColor: page.heroBgColor || "#0F172A",
          color: page.heroTextColor || "#FFFFFF",
        }}
      >
        {/* Background photography with soft dark scrim for crisp text readability */}
        <img
          src={heroPhoto}
          alt={page.heroImageAlt || "Verified pet sitter caring for a dog and cat"}
          className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          referrerPolicy="no-referrer"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(180deg, rgba(15,23,42,0.72) 0%, rgba(15,23,42,0.88) 100%)`,
          }}
        />

        <div className="container mx-auto px-4 py-16 md:py-24 relative z-10 text-center max-w-5xl">
          {page.kicker && (
            <p className="text-xs font-bold uppercase tracking-widest text-teal-300 mb-4">
              {page.kicker}
            </p>
          )}

          <h1 className="text-4xl md:text-6xl font-extrabold mb-5 leading-tight tracking-tight text-white">
            {page.headline}
          </h1>

          <p className="text-base md:text-lg text-slate-200 mb-9 max-w-2xl mx-auto leading-relaxed">
            {page.subheadline}
          </p>

          {/* Search Bar */}
          <form
            onSubmit={handleHeroSearch}
            className="bg-white p-3 sm:p-4 rounded-2xl shadow-2xl max-w-3xl mx-auto mb-8 border border-slate-200 text-left flex flex-col md:flex-row gap-3 items-stretch md:items-center"
          >
            <div className="flex-1 flex items-center gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus-within:ring-2 focus-within:ring-teal-600 focus-within:bg-white transition-all">
              <MapPin className="w-5 h-5 shrink-0" style={{ color: theme.brandPrimary }} />
              <input
                type="text"
                value={searchLocation}
                onChange={(e) => setSearchLocation(e.target.value)}
                placeholder="Neighborhood or city (e.g. Makati, BGC, Quezon City)..."
                aria-label="Neighborhood or city"
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none font-medium"
              />
            </div>

            <div className="md:w-52 flex items-center gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus-within:ring-2 focus-within:ring-teal-600 focus-within:bg-white transition-all">
              <select
                value={searchService}
                onChange={(e) => setSearchService(e.target.value)}
                aria-label="Pet care service type"
                className="w-full bg-transparent text-sm text-slate-900 focus:outline-none font-medium"
              >
                <option value="BOARDING">Pet Boarding (Overnight)</option>
                <option value="HOUSE_SITTING">House Sitting (In Your Home)</option>
                <option value="DROP_IN">Drop-In Visits</option>
                <option value="DAY_CARE">Pet Day Care</option>
                <option value="DOG_WALKING">Dog Walking</option>
              </select>
            </div>

            <button
              type="submit"
              className="px-6 py-3 font-bold rounded-xl shadow-sm transition-opacity hover:opacity-90 flex items-center justify-center gap-2 text-sm shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: theme.primaryBtnBg,
                color: theme.primaryBtnText,
              }}
            >
              <Search className="w-4 h-4" />
              <span>Find Sitters</span>
            </button>
          </form>

          {/* Primary & Secondary Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              to={page.primaryBtnUrl || "/search"}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl font-bold transition-opacity hover:opacity-90 shadow-md flex items-center justify-center gap-2 text-sm whitespace-nowrap"
              style={{
                backgroundColor: theme.primaryBtnBg,
                color: theme.primaryBtnText,
              }}
            >
              <Search className="w-4 h-4" />
              <span>{page.primaryBtnText || "Find Available Sitters"}</span>
            </Link>

            <Link
              to={page.secondaryBtnUrl || "/become-a-sitter"}
              className="w-full sm:w-auto px-7 py-3.5 bg-white/10 hover:bg-white/20 text-white border border-white/25 font-bold rounded-xl transition-colors flex items-center justify-center gap-2 text-sm backdrop-blur-xs whitespace-nowrap"
            >
              <Heart className="w-4 h-4 text-rose-300" />
              <span>{page.secondaryBtnText || "Become a Pet Sitter"}</span>
            </Link>
          </div>
        </div>

        {/* Clear Trust Bar */}
        <div className="bg-black/30 backdrop-blur-xs border-t border-white/10 py-5 px-4 relative z-10">
          <div className="container mx-auto max-w-5xl grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <p className="text-xl md:text-2xl font-extrabold text-white tabular-nums">100%</p>
              <p className="text-xs text-slate-300 mt-0.5">Government ID Screened</p>
            </div>
            <div>
              <p className="text-xl md:text-2xl font-extrabold text-amber-300 tabular-nums">4.9 ★</p>
              <p className="text-xs text-slate-300 mt-0.5">Verified Stay Ratings</p>
            </div>
            <div>
              <p className="text-xl md:text-2xl font-extrabold text-emerald-300">Daily Updates</p>
              <p className="text-xs text-slate-300 mt-0.5">Photos, Meals & Walks</p>
            </div>
            <div>
              <p className="text-xl md:text-2xl font-extrabold text-teal-200">Escrow Safe</p>
              <p className="text-xs text-slate-300 mt-0.5">Protected Until Return</p>
            </div>
          </div>
        </div>
      </section>

      {/* Why Pet Parents Trust Us */}
      <section className="py-16 md:py-20" style={{ backgroundColor: theme.surfaceBg }}>
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center mb-12">
            <h2
              className="text-3xl md:text-4xl font-extrabold mb-3 tracking-tight"
              style={{ color: theme.textPrimary }}
            >
              {page.sectionTitle || config.whyTitle}
            </h2>
            <p className="max-w-2xl mx-auto text-sm leading-relaxed" style={{ color: theme.textMuted }}>
              {page.sectionSubtitle || config.whySubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {featureCards.map((card, idx) => (
              <div
                key={card.id || idx}
                className="p-6 rounded-2xl border text-center flex flex-col justify-between transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: theme.sectionAltBg,
                  borderColor: theme.borderColor,
                }}
              >
                <div>
                  <div
                    className="w-12 h-12 border rounded-xl flex items-center justify-center mx-auto mb-4"
                    style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
                  >
                    {renderCardIcon(card.icon)}
                  </div>
                  <h3 className="text-base font-bold mb-2" style={{ color: theme.textPrimary }}>
                    {card.title}
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
                    {card.description}
                  </p>
                </div>

                {card.badge && (
                  <p
                    className="pt-4 mt-4 border-t text-[11px] font-bold"
                    style={{ borderColor: theme.borderColor, color: theme.brandPrimary }}
                  >
                    {card.badge}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {adConfig.showOnLanding && (
        <section
          className="py-8 border-y"
          style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
        >
          <div className="container mx-auto px-4 max-w-4xl flex justify-center">
            <AdSenseUnit format="horizontal" slotId={adConfig.headerSlotId} />
          </div>
        </section>
      )}

      {/* Tailored Care Services */}
      <section className="py-16 md:py-20" style={{ backgroundColor: theme.sectionAltBg }}>
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="flex flex-col lg:flex-row items-center gap-12">
            <div className="flex-1 space-y-6">
              <div>
                <p
                  className="text-xs font-bold uppercase tracking-wider mb-1.5"
                  style={{ color: theme.brandPrimary }}
                >
                  Available Pet Care Options
                </p>
                <h2
                  className="text-3xl md:text-4xl font-extrabold tracking-tight"
                  style={{ color: theme.textPrimary }}
                >
                  {config.servicesTitle}
                </h2>
                <p className="text-sm mt-2" style={{ color: theme.textMuted }}>
                  {config.servicesSubtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {serviceCards.map((srv, idx) => (
                  <div
                    key={srv.id || idx}
                    className="p-4 rounded-2xl border flex flex-col justify-between"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <div>
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center mb-3"
                        style={{
                          backgroundColor: theme.sectionAltBg,
                          color: theme.brandPrimary,
                        }}
                      >
                        {srv.icon === "Home" ? (
                          <Home className="w-5 h-5" />
                        ) : srv.icon === "CalendarCheck" ? (
                          <CalendarCheck className="w-5 h-5" />
                        ) : (
                          <Footprints className="w-5 h-5" />
                        )}
                      </div>
                      <h4 className="font-bold text-sm" style={{ color: theme.textPrimary }}>
                        {srv.title}
                      </h4>
                      <p className="text-xs mt-1 leading-relaxed" style={{ color: theme.textMuted }}>
                        {srv.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="flex-1 w-full rounded-2xl overflow-hidden aspect-video relative shadow-lg border"
              style={{ borderColor: theme.borderColor }}
            >
              <img
                src={servicesPhoto}
                alt={page.secondaryImageAlt || "Verified caregiver looking after a dog at home"}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Personal Home Care Story */}
      <section
        className="py-16 md:py-20 border-t"
        style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
      >
        <div className="container mx-auto px-4 max-w-5xl">
          <div
            className="rounded-3xl p-8 md:p-12 border"
            style={{
              backgroundColor: theme.sectionAltBg,
              borderColor: theme.borderColor,
            }}
          >
            <p
              className="text-xs font-bold uppercase tracking-wider mb-3"
              style={{ color: theme.brandPrimary }}
            >
              Loving Home Care Standard
            </p>
            <h2
              className="text-2xl md:text-3xl font-extrabold tracking-tight mb-4"
              style={{ color: theme.textPrimary }}
            >
              {page.bodyTitle || config.editorialTitle}
            </h2>
            <p
              className="text-sm md:text-base leading-relaxed mb-6 whitespace-pre-line"
              style={{ color: theme.textMuted }}
            >
              {page.bodyContent || config.editorialBody}
            </p>

            {config.editorialPoints && config.editorialPoints.length > 0 && (
              <div
                className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-5 border-t"
                style={{ borderColor: theme.borderColor }}
              >
                {config.editorialPoints.map((point, pIdx) => (
                  <div key={pIdx} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: theme.brandPrimary }}
                    />
                    <span className="text-xs font-medium" style={{ color: theme.textPrimary }}>
                      {point}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pet Parent Testimonials */}
      {testimonials.length > 0 && (
        <section
          className="py-16 md:py-20 border-t"
          style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
        >
          <div className="container mx-auto px-4 max-w-6xl">
            <div className="text-center mb-12">
              <p
                className="text-xs font-bold uppercase tracking-wider mb-1.5"
                style={{ color: theme.brandPrimary }}
              >
                Verified Stay Stories
              </p>
              <h2
                className="text-3xl md:text-4xl font-extrabold tracking-tight"
                style={{ color: theme.textPrimary }}
              >
                Trusted by Loving Pet Parents
              </h2>
              <p className="text-sm mt-2 max-w-md mx-auto" style={{ color: theme.textMuted }}>
                Honest reviews from dog and cat owners who found reliable caregivers nearby.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.map((item, tIdx) => {
                const fallbackAvatar =
                  tIdx === 0
                    ? DEFAULT_MEDIA.avatarPetParentOne
                    : tIdx === 1
                    ? DEFAULT_MEDIA.avatarPetParentTwo
                    : DEFAULT_MEDIA.avatarPetParentThree;
                return (
                  <div
                    key={item.id || tIdx}
                    className="p-6 rounded-2xl border flex flex-col justify-between"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <div>
                      <div className="flex items-center gap-1 text-amber-400 mb-3">
                        {[...Array(item.rating || 5)].map((_, i) => (
                          <Star key={i} className="w-4 h-4 fill-amber-400" />
                        ))}
                      </div>
                      <p className="text-xs leading-relaxed mb-6" style={{ color: theme.textMuted }}>
                        "{item.review}"
                      </p>
                    </div>

                    <div
                      className="flex items-center gap-3 pt-4 border-t"
                      style={{ borderColor: theme.borderColor }}
                    >
                      <img
                        src={item.avatarUrl || fallbackAvatar}
                        alt={item.name}
                        className="w-10 h-10 rounded-full object-cover border shrink-0"
                        style={{ borderColor: theme.borderColor }}
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <h5 className="font-bold text-xs" style={{ color: theme.textPrimary }}>
                          {item.name}
                        </h5>
                        <p className="text-[11px]" style={{ color: theme.textMuted }}>
                          {item.petName} ({item.petType}) · {item.location}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Frequently Asked Questions */}
      {faqs.length > 0 && (
        <section
          className="py-16 md:py-20 border-t"
          style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
        >
          <div className="container mx-auto px-4 max-w-4xl">
            <div className="text-center mb-10">
              <h2
                className="text-3xl font-extrabold tracking-tight"
                style={{ color: theme.textPrimary }}
              >
                Common Questions From Pet Parents
              </h2>
              <p className="text-sm mt-2" style={{ color: theme.textMuted }}>
                Everything you should know about booking an available sitter safely.
              </p>
            </div>

            <div className="space-y-3">
              {faqs.map((faq) => {
                const isExpanded = expandedFaqId === faq.id;
                return (
                  <div
                    key={faq.id}
                    className="border rounded-2xl overflow-hidden"
                    style={{
                      backgroundColor: theme.sectionAltBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedFaqId(isExpanded ? null : faq.id)}
                      className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm transition-colors"
                      style={{ color: theme.textPrimary }}
                    >
                      <span>{faq.question}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 shrink-0 opacity-60" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 opacity-60" />
                      )}
                    </button>
                    {isExpanded && (
                      <div
                        className="px-6 pb-5 pt-3 text-xs leading-relaxed border-t"
                        style={{
                          backgroundColor: theme.surfaceBg,
                          borderColor: theme.borderColor,
                          color: theme.textMuted,
                        }}
                      >
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Neighborhood Discovery Links */}
      <section
        className="py-12 border-t"
        style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <h4
            className="text-xs font-bold uppercase tracking-wider text-center mb-5"
            style={{ color: theme.textMuted }}
          >
            Find Available Pet Sitters By Neighborhood
          </h4>
          <div className="flex flex-wrap justify-center gap-2">
            {[
              "Metro Manila",
              "BGC Taguig",
              "Makati City",
              "Quezon City",
              "Pasig City",
              "Mandaluyong",
              "San Juan",
              "Alabang Muntinlupa",
              "Cebu City",
              "Davao City",
              "Iloilo City",
              "Baguio City",
            ].map((city, cIdx) => (
              <Link
                key={cIdx}
                to={`/search?location=${encodeURIComponent(city)}`}
                className="px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  backgroundColor: theme.surfaceBg,
                  borderColor: theme.borderColor,
                  color: theme.textPrimary,
                }}
              >
                Pet Sitters in {city}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
