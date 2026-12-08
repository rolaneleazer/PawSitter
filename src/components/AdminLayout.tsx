import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Outlet, Link, useLocation } from "react-router";
import {
  ShieldCheck,
  Settings,
  ScrollText,
  Users,
  Key,
  ShieldAlert,
  LogIn,
  Sparkles,
  CheckCircle2,
  DollarSign,
  Bell,
  Radar,
  Coffee,
  Bot,
  Menu,
  X,
  Server,
  Zap,
  Lock,
  Share2,
  Smartphone,
  FlaskConical,
  Activity,
  Wallet,
  Database,
  Tag,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Cpu,
  MessageSquare,
  TrendingUp,
  FileCode2,
  SlidersHorizontal,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Pencil,
  Eye,
  EyeOff,
  Check,
  RotateCcw,
  Save,
  Newspaper,
  Mail,
} from "lucide-react";
import { cn } from "../lib/utils";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "./ToastContext";
import {
  type AdminSidebarConfig,
  type AdminSidebarIconKey,
  type ResolvedAdminNavGroup,
  type ResolvedAdminNavItem,
  getDefaultAdminSidebarConfig,
  resolveAdminNavGroups,
  sanitizeAdminSidebarConfig,
} from "../lib/adminSidebarConfig";

const SIDEBAR_CACHE_KEY = "pawshield_admin_sidebar_config_v1";

const AdminLayoutNestingContext = createContext(false);

const ICON_MAP: Record<AdminSidebarIconKey, React.ComponentType<{ className?: string }>> = {
  MessageSquare,
  Users,
  Radar,
  CheckCircle2,
  Coffee,
  TrendingUp,
  Wallet,
  Lock,
  Tag,
  Share2,
  Activity,
  Search,
  DollarSign,
  Settings,
  Sparkles,
  Key,
  FileCode2,
  ShieldCheck,
  Cpu,
  Bot,
  Smartphone,
  FlaskConical,
  Zap,
  Database,
  Server,
  Bell,
  ScrollText,
  Newspaper,
  Mail,
};

interface AdminLayoutProps {
  children?: React.ReactNode;
  activeNav?: string;
}

type DragPayload =
  | { type: "group"; groupId: string }
  | { type: "item"; itemId: string; fromGroupId: string };

function readCachedSidebarConfig(): AdminSidebarConfig {
  try {
    const raw = localStorage.getItem(SIDEBAR_CACHE_KEY);
    if (!raw) return getDefaultAdminSidebarConfig();
    return sanitizeAdminSidebarConfig(JSON.parse(raw));
  } catch {
    return getDefaultAdminSidebarConfig();
  }
}

