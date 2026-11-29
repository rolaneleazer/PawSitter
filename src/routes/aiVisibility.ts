import { Router, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  deleteAiVisibilityProbe,
  listAiVisibilityProbes,
  loadAiVisibilitySettings,
  loadPublishedGuides,
  renderLlmsTxt,
  renderRobotsTxt,
  renderSitemapXml,
  resolveEffectiveOrigin,
  runLiveGeminiSearchProbe,
  runVisibilityReadinessAudit,
  saveAiVisibilitySettings,
} from "../services/AiVisibilityService.ts";
import type { AiVisibilitySettings } from "../lib/aiVisibilityTypes.ts";

export const aiVisibilityRouter = Router();

function getRequestOrigin(req: AuthRequest): string {
  const protoHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
  const proto = protoHeader.split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] as string) || req.get("host") || "";
  if (host) {
    return `${proto}://${host}`;
  }
  return process.env.APP_URL || "https://pawshield.local";
}

// GET /api/v1/admin/ai-visibility/settings
aiVisibilityRouter.get(
  "/settings",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { settings, siteConfig } = await loadAiVisibilitySettings();
      const requestOrigin = getRequestOrigin(req);
      const effectiveOrigin = resolveEffectiveOrigin(settings, requestOrigin);
      const guides = await loadPublishedGuides(false);

      res.json({
        settings,
        brandName: siteConfig.global.siteName,
        tagline: siteConfig.global.tagline,
        effectiveOrigin,
        requestOrigin,
        publishedGuidesCount: guides.length,
        homeSeo: {
          title: siteConfig.pages.home?.seoTitle || siteConfig.global.siteName,
          description: siteConfig.pages.home?.seoDescription || siteConfig.global.tagline,
        },
        previews: {
          robotsTxt: renderRobotsTxt(effectiveOrigin, settings),
          llmsTxt: renderLlmsTxt(effectiveOrigin, settings, siteConfig, guides),
          sitemapXml: renderSitemapXml(effectiveOrigin, siteConfig, guides),
        },
      });
    } catch (err: any) {
      console.error("GET /api/v1/admin/ai-visibility/settings error:", err);
      res.status(500).json({ error: err?.message || "Failed to load AI visibility settings" });
    }
  }
);

// PUT /api/v1/admin/ai-visibility/settings
aiVisibilityRouter.put(
  "/settings",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const saved = await saveAiVisibilitySettings(req.body as Partial<AiVisibilitySettings>, actor);
      const { siteConfig } = await loadAiVisibilitySettings();
      const requestOrigin = getRequestOrigin(req);
      const effectiveOrigin = resolveEffectiveOrigin(saved, requestOrigin);
      const guides = await loadPublishedGuides(false);

      res.json({
        success: true,
        settings: saved,
        effectiveOrigin,
        previews: {
          robotsTxt: renderRobotsTxt(effectiveOrigin, saved),
          llmsTxt: renderLlmsTxt(effectiveOrigin, saved, siteConfig, guides),
          sitemapXml: renderSitemapXml(effectiveOrigin, siteConfig, guides),
        },
      });
    } catch (err: any) {
      console.error("PUT /api/v1/admin/ai-visibility/settings error:", err);
      res.status(400).json({ error: err?.message || "Failed to save AI visibility settings" });
    }
  }
);

// GET /api/v1/admin/ai-visibility/probes
aiVisibilityRouter.get(
  "/probes",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const limit = Number(req.query.limit || 40);
      const probes = await listAiVisibilityProbes(limit);
      const citedCount = probes.filter((p) => p.visibilityStatus === "CITED").length;
      const mentionedCount = probes.filter((p) => p.brandMentioned).length;
      res.json({
        probes,
        stats: {
          total: probes.length,
          citedCount,
          mentionedCount,
          notFoundCount: probes.filter((p) => p.visibilityStatus === "NOT_FOUND").length,
          lastCheckedAt: probes[0]?.createdAt || null,
        },
      });
    } catch (err: any) {
      console.error("GET /api/v1/admin/ai-visibility/probes error:", err);
      res.status(500).json({ error: err?.message || "Failed to fetch probe history" });
    }
  }
);

// POST /api/v1/admin/ai-visibility/probe
aiVisibilityRouter.post(
  "/probe",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const rawQuery = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      if (!rawQuery) {
        res.status(400).json({ error: "Please enter a search query to test." });
        return;
      }

      const actor = req.user?.email || req.user?.uid || "admin";
      const { settings, siteConfig } = await loadAiVisibilitySettings();
      const requestOrigin = getRequestOrigin(req);

      const probe = await runLiveGeminiSearchProbe({
        query: rawQuery,
        settings,
        siteConfig,
        actor,
        requestOrigin,
      });

      res.status(201).json({ probe });
    } catch (err: any) {
      console.error("POST /api/v1/admin/ai-visibility/probe error:", err);
      const status =
        typeof err?.status === "number" && err.status >= 400 && err.status < 600
          ? err.status
          : err?.message?.includes("GEMINI_API_KEY")
          ? 503
          : 500;
      res.status(status).json({
        error: err?.message || "Live Gemini Search check failed. Please verify your Gemini API configuration.",
      });
    }
  }
);

// DELETE /api/v1/admin/ai-visibility/probes/:id
aiVisibilityRouter.delete(
  "/probes/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid probe ID" });
        return;
      }
      const deleted = await deleteAiVisibilityProbe(id);
      if (!deleted) {
        res.status(404).json({ error: "Probe record not found" });
        return;
      }
      res.json({ success: true, id });
    } catch (err: any) {
      console.error("DELETE /api/v1/admin/ai-visibility/probes/:id error:", err);
      res.status(500).json({ error: err?.message || "Failed to delete probe record" });
    }
  }
);

// POST /api/v1/admin/ai-visibility/audit
aiVisibilityRouter.post(
  "/audit",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { settings, siteConfig } = await loadAiVisibilitySettings();
      const requestOrigin = getRequestOrigin(req);
      const report = await runVisibilityReadinessAudit(settings, siteConfig, requestOrigin);
      res.json(report);
    } catch (err: any) {
      console.error("POST /api/v1/admin/ai-visibility/audit error:", err);
      res.status(500).json({ error: err?.message || "Failed to run visibility readiness audit" });
    }
  }
);
