import { useState, useEffect, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  Search,
  MapPin,
  ShieldCheck,
  Map,
  ShieldAlert,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "../lib/utils";
import { AdSenseUnit } from "../components/AdSenseUnit";
import { SitterProfileCard } from "../components/SitterProfileCard";
import { useAdSense } from "../lib/AdSenseContext";
import { useAuth } from "../lib/AuthContext";
import { useSiteConfig } from "../lib/SiteConfigContext";

const DEFAULT_MODALITIES = ["BOARDING", "HOUSE_SITTING", "DROP_IN", "DAY_CARE", "DOG_WALKING"];

const FRIENDLY_SERVICE_LABELS: Record<string, string> = {
  BOARDING: "Pet Boarding",
  HOUSE_SITTING: "House Sitting",
  DROP_IN: "Drop-In Visits",
  DAY_CARE: "Pet Day Care",
  DOG_WALKING: "Dog Walking",
};

export function SearchPage() {
  const { dbUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { config } = useAdSense();
  const { siteConfig } = useSiteConfig();

  const page = siteConfig.pages.search;
  const theme = siteConfig.theme;

  const [sitters, setSitters] = useState<any[]>([]);
  const [activeServices, setActiveServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [filters, setFilters] = useState({
    location: searchParams.get("location") || "",
    modality: searchParams.get("service") || searchParams.get("modality") || "BOARDING",
    minPrice: 300,
    maxPrice: 2500,
    date: "",
    verifiedOnly: false,
  });

  useEffect(() => {
    async function loadActiveServices() {
      try {
        const res = await fetch("/api/search/services");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.services)) {
            const active = data.services.filter((s: any) => s.is_active !== false);
            setActiveServices(active);
            if (active.length > 0 && !active.some((s: any) => s.modality === filters.modality)) {
              setFilters((prev) => ({ ...prev, modality: active[0].modality }));
            }
          }
        }
      } catch (err) {
        console.warn("Could not load active services", err);
      }
    }
    loadActiveServices();
  }, []);

  const availableModalities =
    activeServices.length > 0 ? activeServices.map((s) => s.modality) : DEFAULT_MODALITIES;

  useEffect(() => {
    fetchSitters();
  }, [filters.modality, filters.maxPrice, filters.date, filters.verifiedOnly]);

  const fetchSitters = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (filters.modality) query.append("modality", filters.modality);
      if (filters.maxPrice) query.append("maxPrice", filters.maxPrice.toString());
      if (filters.date) query.append("date", filters.date);

      query.append("lat", "14.5995");
      query.append("lng", "120.9842");

      const res = await fetch(`/api/search/sitters?${query.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          let list = data;
          if (filters.verifiedOnly) {
            list = list.filter((s: any) => s.is_verified || s.verified);
          }
          setSitters(list);
        } else {
          setSitters([]);
        }
      } else {
        setSitters([]);
      }
    } catch {
      setSitters([]);
    } finally {
      setLoading(false);
    }
  };

  const filteredSitters = useMemo(() => {
    const q = filters.location.trim().toLowerCase();
    if (!q) return sitters;
    return sitters.filter((s) => {
      const text = `${s.name || ""} ${s.bio || ""} ${s.city || ""} ${s.address || ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [sitters, filters.location]);

  if (dbUser?.role === "PET_SITTER") {
    return (
      <div className="container mx-auto px-4 py-16 text-center max-w-lg">
        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="w-12 h-12 bg-slate-100 text-slate-700 rounded-2xl flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Caregiver Directory Disabled for Sitter Accounts
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your account is registered as a Pet Sitter to accept bookings from pet owners.
          </p>
          <button
            type="button"
            onClick={() => navigate("/sitter/dashboard")}
            className="px-6 py-2.5 rounded-xl text-xs font-bold inline-block"
            style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
          >
            Go to Sitter Hub & Bookings
          </button>
        </div>
      </div>
    );
  }

  const resetFilters = () => {
    setFilters({
      location: "",
      modality: "BOARDING",
      minPrice: 300,
      maxPrice: 2500,
      date: "",
      verifiedOnly: false,
    });
  };

  return (
    <div className="pb-12">
      {/* Mission Hero Banner */}
      <section
        className="border-b py-8 md:py-10 px-4"
        style={{
          backgroundColor: page.heroBgColor || theme.brandPrimary,
          color: page.heroTextColor || "#FFFFFF",
          borderColor: theme.borderColor,
        }}
      >
        <div className="container mx-auto max-w-7xl flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            {page.kicker && (
              <p className="text-xs font-bold uppercase tracking-wider opacity-85">{page.kicker}</p>
            )}
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight">
              {page.headline}
            </h1>
            <p className="text-sm opacity-90 leading-relaxed">{page.subheadline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {page.secondaryBtnText && (
              <Link
                to={page.secondaryBtnUrl || "/become-a-sitter"}
                className="px-4 py-2.5 rounded-xl text-xs font-bold border border-white/30 bg-white/10 hover:bg-white/20 transition-colors whitespace-nowrap"
              >
                {page.secondaryBtnText}
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 py-6 md:py-8 max-w-7xl">
        <div className="flex flex-col md:flex-row gap-8">
          {/* Left Column: Filters & Results */}
          <div className="flex-1 space-y-5">
            {/* Mobile Filter Trigger Bar */}
            <div
              className="md:hidden flex items-center justify-between gap-2 p-3 rounded-2xl border shadow-xs"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                <span
                  className="px-3 py-1 text-xs font-bold rounded-full whitespace-nowrap"
                  style={{ backgroundColor: theme.sectionAltBg, color: theme.brandPrimary }}
                >
                  {FRIENDLY_SERVICE_LABELS[filters.modality] || filters.modality.replace("_", " ")}
                </span>
                <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-xs font-semibold rounded-full whitespace-nowrap">
                  Max ₱{filters.maxPrice}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shrink-0"
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
              </button>
            </div>

            {/* Desktop Filter Bar */}
            <div
              className="hidden md:block p-5 rounded-2xl shadow-xs border"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              {/* Friendly Service Tabs */}
              <div className="flex overflow-x-auto pb-3 mb-4 gap-2 no-scrollbar border-b border-slate-100">
                {availableModalities.map((mod) => {
                  const active = filters.modality === mod;
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => setFilters({ ...filters, modality: mod })}
                      className={cn(
                        "px-4 py-2 rounded-xl whitespace-nowrap text-xs font-bold transition-colors",
                        active ? "shadow-xs" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      )}
                      style={
                        active
                          ? { backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }
                          : undefined
                      }
                    >
                      {FRIENDLY_SERVICE_LABELS[mod] || mod.replace("_", " ")}
                    </button>
                  );
                })}
              </div>

              {/* Filter Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1 block">
                    Neighborhood / Keyword
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={filters.location}
                      onChange={(e) => setFilters({ ...filters, location: e.target.value })}
                      placeholder="e.g. Makati, BGC, dogs..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1 block">
                    Needed Date
                  </label>
                  <input
                    type="date"
                    value={filters.date}
                    onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      Max Rate (PHP)
                    </span>
                    <span className="text-xs font-extrabold tabular-nums" style={{ color: theme.brandPrimary }}>
                      ₱{filters.maxPrice}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="300"
                    max="3000"
                    step="50"
                    value={filters.maxPrice}
                    onChange={(e) => setFilters({ ...filters, maxPrice: parseInt(e.target.value) })}
                    className="w-full cursor-pointer"
                    style={{ accentColor: theme.brandPrimary }}
                  />
                </div>

                <div className="flex items-center gap-2 pt-4 md:pt-0">
                  <input
                    type="checkbox"
                    id="verified-desktop"
                    checked={filters.verifiedOnly}
                    onChange={(e) => setFilters({ ...filters, verifiedOnly: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                    style={{ accentColor: theme.brandPrimary }}
                  />
                  <label
                    htmlFor="verified-desktop"
                    className="text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-600" /> Verified Sitters Only
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span>
                  {filteredSitters.length} Available Caregiver{filteredSitters.length === 1 ? "" : "s"}
                </span>
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  ID Screened
                </span>
              </h2>
              {filters.location && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...filters, location: "" })}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Clear "{filters.location}"
                </button>
              )}
            </div>

            {config.showOnSearch && (
              <div className="w-full flex justify-center my-2">
                <AdSenseUnit format="horizontal" slotId={config.searchSlotId} />
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-64 bg-slate-100 animate-pulse rounded-2xl" />
                ))}
              </div>
            ) : filteredSitters.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSitters.map((sitter) => (
                  <SitterProfileCard
                    key={sitter.profile_id || sitter.id}
                    sitter={sitter}
                    activeFilterModality={filters.modality}
                  />
                ))}
              </div>
            ) : (
              <div
                className="rounded-2xl border p-8 sm:p-12 text-center space-y-4 shadow-xs"
                style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
              >
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto"
                  style={{ backgroundColor: theme.sectionAltBg, color: theme.brandPrimary }}
                >
                  <Search className="w-7 h-7" />
                </div>
                <div className="max-w-md mx-auto">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    No Available Caregivers Match These Filters
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Try adjusting your maximum rate, clearing the neighborhood search, or switching pet care services.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors"
                  >
                    Reset Filters
                  </button>
                  <Link
                    to="/become-a-sitter"
                    className="px-4 py-2 text-xs font-bold rounded-xl shadow-xs transition-opacity hover:opacity-90"
                    style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
                  >
                    Become a Pet Sitter
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Neighborhood Guide Card */}
          <div className="hidden lg:block w-[360px] xl:w-[400px]">
            <div
              className="sticky top-24 rounded-2xl overflow-hidden h-[calc(100vh-8rem)] flex flex-col items-center justify-center border p-6 text-center space-y-3"
              style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: theme.surfaceBg, color: theme.brandPrimary }}
              >
                <Map className="w-6 h-6" />
              </div>
              <p className="text-slate-900 font-bold text-base">Local Caregiver Coverage</p>
              <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
                Showing {filteredSitters.length} available caregivers nearby with verified identity checks and protected escrow booking.
              </p>
              {page.bodyContent && (
                <p className="text-xs text-slate-500 max-w-xs leading-relaxed pt-3 border-t border-slate-200">
                  {page.bodyContent}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-slate-900/60 backdrop-blur-xs">
          <div
            className="w-full bg-white rounded-t-3xl shadow-2xl max-h-[85vh] flex flex-col border-t border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" style={{ color: theme.brandPrimary }} />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Filter Caregivers</h3>
                  <p className="text-[11px] text-slate-500">Select pet care service and budget</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold px-2 py-1"
                  style={{ color: theme.brandPrimary }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  aria-label="Close filters"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-5 space-y-5 pb-28">
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-2">
                  Pet Care Service
                </label>
                <div className="flex flex-wrap gap-2">
                  {availableModalities.map((mod) => (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => setFilters({ ...filters, modality: mod })}
                      className={cn(
                        "px-3.5 py-2 rounded-xl text-xs font-bold transition-colors",
                        filters.modality === mod ? "" : "bg-slate-100 text-slate-700"
                      )}
                      style={
                        filters.modality === mod
                          ? { backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }
                          : undefined
                      }
                    >
                      {FRIENDLY_SERVICE_LABELS[mod] || mod.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">
                  Neighborhood / City
                </label>
                <input
                  type="text"
                  value={filters.location}
                  onChange={(e) => setFilters({ ...filters, location: e.target.value })}
                  placeholder="e.g. Makati, BGC, Quezon City..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">
                  Needed Date
                </label>
                <input
                  type="date"
                  value={filters.date}
                  onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Maximum Rate (PHP)
                  </span>
                  <span className="text-sm font-extrabold" style={{ color: theme.brandPrimary }}>
                    ₱{filters.maxPrice}
                  </span>
                </div>
                <input
                  type="range"
                  min="300"
                  max="3000"
                  step="50"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters({ ...filters, maxPrice: parseInt(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: theme.brandPrimary }}
                />
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="w-full py-3.5 px-5 font-bold rounded-xl shadow-sm flex items-center justify-between text-sm"
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
              >
                <span>
                  Show {filteredSitters.length} Sitter{filteredSitters.length === 1 ? "" : "s"}
                </span>
                <span>Up to ₱{filters.maxPrice}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
