import { Outlet, Link, useNavigate, useLocation } from "react-router";
import { useAuth } from "../lib/AuthContext";
import {
  LogIn,
  LogOut,
  Search,
  Calendar,
  ShieldCheck,
  Menu,
  X,
  Bell,
  MessageSquare,
  Home,
  User as UserIcon,
  ChevronLeft,
  Star,
  Sliders,
  LayoutGrid,
  Pin,
  PinOff,
  Globe,
} from "lucide-react";
import { useState } from "react";
import { Footer } from "./Footer";
import { CookieConsentBanner } from "./CookieConsentBanner";
import { NotificationBell } from "./NotificationBell";
import { BrandLogo } from "./BrandLogo";
import { HomePageCustomizerModal } from "./HomePageCustomizerModal";
import { CorePagesQuickEditDrawer } from "./CorePagesQuickEditDrawer";
import { resolveCorePageKey, useSiteConfig } from "../lib/SiteConfigContext";
import { AuthModal } from "./AuthModal";
import { MicroOnboardingCoachmarks } from "./MicroOnboardingCoachmarks";
import { LiveChatWidget } from "./LiveChatWidget";
import { GlobalPromoEngine } from "./GlobalPromoEngine";
import { AdminAllModulesModal } from "./AdminAllModulesModal";
import { useAdminNav } from "../lib/AdminNavContext";

