import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  MessageSquare,
  Send,
  Search,
  RefreshCw,
  Mail,
  Phone,
  CheckCircle2,
  Clock,
  ExternalLink,
  Settings,
  Inbox,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import type {
  ChatConversationRecord,
  ChatConversationStatus,
  ChatMessageRecord,
} from "../lib/liveCrmIntegrationsTypes";

function mergeUniqueMessages(
  prev: ChatMessageRecord[],
  incoming: ChatMessageRecord[]
): ChatMessageRecord[] {
  const map = new Map<number, ChatMessageRecord>();
  for (const m of prev) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.id - b.id);
}

function formatShortTime(iso: string) {
  try {
    const d = new Date(iso);
    const sameDay = new Date().toDateString() === d.toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function AdminLiveInboxPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ChatConversationRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [loadingList, setLoadingList] = useState(true);

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const param = Number(searchParams.get("conversation"));
    return Number.isInteger(param) && param > 0 ? param : null;
  });
  const [activeConversation, setActiveConversation] = useState<ChatConversationRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [replyDraft, setReplyDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [wsLive, setWsLive] = useState(false);
  const [showEmailComposer, setShowEmailComposer] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

  const selectedIdRef = useRef<number | null>(selectedId);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const getToken = useCallback(async () => {
    return (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const fetchConversations = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingList(true);
      try {
        const token = await getToken();
        const qs = new URLSearchParams();
        if (statusFilter !== "ALL") qs.set("status", statusFilter);
        if (search.trim()) qs.set("search", search.trim());
        const res = await fetch(`/api/v1/admin/live-inbox/conversations?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        const list = (data.conversations || []) as ChatConversationRecord[];
        setConversations(list);

        if (!selectedIdRef.current && list.length > 0) {
          setSelectedId(list[0].id);
        }
      } catch {
        // Silent retry
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [getToken, statusFilter, search]
  );

  const fetchConversationDetail = useCallback(
    async (convId: number, silent = false) => {
      if (!silent) setLoadingThread(true);
      try {
        const token = await getToken();
        const res = await fetch(`/api/v1/admin/live-inbox/conversations/${convId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.conversation) {
          setActiveConversation(data.conversation);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, ...data.conversation } : c))
          );
        }
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch {
        // ignore
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    fetchConversations(false);
  }, [fetchConversations]);

  useEffect(() => {
    if (selectedId) {
      fetchConversationDetail(selectedId, false);
    } else {
      setActiveConversation(null);
      setMessages([]);
    }
  }, [selectedId, fetchConversationDetail]);

  // Real-time Admin WebSocket + 6-second serverless fallback poll
  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      if (closed) return;
      const token = await getToken();
      if (!token || closed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${protocol}//${window.location.host}/ws/live-chat?role=admin&token=${encodeURIComponent(
        token
      )}`;

      try {
        ws = new WebSocket(url);
        ws.onopen = () => setWsLive(true);
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.type === "chat:conversation_updated" && payload.data) {
              const updated = payload.data as ChatConversationRecord;
              setConversations((prev) => {
                const exists = prev.some((c) => c.id === updated.id);
                const next = exists
                  ? prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
                  : [updated, ...prev];
                return [...next].sort(
                  (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
                );
              });
              if (selectedIdRef.current === updated.id) {
                setActiveConversation((prev) => (prev ? { ...prev, ...updated } : updated));
              }
            } else if (payload?.type === "chat:message" && payload.data) {
              const msg = payload.data as ChatMessageRecord;
              if (selectedIdRef.current === msg.conversationId) {
                setMessages((prev) => mergeUniqueMessages(prev, [msg]));
              }
            }
          } catch {
            // ignore
          }
        };
        ws.onclose = () => {
          setWsLive(false);
          if (!closed) reconnectTimer = window.setTimeout(connect, 5000);
        };
        ws.onerror = () => setWsLive(false);
      } catch {
        setWsLive(false);
      }
    };

    connect();

    const poll = window.setInterval(() => {
      fetchConversations(true);
      if (selectedIdRef.current) {
        fetchConversationDetail(selectedIdRef.current, true);
      }
    }, 6000);

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(poll);
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
    };
  }, [getToken, fetchConversations, fetchConversationDetail]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  const handleSelectConversation = (id: number) => {
    setSelectedId(id);
    setSearchParams({ conversation: String(id) }, { replace: true });
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !replyDraft.trim() || sending) return;
    setSending(true);
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/live-inbox/conversations/${selectedId}/reply`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ body: replyDraft.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to send reply", "error");
        return;
      }
      if (data.message) {
        setMessages((prev) => mergeUniqueMessages(prev, [data.message]));
      }
      if (data.conversation) {
        setActiveConversation(data.conversation);
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedId ? { ...c, ...data.conversation } : c))
        );
      }
      setReplyDraft("");
    } catch {
      addToast("Network error sending reply", "error");
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (status: ChatConversationStatus) => {
    if (!selectedId) return;
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/live-inbox/conversations/${selectedId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to update status", "error");
        return;
      }
      if (data.conversation) {
        setActiveConversation(data.conversation);
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedId ? { ...c, ...data.conversation } : c))
        );
      }
      addToast(`Conversation marked as ${status.replace("_", " ")}`, "success");
    } catch {
      addToast("Could not update conversation status", "error");
    }
  };

  const handleSendEmailFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !activeConversation || !emailBody.trim() || sendingEmail) return;
    setSendingEmail(true);
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/live-inbox/conversations/${selectedId}/email-reply`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject:
            emailSubject.trim() || `Re: Your ${activeConversation.interest} inquiry`,
          body: emailBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.sent) {
        addToast(data.error || "Failed to send Lark Mail follow-up", "error");
        return;
      }
      if (data.chatMessage) {
        setMessages((prev) => mergeUniqueMessages(prev, [data.chatMessage]));
      }
      setEmailBody("");
      setShowEmailComposer(false);
      addToast(`Email follow-up sent to ${activeConversation.customerEmail} via Global Lark Mail`, "success");
    } catch {
      addToast("Network error sending email follow-up", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  const waitingCount = conversations.filter((c) => c.status === "WAITING_ADMIN").length;
  const openCount = conversations.filter((c) => c.status === "OPEN").length;
  const unreadTotal = conversations.reduce((sum, c) => sum + c.unreadAdminCount, 0);

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Live Chat Inbox</h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time customer chats from public pages · Auto-synced to CRM &amp; Lark Mail email alerts ·{" "}
            <span className="font-mono text-slate-700">
              {wsLive ? "WebSocket Live" : "Auto-Sync"}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/crm"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Open Customer CRM</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/admin/environment?service=lark-mail"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Global Lark Mail</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchConversations(false)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Threads
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {conversations.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Awaiting Reply
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
            {waitingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Open
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
            {openCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Unread Messages
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {unreadTotal}
          </p>
        </div>
      </div>

      {/* Split-Pane Inbox */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
        {/* Left Thread Queue */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, email, interest..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { id: "ALL", label: "All" },
                { id: "WAITING_ADMIN", label: "Waiting" },
                { id: "OPEN", label: "Open" },
                { id: "RESOLVED", label: "Resolved" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    statusFilter === tab.id
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[560px]">
            {loadingList ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading live chats...</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Inbox className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-600">No live chat threads yet</p>
                <p className="text-[11px] text-slate-400">
                  When a visitor completes the pre-chat form on your website, their conversation
                  appears here immediately.
                </p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSelected ? "bg-teal-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {conv.customerName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {formatShortTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 truncate">
                      <span>{conv.interest}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span
                        className={
                          conv.status === "WAITING_ADMIN"
                            ? "text-amber-700 font-semibold"
                            : conv.status === "RESOLVED"
                            ? "text-slate-400"
                            : "text-teal-700 font-medium"
                        }
                      >
                        {conv.status === "WAITING_ADMIN"
                          ? "Needs Reply"
                          : conv.status === "RESOLVED"
                          ? "Resolved"
                          : "Open"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-600 truncate">
                        {conv.lastMessagePreview || "Started a live chat"}
                      </p>
                      {conv.unreadAdminCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-teal-600 text-white text-[10px] font-bold font-mono shrink-0">
                          {conv.unreadAdminCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Conversation Desk */}
        <div className="lg:col-span-8 flex flex-col">
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
              <MessageSquare className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-600">Select a conversation</p>
              <p className="text-xs text-slate-400 mt-1">
                Pick a customer inquiry on the left to view messages and reply live.
              </p>
            </div>
          ) : (
            <>
              {/* Customer Metadata Header */}
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold text-slate-900">
                      {activeConversation.customerName}
                    </h2>
                    <span className="text-xs font-semibold text-teal-700">
                      {activeConversation.interest}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs text-slate-500">
                      CRM: <span className="font-semibold text-slate-700">{activeConversation.crmStage}</span>
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {activeConversation.customerMobile}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3" />
                      {activeConversation.customerEmail}
                    </span>
                    <span>Page: {activeConversation.pagePath}</span>
                    <span>
                      Email Alert:{" "}
                      <span className="font-mono text-slate-700">
                        {activeConversation.emailNotificationStatus}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmailComposer((prev) => !prev);
                      if (!emailSubject && activeConversation) {
                        setEmailSubject(`Re: Your ${activeConversation.interest} inquiry`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 text-xs font-semibold hover:bg-teal-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{showEmailComposer ? "Close Email" : "Email Reply"}</span>
                  </button>
                  <Link
                    to={`/admin/crm?contact=${activeConversation.crmContactId}`}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Open in CRM
                  </Link>
                  {activeConversation.status !== "RESOLVED" ? (
                    <button
                      type="button"
                      onClick={() => handleStatusChange("RESOLVED")}
                      className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Resolve</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStatusChange("OPEN")}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Reopen</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Optional Global Lark Mail Follow-Up Composer */}
              {showEmailComposer && (
                <form
                  onSubmit={handleSendEmailFollowUp}
                  className="p-4 bg-slate-50 border-b border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">
                      Send Email Follow-Up via Global Lark Mail
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      To: {activeConversation.customerEmail}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Email subject..."
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                  <textarea
                    rows={3}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    placeholder={`Write an email follow-up to ${activeConversation.customerName}...`}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-600 resize-y"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEmailComposer(false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={sendingEmail || !emailBody.trim()}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{sendingEmail ? "Sending Email..." : "Send via Lark Mail"}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Messages Stream */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 bg-slate-50/50 max-h-[450px]">
                {loadingThread ? (
                  <p className="text-xs text-slate-400 text-center py-8">Loading transcript...</p>
                ) : (
                  messages.map((msg) => {
                    const isAdminMsg = msg.senderRole === "ADMIN";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isAdminMsg ? "items-end" : "items-start"}`}
                      >
                        <span className="text-[10px] font-medium text-slate-400 mb-1 px-1">
                          {msg.senderName} ·{" "}
                          {new Date(msg.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                            isAdminMsg
                              ? "bg-slate-900 text-white rounded-br-sm"
                              : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                          }`}
                        >
                          {msg.body}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Admin Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="p-4 bg-white border-t border-slate-200 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  placeholder={`Reply live to ${activeConversation.customerName}...`}
                  className="flex-1 px-3.5 py-2.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={sending || !replyDraft.trim()}
                  className="px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? "Sending..." : "Send Reply"}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
