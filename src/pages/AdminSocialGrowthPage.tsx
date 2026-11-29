import React, { useCallback, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  BookmarkPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Megaphone,
  MessageSquareReply,
  MousePointerClick,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { useToast } from "../components/ToastContext";
import {
  DISCOVERY_PRESETS,
  POST_FORMAT_OPTIONS,
  SOCIAL_PLATFORMS,
  VOICE_ANGLE_OPTIONS,
  getPlatformComposeUrl,
  getPlatformLabel,
  isValidExternalHttpUrl,
  type CampaignStatus,
  type DiscoveredThreadItem,
  type GeneratedPostPayload,
  type GeneratedReplyAngle,
  type LeadStatus,
  type PostFormat,
  type SocialCampaignRecord,
  type SocialGrowthOverview,
  type SocialPlatform,
  type TrackedShortLinkRecord,
  type VoiceAngle,
} from "../lib/socialGrowthTypes";

type ActiveTab = "discover" | "creator" | "replies" | "tracker";

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function renderIntentLabel(intent: DiscoveredThreadItem["intent"]) {
  if (intent === "HIGH_INTENT_LEAD") {
    return <span className="text-xs font-semibold text-amber-700">High-Intent Lead</span>;
  }
  if (intent === "TRENDING_TOPIC") {
    return <span className="text-xs font-semibold text-teal-700">Trending Topic</span>;
  }
  return <span className="text-xs font-semibold text-slate-600">Community Question</span>;
}

function renderCampaignStatusText(status: CampaignStatus) {
  if (status === "POSTED") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        Posted
      </span>
    );
  }
  if (status === "READY") {
    return <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">Ready</span>;
  }
  return <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Draft</span>;
}

