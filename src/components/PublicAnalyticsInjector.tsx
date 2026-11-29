import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { PublicIntegrationConfig } from "../lib/liveCrmIntegrationsTypes";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function PublicAnalyticsInjector() {
  const location = useLocation();
  const [config, setConfig] = useState<PublicIntegrationConfig | null>(null);
  const lastTrackedPathRef = useRef<string>("");

  useEffect(() => {
    let active = true;
    fetch("/api/public/integrations/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.config) {
          setConfig(data.config as PublicIntegrationConfig);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  // Inject Google Search Console verification meta tag + GA4 gtag.js safely
  useEffect(() => {
    if (!config) return;

    const rawToken = (config.googleSearchConsole.verificationToken || "").trim();
    if (rawToken) {
      const cleanToken = rawToken.replace(/^google-site-verification=/i, "").trim();
      let meta = document.querySelector<HTMLMetaElement>('meta[name="google-site-verification"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "google-site-verification";
        document.head.appendChild(meta);
      }
      meta.content = cleanToken;
    }

    const gaId = (config.googleAnalytics.measurementId || "").trim();
    if (config.googleAnalytics.enabled && /^G-[A-Z0-9]{4,20}$/i.test(gaId)) {
      const existing = document.getElementById("pawshield-ga4-script");
      if (!existing) {
        const script = document.createElement("script");
        script.id = "pawshield-ga4-script";
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
        document.head.appendChild(script);

        window.dataLayer = window.dataLayer || [];
        window.gtag = function gtag(...args: unknown[]) {
          window.dataLayer?.push(args);
        };
        window.gtag("js", new Date());
        window.gtag("config", gaId, { send_page_view: false });
      }
    }
  }, [config]);

  // Track public page views (first-party telemetry + GA4 page_view)
  useEffect(() => {
    if (!config) return;
    if (location.pathname.startsWith("/admin")) return;

    const fullPath = `${location.pathname}${location.search}`;
    if (lastTrackedPathRef.current === fullPath) return;
    lastTrackedPathRef.current = fullPath;

    const searchParams = new URLSearchParams(location.search);
    const utmSource = searchParams.get("utm_source") || "";
    const utmMedium = searchParams.get("utm_medium") || "";
    const utmCampaign = searchParams.get("utm_campaign") || "";

    let referrerHost = "";
    try {
      if (document.referrer) {
        const refUrl = new URL(document.referrer);
        if (refUrl.host !== window.location.host) {
          referrerHost = refUrl.host;
        }
      }
    } catch {
      // ignore invalid referrer
    }

    if (config.googleAnalytics.trackFirstPartyEvents) {
      fetch("/api/public/integrations/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "pageview",
          pagePath: location.pathname,
          referrerHost,
          utmSource,
          utmMedium,
          utmCampaign,
        }),
        keepalive: true,
      }).catch(() => {});
    }

    if (config.googleAnalytics.enabled && config.googleAnalytics.measurementId && window.gtag) {
      window.gtag("event", "page_view", {
        page_path: fullPath,
        page_location: window.location.href,
      });
    }
  }, [config, location.pathname, location.search]);

  return null;
}
