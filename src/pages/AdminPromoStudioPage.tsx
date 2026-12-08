import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Filter,
  Image as ImageIcon,
  Loader2,
  Mail,
  MousePointerClick,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Sliders,
  Tag,
  Target,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import { PromoPopupCard, PromoTopBanner } from "../components/PromoDisplayRenderer";
import {
  ALL_SERVICE_MODALITIES,
  DEFAULT_PROMO_CREATIVE,
  DEFAULT_PROMO_HERO_IMAGES,
  DEFAULT_PROMO_TRIGGERS,
  type EmailAutomationDashboardPayload,
  type EmailAutomationStep,
  type EmailAutomationTriggerType,
  type PromoAnalyticsSummary,
  type PromoAudience,
  type PromoCampaign,
  type PromoDiscountType,
  type PromoStatus,
} from "../lib/promoMarketingTypes";

type WorkspaceTab = "PROMOS" | "ANALYTICS" | "EMAIL_AUTOMATION";
type EditorSubTab = "RULES" | "CREATIVE" | "TRIGGERS";
type PreviewFormat = "POPUP" | "BANNER" | "PAGE";
type EmailMonitorSubTab = "SEQUENCE" | "SUBSCRIBERS" | "DELIVERIES";

interface AdminPromoStudioPageProps {
  defaultView?: WorkspaceTab;
}

const PUBLIC_ROUTE_OPTIONS = [
  { path: "*", label: "All public pages" },
  { path: "/", label: "Homepage (/)" },
  { path: "/search", label: "Find Sitters (/search)" },
  { path: "/guides", label: "Pet Care Guides (/guides)" },
  { path: "/blog", label: "Blog & News (/blog)" },
  { path: "/about", label: "About Us (/about)" },
  { path: "/offers", label: "Offers Hub (/offers)" },
];

