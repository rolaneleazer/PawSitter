export type AdminSidebarIconKey =
  | "MessageSquare"
  | "Users"
  | "Radar"
  | "CheckCircle2"
  | "Coffee"
  | "TrendingUp"
  | "Wallet"
  | "Lock"
  | "Tag"
  | "Share2"
  | "Activity"
  | "Search"
  | "DollarSign"
  | "Settings"
  | "Sparkles"
  | "Key"
  | "FileCode2"
  | "ShieldCheck"
  | "Cpu"
  | "Bot"
  | "Smartphone"
  | "FlaskConical"
  | "Zap"
  | "Database"
  | "Server"
  | "Bell"
  | "ScrollText"
  | "Newspaper"
  | "Mail";

export interface CanonicalAdminNavItem {
  id: string;
  defaultName: string;
  path: string;
  iconKey: AdminSidebarIconKey;
  badge?: string;
  badgeColor?: string;
}

export interface CanonicalAdminNavGroup {
  id: string;
  defaultTitle: string;
  items: CanonicalAdminNavItem[];
}

export interface AdminModuleUsageStat {
  count: number;
  lastVisitedAt: string;
}

export interface AdminSidebarConfig {
  groupOrder: string[];
  groupLabels: Record<string, string>;
  itemOrderByGroup: Record<string, string[]>;
  itemLabels: Record<string, string>;
  hiddenItemIds: string[];
  pinnedItemIds: string[];
  usageStats: Record<string, AdminModuleUsageStat>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ResolvedAdminNavItem extends CanonicalAdminNavItem {
  displayName: string;
  isRenamed: boolean;
  isHidden: boolean;
  isPinned: boolean;
  visitCount: number;
  lastVisitedAt: string | null;
  groupId: string;
  groupTitle: string;
}

export interface ResolvedAdminNavGroup {
  id: string;
  defaultTitle: string;
  displayTitle: string;
  isRenamed: boolean;
  items: ResolvedAdminNavItem[];
}

export const ADMIN_SIDEBAR_CONFIG_KEY = "ADMIN_SIDEBAR_NAV_CONFIG";
export const MAX_PINNED_ADMIN_MODULES = 12;
export const DEFAULT_PINNED_ADMIN_ITEM_IDS: string[] = [
  "users",
  "live-inbox",
  "promos",
  "email-automation",
  "crm",
];

export const CANONICAL_ADMIN_NAV_GROUPS: CanonicalAdminNavGroup[] = [
  {
    id: "virtual-office-ops",
    defaultTitle: "Virtual Office & Real-Time Ops",
    items: [
      {
        id: "live-inbox",
        defaultName: "Live Chat Inbox",
        path: "/admin/live-inbox",
        iconKey: "MessageSquare",
        badge: "Live",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "crm",
        defaultName: "Customer CRM",
        path: "/admin/crm",
        iconKey: "Users",
        badge: "Pipeline",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "command-center",
        defaultName: "Virtual Office Floor Map",
        path: "/admin/command-center",
        iconKey: "Radar",
        badge: "2.5D Live",
        badgeColor: "bg-purple-100 text-purple-800",
      },
      {
        id: "activities",
        defaultName: "Sitter Activities",
        path: "/admin/activities",
        iconKey: "CheckCircle2",
      },
      {
        id: "coffee",
        defaultName: "Coffee Maintenance",
        path: "/admin/coffee",
        iconKey: "Coffee",
        badge: "₱150",
        badgeColor: "bg-amber-100 text-amber-800",
      },
      {
        id: "users",
        defaultName: "User Management",
        path: "/admin/users",
        iconKey: "Users",
      },
    ],
  },
  {
    id: "governance-monetization",
    defaultTitle: "Governance & Monetization",
    items: [
      {
        id: "google-hub",
        defaultName: "Google Analytics, GSC & Trends",
        path: "/admin/google-hub",
        iconKey: "TrendingUp",
        badge: "Unified",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "payouts",
        defaultName: "Sitter Payouts & Escrow",
        path: "/admin/payouts",
        iconKey: "Wallet",
        badge: "Disburse",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "sitter-paywall",
        defaultName: "Sitter Free Limit & Paywall",
        path: "/admin/sitter-paywall",
        iconKey: "Lock",
        badge: "3-Cap",
        badgeColor: "bg-purple-100 text-purple-800",
      },
      {
        id: "sitter-rates",
        defaultName: "Sitter Rates & Price Caps",
        path: "/admin/sitter-rates",
        iconKey: "Tag",
        badge: "Policy",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "referrals",
        defaultName: "Referral Link & Commission",
        path: "/admin/referrals",
        iconKey: "Share2",
        badge: "₱250",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "promos",
        defaultName: "Promos & Display Studio",
        path: "/admin/promos",
        iconKey: "Tag",
        badge: "Codes",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "email-automation",
        defaultName: "Return Email Marketing",
        path: "/admin/email-automation",
        iconKey: "Mail",
        badge: "Auto",
        badgeColor: "bg-blue-100 text-blue-800",
      },
      {
        id: "google-analytics",
        defaultName: "Google Analytics Dashboard",
        path: "/admin/google-analytics",
        iconKey: "Activity",
        badge: "GA4 Live",
        badgeColor: "bg-orange-100 text-orange-800",
      },
      {
        id: "search-console",
        defaultName: "Google Search Console",
        path: "/admin/search-console",
        iconKey: "Search",
        badge: "GSC Live",
        badgeColor: "bg-blue-100 text-blue-800",
      },
      {
        id: "ai-visibility",
        defaultName: "AI Search & SEO Visibility",
        path: "/admin/ai-visibility",
        iconKey: "Radar",
        badge: "AI Probe",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "marketing-studio",
        defaultName: "Marketing & SEO Studio",
        path: "/admin/marketing-studio",
        iconKey: "Newspaper",
        badge: "Blog & SEO",
        badgeColor: "bg-indigo-100 text-indigo-800",
      },
      {
        id: "social-growth",
        defaultName: "Social Growth Studio",
        path: "/admin/social-growth",
        iconKey: "Share2",
        badge: "Trends & UTM",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "platform-fees",
        defaultName: "Platform Fees",
        path: "/admin/platform-fees",
        iconKey: "DollarSign",
      },
      {
        id: "adsense",
        defaultName: "Google AdSense",
        path: "/admin/adsense",
        iconKey: "Settings",
      },
      {
        id: "pages-studio",
        defaultName: "Core Pages & Brand Studio",
        path: "/admin/pages-studio",
        iconKey: "Sparkles",
        badge: "CMS & Audit",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "roles",
        defaultName: "Role Definitions",
        path: "/admin/roles",
        iconKey: "Key",
      },
    ],
  },
  {
    id: "devops-ai-security",
    defaultTitle: "DevOps, AI & Security",
    items: [
      {
        id: "code-auditor",
        defaultName: "Full-App Code Auditor",
        path: "/admin/code-auditor",
        iconKey: "FileCode2",
        badge: "1-Prompt",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "security-owasp",
        defaultName: "OWASP 2026 Cyber Security",
        path: "/admin/security-owasp",
        iconKey: "ShieldCheck",
        badge: "2026 Spec",
        badgeColor: "bg-emerald-100 text-emerald-800",
      },
      {
        id: "system-metrics",
        defaultName: "CPU & Memory Process Monitor",
        path: "/admin/system-metrics",
        iconKey: "Cpu",
        badge: "Real-Time",
        badgeColor: "bg-purple-100 text-purple-800",
      },
      {
        id: "ai-agents",
        defaultName: "AI Agent Command Hub",
        path: "/admin/ai-agents",
        iconKey: "Bot",
        badge: "Fleet 7",
        badgeColor: "bg-purple-100 text-purple-800",
      },
      {
        id: "ai-ux-research",
        defaultName: "AI Mobile UI/UX Researcher",
        path: "/admin/ai-ux-research",
        iconKey: "Smartphone",
        badge: "Mobile UX",
        badgeColor: "bg-blue-100 text-blue-800",
      },
      {
        id: "qa-suite",
        defaultName: "QA Testing & Playwright Suite",
        path: "/admin/qa-suite",
        iconKey: "FlaskConical",
        badge: "E2E Suite",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "ai-qa",
        defaultName: "AI QA & Bug Verifier",
        path: "/admin/ai-qa",
        iconKey: "Zap",
        badge: "Dual-Agent",
        badgeColor: "bg-purple-100 text-purple-800",
      },
      {
        id: "bugs",
        defaultName: "AI Bug & Error Inspector",
        path: "/admin/bugs",
        iconKey: "Bot",
        badge: "Historical",
        badgeColor: "bg-indigo-100 text-indigo-800",
      },
      {
        id: "database",
        defaultName: "Database & Tables Explorer",
        path: "/admin/database",
        iconKey: "Database",
        badge: "Postgres",
        badgeColor: "bg-blue-100 text-blue-800",
      },
      {
        id: "environment",
        defaultName: "Environment & Lark Mail",
        path: "/admin/environment",
        iconKey: "Server",
        badge: "Global Hub",
        badgeColor: "bg-teal-100 text-teal-800",
      },
      {
        id: "krawl",
        defaultName: "Krawl Honey-Trap",
        path: "/admin/krawl",
        iconKey: "Radar",
        badge: "Active",
        badgeColor: "bg-rose-100 text-rose-800",
      },
      {
        id: "notifications",
        defaultName: "Role Notifications",
        path: "/notifications",
        iconKey: "Bell",
      },
      {
        id: "audit-logs",
        defaultName: "System Audit Logs",
        path: "/admin/audit-logs",
        iconKey: "ScrollText",
      },
    ],
  },
];

const CANONICAL_GROUP_MAP = new Map<string, CanonicalAdminNavGroup>(
  CANONICAL_ADMIN_NAV_GROUPS.map((g) => [g.id, g])
);

const CANONICAL_ITEM_MAP = new Map<string, { item: CanonicalAdminNavItem; defaultGroupId: string }>();
for (const group of CANONICAL_ADMIN_NAV_GROUPS) {
  for (const item of group.items) {
    CANONICAL_ITEM_MAP.set(item.id, { item, defaultGroupId: group.id });
  }
}

export function isValidCanonicalAdminItemId(itemId: string): boolean {
  return CANONICAL_ITEM_MAP.has(itemId);
}

export function findCanonicalAdminItemByPath(pathname: string): CanonicalAdminNavItem | null {
  if (!pathname) return null;
  let bestMatch: CanonicalAdminNavItem | null = null;
  for (const { item } of CANONICAL_ITEM_MAP.values()) {
    if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
      if (!bestMatch || item.path.length > bestMatch.path.length) {
        bestMatch = item;
      }
    }
  }
  return bestMatch;
}

