import { Router, type Request, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import { loadAiVisibilitySettings, resolveEffectiveOrigin } from "../services/AiVisibilityService.ts";
import {
  autoOptimizeBlogDraft,
  createManualBlogDraft,
  deleteBlogPost,
  deleteScrapedTrend,
  generateSeoArticleFromTopic,
  getBlogPostById,
  getBlogShareKit,
  getMarketingStudioOverview,
  getPublishedBlogPostBySlug,
  listPublishedBlogPosts,
  publishBlogPost,
  scrapeLiveTrends,
  unpublishBlogPost,
  updateBlogPostDraft,
  updateTrendStatus,
} from "../services/MarketingContentService.ts";
import type { TrendSourceType, TrendStatus } from "../lib/marketingStudioTypes.ts";

export const adminMarketingStudioRouter = Router();
export const publicBlogRouter = Router();

function getRequestOrigin(req: Request): string {
  const protoHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
  const proto = protoHeader.split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] as string) || req.get("host") || "";
  if (host) return `${proto}://${host}`;
  return process.env.APP_URL || "https://pawshield.local";
}

// ============================================================
// ADMIN ROUTES: /api/v1/admin/marketing-studio
// ============================================================

adminMarketingStudioRouter.get(
  "/overview",
  requireAuth,
  requireRole(["ADMIN"]),
  async (_req: AuthRequest, res: Response) => {
    try {
      const overview = await getMarketingStudioOverview();
      res.json(overview);
    } catch (err: any) {
      console.error("GET /marketing-studio/overview error:", err);
      res.status(500).json({ error: err?.message || "Failed to load Marketing & SEO Studio" });
    }
  }
);

adminMarketingStudioRouter.post(
  "/trends/scrape",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      const region = typeof req.body?.region === "string" ? req.body.region.trim() : "PH";
      const validSourceSet = new Set<TrendSourceType>([
        "google_trends",
        "google_news",
        "reddit",
        "gemini_search",
      ]);
      const sources: TrendSourceType[] = Array.isArray(req.body?.sources)
        ? req.body.sources.filter((s: unknown): s is TrendSourceType =>
            typeof s === "string" && validSourceSet.has(s as TrendSourceType)
          )
        : ["google_trends", "google_news", "reddit", "gemini_search"];

      const result = await scrapeLiveTrends({
        query: query || "pet sitting dog cat care tips",
        region,
        sources,
      });
      res.json(result);
    } catch (err: any) {
      console.error("POST /marketing-studio/trends/scrape error:", err);
      res.status(500).json({ error: err?.message || "Live trend scraping failed" });
    }
  }
);

adminMarketingStudioRouter.patch(
  "/trends/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid trend ID" });
        return;
      }
      const status = String(req.body?.status || "NEW") as TrendStatus;
      const updated = await updateTrendStatus(id, status);
      if (!updated) {
        res.status(404).json({ error: "Trend item not found" });
        return;
      }
      res.json({ trend: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to update trend status" });
    }
  }
);

adminMarketingStudioRouter.delete(
  "/trends/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid trend ID" });
        return;
      }
      const ok = await deleteScrapedTrend(id);
      if (!ok) {
        res.status(404).json({ error: "Trend item not found" });
        return;
      }
      res.json({ deleted: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete trend" });
    }
  }
);

adminMarketingStudioRouter.post(
  "/articles/generate",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { siteConfig } = await loadAiVisibilitySettings();
      const trendId = req.body?.trendId ? Number(req.body.trendId) : undefined;
      const topic = typeof req.body?.topic === "string" ? req.body.topic.trim() : undefined;
      const focusKeyword =
        typeof req.body?.focusKeyword === "string" ? req.body.focusKeyword.trim() : undefined;
      const category =
        typeof req.body?.category === "string" ? req.body.category.trim() : undefined;
      const region = typeof req.body?.region === "string" ? req.body.region.trim() : "PH";

      const post = await generateSeoArticleFromTopic({
        trendId: trendId && Number.isInteger(trendId) ? trendId : undefined,
        topic,
        focusKeyword,
        category,
        region,
        brandName: siteConfig.global.siteName || "PawShield",
      });

      res.status(201).json({ post });
    } catch (err: any) {
      console.error("POST /marketing-studio/articles/generate error:", err);
      const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 400;
      res.status(status).json({ error: err?.message || "Failed to generate SEO article" });
    }
  }
);