export function AdminSocialGrowthPage() {
  const { user } = useAuth();
  const { siteConfig } = useSiteConfig();
  const { addToast: showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>("discover");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [overview, setOverview] = useState<SocialGrowthOverview | null>(null);
  const [leads, setLeads] = useState<DiscoveredThreadItem[]>([]);
  const [campaigns, setCampaigns] = useState<SocialCampaignRecord[]>([]);
  const [links, setLinks] = useState<TrackedShortLinkRecord[]>([]);

  // Tab 1: Live Discovery state
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatform[]>([
    "reddit",
    "facebook",
    "threads",
    "tiktok",
  ]);
  const [discoverQuery, setDiscoverQuery] = useState(DISCOVERY_PRESETS[0].query);
  const [discoverRegion, setDiscoverRegion] = useState("Philippines");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [discoveredThreads, setDiscoveredThreads] = useState<DiscoveredThreadItem[]>([]);
  const [trendSummary, setTrendSummary] = useState("");
  const [enginesUsed, setEnginesUsed] = useState<string[]>([]);
  const [leadStatusFilter, setLeadStatusFilter] = useState<"ALL" | LeadStatus>("ALL");

  // Tab 2: Trending Post & Thread Creator state
  const [postPlatform, setPostPlatform] = useState<SocialPlatform>("threads");
  const [postFormat, setPostFormat] = useState<PostFormat>("THREAD");
  const [postDestination, setPostDestination] = useState("/search");
  const [postVoice, setPostVoice] = useState<VoiceAngle>("warm_pet_parent");
  const [postTopic, setPostTopic] = useState(
    "How to find a verified pet sitter you can genuinely trust before traveling"
  );
  const [sourceThreadForPost, setSourceThreadForPost] = useState<DiscoveredThreadItem | null>(null);
  const [generatingPost, setGeneratingPost] = useState(false);
  const [draftPost, setDraftPost] = useState<GeneratedPostPayload | null>(null);
  const [draftTrackedLink, setDraftTrackedLink] = useState<TrackedShortLinkRecord | null>(null);
  const [draftTrackedUrl, setDraftTrackedUrl] = useState("");
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Tab 3: Helpful Reply Drafter state
  const [replyPlatform, setReplyPlatform] = useState<SocialPlatform>("reddit");
  const [replyThreadTitle, setReplyThreadTitle] = useState("");
  const [replyThreadSnippet, setReplyThreadSnippet] = useState("");
  const [replyThreadUrl, setReplyThreadUrl] = useState("");
  const [replyLeadId, setReplyLeadId] = useState<number | null>(null);
  const [replyDestination, setReplyDestination] = useState("/search");
  const [generatingReplies, setGeneratingReplies] = useState(false);
  const [replyOptions, setReplyOptions] = useState<GeneratedReplyAngle[]>([]);
  const [replyTrackedLink, setReplyTrackedLink] = useState<TrackedShortLinkRecord | null>(null);
  const [replyTrackedUrl, setReplyTrackedUrl] = useState("");

  // Tab 4: Campaign Queue & UTM Link Tracker state
  const [campaignFilter, setCampaignFilter] = useState<"ALL" | CampaignStatus>("ALL");
  const [expandedCampaignId, setExpandedCampaignId] = useState<number | null>(null);
  const [publishedUrlDrafts, setPublishedUrlDrafts] = useState<Record<number, string>>({});
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkPlatform, setNewLinkPlatform] = useState<SocialPlatform>("facebook");
  const [newLinkDestination, setNewLinkDestination] = useState("/search");
  const [creatingLink, setCreatingLink] = useState(false);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let token: string | null = null;
    if (user && typeof user.getIdToken === "function") {
      try {
        token = await user.getIdToken();
      } catch {
        token = null;
      }
    }
    if (!token) {
      token = localStorage.getItem("pawshield_token");
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [user]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/overview", { headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load Social Growth Studio");
      }
      setOverview(data.overview as SocialGrowthOverview);
      setLeads(Array.isArray(data.leads) ? data.leads : []);
      setCampaigns(Array.isArray(data.campaigns) ? data.campaigns : []);
      setLinks(Array.isArray(data.links) ? data.links : []);
    } catch (err: any) {
      setLoadError(err?.message || "Could not load Social Growth Studio.");
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const effectiveOrigin = overview?.effectiveOrigin || window.location.origin;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard.`, "success");
    } catch {
      showToast("Clipboard access was blocked by the browser.", "error");
    }
  };

  const toggleDiscoveryPlatform = (platform: SocialPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.length > 1
          ? prev.filter((p) => p !== platform)
          : prev
        : [...prev, platform]
    );
  };

  const handleDiscoverThreads = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!discoverQuery.trim()) {
      showToast("Enter a pet-care topic or keyword first.", "error");
      return;
    }
    setScanning(true);
    setScanError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/discover", {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: discoverQuery.trim(),
          platforms: selectedPlatforms,
          region: discoverRegion.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Live thread discovery failed.");
      }
      setDiscoveredThreads(Array.isArray(data.threads) ? data.threads : []);
      setTrendSummary(data.trendSummary || "");
      setEnginesUsed(Array.isArray(data.enginesUsed) ? data.enginesUsed : []);
      showToast(
        `Discovered ${(data.threads || []).length} live discussion(s) across ${(data.enginesUsed || []).join(" & ") || "web search"}.`,
        "success"
      );
    } catch (err: any) {
      const msg = err?.message || "Failed to scan live threads.";
      setScanError(msg);
      showToast(msg, "error");
    } finally {
      setScanning(false);
    }
  };

  const handleSaveLead = async (thread: DiscoveredThreadItem) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/leads", {
        method: "POST",
        headers,
        body: JSON.stringify(thread),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save lead");
      const saved = data.lead as DiscoveredThreadItem;
      setLeads((prev) => {
        const exists = prev.some((l) => l.id === saved.id);
        return exists ? prev : [saved, ...prev];
      });
      showToast("Thread saved to your Leads Queue.", "success");
      return saved;
    } catch (err: any) {
      showToast(err?.message || "Could not save thread", "error");
      return null;
    }
  };

  const handleUpdateLeadStatus = async (id: number, status: LeadStatus) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/social-growth/leads/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update lead");
      setLeads((prev) => prev.map((l) => (l.id === id ? data.lead : l)));
      showToast(`Lead marked as ${status.toLowerCase()}.`, "success");
    } catch (err: any) {
      showToast(err?.message || "Could not update lead status", "error");
    }
  };

  const handleDeleteLead = async (id: number) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/social-growth/leads/${id}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to remove lead");
      setLeads((prev) => prev.filter((l) => l.id !== id));
      showToast("Lead removed.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not delete lead", "error");
    }
  };

  const openThreadInPostCreator = (thread: DiscoveredThreadItem) => {
    setSourceThreadForPost(thread);
    setPostPlatform(thread.platform);
    const defaultFmt =
      SOCIAL_PLATFORMS.find((p) => p.id === thread.platform)?.defaultFormat || "POST";
    setPostFormat(defaultFmt === "REPLY" ? "POST" : defaultFmt);
    setPostTopic(thread.title);
    setDraftPost(null);
    setActiveTab("creator");
  };

  const openThreadInReplyDrafter = (thread: DiscoveredThreadItem) => {
    setReplyPlatform(thread.platform);
    setReplyThreadTitle(thread.title);
    setReplyThreadSnippet(thread.snippet);
    setReplyThreadUrl(thread.url);
    setReplyLeadId(thread.id ?? null);
    setReplyOptions([]);
    setActiveTab("replies");
  };

  const handleGeneratePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTopic.trim()) {
      showToast("Enter a topic or trend before generating.", "error");
      return;
    }
    setGeneratingPost(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/generate-post", {
        method: "POST",
        headers,
        body: JSON.stringify({
          platform: postPlatform,
          format: postFormat,
          destinationPath: postDestination,
          voiceAngle: postVoice,
          topic: postTopic.trim(),
          sourceThreadTitle: sourceThreadForPost?.title,
          sourceThreadSnippet: sourceThreadForPost?.snippet,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate post");
      setDraftPost(data.generated as GeneratedPostPayload);
      setDraftTrackedLink(data.trackedLink as TrackedShortLinkRecord);
      setDraftTrackedUrl(String(data.trackedUrl || ""));
      if (data.trackedLink) {
        setLinks((prev) => [data.trackedLink, ...prev]);
      }
      showToast("Trending post draft and tracked short link generated.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not generate post", "error");
    } finally {
      setGeneratingPost(false);
    }
  };

  const formatFullPostForCopy = (post: GeneratedPostPayload): string => {
    const parts: string[] = [];
    if (post.hook) parts.push(post.hook);
    if (post.blocks.length > 0) {
      parts.push(post.blocks.join("\n\n"));
    }
    if (post.callToAction) parts.push(post.callToAction);
    if (post.hashtags.length > 0) {
      parts.push(post.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" "));
    }
    return parts.join("\n\n").trim();
  };

  const handleSaveCampaignToQueue = async (status: CampaignStatus = "READY") => {
    if (!draftPost) return;
    setSavingCampaign(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/campaigns", {
        method: "POST",
        headers,
        body: JSON.stringify({
          platform: postPlatform,
          format: postFormat,
          title: draftPost.title,
          hook: draftPost.hook,
          contentBlocks: draftPost.blocks,
          callToAction: draftPost.callToAction,
          hashtags: draftPost.hashtags,
          firstComment: draftPost.firstComment,
          postingTip: draftPost.postingTip,
          destinationPath: postDestination,
          trackedLinkId: draftTrackedLink?.id ?? null,
          sourceThreadId: sourceThreadForPost?.id ?? null,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save campaign");
      setCampaigns((prev) => [data.campaign, ...prev]);
      showToast("Post saved to your Campaign Queue.", "success");
      setActiveTab("tracker");
    } catch (err: any) {
      showToast(err?.message || "Could not save campaign", "error");
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleGenerateReplies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyThreadTitle.trim()) {
      showToast("Enter or pick a thread question first.", "error");
      return;
    }
    setGeneratingReplies(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/generate-replies", {
        method: "POST",
        headers,
        body: JSON.stringify({
          platform: replyPlatform,
          threadTitle: replyThreadTitle.trim(),
          threadSnippet: replyThreadSnippet.trim(),
          destinationPath: replyDestination,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to draft replies");
      setReplyOptions(Array.isArray(data.replies) ? data.replies : []);
      setReplyTrackedLink(data.trackedLink as TrackedShortLinkRecord);
      setReplyTrackedUrl(String(data.trackedUrl || ""));
      if (data.trackedLink) {
        setLinks((prev) => [data.trackedLink, ...prev]);
      }
      showToast("3 community-safe replies drafted with a tracked short link.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not generate replies", "error");
    } finally {
      setGeneratingReplies(false);
    }
  };

  const handleSaveReplyAsCampaign = async (option: GeneratedReplyAngle) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/campaigns", {
        method: "POST",
        headers,
        body: JSON.stringify({
          platform: replyPlatform,
          format: "REPLY",
          title: `Reply (${option.label}): ${replyThreadTitle.slice(0, 70)}`,
          hook: option.label,
          contentBlocks: [option.replyText],
          callToAction: replyTrackedUrl,
          hashtags: [],
          destinationPath: replyDestination,
          trackedLinkId: replyTrackedLink?.id ?? null,
          sourceThreadId: replyLeadId,
          status: "READY",
          publishedUrl: isValidExternalHttpUrl(replyThreadUrl) ? replyThreadUrl : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save reply");
      setCampaigns((prev) => [data.campaign, ...prev]);
      if (replyLeadId) {
        await handleUpdateLeadStatus(replyLeadId, "REPLIED");
      }
      showToast("Reply saved to your Campaign Queue.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not save reply", "error");
    }
  };

  const handleUpdateCampaign = async (
    id: number,
    payload: { status?: CampaignStatus; publishedUrl?: string }
  ) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/social-growth/campaigns/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update campaign");
      setCampaigns((prev) => prev.map((c) => (c.id === id ? data.campaign : c)));
      showToast("Campaign updated.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not update campaign", "error");
    }
  };

  const handleDeleteCampaign = async (id: number) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/social-growth/campaigns/${id}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to delete campaign");
      setCampaigns((prev) => prev.filter((c) => c.id !== id));
      showToast("Campaign deleted.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not delete campaign", "error");
    }
  };

  const handleCreateManualLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLinkLabel.trim()) {
      showToast("Give your tracked link a short campaign label.", "error");
      return;
    }
    setCreatingLink(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/social-growth/links", {
        method: "POST",
        headers,
        body: JSON.stringify({
          label: newLinkLabel.trim(),
          platform: newLinkPlatform,
          destinationPath: newLinkDestination,
          utmCampaign: newLinkLabel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create link");
      setLinks((prev) => [data.link, ...prev]);
      setNewLinkLabel("");
      showToast(`Tracked link /go/${data.link.code} created.`, "success");
    } catch (err: any) {
      showToast(err?.message || "Could not create tracked link", "error");
    } finally {
      setCreatingLink(false);
    }
  };

  const handleDeleteLink = async (id: number) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/social-growth/links/${id}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to delete link");
      setLinks((prev) => prev.filter((l) => l.id !== id));
      showToast("Tracked link removed.", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not delete tracked link", "error");
    }
  };

  const filteredLeads = useMemo(
    () =>
      leadStatusFilter === "ALL"
        ? leads
        : leads.filter((l) => (l.status || "NEW") === leadStatusFilter),
    [leads, leadStatusFilter]
  );

  const filteredCampaigns = useMemo(
    () =>
      campaignFilter === "ALL"
        ? campaigns
        : campaigns.filter((c) => c.status === campaignFilter),
    [campaigns, campaignFilter]
  );

  const totalVerifiedClicks = useMemo(
    () => links.reduce((sum, l) => sum + Number(l.clickCount || 0), 0),
    [links]
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 animate-pulse">
          <div className="h-6 w-64 bg-slate-200 rounded mb-3" />
          <div className="h-4 w-96 bg-slate-100 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-2xl p-5 animate-pulse">
              <div className="h-3 w-24 bg-slate-100 rounded mb-3" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 h-80 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1440px]">
      {/* Page Header */}
      <header className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">Social Listening &amp; Organic Growth</span>
              <span aria-hidden="true">·</span>
              <span>Brand: {overview?.brandName || siteConfig.global.siteName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-600">{effectiveOrigin}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Social Growth &amp; Trend Studio
            </h1>
            <p className="text-sm text-slate-600 max-w-3xl">
              Discover live pet-parent discussions across Reddit, Threads, Facebook, Instagram, TikTok, YouTube Shorts, X, and LinkedIn—then turn trends into community-safe replies and high-converting posts with tracked <span className="font-mono text-xs text-slate-800">/go/</span> links into your app.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadWorkspace}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Clicks &amp; Data
            </button>
          </div>
        </div>

        {/* Read-Only Connector Status Strip (No API Key Forms) */}
        {overview?.connectors && (
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span className="font-semibold text-slate-700">Data Connectors:</span>
            {overview.connectors.map((conn) => (
              <div key={conn.id} className="inline-flex items-center gap-1.5 text-slate-600">
                {conn.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="text-slate-400 font-mono">—</span>
                )}
                <span className="font-medium text-slate-800">{conn.name}</span>
                <span className="text-slate-400">({conn.mode})</span>
              </div>
            ))}
          </div>
        )}
      </header>

      {loadError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-rose-800">
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadWorkspace}
            className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-800 cursor-pointer whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4-Column Factual Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Saved Thread Leads</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {leads.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {leads.filter((l) => l.status === "REPLIED" || l.status === "CONVERTED").length} engaged
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Real threads queued for replies</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Campaign Posts &amp; Threads</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {campaigns.length}
            </span>
            <span className="text-xs text-emerald-700 font-mono tabular-nums font-semibold">
              {campaigns.filter((c) => c.status === "POSTED").length} posted
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Saved drafts across 8 platforms</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Active Tracked /go/ Links</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {links.length}
            </span>
            <span className="text-xs text-slate-500">UTM-attributed</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">First-party redirect tracking</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Verified Inbound Clicks</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-teal-800">
              {totalVerifiedClicks}
            </span>
            <span className="text-xs text-slate-500">Direct to app</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Server-logged /go/ redirect visits</div>
        </div>
      </section>

      {/* Segmented 4-Tab Workspace Navigation */}
      <nav
        aria-label="Social Growth Studio Tabs"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
      >
        <button
          type="button"
          onClick={() => setActiveTab("discover")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "discover"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          1. Live Thread &amp; Lead Finder
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("creator")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "creator"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          2. Trending Post &amp; Thread Creator
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("replies")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "replies"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageSquareReply className="w-3.5 h-3.5" />
          3. Helpful Reply Drafter
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tracker")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === "tracker"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MousePointerClick className="w-3.5 h-3.5" />
          4. Campaign Queue &amp; UTM Tracker
        </button>
      </nav>

      {/* ===================================================================== */}
      {/* TAB 1: LIVE THREAD & LEAD FINDER                                      */}
      {/* ===================================================================== */}
      {activeTab === "discover" && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Scan Live Social Threads &amp; Pet-Care Trends
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Find real public discussions where pet owners are asking for sitters or advice, then reply helpfully or turn trending questions into viral posts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlatforms(SOCIAL_PLATFORMS.map((p) => p.id))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                Select All 8 Platforms
              </button>
            </div>

            {/* Platform Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              {SOCIAL_PLATFORMS.map((plat) => {
                const active = selectedPlatforms.includes(plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => toggleDiscoveryPlatform(plat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-teal-700 border-teal-700 text-white"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {plat.label}
                  </button>
                );
              })}
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-500 mr-1">Quick Presets:</span>
              {DISCOVERY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDiscoverQuery(preset.query)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800 text-slate-700 font-medium cursor-pointer whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleDiscoverThreads} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={discoverQuery}
                  onChange={(e) => setDiscoverQuery(e.target.value)}
                  placeholder="Enter topic, e.g., looking for dog sitter BGC, cat boarding tips..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="md:col-span-3">
                <input
                  type="text"
                  value={discoverRegion}
                  onChange={(e) => setDiscoverRegion(e.target.value)}
                  placeholder="Region (e.g., Philippines)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={scanning || !discoverQuery.trim()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {scanning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Scanning...
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      Scan Live
                    </>
                  )}
                </button>
              </div>
            </form>

            {scanError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
            )}

            {/* Trend Briefing */}
            {trendSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">Live Trend Summary</span>
                  <span className="text-slate-500">
                    Sources: {enginesUsed.join(" · ") || "Live Web Search"}
                  </span>
                </div>
                <div className="prose prose-sm prose-slate max-w-none text-xs leading-relaxed">
                  <ReactMarkdown>{trendSummary}</ReactMarkdown>
                </div>
              </div>
            )}

            {/* Discovered Live Threads List */}
            {discoveredThreads.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Discovered Public Discussions ({discoveredThreads.length})
                  </h3>
                  <span className="text-xs text-slate-500">
                    Click any action to save, draft a reply, or turn into a trending post
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {discoveredThreads.map((item, idx) => {
                    const alreadySaved = leads.some((l) => l.url === item.url);
                    const safeHref = isValidExternalHttpUrl(item.url) ? item.url : undefined;
                    return (
                      <div
                        key={`${item.url}-${idx}`}
                        className="p-4 bg-white hover:bg-slate-50/70 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-bold text-slate-900">
                              {getPlatformLabel(item.platform)}
                            </span>
                            <span aria-hidden="true">·</span>
                            {renderIntentLabel(item.intent)}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px]">{item.communityOrAuthor}</span>
                            {item.engagementHint && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[11px]">{item.engagementHint}</span>
                              </>
                            )}
                          </div>
                          {safeHref ? (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-bold text-slate-900 hover:text-teal-800 inline-flex items-center gap-1.5 break-words"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </a>
                          ) : (
                            <div className="text-sm font-bold text-slate-900">{item.title}</div>
                          )}
                          <p className="text-xs text-slate-600 leading-relaxed">{item.snippet}</p>
                        </div>

                        <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openThreadInReplyDrafter(item)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <MessageSquareReply className="w-3.5 h-3.5" />
                            Draft Reply
                          </button>
                          <button
                            type="button"
                            onClick={() => openThreadInPostCreator(item)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <TrendingUp className="w-3.5 h-3.5 text-teal-700" />
                            Create Post
                          </button>
                          <button
                            type="button"
                            disabled={alreadySaved}
                            onClick={() => handleSaveLead(item)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            {alreadySaved ? "Saved" : "Save Lead"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Persistent Saved Leads Queue */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Saved Leads &amp; Threads Queue</h3>
                <p className="text-xs text-slate-500">
                  Track real pet-owner questions from discovery through reply and conversion.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                {(["ALL", "NEW", "REPLIED", "CONVERTED", "ARCHIVED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setLeadStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      leadStatusFilter === st
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            {filteredLeads.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No saved leads yet. Run a live scan above and click <strong>Save Lead</strong> on promising discussions.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Thread &amp; Platform</th>
                      <th className="py-2.5 px-4">Intent</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredLeads.map((lead) => (
                      <tr key={lead.id} className="bg-white hover:bg-slate-50">
                        <td className="py-3 px-4 max-w-md">
                          <div className="font-semibold text-slate-900 truncate">
                            {isValidExternalHttpUrl(lead.url) ? (
                              <a
                                href={lead.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-teal-700 inline-flex items-center gap-1"
                              >
                                <span className="truncate">{lead.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                              </a>
                            ) : (
                              lead.title
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {getPlatformLabel(lead.platform)} · {lead.communityOrAuthor} ·{" "}
                            <span className="font-mono">{formatShortDate(lead.createdAt)}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{renderIntentLabel(lead.intent)}</td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Status for ${lead.title}`}
                            value={lead.status || "NEW"}
                            onChange={(e) =>
                              lead.id && handleUpdateLeadStatus(lead.id, e.target.value as LeadStatus)
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="NEW">New</option>
                            <option value="REPLIED">Replied</option>
                            <option value="CONVERTED">Converted</option>
                            <option value="ARCHIVED">Archived</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openThreadInReplyDrafter(lead)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:text-teal-800 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              Reply
                            </button>
                            <button
                              type="button"
                              onClick={() => openThreadInPostCreator(lead)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              Post
                            </button>
                            <button
                              type="button"
                              onClick={() => lead.id && handleDeleteLead(lead.id)}
                              aria-label="Delete lead"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TRENDING POST & MULTI-PART THREAD CREATOR                      */}
      {/* ===================================================================== */}
      {activeTab === "creator" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: Brief & Destination Config */}
          <form
            onSubmit={handleGeneratePost}
            className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Create Trending Post or Multi-Part Thread
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically mints a tracked <span className="font-mono">/go/</span> link pointing directly to your chosen PawShield page.
              </p>
            </div>

            {sourceThreadForPost && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-700">Anchored to Discovered Thread</div>
                  <div className="text-slate-600 truncate mt-0.5">{sourceThreadForPost.title}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSourceThreadForPost(null)}
                  className="text-slate-400 hover:text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Target Platform</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2">
                {SOCIAL_PLATFORMS.map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => {
                      setPostPlatform(plat.id);
                      if (plat.defaultFormat !== "REPLY") setPostFormat(plat.defaultFormat);
                    }}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-colors whitespace-nowrap ${
                      postPlatform === plat.id
                        ? "bg-teal-700 border-teal-700 text-white"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {plat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Post Format</label>
              <select
                value={postFormat}
                onChange={(e) => setPostFormat(e.target.value as PostFormat)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-teal-600"
              >
                {POST_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.description}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                App Destination Page (Where Clicks Land)
              </label>
              <select
                value={postDestination}
                onChange={(e) => setPostDestination(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-teal-600"
              >
                {(overview?.destinations || [{ path: "/search", label: "Find a Verified Sitter (/search)", category: "core" }]).map(
                  (dest) => (
                    <option key={dest.path} value={dest.path}>
                      {dest.label}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Voice &amp; Story Angle</label>
              <div className="grid grid-cols-2 gap-2">
                {VOICE_ANGLE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setPostVoice(v.id)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      postVoice === v.id
                        ? "bg-slate-900 border-slate-900 text-white"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Trending Topic or Pet-Parent Pain Point
              </label>
              <textarea
                rows={3}
                value={postTopic}
                onChange={(e) => setPostTopic(e.target.value)}
                placeholder="Describe the trending topic, question, or story you want to turn into a post..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600"
              />
            </div>

            <button
              type="submit"
              disabled={generatingPost || !postTopic.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {generatingPost ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Generating Post &amp; Tracked Link...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Trending Post
                </>
              )}
            </button>
          </form>

          {/* Right 7 cols: Editable Generated Post / Thread Canvas */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            {draftPost ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">
                      {getPlatformLabel(postPlatform)} · {postFormat.replace("_", " ")} · Destination:{" "}
                      <span className="font-mono text-slate-700">{postDestination}</span>
                    </div>
                    <input
                      type="text"
                      value={draftPost.title}
                      onChange={(e) => setDraftPost({ ...draftPost, title: e.target.value })}
                      className="mt-1 w-full text-base font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(formatFullPostForCopy(draftPost), "Full post")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Post
                    </button>
                    <a
                      href={getPlatformComposeUrl(postPlatform)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                    >
                      Open {getPlatformLabel(postPlatform)}
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    </a>
                    <button
                      type="button"
                      disabled={savingCampaign}
                      onClick={() => handleSaveCampaignToQueue("READY")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingCampaign ? "Saving..." : "Save to Queue"}
                    </button>
                  </div>
                </div>

                {/* Tracked Link Banner */}
                {draftTrackedUrl && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="w-4 h-4 text-teal-700 shrink-0" />
                      <span className="font-semibold text-slate-700 shrink-0">Tracked Link:</span>
                      <span className="font-mono text-teal-800 truncate">{draftTrackedUrl}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(draftTrackedUrl, "Tracked link")}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Copy URL
                    </button>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Opening Hook</label>
                    <textarea
                      rows={2}
                      value={draftPost.hook}
                      onChange={(e) => setDraftPost({ ...draftPost, hook: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:border-teal-600"
                    />
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700">
                        {postFormat === "THREAD"
                          ? "Thread Posts"
                          : postFormat === "CAROUSEL"
                          ? "Carousel Slides"
                          : postFormat === "VIDEO_SCRIPT"
                          ? "Timed Video Scenes"
                          : "Post Body Paragraphs"}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPost({ ...draftPost, blocks: [...draftPost.blocks, ""] })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Block
                      </button>
                    </div>
                    {draftPost.blocks.map((block, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span>Part {idx + 1}</span>
                          <span>{block.length} chars</span>
                        </div>
                        <textarea
                          rows={3}
                          value={block}
                          onChange={(e) => {
                            const next = [...draftPost.blocks];
                            next[idx] = e.target.value;
                            setDraftPost({ ...draftPost, blocks: next });
                          }}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Call to Action (With Tracked Link)
                    </label>
                    <textarea
                      rows={2}
                      value={draftPost.callToAction}
                      onChange={(e) => setDraftPost({ ...draftPost, callToAction: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-700">Suggested Hashtags</div>
                      <div className="text-xs font-mono text-teal-800">
                        {draftPost.hashtags.map((h) => `#${h}`).join("  ")}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-700">First-Comment Booster</div>
                      <p className="text-xs text-slate-600">{draftPost.firstComment}</p>
                    </div>
                  </div>

                  {draftPost.postingTip && (
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                      <span className="font-semibold text-slate-800">Posting tip:</span> {draftPost.postingTip}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-16 text-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                  <Megaphone className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Ready to craft your next trending post
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Select a social platform, choose where clicks should land inside your app, and click <strong>Generate Trending Post</strong> to build an editable post or multi-part thread with an automatic tracked link.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: HELPFUL THREAD REPLY DRAFTER                                   */}
      {/* ===================================================================== */}
      {activeTab === "replies" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleGenerateReplies}
            className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Helpful Community Reply Drafter
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Generates 3 authentic, non-spammy replies tailored to answer the pet owner&apos;s question first while subtly directing them to your app.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Platform</label>
                <select
                  value={replyPlatform}
                  onChange={(e) => setReplyPlatform(e.target.value as SocialPlatform)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  {SOCIAL_PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Link Destination</label>
                <select
                  value={replyDestination}
                  onChange={(e) => setReplyDestination(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  {(overview?.destinations || [{ path: "/search", label: "Find a Verified Sitter (/search)", category: "core" }]).map(
                    (d) => (
                      <option key={d.path} value={d.path}>
                        {d.label}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Thread Question or Post Title
              </label>
              <input
                type="text"
                value={replyThreadTitle}
                onChange={(e) => setReplyThreadTitle(e.target.value)}
                placeholder="e.g., Looking for a reliable cat sitter in Makati for 5 days"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Thread Details / Context (Optional)
              </label>
              <textarea
                rows={3}
                value={replyThreadSnippet}
                onChange={(e) => setReplyThreadSnippet(e.target.value)}
                placeholder="Paste details from the thread so the reply addresses their exact pet, dates, or safety concerns..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            {isValidExternalHttpUrl(replyThreadUrl) && (
              <div className="text-xs flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
                <span className="text-slate-600 truncate">Source thread attached</span>
                <a
                  href={replyThreadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Open Thread
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={generatingReplies || !replyThreadTitle.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {generatingReplies ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Drafting 3 Replies...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Draft Community-Safe Replies
                </>
              )}
            </button>
          </form>

          <div className="xl:col-span-7 space-y-4">
            {replyOptions.length > 0 ? (
              <>
                {replyTrackedUrl && (
                  <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="w-4 h-4 text-teal-700 shrink-0" />
                      <span className="font-semibold text-slate-700">Embedded Tracked Link:</span>
                      <span className="font-mono text-teal-800 truncate">{replyTrackedUrl}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(replyTrackedUrl, "Tracked link")}
                      className="font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                    >
                      Copy URL
                    </button>
                  </div>
                )}

                {replyOptions.map((opt, idx) => (
                  <div
                    key={`${opt.angle}-${idx}`}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{opt.label}</h3>
                        <p className="text-xs text-slate-500">{opt.whyItWorks}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(opt.replyText, opt.label)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveReplyAsCampaign(opt)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Save &amp; Log
                        </button>
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {opt.replyText}
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl py-16 px-6 text-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                  <MessageSquareReply className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Draft community-safe replies in seconds
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Pick any thread from the Live Thread Finder (or paste a pet owner&apos;s question on the left) to generate three natural reply options with a tracked link back to your app.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CAMPAIGN QUEUE & LIVE UTM CLICK TRACKER                        */}
      {/* ===================================================================== */}
      {activeTab === "tracker" && (
        <div className="space-y-6">
          {/* Quick Tracked Link Builder */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Quick Tracked Link Builder</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Create a first-party <span className="font-mono">/go/</span> link for your social bio, comments, or manual posts to track real clicks into your app.
              </p>
            </div>
            <form onSubmit={handleCreateManualLink} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <input
                  type="text"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Campaign label (e.g., IG Bio Pet Sitting)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="md:col-span-3">
                <select
                  value={newLinkPlatform}
                  onChange={(e) => setNewLinkPlatform(e.target.value as SocialPlatform)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  {SOCIAL_PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  value={newLinkDestination}
                  onChange={(e) => setNewLinkDestination(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  {(overview?.destinations || [{ path: "/search", label: "Find a Verified Sitter (/search)", category: "core" }]).map(
                    (d) => (
                      <option key={d.path} value={d.path}>
                        {d.label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={creatingLink || !newLinkLabel.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Link
                </button>
              </div>
            </form>
          </section>

          {/* Saved Campaign Queue */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Saved Posts, Threads &amp; Replies Queue
                </h3>
                <p className="text-xs text-slate-500">
                  Click any campaign row to inspect and copy content, mark as Posted, or attach its live URL.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                {(["ALL", "DRAFT", "READY", "POSTED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCampaignFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      campaignFilter === st
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            {filteredCampaigns.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No campaigns saved yet. Generate a trending post or reply to populate your queue.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {filteredCampaigns.map((camp) => {
                  const isOpen = expandedCampaignId === camp.id;
                  const shortUrl = camp.trackedLinkCode
                    ? `${effectiveOrigin}/go/${camp.trackedLinkCode}`
                    : "";
                  const urlDraft =
                    publishedUrlDrafts[camp.id] !== undefined
                      ? publishedUrlDrafts[camp.id]
                      : camp.publishedUrl;

                  return (
                    <div key={camp.id} className="bg-white">
                      <div className="p-4 hover:bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedCampaignId(isOpen ? null : camp.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-bold text-slate-900">
                              {getPlatformLabel(camp.platform)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px]">{camp.format}</span>
                            <span aria-hidden="true">·</span>
                            {renderCampaignStatusText(camp.status)}
                            {camp.trackedLinkCode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-teal-800 font-semibold">
                                  {camp.trackedLinkClicks} clicks
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-1 text-sm font-bold text-slate-900 truncate">
                            {camp.title}
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`Campaign status for ${camp.title}`}
                            value={camp.status}
                            onChange={(e) =>
                              handleUpdateCampaign(camp.id, {
                                status: e.target.value as CampaignStatus,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="DRAFT">Draft</option>
                            <option value="READY">Ready</option>
                            <option value="POSTED">Posted</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                [camp.hook, ...camp.contentBlocks, camp.callToAction]
                                  .filter(Boolean)
                                  .join("\n\n"),
                                "Campaign copy"
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCampaign(camp.id)}
                            aria-label="Delete campaign"
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-3 text-xs">
                          <div className="whitespace-pre-wrap text-slate-800 leading-relaxed bg-white border border-slate-200 rounded-xl p-3.5">
                            {[camp.hook, ...camp.contentBlocks, camp.callToAction]
                              .filter(Boolean)
                              .join("\n\n")}
                          </div>
                          {shortUrl && (
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono text-teal-800 truncate">{shortUrl}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(shortUrl, "Tracked short link")}
                                className="font-semibold text-teal-700 cursor-pointer whitespace-nowrap"
                              >
                                Copy Link
                              </button>
                            </div>
                          )}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={urlDraft}
                              onChange={(e) =>
                                setPublishedUrlDrafts((prev) => ({
                                  ...prev,
                                  [camp.id]: e.target.value,
                                }))
                              }
                              placeholder="Paste live published post URL (https://...) once posted"
                              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCampaign(camp.id, {
                                  publishedUrl: urlDraft,
                                  status: urlDraft.trim() ? "POSTED" : camp.status,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Save Live URL
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tracked Short Links & Real Click Attribution Table */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Tracked Short Links &amp; Real Click Attribution
              </h3>
              <p className="text-xs text-slate-500">
                Every visit to a <span className="font-mono">/go/</span> link logs a real click in PostgreSQL and redirects cleanly to your PawShield destination with UTM parameters.
              </p>
            </div>

            {links.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No tracked links minted yet. Generate a post or create a link above to start measuring inbound social clicks.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Tracked Short URL &amp; Label</th>
                      <th className="py-2.5 px-4">Platform</th>
                      <th className="py-2.5 px-4">Destination</th>
                      <th className="py-2.5 px-4 text-right">Clicks</th>
                      <th className="py-2.5 px-4 text-right">Last Click</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {links.map((link) => {
                      const fullShortUrl = `${effectiveOrigin}/go/${link.code}`;
                      return (
                        <tr key={link.id} className="bg-white hover:bg-slate-50">
                          <td className="py-3 px-4 max-w-xs">
                            <div className="font-semibold text-slate-900 truncate">{link.label}</div>
                            <div className="font-mono text-[11px] text-teal-800 truncate">
                              /go/{link.code}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-700">
                            {getPlatformLabel(link.platform)}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-xs truncate">
                            {link.destinationPath}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {link.clickCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatShortDate(link.lastClickedAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopy(fullShortUrl, "Tracked URL")}
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                              >
                                Copy
                              </button>
                              <a
                                href={`/go/${link.code}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 text-slate-500 hover:text-teal-700"
                                title="Test redirect link"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDeleteLink(link.id)}
                                aria-label="Delete tracked link"
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