export function getDefaultAdminSidebarConfig(): AdminSidebarConfig {
  const itemOrderByGroup: Record<string, string[]> = {};
  for (const group of CANONICAL_ADMIN_NAV_GROUPS) {
    itemOrderByGroup[group.id] = group.items.map((i) => i.id);
  }
  return {
    groupOrder: CANONICAL_ADMIN_NAV_GROUPS.map((g) => g.id),
    groupLabels: {},
    itemOrderByGroup,
    itemLabels: {},
    hiddenItemIds: [],
    pinnedItemIds: DEFAULT_PINNED_ADMIN_ITEM_IDS.filter((id) => CANONICAL_ITEM_MAP.has(id)),
    usageStats: {},
  };
}

function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.replace(/\s+/g, " ").trim().slice(0, 60);
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Validates and merges any saved or incoming sidebar config against the canonical
 * Admin module registry. Ensures forward-compatibility so newly added modules always
 * appear in their default group and unknown/malformed entries are safely discarded.
 */
export function sanitizeAdminSidebarConfig(
  raw: unknown,
  meta?: { updatedAt?: string; updatedBy?: string }
): AdminSidebarConfig {
  const defaults = getDefaultAdminSidebarConfig();
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  // 1. Group order (valid unique canonical IDs, appending any new defaults)
  const seenGroups = new Set<string>();
  const groupOrder: string[] = [];
  if (Array.isArray(obj.groupOrder)) {
    for (const gid of obj.groupOrder) {
      if (typeof gid === "string" && CANONICAL_GROUP_MAP.has(gid) && !seenGroups.has(gid)) {
        seenGroups.add(gid);
        groupOrder.push(gid);
      }
    }
  }
  for (const defGid of defaults.groupOrder) {
    if (!seenGroups.has(defGid)) {
      seenGroups.add(defGid);
      groupOrder.push(defGid);
    }
  }

  // 2. Group labels (only store non-empty overrides differing from default)
  const groupLabels: Record<string, string> = {};
  if (obj.groupLabels && typeof obj.groupLabels === "object" && !Array.isArray(obj.groupLabels)) {
    for (const [gid, val] of Object.entries(obj.groupLabels as Record<string, unknown>)) {
      const canonical = CANONICAL_GROUP_MAP.get(gid);
      if (!canonical) continue;
      const cleaned = cleanLabel(val);
      if (cleaned && cleaned !== canonical.defaultTitle) {
        groupLabels[gid] = cleaned;
      }
    }
  }

  // 3. Item ordering per group (supports reordering within or across groups, deduplicated)
  const placedItems = new Set<string>();
  const itemOrderByGroup: Record<string, string[]> = {};
  for (const gid of groupOrder) {
    itemOrderByGroup[gid] = [];
  }

  const rawItemOrder =
    obj.itemOrderByGroup && typeof obj.itemOrderByGroup === "object" && !Array.isArray(obj.itemOrderByGroup)
      ? (obj.itemOrderByGroup as Record<string, unknown>)
      : {};

  for (const gid of groupOrder) {
    const list = rawItemOrder[gid];
    if (Array.isArray(list)) {
      for (const itemId of list) {
        if (typeof itemId === "string" && CANONICAL_ITEM_MAP.has(itemId) && !placedItems.has(itemId)) {
          placedItems.add(itemId);
          itemOrderByGroup[gid].push(itemId);
        }
      }
    }
  }

  // Append any unplaced canonical items into their default group so new modules are never dropped
  for (const group of CANONICAL_ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (!placedItems.has(item.id)) {
        placedItems.add(item.id);
        itemOrderByGroup[group.id].push(item.id);
      }
    }
  }

  // 4. Item labels (only store non-empty overrides differing from default)
  const itemLabels: Record<string, string> = {};
  if (obj.itemLabels && typeof obj.itemLabels === "object" && !Array.isArray(obj.itemLabels)) {
    for (const [itemId, val] of Object.entries(obj.itemLabels as Record<string, unknown>)) {
      const canonical = CANONICAL_ITEM_MAP.get(itemId);
      if (!canonical) continue;
      const cleaned = cleanLabel(val);
      if (cleaned && cleaned !== canonical.item.defaultName) {
        itemLabels[itemId] = cleaned;
      }
    }
  }

  // 5. Hidden item IDs (valid canonical IDs, deduplicated)
  const hiddenSet = new Set<string>();
  const hiddenItemIds: string[] = [];
  if (Array.isArray(obj.hiddenItemIds)) {
    for (const itemId of obj.hiddenItemIds) {
      if (typeof itemId === "string" && CANONICAL_ITEM_MAP.has(itemId) && !hiddenSet.has(itemId)) {
        hiddenSet.add(itemId);
        hiddenItemIds.push(itemId);
      }
    }
  }

  // 6. Pinned item IDs (preserve explicit empty array if user intentionally unpinned all; fallback to starter defaults only when property missing)
  const pinnedSet = new Set<string>();
  const pinnedItemIds: string[] = [];
  if (Array.isArray(obj.pinnedItemIds)) {
    for (const itemId of obj.pinnedItemIds) {
      if (
        typeof itemId === "string" &&
        CANONICAL_ITEM_MAP.has(itemId) &&
        !pinnedSet.has(itemId) &&
        pinnedItemIds.length < MAX_PINNED_ADMIN_MODULES
      ) {
        pinnedSet.add(itemId);
        pinnedItemIds.push(itemId);
      }
    }
  } else {
    for (const defId of defaults.pinnedItemIds) {
      if (!pinnedSet.has(defId) && pinnedItemIds.length < MAX_PINNED_ADMIN_MODULES) {
        pinnedSet.add(defId);
        pinnedItemIds.push(defId);
      }
    }
  }

  // 7. Usage stats (strictly canonical IDs, bounded integer counts)
  const usageStats: Record<string, AdminModuleUsageStat> = {};
  if (obj.usageStats && typeof obj.usageStats === "object" && !Array.isArray(obj.usageStats)) {
    for (const [itemId, stat] of Object.entries(obj.usageStats as Record<string, unknown>)) {
      if (!CANONICAL_ITEM_MAP.has(itemId) || !stat || typeof stat !== "object" || Array.isArray(stat)) {
        continue;
      }
      const statObj = stat as Record<string, unknown>;
      const rawCount = Number(statObj.count);
      if (!Number.isFinite(rawCount) || rawCount <= 0) continue;
      const safeCount = Math.min(999999, Math.floor(rawCount));
      const rawDate = typeof statObj.lastVisitedAt === "string" ? statObj.lastVisitedAt : "";
      const parsedDate = rawDate && !Number.isNaN(Date.parse(rawDate)) ? new Date(rawDate).toISOString() : new Date().toISOString();
      usageStats[itemId] = {
        count: safeCount,
        lastVisitedAt: parsedDate,
      };
    }
  }

  const updatedAt =
    meta?.updatedAt ||
    (typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt : undefined);
  const updatedBy =
    meta?.updatedBy ||
    (typeof obj.updatedBy === "string" && obj.updatedBy.trim() ? obj.updatedBy : undefined);

  return {
    groupOrder,
    groupLabels,
    itemOrderByGroup,
    itemLabels,
    hiddenItemIds,
    pinnedItemIds,
    usageStats,
    ...(updatedAt ? { updatedAt } : {}),
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function resolveAdminNavGroups(config: AdminSidebarConfig): ResolvedAdminNavGroup[] {
  const safe = sanitizeAdminSidebarConfig(config);
  const hiddenSet = new Set(safe.hiddenItemIds);
  const pinnedSet = new Set(safe.pinnedItemIds);

  return safe.groupOrder
    .map((gid) => {
      const canonicalGroup = CANONICAL_GROUP_MAP.get(gid);
      if (!canonicalGroup) return null;
      const customTitle = safe.groupLabels[gid];
      const displayTitle = customTitle || canonicalGroup.defaultTitle;
      const itemIds = safe.itemOrderByGroup[gid] || [];

      const items: ResolvedAdminNavItem[] = itemIds
        .map((itemId) => {
          const entry = CANONICAL_ITEM_MAP.get(itemId);
          if (!entry) return null;
          const customName = safe.itemLabels[itemId];
          const stat = safe.usageStats[itemId];
          return {
            ...entry.item,
            displayName: customName || entry.item.defaultName,
            isRenamed: Boolean(customName && customName !== entry.item.defaultName),
            isHidden: hiddenSet.has(itemId),
            isPinned: pinnedSet.has(itemId),
            visitCount: stat?.count ?? 0,
            lastVisitedAt: stat?.lastVisitedAt ?? null,
            groupId: gid,
            groupTitle: displayTitle,
          };
        })
        .filter((x): x is ResolvedAdminNavItem => x !== null);

      return {
        id: gid,
        defaultTitle: canonicalGroup.defaultTitle,
        displayTitle,
        isRenamed: Boolean(customTitle && customTitle !== canonicalGroup.defaultTitle),
        items,
      };
    })
    .filter((g): g is ResolvedAdminNavGroup => g !== null);
}

/**
 * Returns ordered pinned items resolved with current labels and usage counts.
 */
export function resolvePinnedAdminItems(
  config: AdminSidebarConfig,
  resolvedGroups?: ResolvedAdminNavGroup[]
): ResolvedAdminNavItem[] {
  const safe = sanitizeAdminSidebarConfig(config);
  const groups = resolvedGroups || resolveAdminNavGroups(safe);
  const byId = new Map<string, ResolvedAdminNavItem>();
  for (const g of groups) {
    for (const item of g.items) {
      byId.set(item.id, item);
    }
  }
  return safe.pinnedItemIds
    .map((id) => byId.get(id))
    .filter((item): item is ResolvedAdminNavItem => Boolean(item));
}

/**
 * Returns top most-used modules (optionally excluding already-pinned items).
 */
export function resolveMostUsedAdminItems(
  config: AdminSidebarConfig,
  options?: { excludePinned?: boolean; limit?: number; resolvedGroups?: ResolvedAdminNavGroup[] }
): ResolvedAdminNavItem[] {
  const safe = sanitizeAdminSidebarConfig(config);
  const groups = options?.resolvedGroups || resolveAdminNavGroups(safe);
  const excludePinned = options?.excludePinned ?? false;
  const limit = options?.limit ?? 6;

  return groups
    .flatMap((g) => g.items)
    .filter((item) => !item.isHidden && item.visitCount > 0 && (!excludePinned || !item.isPinned))
    .sort((a, b) => {
      if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
      const aTime = a.lastVisitedAt ? Date.parse(a.lastVisitedAt) : 0;
      const bTime = b.lastVisitedAt ? Date.parse(b.lastVisitedAt) : 0;
      return bTime - aTime;
    })
    .slice(0, limit);
}

/**
 * Returns up to `limit` top-bar admin shortcuts:
 * ordered pinned modules first, backfilled by highest-frequency unpinned modules.
 */
export function resolveTopBarAdminShortcuts(
  config: AdminSidebarConfig,
  limit = 5,
  resolvedGroups?: ResolvedAdminNavGroup[]
): ResolvedAdminNavItem[] {
  const safe = sanitizeAdminSidebarConfig(config);
  const groups = resolvedGroups || resolveAdminNavGroups(safe);
  const pinned = resolvePinnedAdminItems(safe, groups).filter((i) => !i.isHidden);

  const selected: ResolvedAdminNavItem[] = pinned.slice(0, limit);
  if (selected.length < limit) {
    const selectedIds = new Set(selected.map((i) => i.id));
    const mostUsed = resolveMostUsedAdminItems(safe, {
      excludePinned: true,
      limit: limit - selected.length,
      resolvedGroups: groups,
    });
    for (const item of mostUsed) {
      if (!selectedIds.has(item.id) && selected.length < limit) {
        selected.push(item);
        selectedIds.add(item.id);
      }
    }
  }
  return selected;
}
