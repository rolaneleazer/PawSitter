import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  ArrowRight,
  ExternalLink,
  Flame,
  LayoutGrid,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useAdminNav } from "../lib/AdminNavContext";
import { getAdminNavIcon } from "../lib/adminNavIcons";
import { MAX_PINNED_ADMIN_MODULES, type ResolvedAdminNavItem } from "../lib/adminSidebarConfig";

type LauncherFilterTab = "ALL" | "PINNED" | "MOST_USED" | string;

const STOREFRONT_SHORTCUTS = [
  { label: "Public Homepage", path: "/" },
  { label: "Find Sitters", path: "/search" },
  { label: "Special Offers", path: "/offers" },
  { label: "Blog & News", path: "/blog" },
];

export function AdminAllModulesModal() {
  const {
    isAdmin,
    launcherOpen,
    closeLauncher,
    resolvedGroups,
    allItems,
    pinnedItems,
    mostUsedAllItems,
    togglePin,
    resetUsage,
  } = useAdminNav();

  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<LauncherFilterTab>("ALL");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (launcherOpen) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [launcherOpen]);

  const filteredItems = useMemo<ResolvedAdminNavItem[]>(() => {
    const q = query.trim().toLowerCase();

    let source: ResolvedAdminNavItem[];
    if (activeTab === "PINNED") {
      source = pinnedItems;
    } else if (activeTab === "MOST_USED") {
      source = mostUsedAllItems;
    } else if (activeTab === "ALL") {
      source = allItems;
    } else {
      const grp = resolvedGroups.find((g) => g.id === activeTab);
      source = grp ? grp.items : allItems;
    }

    if (!q) return source;
    return allItems.filter((item) => {
      const haystack = `${item.displayName} ${item.defaultName} ${item.groupTitle} ${item.badge || ""} ${item.path}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [query, activeTab, pinnedItems, mostUsedAllItems, allItems, resolvedGroups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, activeTab]);

  // Keyboard navigation inside modal
  useEffect(() => {
    if (!launcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeLauncher();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length > 0 ? (prev - 1 + filteredItems.length) % filteredItems.length : 0
        );
      } else if (e.key === "Enter" && filteredItems[activeIndex]) {
        e.preventDefault();
        navigate(filteredItems[activeIndex].path);
        closeLauncher();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [launcherOpen, filteredItems, activeIndex, navigate, closeLauncher]);

  if (!isAdmin || !launcherOpen) return null;

  const hasUsage = mostUsedAllItems.length > 0;

  const handleOpenPath = (path: string) => {
    navigate(path);
    closeLauncher();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-16 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Admin All-Modules Launcher"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeLauncher();
      }}
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        {/* Search Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center gap-3">
          <Search className="w-4.5 h-4.5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any admin module (e.g. Users, Promos, Live Chat, Payouts, Email)..."
            aria-label="Search admin modules"
            className="flex-1 min-w-0 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-medium text-slate-400 hover:text-slate-700 px-1.5 py-0.5 cursor-pointer"
            >
              Clear
            </button>
          )}
          <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400 border border-slate-200 rounded px-1.5 py-0.5">
            ESC
          </span>
          <button
            type="button"
            onClick={closeLauncher}
            aria-label="Close all modules launcher"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Category & Quick Filter Tabs */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "ALL"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
              }`}
            >
              All ({allItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("PINNED")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "PINNED"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
              }`}
            >
              <Pin className="w-3 h-3" />
              <span>Pinned ({pinnedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("MOST_USED")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "MOST_USED"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
              }`}
            >
              <Flame className="w-3 h-3" />
              <span>Most Used</span>
            </button>
            <span className="h-4 w-px bg-slate-200 mx-1" aria-hidden="true" />
            {resolvedGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveTab(g.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === g.id
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }`}
              >
                {g.displayTitle}
              </button>
            ))}
          </div>
        </div>

        {/* Summary & Pin Hint Bar */}
        <div className="px-4 sm:px-5 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500 bg-white">
          <div className="flex items-center gap-2">
            <span className="tabular-nums">
              {pinnedItems.length}/{MAX_PINNED_ADMIN_MODULES} pinned
            </span>
            <span aria-hidden="true">·</span>
            <span>Top 5 pinned &amp; most-used modules appear directly in your top bar</span>
          </div>
          {hasUsage && (
            <button
              type="button"
              onClick={() => resetUsage()}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
              title="Reset tracked visit frequency counters"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset usage</span>
            </button>
          )}
        </div>

        {/* Module Grid / List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <LayoutGrid className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                {activeTab === "MOST_USED"
                  ? "No visit history recorded yet"
                  : activeTab === "PINNED"
                  ? "No pinned modules yet"
                  : `No modules matching "${query}"`}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {activeTab === "MOST_USED"
                  ? "Modules you open regularly will automatically appear here ranked by visit frequency."
                  : "Switch to All Modules and click the pin icon on any tool to keep it in your top bar."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredItems.map((item, idx) => {
                const Icon = getAdminNavIcon(item.iconKey);
                const isCurrent = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
                const isKeyboardActive = idx === activeIndex;

                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`group flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                      isKeyboardActive
                        ? "border-slate-900 bg-slate-50"
                        : isCurrent
                        ? "border-teal-200 bg-teal-50/40"
                        : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenPath(item.path)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isCurrent
                            ? "bg-slate-900 text-amber-400"
                            : "bg-slate-100 text-slate-600 group-hover:bg-slate-900 group-hover:text-white"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.displayName}
                          </span>
                          {isCurrent && (
                            <span className="text-[10px] font-semibold text-teal-700 shrink-0">
                              · Current
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                          <span className="truncate">{item.groupTitle}</span>
                          {item.visitCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums font-medium text-slate-600 shrink-0">
                                {item.visitCount} {item.visitCount === 1 ? "visit" : "visits"}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePin(item.id);
                        }}
                        aria-label={item.isPinned ? `Unpin ${item.displayName}` : `Pin ${item.displayName}`}
                        title={item.isPinned ? "Unpin from top bar & sidebar" : "Pin to top bar & sidebar"}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          item.isPinned
                            ? "text-teal-700 bg-teal-50 hover:bg-teal-100"
                            : "text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                        }`}
                      >
                        {item.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPath(item.path)}
                        aria-label={`Open ${item.displayName}`}
                        className="p-2 rounded-lg text-slate-300 group-hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Quick Public Storefront Links & Keyboard Hints */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-slate-700">Public Site:</span>
            {STOREFRONT_SHORTCUTS.map((lnk) => (
              <button
                key={lnk.path}
                type="button"
                onClick={() => handleOpenPath(lnk.path)}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
              >
                <span>{lnk.label}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
              </button>
            ))}
          </div>
          <div className="hidden md:flex items-center gap-2 shrink-0 text-slate-400">
            <span>↑↓ Navigate</span>
            <span aria-hidden="true">·</span>
            <span>Enter Open</span>
            <span aria-hidden="true">·</span>
            <span>⌘K Toggle</span>
          </div>
        </div>
      </div>
    </div>
  );
}
