import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Globe,
  Inbox,
  Key,
  Lock,
  Mail,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Server,
  Shield,
  Sliders,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useToast } from "../components/ToastContext";
import { useAuth } from "../lib/AuthContext";
import type {
  EnvironmentHubOverviewResponse,
  EnvironmentServiceCard,
  GlobalMailLogItem,
  LarkMailEnvelope,
  LarkMailMessageDetail,
  ServiceConnectionStatus,
  ServiceHealthProbeResult,
} from "../lib/environmentHubTypes";

type LarkSubTab = "config" | "inbox" | "compose" | "logs";

const SERVICE_CATEGORIES = [
  "ALL",
  "Global Mail",
  "Database & Hosting",
  "Analytics & Growth",
  "AI & Automation",
  "Payments & Security",
] as const;

function getServiceIcon(serviceId: string) {
  switch (serviceId) {
    case "lark-mail":
      return Mail;
    case "database":
      return Database;
    case "google-analytics":
      return BarChart3;
    case "google-search-console":
      return Globe;
    case "google-trends":
      return TrendingUp;
    case "live-chat":
      return MessageSquare;
    case "gemini-ai":
      return Bot;
    case "stripe-payments":
      return CreditCard;
    case "platform-host":
      return Shield;
    case "monetization-growth":
      return Sliders;
    default:
      return Server;
  }
}

function StatusIndicator({
  status,
  label,
}: {
  status: ServiceConnectionStatus;
  label: string;
}) {
  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === "warning") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === "disconnected") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

function buildDraftFromService(service: EnvironmentServiceCard | null): Record<string, any> {
  if (!service) return {};
  const draft: Record<string, any> = {};
  for (const field of service.fields) {
    if (field.type === "tags") {
      draft[field.key] = Array.isArray(field.value) ? field.value.join(", ") : String(field.value ?? "");
    } else {
      draft[field.key] = field.value;
    }
  }
  return draft;
}

