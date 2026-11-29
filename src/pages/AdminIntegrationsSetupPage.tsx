import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Save,
  Send,
  CheckCircle2,
  AlertCircle,
  Mail,
  BarChart3,
  Search,
  TrendingUp,
  MessageSquare,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import {
  DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS,
  type CentralizedIntegrationSettings,
} from "../lib/liveCrmIntegrationsTypes";

interface SecretReadinessItem {
  key: string;
  label: string;
  category: string;
  configured: boolean;
  hint: string;
}

export function AdminIntegrationsSetupPage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [settings, setSettings] = useState<CentralizedIntegrationSettings>(
    DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS
  );
  const [keywordsText, setKeywordsText] = useState(
    DEFAULT_CENTRALIZED_INTEGRATION_SETTINGS.googleTrends.trackedKeywords.join(", ")
  );
  const [secretsReadiness, setSecretsReadiness] = useState<SecretReadinessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testRecipient, setTestRecipient] = useState("");
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpTestFeedback, setSmtpTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const getToken = useCallback(async () => {
    return (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/integrations/settings", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) {
        setSettings(data.settings);
        setKeywordsText((data.settings.googleTrends?.trackedKeywords || []).join(", "));
        setTestRecipient(data.settings.smtp?.notifyToEmail || data.settings.smtp?.userEmail || "");
      }
      if (Array.isArray(data.secretsReadiness)) {
        setSecretsReadiness(data.secretsReadiness);
      }
    } catch {
      addToast("Could not load centralized setup settings", "error");
    } finally {
      setLoading(false);
    }
  }, [getToken, addToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getToken();
      const trackedKeywords = keywordsText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);

      const payload: CentralizedIntegrationSettings = {
        ...settings,
        googleTrends: {
          ...settings.googleTrends,
          trackedKeywords,
        },
      };

      const res = await fetch("/api/v1/admin/integrations/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to save setup", "error");
        return;
      }
      if (data.settings) setSettings(data.settings);
      if (Array.isArray(data.secretsReadiness)) setSecretsReadiness(data.secretsReadiness);
      addToast("Centralized integration settings saved", "success");
    } catch {
      addToast("Network error saving settings", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestingSmtp(true);
    setSmtpTestFeedback(null);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/integrations/smtp/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ to: testRecipient.trim() || undefined }),
      });
      const data = await res.json();
      if (res.ok && data.sent) {
        const msg = `Test email delivered via ${data.smtpHost} (Message ID: ${data.messageId || "OK"}).`;
        setSmtpTestFeedback({ ok: true, message: msg });
        addToast("Lark Mail SMTP test email sent!", "success");
      } else {
        const msg = data.error || "SMTP delivery failed.";
        setSmtpTestFeedback({ ok: false, message: msg });
        addToast(msg, "error");
      }
    } catch {
      setSmtpTestFeedback({ ok: false, message: "Network error sending test email." });
    } finally {
      setTestingSmtp(false);
    }
  };

  const smtpPassConfigured = Boolean(
    secretsReadiness.find((s) => s.key === "SMTP_PASS")?.configured
  );

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-400">
        Loading centralized integrations setup...
      </div>
    );
  }

  return (
    <form onSubmit={handleSaveAll} className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Centralized Setup &amp; Environment Hub
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure Lark Mail SMTP, Google Analytics 4, Google Search Console, Google Trends, and
            Public Live Chat from one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/google-hub"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Google Hub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save All Settings"}</span>
          </button>
        </div>
      </div>

      {/* 1. LARK MAIL SMTP CONFIGURATION */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Lark Mail SMTP (Live Chat Email Notifications)
              </h2>
              <p className="text-xs text-slate-500">
                Sends backoffice login links when a customer starts a Live Chat or sends a reply.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.smtp.enabled}
              onChange={(e) =>
                setSettings((s) => ({ ...s, smtp: { ...s.smtp, enabled: e.target.checked } }))
              }
              className="rounded border-slate-300 text-teal-700"
            />
            <span>Enable SMTP Alerts</span>
          </label>
        </div>

        {/* Read-Only Secret Status Banner (never collect raw SMTP password in browser form) */}
        <div
          className={`rounded-xl px-4 py-3 text-xs border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
            smtpPassConfigured
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-amber-50 border-amber-200 text-amber-900"
          }`}
        >
          <div className="flex items-start gap-2">
            {smtpPassConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            )}
            <div>
              <span className="font-bold">
                Server Secret <code className="font-mono">SMTP_PASS</code>:{" "}
                {smtpPassConfigured ? "Configured" : "Not Set Yet"}
              </span>
              <p className="text-[11px] opacity-90 mt-0.5">
                For security, your Lark Mail Authorization Code is stored only in server secrets (
                <strong>Settings &gt; Secrets</strong> and Vercel Environment Variables) as{" "}
                <code className="font-mono">SMTP_PASS</code>, never saved in the browser or database.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              SMTP Server Host
            </label>
            <input
              type="text"
              value={settings.smtp.host}
              onChange={(e) =>
                setSettings((s) => ({ ...s, smtp: { ...s.smtp, host: e.target.value } }))
              }
              placeholder="smtp.larksuite.com"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              SMTP Port (SSL)
            </label>
            <input
              type="number"
              value={settings.smtp.port}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  smtp: { ...s.smtp, port: Number(e.target.value) || 465 },
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.smtp.secure}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, smtp: { ...s.smtp, secure: e.target.checked } }))
                }
                className="rounded border-slate-300 text-teal-700"
              />
              <span>Use SSL/TLS (Port 465)</span>
            </label>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Lark Sender Email (SMTP User)
            </label>
            <input
              type="email"
              value={settings.smtp.userEmail}
              onChange={(e) =>
                setSettings((s) => ({ ...s, smtp: { ...s.smtp, userEmail: e.target.value } }))
              }
              placeholder="info@git-stack.org"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Sender Display Name
            </label>
            <input
              type="text"
              value={settings.smtp.fromName}
              onChange={(e) =>
                setSettings((s) => ({ ...s, smtp: { ...s.smtp, fromName: e.target.value } }))
              }
              placeholder="PawShield Live Support"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Admin Alert Recipient Email
            </label>
            <input
              type="email"
              value={settings.smtp.notifyToEmail}
              onChange={(e) =>
                setSettings((s) => ({ ...s, smtp: { ...s.smtp, notifyToEmail: e.target.value } }))
              }
              placeholder="info@git-stack.org"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.smtp.notifyOnNewChat}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  smtp: { ...s.smtp, notifyOnNewChat: e.target.checked },
                }))
              }
            />
            <span>Email me when a customer starts a Live Chat</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.smtp.notifyOnCustomerReply}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  smtp: { ...s.smtp, notifyOnCustomerReply: e.target.checked },
                }))
              }
            />
            <span>Email me on follow-up replies (throttled to every 5 min)</span>
          </label>
        </div>

        {/* Test Lark SMTP Delivery Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="email"
            value={testRecipient}
            onChange={(e) => setTestRecipient(e.target.value)}
            placeholder="Recipient for test email (e.g. info@git-stack.org)"
            className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
          />
          <button
            type="button"
            onClick={handleSendTestEmail}
            disabled={testingSmtp}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testingSmtp ? "Sending Test..." : "Send Test Lark Email"}</span>
          </button>
        </div>
        {smtpTestFeedback && (
          <p
            className={`text-xs font-medium ${
              smtpTestFeedback.ok ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {smtpTestFeedback.message}
          </p>
        )}
      </section>

      {/* 2. GOOGLE ANALYTICS 4 & SEARCH CONSOLE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-700" />
              <h2 className="text-sm font-bold text-slate-900">Google Analytics 4 (GA4)</h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.googleAnalytics.enabled}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleAnalytics: { ...s.googleAnalytics, enabled: e.target.checked },
                  }))
                }
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                GA4 Measurement ID
              </label>
              <input
                type="text"
                value={settings.googleAnalytics.measurementId}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleAnalytics: { ...s.googleAnalytics, measurementId: e.target.value },
                  }))
                }
                placeholder="G-XXXXXXXXXX"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Google Tag Manager Container ID (Optional)
              </label>
              <input
                type="text"
                value={settings.googleAnalytics.gtmContainerId}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleAnalytics: { ...s.googleAnalytics, gtmContainerId: e.target.value },
                  }))
                }
                placeholder="GTM-XXXXXXX"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.googleAnalytics.trackFirstPartyEvents}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleAnalytics: {
                      ...s.googleAnalytics,
                      trackFirstPartyEvents: e.target.checked,
                    },
                  }))
                }
              />
              <span>Record first-party pageviews &amp; UTM traffic for Unified Google Hub</span>
            </label>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
            <Search className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-bold text-slate-900">Google Search Console</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Verified Property URL
              </label>
              <input
                type="url"
                value={settings.googleSearchConsole.propertyUrl}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleSearchConsole: {
                      ...s.googleSearchConsole,
                      propertyUrl: e.target.value,
                    },
                  }))
                }
                placeholder="https://your-domain.com"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                HTML Verification Token (auto-injected in &lt;head&gt;)
              </label>
              <input
                type="text"
                value={settings.googleSearchConsole.verificationToken}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleSearchConsole: {
                      ...s.googleSearchConsole,
                      verificationToken: e.target.value,
                    },
                  }))
                }
                placeholder="Paste content value from google-site-verification meta tag"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sitemap Path
                </label>
                <input
                  type="text"
                  value={settings.googleSearchConsole.sitemapUrl}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      googleSearchConsole: {
                        ...s.googleSearchConsole,
                        sitemapUrl: e.target.value,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Target Country Code
                </label>
                <input
                  type="text"
                  value={settings.googleSearchConsole.targetCountry}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      googleSearchConsole: {
                        ...s.googleSearchConsole,
                        targetCountry: e.target.value.toUpperCase(),
                      },
                    }))
                  }
                  placeholder="PH"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 3. GOOGLE TRENDS & PUBLIC LIVE CHAT WIDGET */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
            <TrendingUp className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-bold text-slate-900">Google Trends Defaults</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Default Region Code (ISO-2)
              </label>
              <input
                type="text"
                value={settings.googleTrends.defaultGeo}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    googleTrends: { ...s.googleTrends, defaultGeo: e.target.value.toUpperCase() },
                  }))
                }
                placeholder="PH"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tracked Pet-Care Keywords (comma separated)
              </label>
              <textarea
                rows={3}
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 resize-none"
              />
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-teal-700" />
              <h2 className="text-sm font-bold text-slate-900">Public Live Chat Widget</h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.liveChat.enabled}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    liveChat: { ...s.liveChat, enabled: e.target.checked },
                  }))
                }
              />
              <span>Visible on Public Pages</span>
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Welcome Heading
              </label>
              <input
                type="text"
                value={settings.liveChat.welcomeHeading}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    liveChat: { ...s.liveChat, welcomeHeading: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Pre-Chat Form Intro Copy
              </label>
              <input
                type="text"
                value={settings.liveChat.welcomeSubtext}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    liveChat: { ...s.liveChat, welcomeSubtext: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Response Time Hint
              </label>
              <input
                type="text"
                value={settings.liveChat.responseTimeHint}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    liveChat: { ...s.liveChat, responseTimeHint: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>
        </section>
      </div>

      {/* 4. READ-ONLY SERVER ENVIRONMENT SECRETS READINESS */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Server Environment Secrets Readiness (Read-Only)
              </h2>
              <p className="text-xs text-slate-500">
                Manage sensitive secrets securely in AI Studio Settings &gt; Secrets and Vercel
                Environment Variables.
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Env Variable</th>
                <th className="py-3 px-3">Service</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4">Setup Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {secretsReadiness.map((item) => (
                <tr key={item.key}>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">{item.key}</td>
                  <td className="py-3 px-3 text-slate-700">
                    {item.label} <span className="text-slate-300 mx-1">·</span>{" "}
                    <span className="text-slate-500">{item.category}</span>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {item.configured ? (
                      <span className="font-semibold text-emerald-700">Configured</span>
                    ) : (
                      <span className="font-semibold text-amber-700">Not Set</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-500">{item.hint}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </form>
  );
}