adminMarketingStudioRouter.post(
  "/articles",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const post = await createManualBlogDraft(req.body || {});
      res.status(201).json({ post });
    } catch (err: any) {
      console.error("POST /marketing-studio/articles error:", err);
      res.status(400).json({ error: err?.message || "Failed to create draft article" });
    }
  }
);

adminMarketingStudioRouter.get(
  "/articles/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const post = await getBlogPostById(id);
      if (!post) {
        res.status(404).json({ error: "Article not found" });
        return;
      }
      res.json({ post });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load article" });
    }
  }
);

adminMarketingStudioRouter.put(
  "/articles/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const post = await updateBlogPostDraft(id, req.body || {});
      res.json({ post });
    } catch (err: any) {
      const status = err?.statusCode || 400;
      res.status(status).json({
        error: err?.message || "Failed to update article",
        complianceReport: err?.complianceReport,
      });
    }
  }
);

adminMarketingStudioRouter.post(
  "/articles/:id/auto-optimize",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const post = await autoOptimizeBlogDraft(id);
      res.json({ post });
    } catch (err: any) {
      console.error("POST /marketing-studio/articles/:id/auto-optimize error:", err);
      const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 400;
      res.status(status).json({ error: err?.message || "Auto-optimization failed" });
    }
  }
);

adminMarketingStudioRouter.post(
  "/articles/:id/publish",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const actor = req.user?.email || "admin";
      const { post } = await publishBlogPost(id, actor);

      const { settings } = await loadAiVisibilitySettings();
      const origin = resolveEffectiveOrigin(settings, getRequestOrigin(req));
      const shareKit = await getBlogShareKit(post.id, origin);

      res.json({ post, shareKit });
    } catch (err: any) {
      const status = err?.statusCode || 400;
      res.status(status).json({
        error: err?.message || "Publishing blocked by compliance gate",
        complianceReport: err?.complianceReport,
      });
    }
  }
);

adminMarketingStudioRouter.post(
  "/articles/:id/unpublish",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const post = await unpublishBlogPost(id);
      if (!post) {
        res.status(404).json({ error: "Article not found" });
        return;
      }
      res.json({ post });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to unpublish article" });
    }
  }
);

adminMarketingStudioRouter.delete(
  "/articles/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const deleted = await deleteBlogPost(id);
      if (!deleted) {
        res.status(404).json({ error: "Article not found" });
        return;
      }
      res.json({ deleted: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete article" });
    }
  }
);

adminMarketingStudioRouter.get(
  "/articles/:id/share-kit",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid article ID" });
        return;
      }
      const { settings } = await loadAiVisibilitySettings();
      const origin = resolveEffectiveOrigin(settings, getRequestOrigin(req));
      const shareKit = await getBlogShareKit(id, origin);
      res.json({ shareKit });
    } catch (err: any) {
      const status = err?.statusCode || 500;
      res.status(status).json({ error: err?.message || "Failed to build share kit" });
    }
  }
);

// ============================================================
// PUBLIC ROUTES: /api/public/blog
// ============================================================

publicBlogRouter.get("/", async (req: Request, res: Response) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "ALL";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const limit = Number(req.query.limit || 30);
    const posts = await listPublishedBlogPosts({ category, search, limit });
    res.json({ posts });
  } catch (err: any) {
    console.error("GET /api/public/blog error:", err);
    res.status(500).json({ error: "Failed to load blog articles" });
  }
});

publicBlogRouter.get("/:slug", async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || "").trim();
    const post = await getPublishedBlogPostBySlug(slug, true);
    if (!post) {
      res.status(404).json({ error: "Article not found" });
      return;
    }
    const allRecent = await listPublishedBlogPosts({ limit: 8 });
    const related = allRecent.filter((p) => p.slug !== post.slug).slice(0, 3);
    res.json({ post, related });
  } catch (err: any) {
    console.error("GET /api/public/blog/:slug error:", err);
    res.status(500).json({ error: "Failed to load article" });
  }
});