export function Layout() {
  const { user, dbUser, loading, logout } = useAuth();
  const { siteConfig, openQuickEdit } = useSiteConfig();
  const { topBarShortcuts, pinnedItems, openLauncher, togglePin } = useAdminNav();
  const navigate = useNavigate();
  const location = useLocation();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPetSitter = dbUser?.role === "PET_SITTER";
  const isAdmin = dbUser?.role === "ADMIN";
  const isRootPage = location.pathname === "/";
  const isAdminRoute = location.pathname.startsWith("/admin");

  const { header, theme } = siteConfig;
  const visibleNavLinks = (header.navLinks || []).filter((lnk) => {
    if (!lnk.visible) return false;
    if (isPetSitter && lnk.path === "/search") return false;
    return true;
  });

  const handleRoleBasedLogout = async () => {
    const currentRole = dbUser?.role;
    await logout();
    setMobileMenuOpen(false);
    if (currentRole === "PET_SITTER") {
      navigate("/sitter", { replace: true });
    } else if (currentRole === "ADMIN") {
      navigate("/admin", { replace: true });
    } else {
      navigate("/", { replace: true });
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col font-sans"
      style={{
        backgroundColor: theme.canvasBg,
        color: theme.textPrimary,
      }}
    >
      {/* Active Promo Banner & Targeted Popup Engine */}
      {!isAdminRoute && <GlobalPromoEngine />}

      {/* Optional Customizable Announcement Bar */}
      {header.showAnnouncement && header.announcementText && !isAdminRoute && (
        <div
          className="w-full py-1.5 px-4 text-center text-xs font-medium"
          style={{
            backgroundColor: header.announcementBg,
            color: header.announcementTextColor,
          }}
        >
          <p className="max-w-6xl mx-auto truncate">{header.announcementText}</p>
        </div>
      )}

      <header
        className={`${header.sticky ? "sticky top-0 z-40" : "relative z-40"} w-full border-b`}
        style={{
          backgroundColor: theme.headerBg,
          color: theme.headerText,
          borderColor: theme.headerBorder,
        }}
      >
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Left Zone: Back button (mobile sub-pages) + Brand Logo */}
          <div className="flex items-center gap-2 shrink-0">
            {!isRootPage && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="md:hidden w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors active:scale-95 shrink-0"
                aria-label="Go back"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <BrandLogo showTagline={false} size="md" />
          </div>

          {/* Center Zone: Clean 1-row Navigation (strictly bounded so it never overlaps Right Zone) */}
          <nav className="hidden md:flex flex-1 min-w-0 overflow-hidden items-center justify-center gap-4 xl:gap-5 px-2">
            {isAdmin ? (
              <>
                {topBarShortcuts.slice(0, 4).map((item, idx) => {
                  const active =
                    location.pathname === item.path ||
                    location.pathname.startsWith(`${item.path}/`);
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      title={`${item.displayName}${item.isPinned ? " (Pinned)" : " (Most Used)"}`}
                      className={`group items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap min-w-0 transition-colors hover:opacity-85 ${
                        idx >= 3
                          ? "hidden xl:inline-flex"
                          : idx >= 2
                          ? "hidden lg:inline-flex"
                          : "inline-flex"
                      }`}
                      style={{
                        color: active ? theme.brandPrimary : theme.headerText,
                      }}
                    >
                      {item.isPinned && (
                        <Pin className="w-3 h-3 shrink-0 opacity-70 text-teal-600" />
                      )}
                      <span className="max-w-[128px] xl:max-w-[140px] truncate">
                        {item.displayName}
                      </span>
                    </Link>
                  );
                })}
                {isAdminRoute && (
                  <Link
                    to="/"
                    className="hidden 2xl:inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 pl-3 border-l border-slate-200"
                    title="View public storefront"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>Public Site</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                {visibleNavLinks.map((lnk) => {
                  const active =
                    lnk.path === "/"
                      ? location.pathname === "/"
                      : location.pathname.startsWith(lnk.path);
                  return (
                    <Link
                      key={lnk.id}
                      to={lnk.path}
                      className="text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-80"
                      style={{
                        color: active ? theme.brandPrimary : theme.headerText,
                      }}
                    >
                      {lnk.label}
                    </Link>
                  );
                })}

                {user && isPetSitter && (
                  <>
                    <Link
                      to="/sitter/dashboard"
                      className="text-sm font-semibold whitespace-nowrap shrink-0 hover:opacity-80"
                      style={{ color: theme.brandPrimary }}
                    >
                      Sitter Hub
                    </Link>
                    <Link
                      to="/sitter/inbox"
                      className="text-sm font-semibold whitespace-nowrap shrink-0 hover:opacity-80"
                      style={{ color: theme.headerText }}
                    >
                      Inbox
                    </Link>
                  </>
                )}

                {user && !isPetSitter && !isAdmin && (
                  <Link
                    to="/my-bookings"
                    className="text-sm font-semibold whitespace-nowrap shrink-0 hover:opacity-80"
                    style={{ color: theme.brandPrimary }}
                  >
                    My Bookings
                  </Link>
                )}
              </>
            )}
          </nav>

          {/* Right Zone: Notifications, Primary CTA / Admin All-Access Button & Auth */}
          <div className="flex items-center gap-2.5 shrink-0">
            {user && <NotificationBell />}

            {isAdmin ? (
              <button
                id="header-admin-all-modules-btn"
                type="button"
                onClick={openLauncher}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer"
                title="Open Admin Hub — access & pin all admin modules (Ctrl+K)"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Admin Hub</span>
                <span className="hidden xl:inline-block text-[10px] font-mono text-slate-300 bg-white/10 px-1.5 py-0.5 rounded">
                  ⌘K
                </span>
              </button>
            ) : (
              !isPetSitter &&
              header.primaryCtaLabel && (
                <Link
                  to={header.primaryCtaPath || "/search"}
                  className="hidden lg:inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 shadow-xs transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: theme.primaryBtnBg,
                    color: theme.primaryBtnText,
                  }}
                >
                  {header.primaryCtaLabel}
                </Link>
              )
            )}

            {!loading &&
              (user ? (
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to="/profile"
                    className="flex items-center gap-2 hover:opacity-85 transition-opacity shrink-0"
                  >
                    <div className="hidden sm:block text-right">
                      <p
                        className="text-xs font-bold leading-none whitespace-nowrap"
                        style={{ color: theme.headerText }}
                      >
                        {dbUser?.name || user.displayName || "My Profile"}
                      </p>
                      <p
                        className="text-[11px] font-medium mt-0.5 whitespace-nowrap"
                        style={{ color: theme.brandPrimary }}
                      >
                        {dbUser?.role === "PET_SITTER"
                          ? "Caregiver"
                          : dbUser?.role === "ADMIN"
                          ? "Administrator"
                          : "Pet Parent"}
                      </p>
                    </div>
                    {dbUser?.profilePicture || user.photoURL ? (
                      <img
                        key={dbUser?.profilePicture || user.photoURL || "avatar"}
                        src={dbUser?.profilePicture || user.photoURL || ""}
                        alt="Profile avatar"
                        className="w-8 h-8 rounded-full border object-cover shrink-0"
                        style={{ borderColor: theme.borderColor }}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                        style={{
                          backgroundColor: theme.sectionAltBg,
                          color: theme.brandPrimary,
                        }}
                      >
                        {((dbUser?.name || user.displayName || user.email)?.[0] || "U").toUpperCase()}
                      </div>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={handleRoleBasedLogout}
                    className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
                    title="Log Out"
                    aria-label="Log Out"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                header.showSignInButton && (
                  <button
                    id="header-sign-in-btn"
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: theme.secondaryBtnBg,
                      color: theme.secondaryBtnText,
                      borderColor: theme.secondaryBtnBorder,
                    }}
                  >
                    Sign In
                  </button>
                )
              ))}

            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-lg hover:bg-slate-100 shrink-0"
              style={{ color: theme.headerText }}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div
            className="md:hidden border-t px-4 py-3 space-y-2"
            style={{
              backgroundColor: theme.headerBg,
              borderColor: theme.headerBorder,
            }}
          >
            {visibleNavLinks.map((lnk) => (
              <Link
                key={lnk.id}
                to={lnk.path}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm font-semibold hover:opacity-80"
                style={{ color: theme.headerText }}
              >
                {lnk.label}
              </Link>
            ))}

            {!isPetSitter && header.primaryCtaLabel && (
              <Link
                to={header.primaryCtaPath || "/search"}
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center py-2.5 rounded-xl text-xs font-bold mt-2"
                style={{
                  backgroundColor: theme.primaryBtnBg,
                  color: theme.primaryBtnText,
                }}
              >
                {header.primaryCtaLabel}
              </Link>
            )}

            {user && !isPetSitter && (
              <Link
                to="/my-bookings"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 py-2 text-sm font-semibold"
                style={{ color: theme.brandPrimary }}
              >
                <Calendar className="h-4 w-4" /> My Bookings
              </Link>
            )}

            {user && isPetSitter && (
              <>
                <Link
                  to="/sitter/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 py-2 text-sm font-semibold"
                  style={{ color: theme.brandPrimary }}
                >
                  <Calendar className="h-4 w-4" /> Sitter Hub & Bookings
                </Link>
                <Link
                  to="/sitter/inbox"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 py-2 text-sm font-semibold"
                >
                  <MessageSquare className="h-4 w-4" /> Messages & Inbox
                </Link>
              </>
            )}

            {isAdmin && (
              <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.borderColor }}>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openLauncher();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <LayoutGrid className="h-4 w-4 text-amber-400" />
                  <span>Open Admin Hub (All Modules)</span>
                </button>
                {pinnedItems.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-400 px-1">Pinned Admin Modules</p>
                    {pinnedItems.slice(0, 5).map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 py-1 px-1">
                        <Link
                          to={item.path}
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex items-center gap-2 text-xs font-semibold text-slate-800 truncate"
                        >
                          <Pin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span className="truncate">{item.displayName}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => togglePin(item.id, false)}
                          className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                          aria-label={`Unpin ${item.displayName}`}
                        >
                          <PinOff className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {user && (
              <button
                type="button"
                onClick={handleRoleBasedLogout}
                className="w-full flex items-center gap-2 py-2 text-sm font-semibold text-rose-600 text-left border-t pt-2.5"
                style={{ borderColor: theme.borderColor }}
              >
                <LogOut className="h-4 w-4" /> Log Out
              </button>
            )}
          </div>
        )}
      </header>

      <main className="flex-1 pb-20 md:pb-0">
        <Outlet />
      </main>

      {/* Admin Quick-Edit Toggle on Public Pages */}
      {isAdmin && !isAdminRoute && (
        <div className="fixed bottom-36 md:bottom-20 right-5 z-40">
          <button
            type="button"
            id="open-site-quick-edit-btn"
            onClick={() => openQuickEdit(resolveCorePageKey(location.pathname))}
            className="px-4 py-2.5 rounded-xl shadow-lg border border-white/20 flex items-center gap-2 text-xs font-bold transition-transform hover:-translate-y-0.5 active:scale-95 whitespace-nowrap"
            style={{
              backgroundColor: theme.primaryBtnBg,
              color: theme.primaryBtnText,
            }}
            title="Edit this page's copy, pictures, colors, buttons, header, or favicon"
          >
            <Sliders className="w-4 h-4" />
            <span>Edit Page & Site</span>
          </button>
        </div>
      )}

      {/* Public Live Chat Widget (Home & All Customer Pages) */}
      {!isAdminRoute && <LiveChatWidget />}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 backdrop-blur-md border-t px-2 py-1.5 flex justify-around items-center"
        style={{
          backgroundColor: theme.headerBg,
          borderColor: theme.headerBorder,
        }}
      >
        <Link
          to="/"
          className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
          style={{ color: location.pathname === "/" ? theme.brandPrimary : theme.textMuted }}
        >
          <Home className="w-5 h-5" />
          <span className="mt-0.5 font-semibold">Home</span>
        </Link>

        {!isPetSitter ? (
          <Link
            to="/search"
            className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
            style={{
              color: location.pathname.startsWith("/search")
                ? theme.brandPrimary
                : theme.textMuted,
            }}
          >
            <Search className="w-5 h-5" />
            <span className="mt-0.5 font-semibold">Find Sitters</span>
          </Link>
        ) : (
          <Link
            to="/sitter/dashboard"
            className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
            style={{
              color: location.pathname.startsWith("/sitter/dashboard")
                ? theme.brandPrimary
                : theme.textMuted,
            }}
          >
            <Calendar className="w-5 h-5" />
            <span className="mt-0.5 font-semibold">Sitter Hub</span>
          </Link>
        )}

        <Link
          to={isPetSitter || isAdmin ? "/sitter/inbox" : user ? "/notifications" : "/guides"}
          className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
          style={{
            color:
              location.pathname.includes("inbox") ||
              location.pathname.includes("guides") ||
              location.pathname.includes("notifications")
                ? theme.brandPrimary
                : theme.textMuted,
          }}
        >
          {isPetSitter || isAdmin ? (
            <MessageSquare className="w-5 h-5" />
          ) : user ? (
            <Bell className="w-5 h-5" />
          ) : (
            <Star className="w-5 h-5" />
          )}
          <span className="mt-0.5 font-semibold">
            {isPetSitter || isAdmin ? "Inbox" : user ? "Alerts" : "Guides"}
          </span>
        </Link>

        {user ? (
          <Link
            to="/profile"
            className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
            style={{
              color: location.pathname.startsWith("/profile")
                ? theme.brandPrimary
                : theme.textMuted,
            }}
          >
            <UserIcon className="w-5 h-5" />
            <span className="mt-0.5 font-semibold">Account</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px]"
            style={{ color: theme.textMuted }}
          >
            <LogIn className="w-5 h-5" />
            <span className="mt-0.5 font-semibold">Sign In</span>
          </button>
        )}
      </nav>

      <Footer />
      <CookieConsentBanner />
      <CorePagesQuickEditDrawer />
      <HomePageCustomizerModal />
      <MicroOnboardingCoachmarks />
      <AdminAllModulesModal />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title={`Sign In to ${siteConfig.global.siteName}`}
        subtitle="Sign in or create an account to book a verified pet sitter."
      />
    </div>
  );
}
