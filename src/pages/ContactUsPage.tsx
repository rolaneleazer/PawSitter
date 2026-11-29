import React, { useState } from "react";
import { Mail, Clock, ShieldCheck, Send, CheckCircle2 } from "lucide-react";
import { useToast } from "../components/ToastContext";
import { useSiteConfig } from "../lib/SiteConfigContext";

export function ContactUsPage() {
  const { toast } = useToast();
  const { siteConfig } = useSiteConfig();
  const page = siteConfig.pages.contact;
  const theme = siteConfig.theme;
  const footer = siteConfig.footer;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("Finding a Pet Sitter");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !message) {
      toast({ title: "Incomplete Form", description: "Please fill out all required fields.", type: "error" });
      return;
    }
    setSubmitted(true);
    toast({ title: "Message Received", description: "Our pet care support team will reply within 1 business day.", type: "success" });
  };

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <div className="border-b pb-8 mb-8" style={{ borderColor: theme.borderColor }}>
        {page.kicker && (
          <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: theme.brandPrimary }}>
            {page.kicker}
          </p>
        )}
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: theme.textPrimary }}>
          {page.headline}
        </h1>
        <p className="text-sm mt-2 max-w-2xl" style={{ color: theme.textMuted }}>
          {page.subheadline}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Support Channels */}
        <div className="space-y-5">
          <div
            className="p-6 rounded-2xl border space-y-4"
            style={{ backgroundColor: theme.sectionAltBg, borderColor: theme.borderColor }}
          >
            <h3 className="font-bold text-sm" style={{ color: theme.textPrimary }}>
              {page.sectionTitle || "Direct Support Channels"}
            </h3>

            <div className="flex items-start gap-3 text-xs" style={{ color: theme.textMuted }}>
              <Mail className="w-4 h-4 shrink-0 mt-0.5" style={{ color: theme.brandPrimary }} />
              <div>
                <p className="font-semibold" style={{ color: theme.textPrimary }}>Pet Care Support Email</p>
                <a href={`mailto:${footer.supportEmail}`} className="hover:underline" style={{ color: theme.brandPrimary }}>
                  {footer.supportEmail}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3 text-xs" style={{ color: theme.textMuted }}>
              <Clock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: theme.brandPrimary }} />
              <div>
                <p className="font-semibold" style={{ color: theme.textPrimary }}>Support Hours</p>
                <p>{footer.supportHours}</p>
              </div>
            </div>

            <div className="flex items-start gap-3 text-xs" style={{ color: theme.textMuted }}>
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: theme.brandPrimary }} />
              <div>
                <p className="font-semibold" style={{ color: theme.textPrimary }}>Booking & Safety Desk</p>
                <p>Priority assistance for active pet stays and caregiver verification.</p>
              </div>
            </div>
          </div>

          <div
            className="p-5 rounded-2xl border text-xs space-y-1.5"
            style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
          >
            <p className="font-bold" style={{ color: theme.textPrimary }}>{page.bodyTitle}</p>
            <p className="leading-relaxed" style={{ color: theme.textMuted }}>
              {page.bodyContent}
            </p>
          </div>
        </div>

        {/* Contact Form */}
        <div className="md:col-span-2">
          {submitted ? (
            <div
              className="p-8 rounded-2xl border text-center space-y-4 shadow-xs"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Message Received</h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Thank you for reaching out. We have logged your inquiry for <strong>{email}</strong> and will reply within one business day.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setName("");
                  setEmail("");
                  setMessage("");
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold"
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="p-6 sm:p-8 rounded-2xl border shadow-xs space-y-4"
              style={{ backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Camille Santos"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Topic
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                >
                  <option value="Finding a Pet Sitter">Finding an Available Pet Sitter</option>
                  <option value="Booking & Escrow Help">Booking Changes, Escrow & Refunds</option>
                  <option value="Sitter Verification">Becoming a Verified Caregiver</option>
                  <option value="Privacy Request">Privacy & Account Data Request</option>
                  <option value="General Question">General Feedback or Question</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  How Can We Help? *
                </label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your dates, neighborhood, or booking question..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 font-bold text-sm rounded-xl transition-opacity hover:opacity-90 flex items-center justify-center gap-2 shadow-xs"
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
              >
                <Send className="w-4 h-4" />
                <span>{page.primaryBtnText || "Send Support Message"}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
