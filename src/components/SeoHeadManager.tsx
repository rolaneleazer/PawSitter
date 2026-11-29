import { useEffect } from "react";
import { useLocation } from "react-router";
import { resolveCorePageKey, useSiteConfig } from "../lib/SiteConfigContext";

function upsertMetaTag(attr: "name" | "property", key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href: string) {
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

export function SeoHeadManager() {
  const { siteConfig } = useSiteConfig();
  const location = useLocation();

  // Apply CSS custom properties for global theme colors
  useEffect(() => {
    const root = document.documentElement;
    const t = siteConfig.theme;
    root.style.setProperty("--ps-canvas-bg", t.canvasBg);
    root.style.setProperty("--ps-surface-bg", t.surfaceBg);
    root.style.setProperty("--ps-section-alt-bg", t.sectionAltBg);
    root.style.setProperty("--ps-text-primary", t.textPrimary);
    root.style.setProperty("--ps-text-muted", t.textMuted);
    root.style.setProperty("--ps-border-color", t.borderColor);
    root.style.setProperty("--ps-brand-primary", t.brandPrimary);
    root.style.setProperty("--ps-brand-primary-text", t.brandPrimaryText);
    root.style.setProperty("--ps-brand-accent", t.brandAccent);
    root.style.setProperty("--ps-header-bg", t.headerBg);
    root.style.setProperty("--ps-header-text", t.headerText);
    root.style.setProperty("--ps-header-border", t.headerBorder);
    root.style.setProperty("--ps-footer-bg", t.footerBg);
    root.style.setProperty("--ps-footer-text", t.footerText);
    root.style.setProperty("--ps-primary-btn-bg", t.primaryBtnBg);
    root.style.setProperty("--ps-primary-btn-text", t.primaryBtnText);
    root.style.setProperty("--ps-secondary-btn-bg", t.secondaryBtnBg);
    root.style.setProperty("--ps-secondary-btn-text", t.secondaryBtnText);
    root.style.setProperty("--ps-secondary-btn-border", t.secondaryBtnBorder);
  }, [siteConfig.theme]);

  // Apply dynamic favicon
  useEffect(() => {
    const faviconHref = siteConfig.global.faviconUrl || "/favicon.svg";
    let link = document.getElementById("site-favicon") as HTMLLinkElement | null;
    if (!link) {
      link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    }
    if (!link) {
      link = document.createElement("link");
      link.id = "site-favicon";
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = faviconHref;
    if (faviconHref.endsWith(".svg") || faviconHref.startsWith("data:image/svg")) {
      link.type = "image/svg+xml";
    } else if (faviconHref.endsWith(".png") || faviconHref.startsWith("data:image/png")) {
      link.type = "image/png";
    } else if (faviconHref.endsWith(".ico") || faviconHref.startsWith("data:image/x-icon")) {
      link.type = "image/x-icon";
    } else {
      link.removeAttribute("type");
    }
  }, [siteConfig.global.faviconUrl]);

  // Update per-route SEO meta tags & Schema.org structured data
  useEffect(() => {
    const pathname = location.pathname;

    // GuideDetailPage & BlogPostDetailPage handle article-specific title, meta description & JSON-LD
    const isGuideDetail = /^\/guides\/[^/]+$/.test(pathname);
    const isBlogDetail = /^\/blog\/[^/]+$/.test(pathname);
    const isAdminOrPrivate =
      pathname.startsWith("/admin") ||
      pathname.startsWith("/sitter/") ||
      pathname.startsWith("/my-bookings") ||
      pathname.startsWith("/profile") ||
      pathname.startsWith("/notifications") ||
      pathname.startsWith("/book/");

    if (isGuideDetail || isBlogDetail) {
      upsertMetaTag("name", "robots", "index, follow");
      return;
    }

    const pageKey = resolveCorePageKey(pathname);
    const page = siteConfig.pages[pageKey];
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const canonicalUrl = `${origin}${pathname}`;

    const title = isAdminOrPrivate
      ? `${siteConfig.global.siteName} Workspace`
      : page.seoTitle || `${page.headline} | ${siteConfig.global.siteName}`;
    const description =
      page.seoDescription || siteConfig.footer.description;
    const ogImage =
      page.ogImageUrl ||
      page.heroImageUrl ||
      siteConfig.global.defaultOgImageUrl ||
      "";

    document.title = title;
    upsertMetaTag("name", "description", description);
    upsertMetaTag(
      "name",
      "keywords",
      (page.seoKeywords || []).join(", ")
    );
    upsertMetaTag(
      "name",
      "robots",
      isAdminOrPrivate || page.noIndex ? "noindex, nofollow" : "index, follow"
    );
    upsertMetaTag("property", "og:title", title);
    upsertMetaTag("property", "og:description", description);
    upsertMetaTag("property", "og:url", canonicalUrl);
    upsertMetaTag("property", "og:site_name", siteConfig.global.siteName);
    if (ogImage) {
      upsertMetaTag("property", "og:image", ogImage);
      upsertMetaTag("name", "twitter:image", ogImage);
    }
    upsertMetaTag("name", "twitter:card", "summary_large_image");
    upsertMetaTag("name", "twitter:title", title);
    upsertMetaTag("name", "twitter:description", description);
    upsertCanonical(canonicalUrl);

    // Inject structured Schema.org graph for public pages
    const existingScript = document.getElementById("pawshield-route-jsonld");
    if (existingScript) existingScript.remove();

    if (!isAdminOrPrivate && !page.noIndex) {
      const schemaGraph = {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            name: siteConfig.global.organizationSchemaName || siteConfig.global.siteName,
            url: origin || "/",
            logo: siteConfig.global.logoUrl || `${origin}/favicon.svg`,
            contactPoint: {
              "@type": "ContactPoint",
              email: siteConfig.footer.supportEmail,
              contactType: "customer support",
            },
          },
          {
            "@type": "WebSite",
            name: siteConfig.global.siteName,
            url: origin || "/",
            potentialAction: {
              "@type": "SearchAction",
              target: `${origin}/search?location={search_term_string}`,
              "query-input": "required name=search_term_string",
            },
          },
          {
            "@type": page.schemaType || "WebPage",
            name: title,
            description,
            url: canonicalUrl,
          },
        ],
      };

      const script = document.createElement("script");
      script.id = "pawshield-route-jsonld";
      script.type = "application/ld+json";
      script.text = JSON.stringify(schemaGraph);
      document.head.appendChild(script);
    }
  }, [location.pathname, siteConfig]);

  return null;
}