function formatPhp(cents: number): string {
  const pesos = (Number(cents) || 0) / 100;
  return `₱${pesos.toLocaleString("en-PH", {
    minimumFractionDigits: pesos % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(val: string): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function getStateTone(state?: string): string {
  switch (state) {
    case "ACTIVE":
      return "text-emerald-700 bg-emerald-50 border-emerald-200";
    case "EXPIRING_SOON":
      return "text-amber-700 bg-amber-50 border-amber-200";
    case "SCHEDULED":
      return "text-blue-700 bg-blue-50 border-blue-200";
    case "EXPIRED":
    case "EXHAUSTED":
      return "text-rose-700 bg-rose-50 border-rose-200";
    case "PAUSED":
    default:
      return "text-slate-600 bg-slate-100 border-slate-200";
  }
}

function getDeliveryTone(status: string): string {
  switch (status) {
    case "SENT":
      return "text-emerald-700 bg-emerald-50 border-emerald-200";
    case "QUEUED":
      return "text-blue-700 bg-blue-50 border-blue-200";
    case "FAILED":
      return "text-rose-700 bg-rose-50 border-rose-200";
    case "SKIPPED":
    default:
      return "text-slate-600 bg-slate-100 border-slate-200";
  }
}

interface PromoFormState {
  id: number | null;
  code: string;
  slug: string;
  name: string;
  status: PromoStatus;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscountPhp: string;
  minBookingPhp: string;
  eligibleModalities: string[];
  firstBookingOnly: boolean;
  maxTotalUses: string;
  maxUsesPerUser: string;
  startsAtLocal: string;
  expiresAtLocal: string;
  showPopup: boolean;
  showBanner: boolean;
  showLandingPage: boolean;
  autoApplyOnClaim: boolean;
  collectEmailInPopup: boolean;
  creative: typeof DEFAULT_PROMO_CREATIVE;
  triggers: typeof DEFAULT_PROMO_TRIGGERS;
}

function createEmptyPromoForm(): PromoFormState {
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    id: null,
    code: "",
    slug: "",
    name: "",
    status: "ACTIVE",
    discountType: "PERCENTAGE",
    discountValue: 25,
    maxDiscountPhp: "350",
    minBookingPhp: "0",
    eligibleModalities: [],
    firstBookingOnly: true,
    maxTotalUses: "",
    maxUsesPerUser: "1",
    startsAtLocal: toDatetimeLocalValue(now.toISOString()),
    expiresAtLocal: toDatetimeLocalValue(in30Days.toISOString()),
    showPopup: true,
    showBanner: true,
    showLandingPage: true,
    autoApplyOnClaim: true,
    collectEmailInPopup: true,
    creative: { ...DEFAULT_PROMO_CREATIVE },
    triggers: { ...DEFAULT_PROMO_TRIGGERS, allowedRoutes: [...DEFAULT_PROMO_TRIGGERS.allowedRoutes] },
  };
}

function campaignToForm(c: PromoCampaign): PromoFormState {
  return {
    id: c.id,
    code: c.code,
    slug: c.slug,
    name: c.name,
    status: c.status,
    discountType: c.discountType,
    discountValue: c.discountValue,
    maxDiscountPhp: c.maxDiscountPhp != null ? String(c.maxDiscountPhp) : "",
    minBookingPhp: String(c.minBookingPhp ?? 0),
    eligibleModalities: [...(c.eligibleModalities || [])],
    firstBookingOnly: c.firstBookingOnly,
    maxTotalUses: c.maxTotalUses != null ? String(c.maxTotalUses) : "",
    maxUsesPerUser: String(c.maxUsesPerUser ?? 1),
    startsAtLocal: toDatetimeLocalValue(c.startsAt),
    expiresAtLocal: toDatetimeLocalValue(c.expiresAt),
    showPopup: c.showPopup,
    showBanner: c.showBanner,
    showLandingPage: c.showLandingPage,
    autoApplyOnClaim: c.autoApplyOnClaim,
    collectEmailInPopup: c.collectEmailInPopup,
    creative: { ...DEFAULT_PROMO_CREATIVE, ...c.creative },
    triggers: {
      ...DEFAULT_PROMO_TRIGGERS,
      ...c.triggers,
      allowedRoutes: [...(c.triggers?.allowedRoutes || DEFAULT_PROMO_TRIGGERS.allowedRoutes)],
    },
  };
}

interface StepFormState {
  id: number | null;
  title: string;
  triggerType: EmailAutomationTriggerType;
  delayHours: number;
  subjectTemplate: string;
  preheader: string;
  bodyTemplate: string;
  ctaLabel: string;
  ctaPath: string;
  attachedPromoCode: string;
  skipIfBooked: boolean;
  isActive: boolean;
  sortOrder: number;
}

function createEmptyStepForm(defaultPromoCode: string): StepFormState {
  return {
    id: null,
    title: "Return Booking Reminder",
    triggerType: "RETURN_REMINDER",
    delayHours: 72,
    subjectTemplate: "Come back & save with code {{promo_code}} on {{site_name}}",
    preheader: "Verified pet sitters are ready whenever you need care.",
    bodyTemplate:
      "Hi {{name}},\n\nStill looking for a trusted, ID-verified caregiver for your pet? Your exclusive code {{promo_code}} is ready to auto-apply at checkout.\n\nBrowse sitters near you and lock in your dates before this offer expires.",
    ctaLabel: "Find a Sitter Now",
    ctaPath: "/search",
    attachedPromoCode: defaultPromoCode || "PAW50",
    skipIfBooked: true,
    isActive: true,
    sortOrder: 30,
  };
}

function stepToForm(s: EmailAutomationStep): StepFormState {
  return {
    id: s.id,
    title: s.title,
    triggerType: s.triggerType,
    delayHours: s.delayHours,
    subjectTemplate: s.subjectTemplate,
    preheader: s.preheader,
    bodyTemplate: s.bodyTemplate,
    ctaLabel: s.ctaLabel,
    ctaPath: s.ctaPath,
    attachedPromoCode: s.attachedPromoCode,
    skipIfBooked: s.skipIfBooked,
    isActive: s.isActive,
    sortOrder: s.sortOrder,
  };
}

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const maxWidth = 1000;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not supported"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function AdminPromoStudioPage({ defaultView = "PROMOS" }: AdminPromoStudioPageProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(defaultView);

  // Sync tab when navigating between /admin/promos and /admin/email-automation
  useEffect(() => {
    setActiveTab(defaultView);
  }, [defaultView]);

  // Data state
  const [campaigns, setCampaigns] = useState<PromoCampaign[]>([]);
  const [analytics, setAnalytics] = useState<PromoAnalyticsSummary | null>(null);
  const [emailDashboard, setEmailDashboard] = useState<EmailAutomationDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Campaign list filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Campaign Editor Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSubTab, setEditorSubTab] = useState<EditorSubTab>("RULES");
  const [previewFormat, setPreviewFormat] = useState<PreviewFormat>("POPUP");
  const [promoForm, setPromoForm] = useState<PromoFormState>(() => createEmptyPromoForm());
  const [savingPromo, setSavingPromo] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);

  // Delete confirmation modal state (in-app, never window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "PROMO"; id: number; label: string }
    | { kind: "STEP"; id: number; label: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // Email automation monitor state
  const [emailSubTab, setEmailSubTab] = useState<EmailMonitorSubTab>("SEQUENCE");
  const [subSearch, setSubSearch] = useState("");
  const [subStatusFilter, setSubStatusFilter] = useState("ALL");
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState("ALL");
  const [processingQueue, setProcessingQueue] = useState(false);
  const [retryingDeliveryId, setRetryingDeliveryId] = useState<number | null>(null);

  // Step editor modal
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [stepForm, setStepForm] = useState<StepFormState>(() => createEmptyStepForm("PAW50"));
  const [savingStep, setSavingStep] = useState(false);

  // Test email modal
  const [testModalStep, setTestModalStep] = useState<EmailAutomationStep | null>(null);
  const [testEmailAddress, setTestEmailAddress] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const getToken = useCallback(async (): Promise<string> => {
    if (user && typeof user.getIdToken === "function") {
      try {
        const t = await user.getIdToken();
        if (t) return t;
      } catch {
        // fallback below
      }
    }
    return localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const loadAllData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const token = await getToken();
        const headers = { Authorization: `Bearer ${token}` };
        const [promosRes, analyticsRes, emailRes] = await Promise.all([
          fetch("/api/v1/admin/promos", { headers }),
          fetch("/api/v1/admin/promos/analytics", { headers }),
          fetch("/api/v1/admin/promos/email-automation/dashboard", { headers }),
        ]);

        if (promosRes.ok) {
          const pj = await promosRes.json();
          setCampaigns(Array.isArray(pj.campaigns) ? pj.campaigns : []);
        }
        if (analyticsRes.ok) {
          const aj = await analyticsRes.json();
          setAnalytics(aj);
        }
        if (emailRes.ok) {
          const ej = await emailRes.json();
          setEmailDashboard(ej);
        }
      } catch (err: any) {
        toast({
          title: "Could not load marketing workspace",
          description: err?.message || "Please try refreshing.",
          type: "error",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken, toast]
  );

  useEffect(() => {
    loadAllData(false);
  }, [loadAllData]);

  // Filtered campaigns
  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      const state = c.computedState || c.status;
      if (statusFilter !== "ALL") {
        if (statusFilter === "ACTIVE" && state !== "ACTIVE" && state !== "EXPIRING_SOON") {
          return false;
        }
        if (statusFilter !== "ACTIVE" && state !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q)
      );
    });
  }, [campaigns, searchQuery, statusFilter]);

  const filteredSubscribers = useMemo(() => {
    const list = emailDashboard?.subscribers || [];
    const q = subSearch.trim().toLowerCase();
    return list.filter((s) => {
      if (subStatusFilter !== "ALL" && s.status !== subStatusFilter) return false;
      if (!q) return true;
      return (
        s.email.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.promoCodeClaimed.toLowerCase().includes(q)
      );
    });
  }, [emailDashboard?.subscribers, subSearch, subStatusFilter]);

  const filteredDeliveries = useMemo(() => {
    const list = emailDashboard?.deliveries || [];
    if (deliveryStatusFilter === "ALL") return list;
    return list.filter((d) => d.status === deliveryStatusFilter);
  }, [emailDashboard?.deliveries, deliveryStatusFilter]);

  // --- PROMO CAMPAIGN HANDLERS ---
  const openNewPromo = () => {
    setPromoForm(createEmptyPromoForm());
    setEditorSubTab("RULES");
    setPreviewFormat("POPUP");
    setEditorOpen(true);
  };

  const openEditPromo = (campaign: PromoCampaign) => {
    setPromoForm(campaignToForm(campaign));
    setEditorSubTab("RULES");
    setPreviewFormat("POPUP");
    setEditorOpen(true);
  };

  const applyExpiryPreset = (days: number | null) => {
    if (days === null) {
      setPromoForm((prev) => ({ ...prev, expiresAtLocal: "" }));
      return;
    }
    const base = promoForm.startsAtLocal ? new Date(promoForm.startsAtLocal) : new Date();
    const startMs = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
    const target = new Date(startMs + days * 24 * 60 * 60 * 1000);
    setPromoForm((prev) => ({ ...prev, expiresAtLocal: toDatetimeLocalValue(target.toISOString()) }));
  };

  const handleHeroFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Invalid image", description: "Please select a PNG, JPG, or WebP image.", type: "error" });
      return;
    }
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPromoForm((prev) => ({
        ...prev,
        creative: { ...prev.creative, heroImageUrl: dataUrl },
      }));
      toast({ title: "Image uploaded", description: "Popup & promo hero image updated in preview.", type: "success" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err?.message || "Could not process image.", type: "error" });
    } finally {
      setUploadingImage(false);
      if (heroFileInputRef.current) heroFileInputRef.current.value = "";
    }
  };

  const toggleModality = (modality: string) => {
    setPromoForm((prev) => {
      const exists = prev.eligibleModalities.includes(modality);
      return {
        ...prev,
        eligibleModalities: exists
          ? prev.eligibleModalities.filter((m) => m !== modality)
          : [...prev.eligibleModalities, modality],
      };
    });
  };

  const toggleAllowedRoute = (routePath: string) => {
    setPromoForm((prev) => {
      if (routePath === "*") {
        return {
          ...prev,
          triggers: {
            ...prev.triggers,
            allowedRoutes: prev.triggers.allowedRoutes.includes("*") ? ["/"] : ["*"],
          },
        };
      }
      const withoutWildcard = prev.triggers.allowedRoutes.filter((r) => r !== "*");
      const exists = withoutWildcard.includes(routePath);
      const next = exists ? withoutWildcard.filter((r) => r !== routePath) : [...withoutWildcard, routePath];
      return {
        ...prev,
        triggers: {
          ...prev.triggers,
          allowedRoutes: next.length > 0 ? next : ["/"],
        },
      };
    });
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = promoForm.code.trim().toUpperCase();
    if (!cleanedCode || cleanedCode.length < 3) {
      toast({ title: "Promo code required", description: "Enter a code with at least 3 characters.", type: "error" });
      return;
    }
    if (!promoForm.name.trim()) {
      toast({ title: "Campaign name required", description: "Enter a campaign title for tracking.", type: "error" });
      return;
    }

    setSavingPromo(true);
    try {
      const token = await getToken();
      const payload = {
        code: cleanedCode,
        slug: promoForm.slug.trim() || undefined,
        name: promoForm.name.trim(),
        status: promoForm.status,
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue) || 0,
        maxDiscountPhp:
          promoForm.discountType === "PERCENTAGE" && promoForm.maxDiscountPhp.trim() !== ""
            ? Number(promoForm.maxDiscountPhp)
            : null,
        minBookingPhp: Number(promoForm.minBookingPhp) || 0,
        eligibleModalities: promoForm.eligibleModalities,
        firstBookingOnly: promoForm.firstBookingOnly,
        maxTotalUses: promoForm.maxTotalUses.trim() !== "" ? Number(promoForm.maxTotalUses) : null,
        maxUsesPerUser: Math.max(1, Number(promoForm.maxUsesPerUser) || 1),
        startsAt: fromDatetimeLocalValue(promoForm.startsAtLocal) || new Date().toISOString(),
        expiresAt: fromDatetimeLocalValue(promoForm.expiresAtLocal),
        showPopup: promoForm.showPopup,
        showBanner: promoForm.showBanner,
        showLandingPage: promoForm.showLandingPage,
        autoApplyOnClaim: promoForm.autoApplyOnClaim,
        collectEmailInPopup: promoForm.collectEmailInPopup,
        creative: promoForm.creative,
        triggers: promoForm.triggers,
      };

      const isEdit = promoForm.id != null;
      const url = isEdit ? `/api/v1/admin/promos/${promoForm.id}` : "/api/v1/admin/promos";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Save failed", description: json?.error || "Could not save campaign.", type: "error" });
        return;
      }

      toast({
        title: isEdit ? "Campaign updated" : "Campaign published",
        description: `${json.campaign?.code || cleanedCode} is now live according to its schedule.`,
        type: "success",
      });
      setEditorOpen(false);
      await loadAllData(true);
    } catch (err: any) {
      toast({ title: "Network error", description: err?.message || "Unable to save campaign.", type: "error" });
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromoStatus = async (campaign: PromoCampaign) => {
    const nextStatus: PromoStatus = campaign.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/promos/${campaign.id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Status update failed", description: json?.error || "Try again.", type: "error" });
        return;
      }
      toast({
        title: nextStatus === "ACTIVE" ? "Campaign resumed" : "Campaign paused",
        description: `${campaign.code} status set to ${nextStatus}.`,
        type: "success",
      });
      await loadAllData(true);
    } catch {
      toast({ title: "Network error", description: "Could not change status.", type: "error" });
    }
  };

  const handleCopyOfferLink = async (campaign: PromoCampaign) => {
    const url = `${window.location.origin}/offers/${campaign.slug}?promo=${encodeURIComponent(campaign.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Promo link copied", description: url, type: "success" });
    } catch {
      toast({ title: "Link ready", description: url, type: "info" });
    }
  };

  // --- EMAIL AUTOMATION HANDLERS ---
  const openNewStepModal = () => {
    const firstActiveCode = campaigns.find((c) => c.status === "ACTIVE")?.code || "PAW50";
    setStepForm(createEmptyStepForm(firstActiveCode));
    setStepModalOpen(true);
  };

  const openEditStepModal = (step: EmailAutomationStep) => {
    setStepForm(stepToForm(step));
    setStepModalOpen(true);
  };

  const handleSaveStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepForm.title.trim() || !stepForm.subjectTemplate.trim() || !stepForm.bodyTemplate.trim()) {
      toast({ title: "Missing fields", description: "Title, subject, and body template are required.", type: "error" });
      return;
    }
    setSavingStep(true);
    try {
      const token = await getToken();
      const isEdit = stepForm.id != null;
      const url = isEdit
        ? `/api/v1/admin/promos/email-automation/steps/${stepForm.id}`
        : "/api/v1/admin/promos/email-automation/steps";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: stepForm.title.trim(),
          triggerType: stepForm.triggerType,
          delayHours: stepForm.triggerType === "INSTANT_WELCOME" ? 0 : Math.max(1, Number(stepForm.delayHours) || 24),
          subjectTemplate: stepForm.subjectTemplate.trim(),
          preheader: stepForm.preheader.trim(),
          bodyTemplate: stepForm.bodyTemplate.trim(),
          ctaLabel: stepForm.ctaLabel.trim() || "Browse Sitters",
          ctaPath: stepForm.ctaPath.trim() || "/search",
          attachedPromoCode: stepForm.attachedPromoCode.trim().toUpperCase(),
          skipIfBooked: stepForm.skipIfBooked,
          isActive: stepForm.isActive,
          sortOrder: Number(stepForm.sortOrder) || 10,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Save failed", description: json?.error || "Could not save email step.", type: "error" });
        return;
      }
      toast({
        title: isEdit ? "Automation step updated" : "Automation step created",
        description: `"${stepForm.title}" is saved to the return email workflow.`,
        type: "success",
      });
      setStepModalOpen(false);
      await loadAllData(true);
    } catch (err: any) {
      toast({ title: "Network error", description: err?.message || "Could not save step.", type: "error" });
    } finally {
      setSavingStep(false);
    }
  };

  const handleToggleStepActive = async (step: EmailAutomationStep) => {
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/promos/email-automation/steps/${step.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !step.isActive }),
      });
      if (!res.ok) throw new Error("Failed");
      toast({
        title: !step.isActive ? "Step enabled" : "Step paused",
        description: `"${step.title}" is now ${!step.isActive ? "active" : "paused"}.`,
        type: "success",
      });
      await loadAllData(true);
    } catch {
      toast({ title: "Update failed", description: "Could not toggle step status.", type: "error" });
    }
  };

  const handleProcessQueueNow = async () => {
    setProcessingQueue(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/promos/email-automation/process-queue", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Queue run failed", description: json?.error || "Try again.", type: "error" });
        return;
      }
      toast({
        title: "Return queue processed",
        description: `Processed ${json.processed || 0} due items: ${json.sent || 0} sent, ${json.skipped || 0} skipped, ${json.failed || 0} failed.`,
        type: "success",
      });
      await loadAllData(true);
    } catch {
      toast({ title: "Network error", description: "Could not process queue.", type: "error" });
    } finally {
      setProcessingQueue(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testModalStep || !testEmailAddress.trim()) return;
    setSendingTest(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/promos/email-automation/test-send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          stepId: testModalStep.id,
          recipientEmail: testEmailAddress.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Test send failed", description: json?.error || "Check Lark Mail SMTP config.", type: "error" });
        return;
      }
      toast({
        title: "Test email sent",
        description: `Dispatched "${testModalStep.title}" to ${testEmailAddress.trim()}.`,
        type: "success",
      });
      setTestModalStep(null);
    } catch {
      toast({ title: "Network error", description: "Could not send test email.", type: "error" });
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetryDelivery = async (deliveryId: number) => {
    setRetryingDeliveryId(deliveryId);
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/promos/email-automation/deliveries/${deliveryId}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast({ title: "Retry failed", description: json?.error || "SMTP delivery still failing.", type: "error" });
      } else {
        toast({ title: "Delivery succeeded", description: "Email has been sent.", type: "success" });
      }
      await loadAllData(true);
    } catch {
      toast({ title: "Network error", description: "Could not retry delivery.", type: "error" });
    } finally {
      setRetryingDeliveryId(null);
    }
  };

  const handleToggleSubscriberStatus = async (subscriberId: number, currentStatus: "SUBSCRIBED" | "UNSUBSCRIBED") => {
    const nextStatus = currentStatus === "SUBSCRIBED" ? "UNSUBSCRIBED" : "SUBSCRIBED";
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/promos/email-automation/subscribers/${subscriberId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed");
      toast({
        title: "Subscriber updated",
        description: `Status changed to ${nextStatus}.`,
        type: "success",
      });
      await loadAllData(true);
    } catch {
      toast({ title: "Update failed", description: "Could not update subscriber status.", type: "error" });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getToken();
      const url =
        deleteTarget.kind === "PROMO"
          ? `/api/v1/admin/promos/${deleteTarget.id}`
          : `/api/v1/admin/promos/email-automation/steps/${deleteTarget.id}`;
      const res = await fetch(url, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Delete failed");
      toast({
        title: deleteTarget.kind === "PROMO" ? "Campaign deleted" : "Sequence step deleted",
        description: `${deleteTarget.label} has been removed.`,
        type: "success",
      });
      setDeleteTarget(null);
      await loadAllData(true);
    } catch {
      toast({ title: "Delete failed", description: "Unable to remove item right now.", type: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const previewCampaignObject = useMemo(
    () => ({
      code: (promoForm.code || "PAW50").toUpperCase(),
      slug: promoForm.slug || "preview-offer",
      collectEmailInPopup: promoForm.collectEmailInPopup,
      autoApplyOnClaim: promoForm.autoApplyOnClaim,
      creative: promoForm.creative,
    }),
    [promoForm]
  );

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-slate-700" />
        <p className="text-sm text-slate-500 font-medium">Loading Promo Studio &amp; Email Automation...</p>
      </div>
    );
  }

  const kpis = analytics?.kpis;
  const emailKpis = emailDashboard?.kpis;

  return (
    <div className="space-y-6">
      {/* Page Header & Workspace Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Promo Studio &amp; Automated Return Marketing
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage checkout promo codes, visual popups &amp; banners, audience triggers, usage analytics, and automated return email sequences.
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => loadAllData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <Link
              to="/offers"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Public Offers</span>
            </Link>
            {activeTab === "EMAIL_AUTOMATION" ? (
              <button
                type="button"
                onClick={openNewStepModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Email Step</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewPromo}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Promo Campaign</span>
              </button>
            )}
          </div>
        </div>

        {/* Top 3 Workspace Tabs */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("PROMOS")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "PROMOS"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Promo Campaigns &amp; Display Studio</span>
            <span className="tabular-nums opacity-75">({campaigns.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ANALYTICS")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "ANALYTICS"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Usage &amp; Conversion Analytics</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("EMAIL_AUTOMATION")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "EMAIL_AUTOMATION"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Return Email Automation &amp; Monitor</span>
            <span className="tabular-nums opacity-75">({emailKpis?.activeSubscribers ?? 0})</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: PROMO CAMPAIGNS & VISUAL STUDIO                                */}
      {/* ===================================================================== */}
      {activeTab === "PROMOS" && (
        <div className="space-y-5">
          {/* Quick Overview KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Active Promos</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpis?.activeCampaignsCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">One code per booking rule enforced</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Total Redemptions</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(kpis?.totalRedemptions ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Includes {kpis?.referralRedemptions ?? 0} referral code uses
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Popup &amp; Banner Claims</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(kpis?.totalClaims ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                From {(kpis?.totalImpressions ?? 0).toLocaleString()} views
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Influenced Revenue</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {formatPhp(kpis?.influencedRevenueCents ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {formatPhp(kpis?.totalDiscountGrantedCents ?? 0)} total discounts granted
              </p>
            </div>
          </div>

          {/* Filter & Table Card */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search promo code, campaign name..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter campaigns by status"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="PAUSED">Paused</option>
                  <option value="EXPIRED">Expired</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Promo Code &amp; Campaign</th>
                    <th className="py-3 px-4">Discount Offer</th>
                    <th className="py-3 px-4">Active Until</th>
                    <th className="py-3 px-4">Placements &amp; Audience</th>
                    <th className="py-3 px-4 text-right">Usage</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredCampaigns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No promo campaigns match your filter. Click <strong>New Promo Campaign</strong> to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredCampaigns.map((c) => {
                      const state = c.computedState || c.status;
                      const discountLabel =
                        c.discountType === "PERCENTAGE"
                          ? `${c.discountValue}% off${c.maxDiscountPhp ? ` (up to ₱${c.maxDiscountPhp})` : ""}`
                          : `₱${c.discountValue} flat off`;
                      const placements = [
                        c.showPopup ? "Popup" : null,
                        c.showBanner ? "Banner" : null,
                        c.showLandingPage ? "Page" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");

                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shrink-0">
                                {c.creative.heroImageUrl ? (
                                  <img
                                    src={c.creative.heroImageUrl}
                                    alt={c.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                                    <Tag className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                    {c.code}
                                  </span>
                                  {c.firstBookingOnly && (
                                    <span className="text-[10px] font-medium text-slate-500">1st booking</span>
                                  )}
                                </div>
                                <p className="font-semibold text-slate-800 truncate mt-1">{c.name}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900 tabular-nums">{discountLabel}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {c.minBookingPhp > 0 ? `Min ₱${c.minBookingPhp}` : "No minimum"}
                              {c.eligibleModalities.length > 0
                                ? ` · ${c.eligibleModalities.length} services`
                                : " · All services"}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-slate-800 tabular-nums">
                              {c.expiresAt ? formatDateTimeShort(c.expiresAt) : "No expiry"}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              Starts {formatDateTimeShort(c.startsAt)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-slate-700">{placements || "Checkout only"}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {c.triggers.audience.replace(/_/g, " ").toLowerCase()} · {c.triggers.delaySeconds}s delay
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums">
                            <span className="font-bold text-slate-900">{c.currentUses}</span>
                            <span className="text-slate-400">
                              {" "}
                              / {c.maxTotalUses != null ? c.maxTotalUses : "∞"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStateTone(
                                state
                              )}`}
                            >
                              {state.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditPromo(c)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                title="Edit campaign, creative & triggers"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTogglePromoStatus(c)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                title={c.status === "ACTIVE" ? "Pause campaign" : "Resume campaign"}
                              >
                                {c.status === "ACTIVE" ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyOfferLink(c)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                title="Copy auto-apply promo URL"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                              {c.showLandingPage && (
                                <Link
                                  to={`/offers/${c.slug}`}
                                  target="_blank"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                  title="Open promo landing page"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: "PROMO", id: c.id, label: c.code })}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete campaign"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: USAGE & CONVERSION ANALYTICS                                   */}
      {/* ===================================================================== */}
      {activeTab === "ANALYTICS" && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Storefront Impressions</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(kpis?.totalImpressions ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {(kpis?.totalClaims ?? 0).toLocaleString()} code claims
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Checkout Redemptions</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(kpis?.totalRedemptions ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Claim-to-booking: {kpis?.claimToBookingRatePct ?? 0}%
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Total Discounts Granted</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {formatPhp(kpis?.totalDiscountGrantedCents ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {kpis?.referralRedemptions ?? 0} via referral codes
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Influenced Booking Revenue</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {formatPhp(kpis?.influencedRevenueCents ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Net revenue after promo savings</p>
            </div>
          </div>

          {/* 14-Day Funnel Trend Chart */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">14-Day Promo Funnel Activity</h2>
                <p className="text-xs text-slate-500">Daily impressions, code claims, and completed checkout redemptions</p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics?.dailySeries || []} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E2E8F0",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="impressions"
                    name="Impressions"
                    stroke="#64748B"
                    fill="#E2E8F0"
                    fillOpacity={0.45}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="claims"
                    name="Claims"
                    stroke="#2563EB"
                    fill="#DBEAFE"
                    fillOpacity={0.6}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="redemptions"
                    name="Redemptions"
                    stroke="#059669"
                    fill="#D1FAE5"
                    fillOpacity={0.7}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-Campaign Funnel Breakdown */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Campaign Funnel Performance</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Campaign</th>
                    <th className="py-3 px-3 text-right">Popup Views</th>
                    <th className="py-3 px-3 text-right">Banner Clicks</th>
                    <th className="py-3 px-3 text-right">Page Views</th>
                    <th className="py-3 px-3 text-right">Claims</th>
                    <th className="py-3 px-3 text-right">Redemptions</th>
                    <th className="py-3 px-3 text-right">Conv. Rate</th>
                    <th className="py-3 px-4 text-right">Discount</th>
                    <th className="py-3 px-4 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {(analytics?.campaignBreakdown || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No campaign analytics recorded yet.
                      </td>
                    </tr>
                  ) : (
                    (analytics?.campaignBreakdown || []).map((row) => (
                      <tr key={row.campaignId} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-slate-900">{row.code}</span>
                          <p className="text-[11px] text-slate-500">{row.name}</p>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-700">{row.impressions}</td>
                        <td className="py-3 px-3 text-right text-slate-700">{row.bannerClicks}</td>
                        <td className="py-3 px-3 text-right text-slate-700">{row.pageViews}</td>
                        <td className="py-3 px-3 text-right font-semibold text-blue-700">{row.claims}</td>
                        <td className="py-3 px-3 text-right font-bold text-emerald-700">{row.redemptions}</td>
                        <td className="py-3 px-3 text-right font-semibold text-slate-800">
                          {row.conversionRatePct}%
                        </td>
                        <td className="py-3 px-4 text-right text-rose-700">{formatPhp(row.totalDiscountCents)}</td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900">
                          {formatPhp(row.influencedRevenueCents)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Checkout Redemptions Ledger */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Recent Checkout Redemptions (Promo &amp; Referral)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Code Used</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-3 text-right">Booking #</th>
                    <th className="py-3 px-3 text-right">Original</th>
                    <th className="py-3 px-3 text-right">Discount</th>
                    <th className="py-3 px-4 text-right">Final Paid</th>
                    <th className="py-3 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {(analytics?.recentRedemptions || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        No checkout promo or referral code redemptions yet.
                      </td>
                    </tr>
                  ) : (
                    (analytics?.recentRedemptions || []).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{r.codeUsed}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${
                              r.codeType === "REFERRAL"
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {r.codeType}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-800">{r.userName}</p>
                          <p className="text-[11px] text-slate-400">{r.userEmail}</p>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600">{r.bookingId ? `#${r.bookingId}` : "—"}</td>
                        <td className="py-3 px-3 text-right text-slate-500">{formatPhp(r.originalTotalCents)}</td>
                        <td className="py-3 px-3 text-right font-semibold text-emerald-700">
                          -{formatPhp(r.discountCents)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {formatPhp(r.finalTotalCents)}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{formatDateTimeShort(r.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: AUTOMATED RETURN EMAIL MARKETING & DELIVERY MONITOR            */}
      {/* ===================================================================== */}
      {activeTab === "EMAIL_AUTOMATION" && (
        <div className="space-y-5">
          {/* SMTP Connection Status Strip */}
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              emailDashboard?.smtpReady
                ? "bg-emerald-50/60 border-emerald-200 text-emerald-950"
                : "bg-amber-50/70 border-amber-200 text-amber-950"
            }`}
          >
            <div className="flex items-start sm:items-center gap-3">
              {emailDashboard?.smtpReady ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div className="text-xs">
                <p className="font-bold">
                  {emailDashboard?.smtpReady
                    ? `Global Lark Mail SMTP Active (${emailDashboard.smtpUserEmail})`
                    : "Lark Mail SMTP Credentials Not Yet Configured"}
                </p>
                <p className="opacity-80 mt-0.5">
                  {emailDashboard?.smtpReady
                    ? "Instant welcome emails dispatch immediately on subscription; scheduled return reminders process automatically every 5 minutes."
                    : "Subscribers and queues are still captured safely in PostgreSQL. Configure Lark Mail in Environment Hub to deliver live emails."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!emailDashboard?.smtpReady && (
                <Link
                  to="/admin/environment?service=lark-mail"
                  className="px-3 py-1.5 rounded-xl bg-amber-900 text-white text-xs font-semibold whitespace-nowrap hover:bg-amber-800"
                >
                  Configure Lark Mail
                </Link>
              )}
              <button
                type="button"
                onClick={handleProcessQueueNow}
                disabled={processingQueue}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                {processingQueue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Run Due Queue Now</span>
              </button>
            </div>
          </div>

          {/* Email Automation KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Active Subscribers</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(emailKpis?.activeSubscribers ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {emailKpis?.totalSubscribers ?? 0} total · {emailKpis?.unsubscribedCount ?? 0} unsubscribed
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Emails Delivered</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {(emailKpis?.totalEmailsSent ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Delivery success rate: {emailKpis?.deliveryRatePct ?? 100}%
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Queued Return Reminders</p>
              <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                {(emailKpis?.queuedEmails ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {emailKpis?.failedEmails ?? 0} failed awaiting retry
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Return Clicks &amp; Conversions</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {(emailKpis?.totalClicks ?? 0).toLocaleString()} clicks
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                CTR {emailKpis?.clickThroughRatePct ?? 0}% · {emailKpis?.convertedSubscribers ?? 0} booked
              </p>
            </div>
          </div>

          {/* Sub-Tab Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 pt-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEmailSubTab("SEQUENCE")}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    emailSubTab === "SEQUENCE"
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Automated Sequence Steps ({emailDashboard?.steps.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setEmailSubTab("SUBSCRIBERS")}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    emailSubTab === "SUBSCRIBERS"
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Subscribers ({emailDashboard?.subscribers.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setEmailSubTab("DELIVERIES")}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    emailSubTab === "DELIVERIES"
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Delivery &amp; Click Log ({emailDashboard?.deliveries.length ?? 0})
                </button>
              </div>
            </div>

            {/* SUB-TAB A: SEQUENCE STEPS */}
            {emailSubTab === "SEQUENCE" && (
              <div className="p-4 sm:p-5 space-y-3">
                {(emailDashboard?.steps || []).map((step) => (
                  <div
                    key={step.id}
                    className="border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            step.triggerType === "INSTANT_WELCOME"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-blue-50 text-blue-700 border-blue-200"
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {step.triggerType === "INSTANT_WELCOME"
                            ? "Instant Welcome (0h)"
                            : `Return Reminder (+${step.delayHours}h)`}
                        </span>
                        {step.attachedPromoCode && (
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                            {step.attachedPromoCode}
                          </span>
                        )}
                        {step.skipIfBooked && (
                          <span className="text-[11px] text-slate-500">Auto-skip if booked</span>
                        )}
                        {!step.isActive && (
                          <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            Paused
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">{step.title}</h3>
                      <p className="text-xs text-slate-600 truncate">
                        <strong className="text-slate-700">Subject:</strong> {step.subjectTemplate}
                      </p>
                      <div className="flex items-center gap-4 text-[11px] text-slate-500 pt-1 tabular-nums">
                        <span>Sent: <strong className="text-slate-900">{step.sentCount ?? 0}</strong></span>
                        <span>Queued: <strong className="text-blue-700">{step.queuedCount ?? 0}</strong></span>
                        <span>Clicks: <strong className="text-emerald-700">{step.clickedCount ?? 0}</strong></span>
                        {(step.failedCount ?? 0) > 0 && (
                          <span>Failed: <strong className="text-rose-600">{step.failedCount}</strong></span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setTestModalStep(step);
                          setTestEmailAddress(user?.email || "");
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Test</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditStepModal(step)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStepActive(step)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                        title={step.isActive ? "Pause step" : "Activate step"}
                      >
                        {step.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: "STEP", id: step.id, label: step.title })}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-400 cursor-pointer"
                        title="Delete step"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* SUB-TAB B: SUBSCRIBERS DIRECTORY */}
            {emailSubTab === "SUBSCRIBERS" && (
              <div>
                <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={subSearch}
                      onChange={(e) => setSubSearch(e.target.value)}
                      placeholder="Search subscriber email, name, or code..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none"
                    />
                  </div>
                  <select
                    value={subStatusFilter}
                    onChange={(e) => setSubStatusFilter(e.target.value)}
                    aria-label="Filter subscribers by status"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white"
                  >
                    <option value="ALL">All Subscribers</option>
                    <option value="SUBSCRIBED">Subscribed</option>
                    <option value="UNSUBSCRIBED">Unsubscribed</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Subscriber</th>
                        <th className="py-3 px-4">Capture Source</th>
                        <th className="py-3 px-4">Promo Claimed</th>
                        <th className="py-3 px-3 text-right">Emails Sent</th>
                        <th className="py-3 px-3 text-right">Clicks</th>
                        <th className="py-3 px-4">Booking Status</th>
                        <th className="py-3 px-4">Subscription</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {filteredSubscribers.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-slate-400">
                            No subscribers captured yet. Visitors can subscribe via the promo popup, footer form, or /offers page.
                          </td>
                        </tr>
                      ) : (
                        filteredSubscribers.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{s.email}</p>
                              <p className="text-[11px] text-slate-400">
                                {s.name || "Guest"} · Joined {formatDateTimeShort(s.createdAt)}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-slate-600">{s.source.replace(/_/g, " ")}</td>
                            <td className="py-3 px-4">
                              {s.promoCodeClaimed ? (
                                <span className="font-mono font-bold text-slate-800">{s.promoCodeClaimed}</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold text-slate-800">{s.emailsSentCount}</td>
                            <td className="py-3 px-3 text-right font-semibold text-emerald-700">{s.totalClicks}</td>
                            <td className="py-3 px-4">
                              {s.convertedBookingId ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Booked #{s.convertedBookingId}
                                </span>
                              ) : (
                                <span className="text-slate-400">Not booked yet</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                  s.status === "SUBSCRIBED"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                                }`}
                              >
                                {s.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSubscriberStatus(s.id, s.status)}
                                className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                              >
                                {s.status === "SUBSCRIBED" ? "Unsubscribe" : "Re-subscribe"}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB C: DELIVERY & CLICK LOG */}
            {emailSubTab === "DELIVERIES" && (
              <div>
                <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    Real-time audit log of every welcome email, queued reminder, click-back event, and SMTP status.
                  </p>
                  <select
                    value={deliveryStatusFilter}
                    onChange={(e) => setDeliveryStatusFilter(e.target.value)}
                    aria-label="Filter deliveries by status"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="SENT">Sent</option>
                    <option value="QUEUED">Queued</option>
                    <option value="FAILED">Failed</option>
                    <option value="SKIPPED">Skipped</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Step &amp; Recipient</th>
                        <th className="py-3 px-4">Subject &amp; Code</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Scheduled / Sent</th>
                        <th className="py-3 px-3 text-right">Clicks</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {filteredDeliveries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-400">
                            No delivery records match this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredDeliveries.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{d.recipientEmail}</p>
                              <p className="text-[11px] text-slate-500">{d.stepTitle}</p>
                            </td>
                            <td className="py-3 px-4 max-w-xs">
                              <p className="text-slate-800 truncate">{d.subject}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                {d.promoCode && (
                                  <span className="font-mono text-[10px] font-bold text-slate-600">{d.promoCode}</span>
                                )}
                                {d.errorMessage && (
                                  <span className="text-[11px] text-rose-600 truncate" title={d.errorMessage}>
                                    {d.errorMessage}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${getDeliveryTone(
                                  d.status
                                )}`}
                              >
                                {d.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              <p>{d.sentAt ? formatDateTimeShort(d.sentAt) : formatDateTimeShort(d.scheduledFor)}</p>
                              <p className="text-[10px] text-slate-400">
                                {d.sentAt ? "Sent" : "Scheduled"}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-right">
                              {d.clickCount > 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                  <MousePointerClick className="w-3.5 h-3.5" />
                                  {d.clickCount}
                                </span>
                              ) : (
                                <span className="text-slate-400">0</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {d.status === "FAILED" ? (
                                <button
                                  type="button"
                                  disabled={retryingDeliveryId === d.id}
                                  onClick={() => handleRetryDelivery(d.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {retryingDeliveryId === d.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="w-3 h-3" />
                                  )}
                                  <span>Retry</span>
                                </button>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: PROMO CAMPAIGN BUILDER + LIVE PREVIEW STUDIO                 */}
      {/* ===================================================================== */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white w-full max-w-6xl rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Top Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {promoForm.id ? `Edit Promo: ${promoForm.code}` : "Create Promo Campaign"}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure discount rules, active until schedule, customizable look &amp; feel, and visitor display triggers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                aria-label="Close campaign builder"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Split Body: Left Config Form + Right Live Preview */}
            <form onSubmit={handleSavePromo} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                {/* LEFT COLUMN: 3 Sub-Tabs */}
                <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-slate-100 flex flex-col min-h-0">
                  <div className="px-5 pt-3 border-b border-slate-100 flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditorSubTab("RULES")}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 cursor-pointer ${
                        editorSubTab === "RULES"
                          ? "border-slate-900 text-slate-900"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>1. Discount &amp; Active Until</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorSubTab("CREATIVE")}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 cursor-pointer ${
                        editorSubTab === "CREATIVE"
                          ? "border-slate-900 text-slate-900"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>2. Look &amp; Feel Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorSubTab("TRIGGERS")}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 cursor-pointer ${
                        editorSubTab === "TRIGGERS"
                          ? "border-slate-900 text-slate-900"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Target className="w-3.5 h-3.5" />
                      <span>3. Display Triggers</span>
                    </button>
                  </div>

                  <div className="p-5 overflow-y-auto space-y-5 flex-1">
                    {/* SUB-TAB 1: DISCOUNT & SCHEDULE */}
                    {editorSubTab === "RULES" && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Promo Code *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={24}
                              value={promoForm.code}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                                }))
                              }
                              placeholder="e.g. PAW50"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Campaign Name *
                            </label>
                            <input
                              type="text"
                              required
                              value={promoForm.name}
                              onChange={(e) => setPromoForm((p) => ({ ...p, name: e.target.value }))}
                              placeholder="e.g. Welcome 50% Off First Booking"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Discount Type</label>
                            <select
                              value={promoForm.discountType}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, discountType: e.target.value as PromoDiscountType }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                            >
                              <option value="PERCENTAGE">Percentage (% Off)</option>
                              <option value="FIXED">Fixed Amount (₱ Off)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {promoForm.discountType === "PERCENTAGE" ? "Discount %" : "Discount Amount (₱)"}
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={promoForm.discountType === "PERCENTAGE" ? 95 : 50000}
                              required
                              value={promoForm.discountValue}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, discountValue: Number(e.target.value) || 0 }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {promoForm.discountType === "PERCENTAGE" ? "Max Discount Cap (₱)" : "Status"}
                            </label>
                            {promoForm.discountType === "PERCENTAGE" ? (
                              <input
                                type="number"
                                min={0}
                                value={promoForm.maxDiscountPhp}
                                onChange={(e) => setPromoForm((p) => ({ ...p, maxDiscountPhp: e.target.value }))}
                                placeholder="e.g. 350 (optional)"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                              />
                            ) : (
                              <select
                                value={promoForm.status}
                                onChange={(e) => setPromoForm((p) => ({ ...p, status: e.target.value as PromoStatus }))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                              >
                                <option value="ACTIVE">Active</option>
                                <option value="PAUSED">Paused</option>
                                <option value="ARCHIVED">Archived</option>
                              </select>
                            )}
                          </div>
                        </div>

                        {/* Active Until Schedule */}
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <span className="text-xs font-bold text-slate-900">Schedule &amp; Active Until Window</span>
                            <div className="flex items-center gap-1.5">
                              {[7, 14, 30].map((days) => (
                                <button
                                  key={days}
                                  type="button"
                                  onClick={() => applyExpiryPreset(days)}
                                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-[11px] font-semibold text-slate-700 cursor-pointer"
                                >
                                  +{days}d
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => applyExpiryPreset(null)}
                                className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-[11px] font-semibold text-slate-500 cursor-pointer"
                              >
                                No Expiry
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Starts At</label>
                              <input
                                type="datetime-local"
                                value={promoForm.startsAtLocal}
                                onChange={(e) => setPromoForm((p) => ({ ...p, startsAtLocal: e.target.value }))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Active Until (Expires At)
                              </label>
                              <input
                                type="datetime-local"
                                value={promoForm.expiresAtLocal}
                                onChange={(e) => setPromoForm((p) => ({ ...p, expiresAtLocal: e.target.value }))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Spend, Usage Limits & Eligibility */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Min Booking (₱)</label>
                            <input
                              type="number"
                              min={0}
                              value={promoForm.minBookingPhp}
                              onChange={(e) => setPromoForm((p) => ({ ...p, minBookingPhp: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Max Total Redemptions
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={promoForm.maxTotalUses}
                              onChange={(e) => setPromoForm((p) => ({ ...p, maxTotalUses: e.target.value }))}
                              placeholder="Unlimited"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Uses Per User</label>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={promoForm.maxUsesPerUser}
                              onChange={(e) => setPromoForm((p) => ({ ...p, maxUsesPerUser: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Promo Page Slug (/offers/slug)
                            </label>
                            <input
                              type="text"
                              value={promoForm.slug}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                                }))
                              }
                              placeholder="auto-generated from code"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                            />
                          </div>
                          {promoForm.discountType === "PERCENTAGE" && (
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">Campaign Status</label>
                              <select
                                value={promoForm.status}
                                onChange={(e) => setPromoForm((p) => ({ ...p, status: e.target.value as PromoStatus }))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                              >
                                <option value="ACTIVE">Active</option>
                                <option value="PAUSED">Paused</option>
                                <option value="ARCHIVED">Archived</option>
                              </select>
                            </div>
                          )}
                        </div>

                        {/* Service Modalities + First Booking */}
                        <div className="space-y-2.5 pt-1">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={promoForm.firstBookingOnly}
                              onChange={(e) => setPromoForm((p) => ({ ...p, firstBookingOnly: e.target.checked }))}
                              className="rounded border-slate-300"
                            />
                            <span>New customers only (valid on first completed booking)</span>
                          </label>
                          <div>
                            <p className="text-xs font-semibold text-slate-700 mb-1.5">
                              Eligible Services <span className="font-normal text-slate-400">(leave all unchecked for all services)</span>
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {ALL_SERVICE_MODALITIES.map((m) => {
                                const checked = promoForm.eligibleModalities.includes(m.value);
                                return (
                                  <button
                                    key={m.value}
                                    type="button"
                                    onClick={() => toggleModality(m.value)}
                                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                                      checked
                                        ? "bg-slate-900 text-white border-slate-900"
                                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                    }`}
                                  >
                                    {m.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SUB-TAB 2: LOOK & FEEL STUDIO */}
                    {editorSubTab === "CREATIVE" && (
                      <div className="space-y-4">
                        {/* Placements & Capture Toggles */}
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={promoForm.showPopup}
                              onChange={(e) => setPromoForm((p) => ({ ...p, showPopup: e.target.checked }))}
                            />
                            <span>Popup Modal</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={promoForm.showBanner}
                              onChange={(e) => setPromoForm((p) => ({ ...p, showBanner: e.target.checked }))}
                            />
                            <span>Top Banner</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={promoForm.showLandingPage}
                              onChange={(e) => setPromoForm((p) => ({ ...p, showLandingPage: e.target.checked }))}
                            />
                            <span>Promo Page</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={promoForm.autoApplyOnClaim}
                              onChange={(e) => setPromoForm((p) => ({ ...p, autoApplyOnClaim: e.target.checked }))}
                            />
                            <span>Auto-Apply Code</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={promoForm.collectEmailInPopup}
                              onChange={(e) => setPromoForm((p) => ({ ...p, collectEmailInPopup: e.target.checked }))}
                            />
                            <span>Show Email Capture in Popup (triggers welcome + return emails)</span>
                          </label>
                        </div>

                        {/* Hero Photo Upload / Curated / URL */}
                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-slate-700">
                            Hero Photo (Popup &amp; Promo Page)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={heroFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleHeroFileUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={uploadingImage}
                              onClick={() => heroFileInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              {uploadingImage ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>Upload Photo</span>
                            </button>
                            {DEFAULT_PROMO_HERO_IMAGES.map((preset) => (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() =>
                                  setPromoForm((p) => ({
                                    ...p,
                                    creative: { ...p.creative, heroImageUrl: preset.url },
                                  }))
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer ${
                                  promoForm.creative.heroImageUrl === preset.url
                                    ? "border-slate-900 bg-slate-900 text-white"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                <ImageIcon className="w-3 h-3" />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            value={promoForm.creative.heroImageUrl}
                            onChange={(e) =>
                              setPromoForm((p) => ({
                                ...p,
                                creative: { ...p.creative, heroImageUrl: e.target.value },
                              }))
                            }
                            placeholder="https://... or /src/assets/images/..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>

                        {/* Copy Fields */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Eyebrow Label</label>
                            <input
                              type="text"
                              value={promoForm.creative.eyebrow}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, creative: { ...p.creative, eyebrow: e.target.value } }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Colored Headline Part
                            </label>
                            <input
                              type="text"
                              value={promoForm.creative.headlineHighlight}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  creative: { ...p.creative, headlineHighlight: e.target.value },
                                }))
                              }
                              placeholder="e.g. 50% off"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Main Headline</label>
                            <input
                              type="text"
                              value={promoForm.creative.headlineMain}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  creative: { ...p.creative, headlineMain: e.target.value },
                                }))
                              }
                              placeholder="e.g. your first service"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Offer Description</label>
                          <textarea
                            rows={2}
                            value={promoForm.creative.description}
                            onChange={(e) =>
                              setPromoForm((p) => ({ ...p, creative: { ...p.creative, description: e.target.value } }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Code Strip Note</label>
                            <input
                              type="text"
                              value={promoForm.creative.codeBadgeText}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  creative: { ...p.creative, codeBadgeText: e.target.value },
                                }))
                              }
                              placeholder="auto-applied at checkout"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">CTA Button Text</label>
                            <input
                              type="text"
                              value={promoForm.creative.ctaLabel}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, creative: { ...p.creative, ctaLabel: e.target.value } }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">CTA Destination</label>
                            <input
                              type="text"
                              value={promoForm.creative.ctaUrl}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, creative: { ...p.creative, ctaUrl: e.target.value } }))
                              }
                              placeholder="/search"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Top Banner Copy</label>
                            <input
                              type="text"
                              value={promoForm.creative.bannerText}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, creative: { ...p.creative, bannerText: e.target.value } }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Banner CTA Label</label>
                            <input
                              type="text"
                              value={promoForm.creative.bannerCtaLabel}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  creative: { ...p.creative, bannerCtaLabel: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Accent Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={promoForm.creative.accentColor}
                                onChange={(e) =>
                                  setPromoForm((p) => ({
                                    ...p,
                                    creative: { ...p.creative, accentColor: e.target.value },
                                  }))
                                }
                                className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                              />
                              <input
                                type="text"
                                value={promoForm.creative.accentColor}
                                onChange={(e) =>
                                  setPromoForm((p) => ({
                                    ...p,
                                    creative: { ...p.creative, accentColor: e.target.value },
                                  }))
                                }
                                className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">CTA Button Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={promoForm.creative.ctaColor}
                                onChange={(e) =>
                                  setPromoForm((p) => ({
                                    ...p,
                                    creative: { ...p.creative, ctaColor: e.target.value },
                                  }))
                                }
                                className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                              />
                              <input
                                type="text"
                                value={promoForm.creative.ctaColor}
                                onChange={(e) =>
                                  setPromoForm((p) => ({
                                    ...p,
                                    creative: { ...p.creative, ctaColor: e.target.value },
                                  }))
                                }
                                className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Terms Fine Print</label>
                            <input
                              type="text"
                              value={promoForm.creative.termsText}
                              onChange={(e) =>
                                setPromoForm((p) => ({ ...p, creative: { ...p.creative, termsText: e.target.value } }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SUB-TAB 3: AUDIENCE & DISPLAY TRIGGERS */}
                    {editorSubTab === "TRIGGERS" && (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Target Audience</label>
                          <select
                            value={promoForm.triggers.audience}
                            onChange={(e) =>
                              setPromoForm((p) => ({
                                ...p,
                                triggers: { ...p.triggers, audience: e.target.value as PromoAudience },
                              }))
                            }
                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white font-medium"
                          >
                            <option value="ALL_VISITORS">All Visitors (Guests &amp; Signed-in Members)</option>
                            <option value="NEW_GUESTS">New Visitors Only (Not Signed In)</option>
                            <option value="NEW_REGISTERED_NO_BOOKINGS">
                              New Registered Users (0 Completed Bookings)
                            </option>
                            <option value="RETURNING_USERS">Returning Users (1+ Bookings)</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Time Delay (Seconds)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={300}
                              value={promoForm.triggers.delaySeconds}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  triggers: { ...p.triggers, delaySeconds: Math.max(0, Number(e.target.value) || 0) },
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                            <p className="text-[11px] text-slate-400 mt-1">Wait after page load</p>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Scroll Depth Trigger (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={promoForm.triggers.scrollPercent}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  triggers: {
                                    ...p.triggers,
                                    scrollPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                            <p className="text-[11px] text-slate-400 mt-1">0 = disabled</p>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Cooldown Cap (Days)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={365}
                              value={promoForm.triggers.frequencyDays}
                              onChange={(e) =>
                                setPromoForm((p) => ({
                                  ...p,
                                  triggers: { ...p.triggers, frequencyDays: Math.max(0, Number(e.target.value) || 0) },
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                            />
                            <p className="text-[11px] text-slate-400 mt-1">0 = once per session</p>
                          </div>
                        </div>

                        <label className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-slate-200 bg-slate-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={promoForm.triggers.exitIntent}
                            onChange={(e) =>
                              setPromoForm((p) => ({
                                ...p,
                                triggers: { ...p.triggers, exitIntent: e.target.checked },
                              }))
                            }
                          />
                          <div>
                            <p className="text-xs font-semibold text-slate-900">Enable Desktop Exit-Intent Trigger</p>
                            <p className="text-[11px] text-slate-500">
                              Triggers the popup immediately if a matching visitor moves their cursor toward the browser tab bar.
                            </p>
                          </div>
                        </label>

                        <div>
                          <p className="text-xs font-semibold text-slate-700 mb-2">Show Popup On Pages</p>
                          <div className="flex flex-wrap gap-2">
                            {PUBLIC_ROUTE_OPTIONS.map((rt) => {
                              const selected = promoForm.triggers.allowedRoutes.includes(rt.path);
                              return (
                                <button
                                  key={rt.path}
                                  type="button"
                                  onClick={() => toggleAllowedRoute(rt.path)}
                                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                                    selected
                                      ? "bg-slate-900 text-white border-slate-900"
                                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                  }`}
                                >
                                  {rt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: LIVE INTERACTIVE PREVIEW */}
                <div className="lg:col-span-5 bg-slate-100/80 p-5 flex flex-col min-h-0 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Live Customer Preview</span>
                    </span>
                    <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                      {(["POPUP", "BANNER", "PAGE"] as PreviewFormat[]).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setPreviewFormat(fmt)}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                            previewFormat === fmt
                              ? "bg-slate-900 text-white"
                              : "text-slate-500 hover:text-slate-900"
                          }`}
                        >
                          {fmt === "POPUP" ? "Popup" : fmt === "BANNER" ? "Banner" : "Page"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col justify-center">
                    {previewFormat === "POPUP" && (
                      <PromoPopupCard
                        campaign={previewCampaignObject}
                        isPreview={true}
                        onClaim={() => {}}
                        onClose={() => {}}
                      />
                    )}

                    {previewFormat === "BANNER" && (
                      <div className="space-y-3">
                        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
                          <PromoTopBanner campaign={previewCampaignObject} onClaim={() => {}} onDismiss={() => {}} />
                          <div className="p-6 text-center text-xs text-slate-400">
                            Storefront Header &amp; Page Content Below
                          </div>
                        </div>
                      </div>
                    )}

                    {previewFormat === "PAGE" && (
                      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                        <div className="h-36 w-full bg-slate-200 overflow-hidden">
                          {promoForm.creative.heroImageUrl && (
                            <img
                              src={promoForm.creative.heroImageUrl}
                              alt="Landing page preview"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="p-5 space-y-2.5">
                          <p
                            className="text-[11px] font-extrabold uppercase tracking-wider"
                            style={{ color: promoForm.creative.accentColor }}
                          >
                            {promoForm.creative.eyebrow}
                          </p>
                          <h3 className="text-lg font-extrabold text-slate-900 leading-tight">
                            <span style={{ color: promoForm.creative.accentColor }}>
                              {promoForm.creative.headlineHighlight}{" "}
                            </span>
                            {promoForm.creative.headlineMain}
                          </h3>
                          <p className="text-xs text-slate-600">{promoForm.creative.description}</p>
                          <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                            <span className="font-mono font-bold text-xs text-slate-900">
                              Code: {(promoForm.code || "PAW50").toUpperCase()}
                            </span>
                            <span
                              className="px-3 py-1.5 rounded-full text-[11px] font-bold text-white"
                              style={{ backgroundColor: promoForm.creative.ctaColor }}
                            >
                              {promoForm.creative.ctaLabel || "Get Started"}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Footer Action Bar */}
              <div className="px-6 py-3.5 border-t border-slate-100 bg-white flex items-center justify-between gap-3 shrink-0">
                <p className="text-xs text-slate-500 hidden sm:block">
                  Changes apply immediately to checkout validation and storefront popups/banners.
                </p>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPromo}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {savingPromo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{promoForm.id ? "Save Changes" : "Publish Campaign"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: EMAIL AUTOMATION STEP EDITOR                                 */}
      {/* ===================================================================== */}
      {stepModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {stepForm.id ? "Edit Email Sequence Step" : "Add Automated Email Step"}
                </h2>
                <p className="text-xs text-slate-500">
                  Supports merge variables: <code className="font-mono">{"{{name}}"}</code>,{" "}
                  <code className="font-mono">{"{{promo_code}}"}</code>,{" "}
                  <code className="font-mono">{"{{site_name}}"}</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStepModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStep} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Step Title *</label>
                  <input
                    type="text"
                    required
                    value={stepForm.title}
                    onChange={(e) => setStepForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Trigger Timing</label>
                  <select
                    value={stepForm.triggerType}
                    onChange={(e) =>
                      setStepForm((p) => ({
                        ...p,
                        triggerType: e.target.value as EmailAutomationTriggerType,
                        delayHours: e.target.value === "INSTANT_WELCOME" ? 0 : Math.max(1, p.delayHours || 48),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                  >
                    <option value="INSTANT_WELCOME">Instant Welcome (On Subscribe)</option>
                    <option value="RETURN_REMINDER">Scheduled Return Reminder</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Delay After Subscribe (Hours)</label>
                  <input
                    type="number"
                    min={0}
                    max={720}
                    disabled={stepForm.triggerType === "INSTANT_WELCOME"}
                    value={stepForm.triggerType === "INSTANT_WELCOME" ? 0 : stepForm.delayHours}
                    onChange={(e) => setStepForm((p) => ({ ...p, delayHours: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Attached Promo Code</label>
                  <input
                    type="text"
                    value={stepForm.attachedPromoCode}
                    onChange={(e) =>
                      setStepForm((p) => ({
                        ...p,
                        attachedPromoCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                      }))
                    }
                    placeholder="e.g. PAW50"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sort Order</label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={stepForm.sortOrder}
                    onChange={(e) => setStepForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 10 }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Subject Line *</label>
                <input
                  type="text"
                  required
                  value={stepForm.subjectTemplate}
                  onChange={(e) => setStepForm((p) => ({ ...p, subjectTemplate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Inbox Preheader</label>
                <input
                  type="text"
                  value={stepForm.preheader}
                  onChange={(e) => setStepForm((p) => ({ ...p, preheader: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Body Copy *</label>
                <textarea
                  rows={5}
                  required
                  value={stepForm.bodyTemplate}
                  onChange={(e) => setStepForm((p) => ({ ...p, bodyTemplate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CTA Button Label</label>
                  <input
                    type="text"
                    value={stepForm.ctaLabel}
                    onChange={(e) => setStepForm((p) => ({ ...p, ctaLabel: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Return Destination Path</label>
                  <input
                    type="text"
                    value={stepForm.ctaPath}
                    onChange={(e) => setStepForm((p) => ({ ...p, ctaPath: e.target.value }))}
                    placeholder="/search"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stepForm.skipIfBooked}
                    onChange={(e) => setStepForm((p) => ({ ...p, skipIfBooked: e.target.checked }))}
                  />
                  <span>Auto-skip if subscriber already booked</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stepForm.isActive}
                    onChange={(e) => setStepForm((p) => ({ ...p, isActive: e.target.checked }))}
                  />
                  <span>Active in workflow</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStepModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStep}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {savingStep ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Email Step</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: SEND TEST EMAIL                                              */}
      {/* ===================================================================== */}
      {testModalStep && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Send Test Email</h3>
              <button
                type="button"
                onClick={() => setTestModalStep(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Send a live preview of <strong>{testModalStep.title}</strong> through Global Lark Mail SMTP to verify formatting and tracking links.
            </p>
            <form onSubmit={handleSendTestEmail} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient Email</label>
                <input
                  type="email"
                  required
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTestModalStep(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Send Test</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: IN-APP DELETE CONFIRMATION                                   */}
      {/* ===================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Delete {deleteTarget.kind === "PROMO" ? "Promo Campaign" : "Email Sequence Step"}?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently remove <strong>{deleteTarget.label}</strong>? Historical redemption records will remain intact for financial auditing.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