function formatTimestamp(iso: string) {
  try {
    return new Date(iso).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function AdminEnvironmentPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [overview, setOverview] = useState<EnvironmentHubOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingAll, setRefreshingAll] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    () => searchParams.get("service") || "lark-mail"
  );

  // Editable form draft for active service
  const [draftValues, setDraftValues] = useState<Record<string, any>>({});
  const [savingService, setSavingService] = useState(false);
  const [testingServiceId, setTestingServiceId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showDeployGuide, setShowDeployGuide] = useState(false);

  // Global Lark Mail workspace states
  const [larkTab, setLarkTab] = useState<LarkSubTab>("config");
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testingImap, setTestingImap] = useState(false);
  const [smtpProbeMsg, setSmtpProbeMsg] = useState<{ ok: boolean; text: string; latencyMs: number } | null>(null);
  const [imapProbeMsg, setImapProbeMsg] = useState<{ ok: boolean; text: string; latencyMs: number } | null>(null);

  // Shared IMAP Inbox state
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [inboxMeta, setInboxMeta] = useState<{ mailbox: string; total: number; unseen: number }>({
    mailbox: "INBOX",
    total: 0,
    unseen: 0,
  });
  const [inboxMessages, setInboxMessages] = useState<LarkMailEnvelope[]>([]);
  const [selectedMailUid, setSelectedMailUid] = useState<number | null>(null);
  const [mailDetail, setMailDetail] = useState<LarkMailMessageDetail | null>(null);
  const [loadingMailDetail, setLoadingMailDetail] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  // Compose & Test Send state
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [sendingCompose, setSendingCompose] = useState(false);
  const [sendingQuickTest, setSendingQuickTest] = useState(false);
  const [lastSendFeedback, setLastSendFeedback] = useState<{
    ok: boolean;
    message: string;
    messageId?: string;
  } | null>(null);

  // Delivery Log state
  const [mailLogs, setMailLogs] = useState<GlobalMailLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    let token = localStorage.getItem("pawshield_token") || "";
    if (user && typeof user.getIdToken === "function") {
      try {
        token = await user.getIdToken();
      } catch {
        // fallback to stored token
      }
    }
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [user]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/v1/admin/environment-hub/overview", { headers });
        const json = await res.json();
        if (!res.ok) {
          toast({
            title: "Environment Load Failed",
            description: json.error || "Could not load environment status.",
            type: "error",
          });
          return;
        }
        setOverview(json as EnvironmentHubOverviewResponse);
      } catch (err: any) {
        toast({
          title: "Network Error",
          description: err?.message || "Could not load environment hub.",
          type: "error",
        });
      } finally {
        setLoading(false);
        setRefreshingAll(false);
      }
    },
    [getAuthHeaders, toast]
  );

  useEffect(() => {
    fetchOverview(false);
  }, [fetchOverview]);

  const activeService = useMemo(() => {
    if (!overview?.services?.length) return null;
    return (
      overview.services.find((s) => s.id === selectedServiceId) || overview.services[0]
    );
  }, [overview, selectedServiceId]);

  useEffect(() => {
    if (activeService) {
      setDraftValues(buildDraftFromService(activeService));
      if (activeService.id === "lark-mail" && !composeTo) {
        const notifyField = activeService.fields.find((f) => f.key === "notifyToEmail");
        if (notifyField && typeof notifyField.value === "string") {
          setComposeTo(notifyField.value);
        }
      }
    }
  }, [activeService?.id, overview?.checkedAt]);

  const isDirty = useMemo(() => {
    if (!activeService || activeService.fields.length === 0) return false;
    const baseline = buildDraftFromService(activeService);
    return activeService.fields.some((f) => String(draftValues[f.key] ?? "") !== String(baseline[f.key] ?? ""));
  }, [activeService, draftValues]);

  const filteredServices = useMemo(() => {
    if (!overview?.services) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.services.filter((s) => {
      const catOk = selectedCategory === "ALL" || s.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.fields.some((f) => f.key.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)) ||
        s.secrets.some((sec) => sec.key.toLowerCase().includes(q) || sec.label.toLowerCase().includes(q))
      );
    });
  }, [overview, searchQuery, selectedCategory]);

  const handleSelectService = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setSearchParams({ service: serviceId }, { replace: true });
    if (serviceId === "lark-mail") {
      setLarkTab("config");
    }
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    toast({ title: "Copied", description: `Copied ${label} to clipboard.`, type: "success" });
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleGenerateJwtSecret = () => {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    handleCopy(secret, "JWT_SECRET_GENERATED");
  };

  const handleTestService = async (serviceId: string) => {
    setTestingServiceId(serviceId);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/environment-hub/services/${serviceId}/test`, {
        method: "POST",
        headers,
      });
      const result: ServiceHealthProbeResult = await res.json();
      if (!res.ok) {
        toast({
          title: "Connection Probe Failed",
          description: (result as any)?.error || "Unable to verify service.",
          type: "error",
        });
        return;
      }

      setOverview((prev) => {
        if (!prev) return prev;
        const nextServices = prev.services.map((svc) =>
          svc.id === serviceId
            ? {
                ...svc,
                status: result.status,
                statusLabel: result.statusLabel,
                statusMessage: result.message,
                latencyMs: result.latencyMs,
                checkedAt: result.checkedAt,
              }
            : svc
        );
        const larkSvc = nextServices.find((s) => s.id === "lark-mail");
        return {
          ...prev,
          services: nextServices,
          summary: {
            ...prev.summary,
            connectedCount: nextServices.filter((s) => s.status === "connected").length,
            attentionCount: nextServices.filter((s) => s.status !== "connected").length,
            larkMailStatus: larkSvc?.status || prev.summary.larkMailStatus,
            larkMailLabel: larkSvc?.statusLabel || prev.summary.larkMailLabel,
          },
        };
      });

      toast({
        title: `${result.statusLabel} (${result.latencyMs}ms)`,
        description: result.message,
        type: result.status === "connected" ? "success" : result.status === "warning" ? "info" : "error",
      });
    } catch (err: any) {
      toast({ title: "Probe Error", description: err?.message || "Network error", type: "error" });
    } finally {
      setTestingServiceId(null);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeService || savingService) return;
    setSavingService(true);
    try {
      const payloadValues: Record<string, any> = {};
      for (const f of activeService.fields) {
        const raw = draftValues[f.key];
        if (f.type === "number") {
          payloadValues[f.key] = Number(raw);
        } else if (f.type === "boolean") {
          payloadValues[f.key] = Boolean(raw);
        } else if (f.type === "tags") {
          payloadValues[f.key] = String(raw || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
        } else {
          payloadValues[f.key] = String(raw ?? "");
        }
      }

      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/environment-hub/services/${activeService.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ values: payloadValues }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Save Failed", description: json.error || "Could not save changes.", type: "error" });
        return;
      }
      if (json.overview) {
        setOverview(json.overview);
      }
      toast({
        title: "Settings Updated",
        description: `${activeService.shortName} configuration saved and applied immediately.`,
        type: "success",
      });
    } catch (err: any) {
      toast({ title: "Save Error", description: err?.message || "Network error", type: "error" });
    } finally {
      setSavingService(false);
    }
  };

  // Global Lark Mail specific actions
  const handleTestLarkSmtp = async () => {
    setTestingSmtp(true);
    setSmtpProbeMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/test-smtp", {
        method: "POST",
        headers,
      });
      const json = await res.json();
      setSmtpProbeMsg({
        ok: Boolean(json.connected),
        text: json.connected ? json.message : json.error || json.message || "SMTP check failed.",
        latencyMs: Number(json.latencyMs || 0),
      });
      toast({
        title: json.connected ? "Lark SMTP Connected" : "Lark SMTP Failed",
        description: json.connected ? json.message : json.error || json.message,
        type: json.connected ? "success" : "error",
      });
    } catch (err: any) {
      setSmtpProbeMsg({ ok: false, text: err?.message || "Network error", latencyMs: 0 });
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleTestLarkImap = async () => {
    setTestingImap(true);
    setImapProbeMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/test-imap", {
        method: "POST",
        headers,
      });
      const json = await res.json();
      setImapProbeMsg({
        ok: Boolean(json.connected),
        text: json.connected ? json.message : json.error || json.message || "IMAP check failed.",
        latencyMs: Number(json.latencyMs || 0),
      });
      toast({
        title: json.connected ? "Lark IMAP Connected" : "Lark IMAP Failed",
        description: json.connected ? json.message : json.error || json.message,
        type: json.connected ? "success" : "error",
      });
    } catch (err: any) {
      setImapProbeMsg({ ok: false, text: err?.message || "Network error", latencyMs: 0 });
    } finally {
      setTestingImap(false);
    }
  };

  const fetchLarkInbox = useCallback(async () => {
    setInboxLoading(true);
    setInboxError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/inbox?limit=25", { headers });
      const json = await res.json();
      setInboxMeta({
        mailbox: json.mailbox || "INBOX",
        total: Number(json.totalMessages || 0),
        unseen: Number(json.unseenMessages || 0),
      });
      if (!json.connected && json.error) {
        setInboxError(json.error);
        setInboxMessages([]);
      } else {
        setInboxMessages(Array.isArray(json.messages) ? json.messages : []);
      }
    } catch (err: any) {
      setInboxError(err?.message || "Could not load Lark IMAP inbox.");
    } finally {
      setInboxLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchLarkMailDetail = async (uid: number) => {
    setSelectedMailUid(uid);
    setLoadingMailDetail(true);
    setMailDetail(null);
    setReplyText("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/environment-hub/mail/inbox/${uid}`, { headers });
      const json = await res.json();
      if (json.found && json.message) {
        setMailDetail(json.message);
      } else {
        toast({ title: "Read Error", description: json.error || "Could not open email.", type: "error" });
      }
    } catch (err: any) {
      toast({ title: "Read Error", description: err?.message || "Network error", type: "error" });
    } finally {
      setLoadingMailDetail(false);
    }
  };

  const fetchMailLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/logs?limit=40", { headers });
      const json = await res.json();
      setMailLogs(Array.isArray(json.logs) ? json.logs : []);
    } catch {
      // ignore
    } finally {
      setLoadingLogs(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    if (selectedServiceId === "lark-mail") {
      if (larkTab === "inbox") fetchLarkInbox();
      if (larkTab === "logs") fetchMailLogs();
    }
  }, [selectedServiceId, larkTab, fetchLarkInbox, fetchMailLogs]);

  const handleSendInboxReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailDetail || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const headers = await getAuthHeaders();
      const subject = mailDetail.subject.toLowerCase().startsWith("re:")
        ? mailDetail.subject
        : `Re: ${mailDetail.subject}`;
      const res = await fetch("/api/v1/admin/environment-hub/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          to: mailDetail.replyToEmail || mailDetail.fromEmail,
          subject,
          text: replyText.trim(),
          inReplyTo: mailDetail.messageId || undefined,
          moduleSource: "GLOBAL_INBOX_REPLY",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.sent) {
        toast({ title: "Reply Failed", description: json.error || "Could not send reply.", type: "error" });
        return;
      }
      setReplyText("");
      toast({
        title: "Reply Sent via Lark Mail",
        description: `Delivered to ${mailDetail.replyToEmail || mailDetail.fromEmail}.`,
        type: "success",
      });
      fetchMailLogs();
    } catch (err: any) {
      toast({ title: "Reply Error", description: err?.message || "Network error", type: "error" });
    } finally {
      setSendingReply(false);
    }
  };

  const handleQuickTestEmail = async () => {
    setSendingQuickTest(true);
    setLastSendFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ to: composeTo.trim() || undefined }),
      });
      const json = await res.json();
      setLastSendFeedback({
        ok: Boolean(json.sent),
        message: json.sent
          ? `Test confirmation email dispatched via ${json.smtpHost}.`
          : json.error || "Test email failed.",
        messageId: json.messageId,
      });
      toast({
        title: json.sent ? "Test Email Sent" : "Test Email Failed",
        description: json.sent ? `Message ID: ${json.messageId || "OK"}` : json.error,
        type: json.sent ? "success" : "error",
      });
      fetchMailLogs();
    } catch (err: any) {
      setLastSendFeedback({ ok: false, message: err?.message || "Network error" });
    } finally {
      setSendingQuickTest(false);
    }
  };

  const handleComposeSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeSubject.trim() || !composeBody.trim() || sendingCompose) return;
    setSendingCompose(true);
    setLastSendFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/environment-hub/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          to: composeTo.trim(),
          subject: composeSubject.trim(),
          text: composeBody.trim(),
          moduleSource: "GLOBAL_MAIL_COMPOSER",
        }),
      });
      const json = await res.json();
      setLastSendFeedback({
        ok: Boolean(json.sent),
        message: json.sent
          ? `Email sent to ${composeTo.trim()} via ${json.smtpHost}.`
          : json.error || "Email delivery failed.",
        messageId: json.messageId,
      });
      if (json.sent) {
        setComposeSubject("");
        setComposeBody("");
        fetchMailLogs();
      }
      toast({
        title: json.sent ? "Email Sent" : "Send Failed",
        description: json.sent ? `Sent to ${composeTo.trim()}` : json.error,
        type: json.sent ? "success" : "error",
      });
    } catch (err: any) {
      setLastSendFeedback({ ok: false, message: err?.message || "Network error" });
    } finally {
      setSendingCompose(false);
    }
  };

  const readiness = overview?.deploymentReadiness;
  const summary = overview?.summary;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <span>Environment &amp; API Keys</span>
            <span aria-hidden="true">·</span>
            <span>Global Lark Mail Hub</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              {readiness?.runtime || overview?.environment || "runtime"}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Environment Inspector &amp; Global Lark Mail
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Click any service below to inspect its existing values, update settings anytime, and verify live connectivity. Global Lark Mail (SMTP send &amp; IMAP receive) is shared across Live Chat and all future modules.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setRefreshingAll(true);
              fetchOverview(true);
            }}
            disabled={refreshingAll || loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? "animate-spin" : ""}`} />
            <span>{refreshingAll ? "Checking All..." : "Refresh All Status"}</span>
          </button>
        </div>
      </div>

      {/* 4-Metric KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Services Connected</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {summary?.connectedCount ?? 0}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              / {summary?.totalServices ?? 0}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Verified live on load</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Needs Attention</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
            {summary?.attentionCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Optional or awaiting setup</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Server Secrets Ready</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {summary?.secretsConfiguredCount ?? 0}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              / {summary?.secretsTotalCount ?? 0}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Protected in server env</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Global Lark Mail</div>
          <div className="mt-1.5">
            <StatusIndicator
              status={summary?.larkMailStatus || "unconfigured"}
              label={summary?.larkMailLabel || "Checking..."}
            />
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-1.5 truncate">
            SMTP 465 · IMAP 993
          </div>
        </div>
      </div>

      {/* Master-Detail Two-Pane Workspace */}
      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 flex flex-col items-center justify-center">
          <div className="animate-spin h-8 w-8 border-4 border-slate-900 border-t-transparent rounded-full mb-3" />
          <p className="text-xs font-medium text-slate-500">
            Running live environment &amp; Lark Mail health checks...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT RAIL: Clickable Service Directory */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search services, keys, or host..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {SERVICE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {cat === "ALL" ? "All" : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 max-h-[760px] overflow-y-auto">
              {filteredServices.map((svc) => {
                const Icon = getServiceIcon(svc.id);
                const selected = activeService?.id === svc.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => handleSelectService(svc.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      selected ? "bg-teal-50/60" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            selected
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {svc.shortName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {svc.category}
                            {svc.latencyMs > 0 ? ` · ${svc.latencyMs}ms` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <StatusIndicator status={svc.status} label={svc.statusLabel} />
                      </div>
                    </div>

                    {svc.highlights && svc.highlights.length > 0 && (
                      <div className="mt-2.5 pl-10 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-mono">
                        {svc.highlights.map((h, i) => (
                          <React.Fragment key={h.label}>
                            {i > 0 && <span aria-hidden="true">·</span>}
                            <span className="truncate max-w-[200px]">
                              {h.label}: <span className="text-slate-700">{h.value}</span>
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}

              {filteredServices.length === 0 && (
                <div className="p-8 text-center">
                  <Key className="w-6 h-6 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700">No matching services</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Clear your filter to see all environment modules.
                  </p>
                </div>
              )}
            </div>
          </aside>

          {/* RIGHT PANE: Active Service Inspector */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {activeService ? (
              <>
                {/* Inspector Header */}
                <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{activeService.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeService.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Checked {formatTimestamp(activeService.checkedAt)}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{activeService.name}</h2>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                      {activeService.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeService.setupGuideUrl.startsWith("http") && (
                      <a
                        href={activeService.setupGuideUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                        <span>Docs</span>
                      </a>
                    )}
                    {activeService.canTestLive && (
                      <button
                        type="button"
                        onClick={() => handleTestService(activeService.id)}
                        disabled={testingServiceId === activeService.id}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {testingServiceId === activeService.id ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {testingServiceId === activeService.id
                            ? "Testing..."
                            : activeService.testButtonLabel}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Connection Status Banner */}
                <div
                  className={`px-6 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    activeService.status === "connected"
                      ? "bg-emerald-50/70 text-emerald-950"
                      : activeService.status === "warning"
                      ? "bg-amber-50/70 text-amber-950"
                      : activeService.status === "disconnected"
                      ? "bg-red-50/70 text-red-950"
                      : "bg-slate-50 text-slate-800"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <StatusIndicator
                      status={activeService.status}
                      label={activeService.statusLabel}
                    />
                    <span className="opacity-40" aria-hidden="true">·</span>
                    <span className="leading-relaxed">{activeService.statusMessage}</span>
                  </div>
                  {activeService.latencyMs > 0 && (
                    <span className="font-mono tabular-nums text-[11px] opacity-80 shrink-0">
                      {activeService.latencyMs}ms
                    </span>
                  )}
                </div>

                {/* Global Lark Mail Sub-Navigation Tabs */}
                {activeService.id === "lark-mail" && (
                  <div className="px-6 pt-4 pb-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
                      {(
                        [
                          { id: "config", label: "SMTP & IMAP Setup", icon: Sliders },
                          { id: "inbox", label: "Shared Inbox (IMAP)", icon: Inbox },
                          { id: "compose", label: "Compose & Test", icon: Send },
                          { id: "logs", label: "Delivery Log", icon: Mail },
                        ] as const
                      ).map((tab) => {
                        const TabIcon = tab.icon;
                        const active = larkTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setLarkTab(tab.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <TabIcon className="w-3.5 h-3.5" />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {larkTab === "config" && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleTestLarkSmtp}
                          disabled={testingSmtp}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${testingSmtp ? "animate-spin" : ""}`} />
                          <span>{testingSmtp ? "Testing SMTP..." : "Test SMTP (465)"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleTestLarkImap}
                          disabled={testingImap}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${testingImap ? "animate-spin" : ""}`} />
                          <span>{testingImap ? "Testing IMAP..." : "Test IMAP (993)"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Independent SMTP / IMAP Probe Feedback Strips */}
                {activeService.id === "lark-mail" &&
                  larkTab === "config" &&
                  (smtpProbeMsg || imapProbeMsg) && (
                    <div className="px-6 py-3 border-b border-slate-200 bg-slate-50/40 space-y-1.5 text-xs">
                      {smtpProbeMsg && (
                        <div className="flex items-center justify-between gap-2">
                          <span className={smtpProbeMsg.ok ? "text-emerald-700 font-medium" : "text-red-700 font-medium"}>
                            SMTP Probe: {smtpProbeMsg.text}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            {smtpProbeMsg.latencyMs}ms
                          </span>
                        </div>
                      )}
                      {imapProbeMsg && (
                        <div className="flex items-center justify-between gap-2">
                          <span className={imapProbeMsg.ok ? "text-emerald-700 font-medium" : "text-red-700 font-medium"}>
                            IMAP Probe: {imapProbeMsg.text}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            {imapProbeMsg.latencyMs}ms
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                {/* ======================================================= */}
                {/* LARK MAIL TAB 2: SHARED INBOX (IMAP RECEIVE & REPLY)    */}
                {/* ======================================================= */}
                {activeService.id === "lark-mail" && larkTab === "inbox" ? (
                  <div>
                    <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">
                          Mailbox: <span className="font-mono">{inboxMeta.mailbox}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{inboxMeta.total} total</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-teal-700 font-semibold">
                          {inboxMeta.unseen} unread
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={fetchLarkInbox}
                        disabled={inboxLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? "animate-spin" : ""}`} />
                        <span>{inboxLoading ? "Syncing IMAP..." : "Sync Inbox"}</span>
                      </button>
                    </div>

                    {inboxError ? (
                      <div className="p-8 text-center space-y-2">
                        <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
                        <p className="text-sm font-semibold text-slate-900">IMAP Inbox Not Connected</p>
                        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                          {inboxError}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[420px] divide-y md:divide-y-0 md:divide-x divide-slate-200">
                        {/* Message List */}
                        <div className="md:col-span-5 divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
                          {inboxLoading && inboxMessages.length === 0 ? (
                            <div className="p-8 text-center text-xs text-slate-500">
                              Fetching recent messages from imap.larksuite.com...
                            </div>
                          ) : inboxMessages.length === 0 ? (
                            <div className="p-8 text-center text-xs text-slate-500">
                              No messages found in {inboxMeta.mailbox}.
                            </div>
                          ) : (
                            inboxMessages.map((msg) => {
                              const isSelected = selectedMailUid === msg.uid;
                              return (
                                <button
                                  key={msg.uid}
                                  type="button"
                                  onClick={() => fetchLarkMailDetail(msg.uid)}
                                  className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                                    isSelected ? "bg-teal-50/70" : "hover:bg-slate-50"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`text-xs truncate ${
                                        msg.seen ? "font-medium text-slate-700" : "font-bold text-slate-900"
                                      }`}
                                    >
                                      {msg.fromName}
                                    </span>
                                    <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                                      {formatTimestamp(msg.date)}
                                    </span>
                                  </div>
                                  <div
                                    className={`text-xs mt-0.5 truncate ${
                                      msg.seen ? "text-slate-600" : "font-semibold text-slate-900"
                                    }`}
                                  >
                                    {msg.subject}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                                    {msg.fromEmail}
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>

                        {/* Message Reader & Inline Reply */}
                        <div className="md:col-span-7 flex flex-col">
                          {loadingMailDetail ? (
                            <div className="flex-1 flex items-center justify-center p-10 text-xs text-slate-500">
                              Loading email message...
                            </div>
                          ) : !mailDetail ? (
                            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                              <Inbox className="w-7 h-7 text-slate-300 mb-2" />
                              <p className="text-xs font-semibold text-slate-700">
                                Select an email to read and reply
                              </p>
                              <p className="text-[11px] text-slate-500 mt-1">
                                Incoming emails are rendered safely as plain text and replies send through Lark SMTP.
                              </p>
                            </div>
                          ) : (
                            <>
                              <div className="p-4 border-b border-slate-200 space-y-1">
                                <h3 className="text-sm font-bold text-slate-900">{mailDetail.subject}</h3>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                                  <span>
                                    From:{" "}
                                    <strong className="text-slate-800">{mailDetail.fromName}</strong>{" "}
                                    <span className="font-mono">&lt;{mailDetail.fromEmail}&gt;</span>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {formatTimestamp(mailDetail.date)}
                                  </span>
                                </div>
                              </div>

                              <div className="p-4 flex-1 max-h-[260px] overflow-y-auto bg-slate-50/50 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words font-sans">
                                {mailDetail.textBody}
                              </div>

                              <form
                                onSubmit={handleSendInboxReply}
                                className="p-4 border-t border-slate-200 space-y-2.5 bg-white"
                              >
                                <div className="text-[11px] font-semibold text-slate-600">
                                  Reply to{" "}
                                  <span className="font-mono text-slate-800">
                                    {mailDetail.replyToEmail || mailDetail.fromEmail}
                                  </span>
                                </div>
                                <textarea
                                  rows={3}
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  placeholder="Write your reply via Global Lark Mail..."
                                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 resize-y"
                                />
                                <div className="flex justify-end">
                                  <button
                                    type="submit"
                                    disabled={sendingReply || !replyText.trim()}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    <span>{sendingReply ? "Sending Reply..." : "Send Reply"}</span>
                                  </button>
                                </div>
                              </form>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : activeService.id === "lark-mail" && larkTab === "compose" ? (
                  /* ======================================================= */
                  /* LARK MAIL TAB 3: COMPOSE & QUICK TEST SEND              */
                  /* ======================================================= */
                  <div className="p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Send Email via Global Lark Mail
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Dispatch a live verification test or send an email directly from{" "}
                          <span className="font-mono text-slate-800">
                            {String(draftValues.userEmail || "info@git-stack.org")}
                          </span>
                          .
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleQuickTestEmail}
                        disabled={sendingQuickTest}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{sendingQuickTest ? "Sending Test..." : "Send Quick Test Email"}</span>
                      </button>
                    </div>

                    {lastSendFeedback && (
                      <div
                        className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                          lastSendFeedback.ok
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-red-50 border-red-200 text-red-900"
                        }`}
                      >
                        <span className="font-medium">{lastSendFeedback.message}</span>
                        {lastSendFeedback.messageId && (
                          <span className="font-mono text-[11px] opacity-80">
                            ID: {lastSendFeedback.messageId}
                          </span>
                        )}
                      </div>
                    )}

                    <form onSubmit={handleComposeSend} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Recipient Email (To)
                        </label>
                        <input
                          type="email"
                          required
                          value={composeTo}
                          onChange={(e) => setComposeTo(e.target.value)}
                          placeholder="recipient@example.com"
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Subject
                        </label>
                        <input
                          type="text"
                          required
                          value={composeSubject}
                          onChange={(e) => setComposeSubject(e.target.value)}
                          placeholder="Message subject..."
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Message Body
                        </label>
                        <textarea
                          rows={6}
                          required
                          value={composeBody}
                          onChange={(e) => setComposeBody(e.target.value)}
                          placeholder="Write your message..."
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 resize-y"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={
                            sendingCompose ||
                            !composeTo.trim() ||
                            !composeSubject.trim() ||
                            !composeBody.trim()
                          }
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingCompose ? "Dispatching..." : "Send Email"}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                ) : activeService.id === "lark-mail" && larkTab === "logs" ? (
                  /* ======================================================= */
                  /* LARK MAIL TAB 4: GLOBAL MAIL DELIVERY LOGS              */
                  /* ======================================================= */
                  <div>
                    <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Recent Outbound Dispatches Across Modules
                      </span>
                      <button
                        type="button"
                        onClick={fetchMailLogs}
                        disabled={loadingLogs}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
                        <span>Refresh Log</span>
                      </button>
                    </div>

                    {loadingLogs && mailLogs.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-500">Loading delivery logs...</div>
                    ) : mailLogs.length === 0 ? (
                      <div className="p-10 text-center space-y-1">
                        <Mail className="w-7 h-7 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">No emails dispatched yet</p>
                        <p className="text-[11px] text-slate-500">
                          Live Chat alerts, backoffice email replies, and test messages will appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">Time</th>
                              <th className="py-2.5 px-4 font-semibold">Module</th>
                              <th className="py-2.5 px-4 font-semibold">Recipient &amp; Subject</th>
                              <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {mailLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-slate-50/60">
                                <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                                  {formatTimestamp(log.createdAt)}
                                </td>
                                <td className="py-3 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                  {log.moduleSource}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-900 truncate max-w-[280px]">
                                    {log.subject}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    To: {log.toEmail}
                                  </div>
                                  {log.errorMessage && (
                                    <div className="text-[11px] text-red-600 mt-0.5">{log.errorMessage}</div>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  {log.status === "SENT" ? (
                                    <span className="text-emerald-700 font-semibold">Sent</span>
                                  ) : (
                                    <span className="text-red-700 font-semibold">Failed</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : (
                  /* ======================================================= */
                  /* DEFAULT INSPECTOR VIEW: EDITABLE SETTINGS + SECRETS     */
                  /* ======================================================= */
                  <div className="divide-y divide-slate-200">
                    {/* Editable Existing Values Form */}
                    {activeService.fields.length > 0 && (
                      <form onSubmit={handleSaveService} className="p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Current Configuration Values
                            </h3>
                            <p className="text-xs text-slate-500">
                              View and update live runtime parameters anytime. Changes take effect immediately.
                            </p>
                          </div>
                          {isDirty && (
                            <span className="text-xs font-semibold text-amber-700">
                              Unsaved changes
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {activeService.fields.map((field) => {
                            if (field.type === "boolean") {
                              const checked = Boolean(draftValues[field.key]);
                              return (
                                <label
                                  key={field.key}
                                  className="md:col-span-2 flex items-start justify-between gap-4 py-2.5 px-3.5 rounded-xl bg-slate-50/70 border border-slate-200 cursor-pointer"
                                >
                                  <div className="space-y-0.5">
                                    <div className="text-xs font-semibold text-slate-900">
                                      {field.label}
                                    </div>
                                    {field.helperText && (
                                      <div className="text-[11px] text-slate-500">
                                        {field.helperText}
                                      </div>
                                    )}
                                  </div>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setDraftValues((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.checked,
                                      }))
                                    }
                                    className="mt-0.5 h-4 w-4 accent-slate-900 rounded cursor-pointer shrink-0"
                                  />
                                </label>
                              );
                            }

                            const isFullWidth =
                              field.type === "textarea" ||
                              field.type === "tags" ||
                              field.type === "url";

                            return (
                              <div
                                key={field.key}
                                className={isFullWidth ? "md:col-span-2" : ""}
                              >
                                <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                                  <span>{field.label}</span>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {field.key}
                                  </span>
                                </label>

                                {field.type === "textarea" ? (
                                  <textarea
                                    rows={3}
                                    value={String(draftValues[field.key] ?? "")}
                                    onChange={(e) =>
                                      setDraftValues((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.value,
                                      }))
                                    }
                                    placeholder={field.placeholder}
                                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                                  />
                                ) : (
                                  <input
                                    type={
                                      field.type === "number"
                                        ? "number"
                                        : field.type === "email"
                                        ? "email"
                                        : "text"
                                    }
                                    value={String(draftValues[field.key] ?? "")}
                                    onChange={(e) =>
                                      setDraftValues((prev) => ({
                                        ...prev,
                                        [field.key]:
                                          field.type === "number"
                                            ? e.target.value
                                            : e.target.value,
                                      }))
                                    }
                                    placeholder={field.placeholder}
                                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                                  />
                                )}
                                {field.helperText && (
                                  <p className="text-[11px] text-slate-500 mt-1">
                                    {field.helperText}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-end gap-2.5 pt-2">
                          <button
                            type="button"
                            disabled={!isDirty || savingService}
                            onClick={() => setDraftValues(buildDraftFromService(activeService))}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset</span>
                          </button>
                          <button
                            type="submit"
                            disabled={!isDirty || savingService}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingService ? "Saving..." : "Save Changes"}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Protected Server Secrets Section */}
                    {activeService.secrets.length > 0 && (
                      <div className="pt-6">
                        <div className="px-6 pb-4 space-y-0.5">
                          <h3 className="text-sm font-bold text-slate-900">
                            Protected Server Secrets
                          </h3>
                          <p className="text-xs text-slate-500">
                            Private credentials are read exclusively from server environment variables (<span className="font-mono">Settings → Secrets</span> or Vercel Environment Variables) and never stored in browser state.
                          </p>
                        </div>

                        <div className="divide-y divide-slate-200 border-t border-slate-200">
                          {activeService.secrets.map((sec) => (
                            <div
                              key={sec.key}
                              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-mono font-bold text-slate-900">
                                    {sec.key}
                                  </span>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <span className="font-medium text-slate-700">{sec.label}</span>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  {sec.configured ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                      Configured
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                      {sec.required ? "Missing Secret" : "Optional"}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                  <span className="font-mono text-slate-700">
                                    {sec.maskedPreview || "Not set in process.env"}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{sec.source}</span>
                                </div>
                                <p className="text-[11px] text-slate-500 leading-relaxed">
                                  {sec.hint}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {sec.key === "JWT_SECRET" && (
                                  <button
                                    type="button"
                                    onClick={handleGenerateJwtSecret}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {copiedKey === "JWT_SECRET_GENERATED" ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Shield className="w-3.5 h-3.5" />
                                        <span>Generate Secret</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCopy(sec.key, sec.key)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {copiedKey === sec.key ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                                      <span>Copy Key</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Database Deployment Checklist (Shown under Database Inspector) */}
                    {activeService.id === "database" && readiness && (
                      <div className="pt-6">
                        <div className="px-6 pb-4 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Vercel &amp; Supabase Deployment Checklist
                            </h3>
                            <p className="text-xs text-slate-500">
                              Production readiness status for pooled PostgreSQL and Supabase SDK auto-detection.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowDeployGuide((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{showDeployGuide ? "Hide Guide" : "Deployment Guide"}</span>
                            {showDeployGuide ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
                          <div className="px-6 py-3.5 flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-800">
                              1. Supabase SDK Auto-Detection (@supabase/supabase-js)
                            </span>
                            <span className="font-mono text-emerald-700">Ready in Repo</span>
                          </div>
                          <div className="px-6 py-3.5 flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-800">
                              2. Pooled PostgreSQL URI (POSTGRES_URL / DATABASE_URL)
                            </span>
                            <span
                              className={`font-mono ${
                                readiness.databaseMode === "remote-postgres"
                                  ? "text-emerald-700"
                                  : "text-amber-700"
                              }`}
                            >
                              {readiness.databaseMode === "remote-postgres"
                                ? `Remote (${readiness.activeDbEnvKey})`
                                : "Local Dev Mode"}
                            </span>
                          </div>
                          <div className="px-6 py-3.5 flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-800">
                              3. Production Session Secret (JWT_SECRET)
                            </span>
                            <span
                              className={`font-mono ${
                                readiness.jwtSecretConfigured ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {readiness.jwtSecretConfigured ? "Configured" : "Dev Fallback"}
                            </span>
                          </div>
                        </div>

                        {showDeployGuide && (
                          <div className="p-6 bg-slate-50 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
                            <div className="space-y-1.5">
                              <div className="font-bold text-slate-900">
                                Path A: Fresh Vercel Import
                              </div>
                              <ol className="list-decimal pl-4 space-y-1">
                                <li>Push latest commits to your GitHub <span className="font-mono">main</span> branch.</li>
                                <li>Import in Vercel and add <strong>Supabase</strong> under Optional Integrations.</li>
                                <li>Add <span className="font-mono">JWT_SECRET</span>, <span className="font-mono">SMTP_PASS</span>, and <span className="font-mono">GEMINI_API_KEY</span> in Vercel Environment Variables.</li>
                              </ol>
                            </div>
                            <div className="space-y-1.5">
                              <div className="font-bold text-slate-900">
                                Path B: Existing Vercel Project
                              </div>
                              <ol className="list-decimal pl-4 space-y-1">
                                <li>Open Vercel Project → <strong>Storage → Create Database → Supabase</strong>.</li>
                                <li>Link to Production &amp; Preview so <span className="font-mono">POSTGRES_URL</span> auto-injects.</li>
                                <li>Configure <span className="font-mono">SMTP_PASS</span> and <span className="font-mono">JWT_SECRET</span> and trigger Redeploy.</li>
                              </ol>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="p-12 text-center text-xs text-slate-500">
                Select a service on the left to inspect its configuration and status.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