function writeCachedSidebarConfig(config: AdminSidebarConfig) {
  try {
    localStorage.setItem(SIDEBAR_CACHE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

function reorderList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function AdminLayout(props: AdminLayoutProps = {}) {
  const isAlreadyInsideAdminLayout = useContext(AdminLayoutNestingContext);
  if (isAlreadyInsideAdminLayout) {
    return <>{props.children || <Outlet />}</>;
  }
  return (
    <AdminLayoutNestingContext.Provider value={true}>
      <AdminLayoutShell {...props} />
    </AdminLayoutNestingContext.Provider>
  );
}

function AdminLayoutShell({ children }: AdminLayoutProps = {}) {
  const location = useLocation();
  const { user, dbUser, loading, login, updateMyRole } = useAuth();
  const { toast } = useToast();

  const [upgrading, setUpgrading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Saved & draft sidebar customization state
  const [savedConfig, setSavedConfig] = useState<AdminSidebarConfig>(() => readCachedSidebarConfig());
  const [draftConfig, setDraftConfig] = useState<AdminSidebarConfig>(() => readCachedSidebarConfig());
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [resettingConfig, setResettingConfig] = useState(false);

  // Inline rename state
  const [editingTarget, setEditingTarget] = useState<{ type: "group" | "item"; id: string } | null>(null);
  const [editingValue, setEditingValue] = useState("");

  // HTML5 drag-and-drop state
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const getAuthToken = useCallback(async (): Promise<string> => {
    let token = localStorage.getItem("pawshield_token") || "";
    if (user && typeof user.getIdToken === "function") {
      try {
        token = await user.getIdToken();
      } catch {
        // fallback to stored token
      }
    }
    return token;
  }, [user]);

  // Hydrate sidebar config from PostgreSQL once Admin session is ready
  useEffect(() => {
    if (!user || dbUser?.role !== "ADMIN") return;
    let cancelled = false;

    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch("/api/v1/admin/sidebar-config", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.config) {
          const clean = sanitizeAdminSidebarConfig(json.config);
          setSavedConfig(clean);
          setDraftConfig((prev) => (isCustomizing ? prev : clean));
          writeCachedSidebarConfig(clean);
        }
      } catch {
        // keep cached or default layout
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, dbUser?.role, getAuthToken]);

  const activeConfig = isCustomizing ? draftConfig : savedConfig;
  const resolvedGroups: ResolvedAdminNavGroup[] = useMemo(
    () => resolveAdminNavGroups(activeConfig),
    [activeConfig]
  );

  const hiddenCount = savedConfig.hiddenItemIds.length;
  const allNavItems = useMemo(() => resolvedGroups.flatMap((g) => g.items), [resolvedGroups]);
  const currentItem =
    allNavItems.find((item) => location.pathname.startsWith(item.path)) || allNavItems[0];

  const hasUnsavedChanges = useMemo(() => {
    if (!isCustomizing) return false;
    const stripMeta = (c: AdminSidebarConfig) =>
      JSON.stringify({
        groupOrder: c.groupOrder,
        groupLabels: c.groupLabels,
        itemOrderByGroup: c.itemOrderByGroup,
        itemLabels: c.itemLabels,
        hiddenItemIds: c.hiddenItemIds,
      });
    return stripMeta(draftConfig) !== stripMeta(savedConfig);
  }, [isCustomizing, draftConfig, savedConfig]);

  // Enter / exit customize mode
  const enterCustomizeMode = () => {
    setSidebarCollapsed(false);
    setDraftConfig(sanitizeAdminSidebarConfig(savedConfig));
    setEditingTarget(null);
    setEditingValue("");
    setIsCustomizing(true);
  };

  const cancelCustomizeMode = () => {
    setDraftConfig(sanitizeAdminSidebarConfig(savedConfig));
    setEditingTarget(null);
    setEditingValue("");
    setDragPayload(null);
    setDragOverTarget(null);
    setIsCustomizing(false);
  };

  // Commit any in-progress inline rename into a config object
  const applyPendingRename = (baseConfig: AdminSidebarConfig): AdminSidebarConfig => {
    if (!editingTarget) return baseConfig;
    const trimmed = editingValue.replace(/\s+/g, " ").trim().slice(0, 60);
    if (editingTarget.type === "group") {
      const nextLabels = { ...baseConfig.groupLabels };
      if (trimmed) nextLabels[editingTarget.id] = trimmed;
      else delete nextLabels[editingTarget.id];
      return sanitizeAdminSidebarConfig({ ...baseConfig, groupLabels: nextLabels });
    } else {
      const nextLabels = { ...baseConfig.itemLabels };
      if (trimmed) nextLabels[editingTarget.id] = trimmed;
      else delete nextLabels[editingTarget.id];
      return sanitizeAdminSidebarConfig({ ...baseConfig, itemLabels: nextLabels });
    }
  };

  const commitInlineRename = () => {
    if (!editingTarget) return;
    setDraftConfig((prev) => applyPendingRename(prev));
    setEditingTarget(null);
    setEditingValue("");
  };

  const startInlineRename = (type: "group" | "item", id: string, currentDisplay: string) => {
    if (editingTarget) {
      setDraftConfig((prev) => applyPendingRename(prev));
    }
    setEditingTarget({ type, id });
    setEditingValue(currentDisplay);
  };

  // Move group up/down or via drag-and-drop
  const moveGroup = (groupId: string, direction: -1 | 1) => {
    setDraftConfig((prev) => {
      const idx = prev.groupOrder.indexOf(groupId);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= prev.groupOrder.length) return prev;
      return sanitizeAdminSidebarConfig({
        ...prev,
        groupOrder: reorderList(prev.groupOrder, idx, targetIdx),
      });
    });
  };

  const dropGroupOnto = (sourceGroupId: string, targetGroupId: string) => {
    if (sourceGroupId === targetGroupId) return;
    setDraftConfig((prev) => {
      const fromIdx = prev.groupOrder.indexOf(sourceGroupId);
      const toIdx = prev.groupOrder.indexOf(targetGroupId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      return sanitizeAdminSidebarConfig({
        ...prev,
        groupOrder: reorderList(prev.groupOrder, fromIdx, toIdx),
      });
    });
  };

  // Move item up/down within its group
  const moveItem = (groupId: string, itemId: string, direction: -1 | 1) => {
    setDraftConfig((prev) => {
      const list = prev.itemOrderByGroup[groupId] || [];
      const idx = list.indexOf(itemId);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= list.length) return prev;
      return sanitizeAdminSidebarConfig({
        ...prev,
        itemOrderByGroup: {
          ...prev.itemOrderByGroup,
          [groupId]: reorderList(list, idx, targetIdx),
        },
      });
    });
  };

  // Drag-and-drop item within same group OR across groups
  const dropItemOnto = (
    itemId: string,
    fromGroupId: string,
    targetGroupId: string,
    targetItemId?: string
  ) => {
    if (fromGroupId === targetGroupId && itemId === targetItemId) return;
    setDraftConfig((prev) => {
      const nextByGroup: Record<string, string[]> = {};
      for (const gid of prev.groupOrder) {
        nextByGroup[gid] = [...(prev.itemOrderByGroup[gid] || [])];
      }

      const sourceList = nextByGroup[fromGroupId] || [];
      const removeIdx = sourceList.indexOf(itemId);
      if (removeIdx === -1) return prev;
      sourceList.splice(removeIdx, 1);

      const destList = nextByGroup[targetGroupId] || [];
      if (targetItemId) {
        const destIdx = destList.indexOf(targetItemId);
        if (destIdx !== -1) {
          destList.splice(destIdx, 0, itemId);
        } else {
          destList.push(itemId);
        }
      } else {
        destList.push(itemId);
      }

      nextByGroup[fromGroupId] = sourceList;
      nextByGroup[targetGroupId] = destList;

      return sanitizeAdminSidebarConfig({
        ...prev,
        itemOrderByGroup: nextByGroup,
      });
    });
  };

  // Toggle hide / show item
  const toggleItemHidden = (itemId: string) => {
    setDraftConfig((prev) => {
      const exists = prev.hiddenItemIds.includes(itemId);
      const nextHidden = exists
        ? prev.hiddenItemIds.filter((id) => id !== itemId)
        : [...prev.hiddenItemIds, itemId];
      return sanitizeAdminSidebarConfig({
        ...prev,
        hiddenItemIds: nextHidden,
      });
    });
  };

  // Save to PostgreSQL
  const handleSaveSidebarConfig = async () => {
    if (savingConfig) return;
    const finalConfig = applyPendingRename(draftConfig);
    setEditingTarget(null);
    setEditingValue("");
    setSavingConfig(true);

    try {
      const token = await getAuthToken();
      const res = await fetch("/api/v1/admin/sidebar-config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ config: finalConfig }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Save Failed",
          description: json.error || "Could not save your sidebar layout.",
          type: "error",
        });
        return;
      }

      const persisted = sanitizeAdminSidebarConfig(json.config || finalConfig);
      setSavedConfig(persisted);
      setDraftConfig(persisted);
      writeCachedSidebarConfig(persisted);
      setIsCustomizing(false);
      toast({
        title: "Sidebar Layout Saved",
        description: "Your menu order, labels, and visibility preferences are synced across devices.",
        type: "success",
      });
    } catch (err: any) {
      toast({
        title: "Network Error",
        description: err?.message || "Failed to save sidebar layout.",
        type: "error",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  // Reset to factory defaults in PostgreSQL
  const handleResetSidebarConfig = async () => {
    if (resettingConfig) return;
    setResettingConfig(true);
    setEditingTarget(null);
    setEditingValue("");

    try {
      const token = await getAuthToken();
      const res = await fetch("/api/v1/admin/sidebar-config", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      const defaults = sanitizeAdminSidebarConfig(json?.config || getDefaultAdminSidebarConfig());
      setSavedConfig(defaults);
      setDraftConfig(defaults);
      writeCachedSidebarConfig(defaults);
      setIsCustomizing(false);
      toast({
        title: "Sidebar Reset to Default",
        description: "All navigation groups, item names, and visibility were restored.",
        type: "info",
      });
    } catch (err: any) {
      toast({
        title: "Reset Failed",
        description: err?.message || "Could not reset sidebar layout.",
        type: "error",
      });
    } finally {
      setResettingConfig(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full px-4 py-20 flex flex-col items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-slate-900 border-t-transparent rounded-full mb-4" />
        <p className="text-slate-500 text-sm font-medium">Verifying Administrator Access...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-md">
        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Administrator Sign-In</h2>
          <p className="text-sm text-slate-600">
            Please sign in to access the PawShield Platform Admin console.
          </p>
          <button
            onClick={() => login("ADMIN")}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" /> Sign In to Admin Console
          </button>
        </div>
      </div>
    );
  }

  if (dbUser && dbUser.role !== "ADMIN") {
    return (
      <div className="container mx-auto px-4 py-16 max-w-md">
        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Admin Role Required</h2>
          <p className="text-sm text-slate-600">
            Your account (<span className="font-semibold">{user.email}</span>) is currently set as{" "}
            <span className="font-bold text-slate-900">{dbUser.role.replace("_", " ")}</span>.
          </p>
          <button
            disabled={upgrading}
            onClick={async () => {
              setUpgrading(true);
              await updateMyRole("ADMIN");
              setUpgrading(false);
            }}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            {upgrading ? "Promoting..." : "Switch to Admin Role"}
          </button>
          <Link to="/profile" className="block text-xs text-slate-500 hover:text-slate-800 font-medium">
            Manage profile &amp; roles
          </Link>
        </div>
      </div>
    );
  }

  // Reusable customization toolbar rendered inside desktop sidebar or mobile drawer
  const renderCustomizeToolbar = () => (
    <div className="mb-4 p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">Customize Sidebar</span>
        <button
          type="button"
          onClick={handleResetSidebarConfig}
          disabled={resettingConfig || savingConfig}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
          title="Restore default menu order and labels"
        >
          <RotateCcw className="w-3 h-3" />
          <span>{resettingConfig ? "Resetting..." : "Reset"}</span>
        </button>
      </div>
      <p className="text-[11px] text-slate-500 leading-snug">
        Drag or use arrows to reorder groups and items, click pencil to rename, or eye to hide.
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSaveSidebarConfig}
          disabled={savingConfig || resettingConfig}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{savingConfig ? "Saving..." : hasUnsavedChanges ? "Save Layout" : "Save"}</span>
        </button>
        <button
          type="button"
          onClick={cancelCustomizeMode}
          disabled={savingConfig || resettingConfig}
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );

  // Render an individual editable row inside Customize Mode
  const renderEditableItemRow = (
    group: ResolvedAdminNavGroup,
    item: ResolvedAdminNavItem,
    itemIdx: number,
    totalInGroup: number
  ) => {
    const Icon = ICON_MAP[item.iconKey] || ShieldCheck;
    const isEditingThis = editingTarget?.type === "item" && editingTarget.id === item.id;
    const dropKey = `item:${item.id}`;
    const isDropOver = dragOverTarget === dropKey && dragPayload?.type === "item";

    return (
      <div
        key={item.id}
        draggable={!isEditingThis}
        onDragStart={(e) => {
          e.stopPropagation();
          setDragPayload({ type: "item", itemId: item.id, fromGroupId: group.id });
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (dragPayload?.type !== "item") return;
          e.preventDefault();
          e.stopPropagation();
          if (dragOverTarget !== dropKey) setDragOverTarget(dropKey);
        }}
        onDragLeave={() => {
          if (dragOverTarget === dropKey) setDragOverTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOverTarget(null);
          if (dragPayload?.type === "item") {
            dropItemOnto(dragPayload.itemId, dragPayload.fromGroupId, group.id, item.id);
          }
          setDragPayload(null);
        }}
        onDragEnd={() => {
          setDragPayload(null);
          setDragOverTarget(null);
        }}
        className={cn(
          "flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-xs transition-colors",
          isDropOver
            ? "border-teal-500 bg-teal-50/70"
            : item.isHidden
            ? "border-dashed border-slate-200 bg-slate-50/70 opacity-60"
            : "border-slate-200/80 bg-white hover:border-slate-300"
        )}
      >
        <span
          className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
          title="Drag to reorder or move between groups"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </span>

        <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />

        <div className="flex-1 min-w-0">
          {isEditingThis ? (
            <input
              type="text"
              autoFocus
              maxLength={60}
              value={editingValue}
              onChange={(e) => setEditingValue(e.target.value)}
              onBlur={commitInlineRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitInlineRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingTarget(null);
                  setEditingValue("");
                }
              }}
              aria-label={`Rename ${item.defaultName}`}
              className="w-full px-1.5 py-0.5 text-xs font-semibold text-slate-900 bg-white border border-teal-600 rounded-md focus:outline-none"
            />
          ) : (
            <div
              onDoubleClick={() => startInlineRename("item", item.id, item.displayName)}
              className="truncate font-semibold text-slate-800 cursor-text"
              title={`${item.displayName}${item.isRenamed ? ` (Default: ${item.defaultName})` : ""} — double-click to rename`}
            >
              {item.displayName}
              {item.isHidden && (
                <span className="ml-1.5 text-[10px] font-medium text-slate-400">· Hidden</span>
              )}
            </div>
          )}
        </div>

        {/* Precision action buttons */}
        <div className="flex items-center gap-0.5 shrink-0">
          {isEditingThis ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={commitInlineRename}
              className="p-1 rounded-md text-teal-700 hover:bg-teal-50 cursor-pointer"
              title="Apply name"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startInlineRename("item", item.id, item.displayName)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              title="Rename item"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            disabled={itemIdx === 0}
            onClick={() => moveItem(group.id, item.id, -1)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
            title="Move up"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={itemIdx === totalInGroup - 1}
            onClick={() => moveItem(group.id, item.id, 1)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
            title="Move down"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => toggleItemHidden(item.id)}
            className={cn(
              "p-1 rounded-md cursor-pointer",
              item.isHidden
                ? "text-amber-600 hover:bg-amber-50"
                : "text-slate-400 hover:text-slate-800 hover:bg-slate-100"
            )}
            title={item.isHidden ? "Show in sidebar" : "Hide from sidebar"}
          >
            {item.isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    );
  };

  // Render an editable group header + items inside Customize Mode
  const renderEditableGroups = () => (
    <div className="space-y-4">
      {resolvedGroups.map((group, groupIdx) => {
        const isEditingGroup = editingTarget?.type === "group" && editingTarget.id === group.id;
        const groupDropKey = `group:${group.id}`;
        const isGroupDropOver = dragOverTarget === groupDropKey;

        return (
          <div
            key={group.id}
            draggable={!isEditingGroup}
            onDragStart={(e) => {
              if (dragPayload?.type === "item") return;
              setDragPayload({ type: "group", groupId: group.id });
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!dragPayload) return;
              e.preventDefault();
              if (dragOverTarget !== groupDropKey) setDragOverTarget(groupDropKey);
            }}
            onDragLeave={() => {
              if (dragOverTarget === groupDropKey) setDragOverTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverTarget(null);
              if (dragPayload?.type === "group") {
                dropGroupOnto(dragPayload.groupId, group.id);
              } else if (dragPayload?.type === "item") {
                dropItemOnto(dragPayload.itemId, dragPayload.fromGroupId, group.id);
              }
              setDragPayload(null);
            }}
            onDragEnd={() => {
              setDragPayload(null);
              setDragOverTarget(null);
            }}
            className={cn(
              "rounded-2xl p-2 border transition-colors space-y-1.5",
              isGroupDropOver
                ? "border-teal-500 bg-teal-50/40"
                : "border-slate-200/80 bg-slate-50/60"
            )}
          >
            {/* Group Header Row */}
            <div className="flex items-center gap-1 px-1 py-0.5">
              <span
                className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing shrink-0"
                title="Drag group to reorder"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </span>

              <div className="flex-1 min-w-0">
                {isEditingGroup ? (
                  <input
                    type="text"
                    autoFocus
                    maxLength={60}
                    value={editingValue}
                    onChange={(e) => setEditingValue(e.target.value)}
                    onBlur={commitInlineRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitInlineRename();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setEditingTarget(null);
                        setEditingValue("");
                      }
                    }}
                    aria-label={`Rename group ${group.defaultTitle}`}
                    className="w-full px-1.5 py-0.5 text-[11px] font-bold text-slate-900 bg-white border border-teal-600 rounded-md focus:outline-none"
                  />
                ) : (
                  <div
                    onDoubleClick={() => startInlineRename("group", group.id, group.displayTitle)}
                    className="truncate text-[11px] font-bold text-slate-700 cursor-text"
                    title={`${group.displayTitle} — double-click to rename`}
                  >
                    {group.displayTitle}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {isEditingGroup ? (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={commitInlineRename}
                    className="p-1 rounded-md text-teal-700 hover:bg-teal-50 cursor-pointer"
                    title="Apply group title"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startInlineRename("group", group.id, group.displayTitle)}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-white cursor-pointer"
                    title="Rename group"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={groupIdx === 0}
                  onClick={() => moveGroup(group.id, -1)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-white disabled:opacity-25 cursor-pointer"
                  title="Move group up"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={groupIdx === resolvedGroups.length - 1}
                  onClick={() => moveGroup(group.id, 1)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-white disabled:opacity-25 cursor-pointer"
                  title="Move group down"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Editable items inside group */}
            <div className="space-y-1">
              {group.items.length === 0 ? (
                <div className="px-3 py-3 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  Drop an item here
                </div>
              ) : (
                group.items.map((item, idx) =>
                  renderEditableItemRow(group, item, idx, group.items.length)
                )
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-[90vh] bg-slate-50/50 py-4 sm:py-6 w-full">
      <div className="w-full px-3 sm:px-6 lg:px-8 xl:px-10">
        {/* Mobile Top Navigation Header */}
        <div className="md:hidden bg-white border border-slate-200 rounded-2xl p-4 mb-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold shrink-0">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500">Admin Console</div>
                <div className="text-sm font-bold text-slate-900 truncate">
                  {currentItem?.displayName || "Admin"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!mobileMenuOpen) setMobileMenuOpen(true);
                  if (isCustomizing) cancelCustomizeMode();
                  else enterCustomizeMode();
                }}
                className={cn(
                  "p-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
                  isCustomizing
                    ? "bg-teal-700 border-teal-700 text-white"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
                title="Customize Sidebar"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                <span>{mobileMenuOpen ? "Close" : "Modules"}</span>
              </button>
            </div>
          </div>

          {/* Mobile Collapsible Navigation Menu */}
          {mobileMenuOpen && (
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
              {isCustomizing ? (
                <>
                  {renderCustomizeToolbar()}
                  {renderEditableGroups()}
                </>
              ) : (
                resolvedGroups.map((group) => {
                  const visibleItems = group.items.filter((i) => !i.isHidden);
                  if (visibleItems.length === 0) return null;
                  return (
                    <div key={group.id} className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 px-2">
                        {group.displayTitle}
                      </div>
                      <div className="space-y-1">
                        {visibleItems.map((item) => {
                          const Icon = ICON_MAP[item.iconKey] || ShieldCheck;
                          const active = location.pathname.startsWith(item.path);
                          return (
                            <Link
                              key={item.id}
                              to={item.path}
                              onClick={() => setMobileMenuOpen(false)}
                              className={cn(
                                "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-colors",
                                active
                                  ? "bg-slate-900 text-white shadow-sm"
                                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  className={cn(
                                    "w-4 h-4 shrink-0",
                                    active ? "text-amber-400" : "text-slate-400"
                                  )}
                                />
                                <span className="truncate">{item.displayName}</span>
                              </div>
                              {item.badge && (
                                <span
                                  className={cn(
                                    "text-[10px] font-medium whitespace-nowrap shrink-0",
                                    active ? "text-amber-300" : "text-slate-400"
                                  )}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Desktop Layout: Single Sidebar + Maximized Full-Width Canvas */}
        <div className="flex flex-col md:flex-row gap-5 lg:gap-6 items-start w-full">
          {/* Vertical Sidebar with Customize & Collapse Toggles */}
          <aside
            className={cn(
              "hidden md:block shrink-0 bg-white border border-slate-200 rounded-3xl p-4 shadow-sm sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto transition-all duration-200",
              sidebarCollapsed ? "w-20" : isCustomizing ? "w-72 lg:w-80" : "w-64 lg:w-72"
            )}
          >
            {/* Sidebar Header */}
            <div
              className={cn(
                "flex items-center justify-between pb-4 border-b border-slate-100 mb-4",
                sidebarCollapsed && "flex-col gap-2 pb-3"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-bold shadow-sm shrink-0">
                  <ShieldCheck className="w-5 h-5 text-amber-400" />
                </div>
                {!sidebarCollapsed && (
                  <div className="min-w-0">
                    <h1 className="text-sm font-black text-slate-900 leading-tight truncate">
                      Admin Console
                    </h1>
                    <p className="text-[11px] text-slate-400 font-medium truncate">
                      SecOps &amp; Governance
                    </p>
                  </div>
                )}
              </div>

              {/* Customize + Collapse Buttons */}
              <div className={cn("flex items-center gap-1 shrink-0", sidebarCollapsed && "flex-col")}>
                <button
                  type="button"
                  onClick={() => (isCustomizing ? cancelCustomizeMode() : enterCustomizeMode())}
                  className={cn(
                    "p-1.5 rounded-xl transition-colors cursor-pointer",
                    isCustomizing
                      ? "bg-teal-700 text-white hover:bg-teal-800"
                      : "text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                  )}
                  title={isCustomizing ? "Exit Customize Mode" : "Customize Sidebar (Reorder, Rename, Hide)"}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isCustomizing) cancelCustomizeMode();
                    setSidebarCollapsed(!sidebarCollapsed);
                  }}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                  title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4 text-teal-600" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              </div>
            </div>

            {/* Customize Mode Toolbar & Editor OR Normal Navigation */}
            {isCustomizing && !sidebarCollapsed ? (
              <>
                {renderCustomizeToolbar()}
                {renderEditableGroups()}
              </>
            ) : (
              <div className="space-y-5">
                {resolvedGroups.map((group) => {
                  const visibleItems = group.items.filter((i) => !i.isHidden);
                  if (visibleItems.length === 0) return null;

                  return (
                    <div key={group.id} className="space-y-1">
                      {!sidebarCollapsed && (
                        <div className="text-[11px] font-semibold text-slate-500 px-3 py-0.5 truncate">
                          {group.displayTitle}
                        </div>
                      )}
                      <nav className="space-y-0.5">
                        {visibleItems.map((item) => {
                          const Icon = ICON_MAP[item.iconKey] || ShieldCheck;
                          const active = location.pathname.startsWith(item.path);
                          return (
                            <Link
                              key={item.id}
                              to={item.path}
                              title={sidebarCollapsed ? item.displayName : undefined}
                              className={cn(
                                "group flex items-center rounded-2xl text-xs font-bold transition-colors",
                                sidebarCollapsed
                                  ? "justify-center p-2.5"
                                  : "justify-between gap-2 px-3 py-2",
                                active
                                  ? "bg-slate-900 text-white shadow-xs"
                                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              )}
                            >
                              <div
                                className={cn(
                                  "flex items-center min-w-0",
                                  !sidebarCollapsed && "gap-2.5"
                                )}
                              >
                                <Icon
                                  className={cn(
                                    "w-4 h-4 shrink-0 transition-transform group-hover:scale-110",
                                    active
                                      ? "text-amber-400"
                                      : "text-slate-400 group-hover:text-slate-700"
                                  )}
                                />
                                {!sidebarCollapsed && (
                                  <span className="truncate">{item.displayName}</span>
                                )}
                              </div>

                              {!sidebarCollapsed && item.badge && (
                                <span
                                  className={cn(
                                    "text-[10px] font-medium whitespace-nowrap shrink-0",
                                    active ? "text-amber-300" : "text-slate-400"
                                  )}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </nav>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Functional Sidebar Footer */}
            {!sidebarCollapsed && !isCustomizing && (
              <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={enterCustomizeMode}
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-teal-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Customize Menu</span>
                </button>
                {hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={enterCustomizeMode}
                    className="text-[11px] text-slate-400 hover:text-slate-700 tabular-nums cursor-pointer whitespace-nowrap"
                  >
                    {hiddenCount} hidden
                  </button>
                )}
              </div>
            )}
          </aside>

          {/* Maximized Main Content Canvas */}
          <main className="flex-1 min-w-0 w-full">{children || <Outlet />}</main>
        </div>
      </div>
    </div>
  );
}
