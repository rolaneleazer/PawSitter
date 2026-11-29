import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import {
  MessageSquare,
  X,
  Send,
  RotateCcw,
  CheckCircle2,
  User,
  Phone,
  Mail,
} from "lucide-react";
import {
  CHAT_INTEREST_OPTIONS,
  type ChatConversationRecord,
  type ChatMessageRecord,
  type PublicIntegrationConfig,
} from "../lib/liveCrmIntegrationsTypes";
import { useSiteConfig } from "../lib/SiteConfigContext";

const SESSION_KEY = "pawshield_live_chat_session_v1";

interface StoredChatSession {
  conversationId: number;
  visitorToken: string;
}

function mergeUniqueMessages(
  prev: ChatMessageRecord[],
  incoming: ChatMessageRecord[]
): ChatMessageRecord[] {
  const byId = new Map<number, ChatMessageRecord>();
  for (const m of prev) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

export function LiveChatWidget() {
  const location = useLocation();
  const { siteConfig } = useSiteConfig();

  const [isOpen, setIsOpen] = useState(false);
  const [widgetConfig, setWidgetConfig] = useState<PublicIntegrationConfig["liveChat"]>({
    enabled: true,
    welcomeHeading: "Chat Live with Our Pet Care Team",
    welcomeSubtext:
      "Share your details below so we can connect you with our team right away.",
    responseTimeHint: "Usually replies in a few minutes",
  });

  // Pre-chat intake fields (mandatory before unlocking chat)
  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState<string>(CHAT_INTEREST_OPTIONS[0]);
  const [initialMessage, setInitialMessage] = useState("");
  const [starting, setStarting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Active live chat state
  const [session, setSession] = useState<StoredChatSession | null>(null);
  const [conversation, setConversation] = useState<ChatConversationRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [unreadCustomerNotice, setUnreadCustomerNotice] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) setUnreadCustomerNotice(false);
  }, [isOpen]);

  // Load widget copy & enabled toggle
  useEffect(() => {
    let active = true;
    fetch("/api/public/integrations/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.config?.liveChat) {
          setWidgetConfig(data.config.liveChat);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Restore active visitor chat session from sessionStorage
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredChatSession;
      if (parsed?.conversationId && parsed?.visitorToken) {
        setSession(parsed);
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  const syncConversation = useCallback(async (activeSession: StoredChatSession) => {
    try {
      const res = await fetch(`/api/live-chat/conversations/${activeSession.conversationId}`, {
        headers: { "x-visitor-token": activeSession.visitorToken },
      });
      if (res.status === 401) {
        sessionStorage.removeItem(SESSION_KEY);
        setSession(null);
        setConversation(null);
        setMessages([]);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.conversation) setConversation(data.conversation);
      if (Array.isArray(data.messages)) {
        setMessages((prev) => mergeUniqueMessages(prev, data.messages));
      }
    } catch {
      // Silent retry on next cycle
    }
  }, []);

  // Connect WebSocket + graceful polling fallback when session is active
  useEffect(() => {
    if (!session) return;

    syncConversation(session);

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws/live-chat?role=visitor&conversationId=${encodeURIComponent(
      String(session.conversationId)
    )}&token=${encodeURIComponent(session.visitorToken)}`;

    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (closedByCleanup) return;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setWsConnected(true);
        };

        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.type === "chat:message" && payload.data) {
              const incoming = payload.data as ChatMessageRecord;
              setMessages((prev) => mergeUniqueMessages(prev, [incoming]));
              if (incoming.senderRole === "ADMIN" && !isOpenRef.current) {
                setUnreadCustomerNotice(true);
              }
            } else if (payload?.type === "chat:conversation_updated" && payload.data) {
              setConversation(payload.data as ChatConversationRecord);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!closedByCleanup) {
            reconnectTimer = window.setTimeout(connectWs, 5000);
          }
        };

        ws.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    };

    connectWs();

    // Fallback sync every 5 seconds so serverless deployments stay live too
    const pollInterval = window.setInterval(() => {
      syncConversation(session);
    }, 5000);

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(pollInterval);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
  }, [session, syncConversation]);

  // Scroll to bottom when new messages arrive while open
  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  // Hide on admin pages or if disabled in Centralized Setup
  if (location.pathname.startsWith("/admin") || !widgetConfig.enabled) {
    return null;
  }

  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (fullName.trim().length < 2) {
      setFormError("Please enter your full name.");
      return;
    }
    if (mobileNumber.trim().length < 7) {
      setFormError("Please enter a valid mobile number.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }

    setStarting(true);
    try {
      const res = await fetch("/api/live-chat/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobileNumber: mobileNumber.trim(),
          email: email.trim(),
          interest,
          initialMessage: initialMessage.trim(),
          pagePath: location.pathname,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Unable to start live chat. Please check your details.");
        return;
      }
      const nextSession: StoredChatSession = {
        conversationId: data.conversation.id,
        visitorToken: data.visitorToken,
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      setConversation(data.conversation);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setInitialMessage("");
    } catch {
      setFormError("Network error while starting chat. Please try again.");
    } finally {
      setStarting(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !draft.trim() || sending) return;
    setChatError(null);
    setSending(true);
    const body = draft.trim();

    try {
      const res = await fetch(`/api/live-chat/conversations/${session.conversationId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-visitor-token": session.visitorToken,
        },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatError(data.error || "Could not send message.");
        return;
      }
      if (data.message) {
        setMessages((prev) => mergeUniqueMessages(prev, [data.message]));
      }
      setDraft("");
    } catch {
      setChatError("Connection interrupted. Please retry sending your message.");
    } finally {
      setSending(false);
    }
  };

  const handleResetChat = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setConversation(null);
    setMessages([]);
    setDraft("");
    setChatError(null);
  };

  const accentBg = siteConfig.theme.primaryBtnBg || "#0f766e";
  const accentText = siteConfig.theme.primaryBtnText || "#ffffff";

  return (
    <div className="fixed bottom-20 md:bottom-6 right-5 z-50 flex flex-col items-end">
      {/* Expanded Chat Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Live Support Chat"
          className="mb-3 w-[calc(100vw-2.5rem)] sm:w-[390px] max-h-[min(78vh,600px)] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div
            className="px-4 py-3.5 flex items-start justify-between gap-3 shrink-0"
            style={{ backgroundColor: accentBg, color: accentText }}
          >
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-snug truncate">
                {widgetConfig.welcomeHeading}
              </h3>
              <p className="text-[11px] opacity-90 mt-0.5">
                {session
                  ? `${conversation?.interest || interest} · ${
                      wsConnected ? "Live connected" : "Connected"
                    }`
                  : widgetConfig.responseTimeHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-black/15 transition-colors shrink-0 cursor-pointer"
              aria-label="Close live chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body: Mandatory Pre-Chat Form OR Live Messaging Thread */}
          {!session ? (
            <form
              onSubmit={handleStartChat}
              className="p-4 space-y-3 overflow-y-auto flex-1 bg-white"
            >
              <p className="text-xs text-slate-600 leading-relaxed">
                {widgetConfig.welcomeSubtext}
              </p>

              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="live-chat-fullname"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="live-chat-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="live-chat-mobile"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="live-chat-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+63 917 123 4567"
                    className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="live-chat-email"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="live-chat-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="live-chat-interest"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  What are you interested in? <span className="text-rose-500">*</span>
                </label>
                <select
                  id="live-chat-interest"
                  value={interest}
                  onChange={(e) => setInterest(e.target.value)}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                >
                  {CHAT_INTEREST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="live-chat-initial-msg"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  How can we help? <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  id="live-chat-initial-msg"
                  rows={2}
                  value={initialMessage}
                  onChange={(e) => setInitialMessage(e.target.value)}
                  placeholder="Share your dates, pet breed, or question..."
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={starting}
                className="w-full py-2.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: accentBg, color: accentText }}
              >
                {starting ? "Starting Live Chat..." : "Start Live Chat"}
              </button>
            </form>
          ) : (
            <>
              {/* Active Contact Context Strip */}
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-600 shrink-0">
                <div className="truncate">
                  <span className="font-semibold text-slate-900">
                    {conversation?.customerName || fullName}
                  </span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span>{conversation?.customerEmail || email}</span>
                </div>
                <button
                  type="button"
                  onClick={handleResetChat}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
                  title="Start a new inquiry"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>New</span>
                </button>
              </div>

              {/* Message List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60 min-h-[260px]">
                <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    Our team has been notified by email and can reply right here in real time.
                  </span>
                </div>

                {messages.map((msg) => {
                  const isCustomer = msg.senderRole === "CUSTOMER";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
                    >
                      <span className="text-[10px] font-medium text-slate-400 mb-1 px-1">
                        {isCustomer ? "You" : msg.senderName} ·{" "}
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          isCustomer
                            ? "text-white rounded-br-sm"
                            : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                        }`}
                        style={isCustomer ? { backgroundColor: accentBg, color: accentText } : undefined}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {chatError && (
                <div className="px-4 py-1.5 bg-rose-50 border-t border-rose-200 text-[11px] text-rose-700">
                  {chatError}
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type your message..."
                  className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="p-2 rounded-xl transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
                  style={{ backgroundColor: accentBg, color: accentText }}
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Compact Floating Launcher Button */}
      <button
        id="public-live-chat-launcher"
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative px-4 py-2.5 rounded-full shadow-lg border border-black/10 flex items-center gap-2 text-xs font-bold transition-transform hover:-translate-y-0.5 active:scale-95 whitespace-nowrap cursor-pointer"
        style={{ backgroundColor: accentBg, color: accentText }}
        aria-label={isOpen ? "Minimize live chat" : "Open live chat"}
      >
        {isOpen ? <X className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
        <span>{isOpen ? "Close Chat" : "Live Chat"}</span>
        {unreadCustomerNotice && !isOpen && (
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-white" />
        )}
      </button>
    </div>
  );
}
