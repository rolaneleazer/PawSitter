import { Router, type Request, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import { loadAiVisibilitySettings, resolveEffectiveOrigin } from "../services/AiVisibilityService.ts";
import {
  createTrackedShortLink,
  deleteSavedLead,
  deleteSocialCampaign,
  deleteTrackedShortLink,
  discoverLiveSocialThreads,
  generateHelpfulRepliesWithAI,
  generateTrendingPostWithAI,
  getSocialGrowthOverview,
  listSavedLeads,
  listSocialCampaigns,
  listTrackedShortLinks,
  resolveTrackedRedirectAndLogClick,
  saveDiscoveredLead,
  saveSocialCampaign,
  updateSavedLead,
  updateSocialCampaign,
} from "../services/SocialGrowthService.ts";
import type {
  PostFormat,
  SocialPlatform,
  VoiceAngle,
} from "../lib/socialGrowthTypes.ts";

export const socialGrowthRouter = Router();

function getRequestOrigin(req: Request): string {
  const protoHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
  const proto = protoHeader.split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] as string) || req.get("host") || "";
  if (host) return `${proto}://${host}`;
  return process.env.APP_URL || "https://pawshield.local";
}

// Public short-link redirect handler mounted at GET /go/:code
export async function handleTrackedShortLinkRedirect(req: Request, res: Response) {
  try {
    const code = String(req.params.code || "");
    const targetPath = await resolveTrackedRedirectAndLogClick(
      code,
      req.get("referer") || req.get("referrer"),
      req.get("user-agent")
    );
    if (!targetPath) {
      res.redirect(302, "/search");
      return;
    }
    res.redirect(302, targetPath);
  } catch (err) {
    console.error("Tracked link redirect error:", err);
    res.redirect(302, "/search");
  }
}

// GET /api/v1/admin/social-growth/overview
socialGrowthRouter.get(
  "/overview",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const origin = getRequestOrigin(req);
      const [overview, leads, campaigns, links] = await Promise.all([
        getSocialGrowthOverview(origin),
        listSavedLeads(50),
        listSocialCampaigns(50),
        listTrackedShortLinks(50),
      ]);
      res.json({ overview, leads, campaigns, links });
    } catch (err: any) {
      console.error("GET /social-growth/overview error:", err);
      res.status(500).json({ error: err?.message || "Failed to load Social Growth Studio" });
    }
  }
);

// POST /api/v1/admin/social-growth/discover
socialGrowthRouter.post(
  "/discover",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      const platforms = Array.isArray(req.body?.platforms)
        ? (req.body.platforms as SocialPlatform[])
        : [];
      const region = typeof req.body?.region === "string" ? req.body.region.trim() : "";

      const result = await discoverLiveSocialThreads({ query, platforms, region });
      res.json(result);
    } catch (err: any) {
      console.error("POST /social-growth/discover error:", err);
      const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 400;
      res.status(status).json({ error: err?.message || "Live thread discovery failed" });
    }
  }
);

// Leads CRUD
socialGrowthRouter.post(
  "/leads",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const saved = await saveDiscoveredLead(req.body, actor);
      res.status(201).json({ lead: saved });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to save lead" });
    }
  }
);

socialGrowthRouter.patch(
  "/leads/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid lead ID" });
        return;
      }
      const updated = await updateSavedLead(id, {
        status: req.body?.status,
        notes: req.body?.notes,
      });
      if (!updated) {
        res.status(404).json({ error: "Lead not found" });
        return;
      }
      res.json({ lead: updated });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to update lead" });
    }
  }
);

socialGrowthRouter.delete(
  "/leads/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const deleted = await deleteSavedLead(id);
      if (!deleted) {
        res.status(404).json({ error: "Lead not found" });
        return;
      }
      res.json({ success: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete lead" });
    }
  }
);

// POST /api/v1/admin/social-growth/generate-post
socialGrowthRouter.post(
  "/generate-post",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const platform = (req.body?.platform || "facebook") as SocialPlatform;
      const format = (req.body?.format || "POST") as PostFormat;
      const destinationPath = typeof req.body?.destinationPath === "string" ? req.body.destinationPath : "/search";
      const voiceAngle = (req.body?.voiceAngle || "warm_pet_parent") as VoiceAngle;
      const topic = typeof req.body?.topic === "string" ? req.body.topic.trim() : "";

      if (!topic) {
        res.status(400).json({ error: "Please enter a topic or select a discovered thread first." });
        return;
      }

      const { settings, siteConfig } = await loadAiVisibilitySettings();
      const effectiveOrigin = resolveEffectiveOrigin(settings, getRequestOrigin(req));

      const trackedLink = await createTrackedShortLink({
        label: `${platform.toUpperCase()} · ${topic.slice(0, 60)}`,
        platform,
        destinationPath,
        utmCampaign: topic.slice(0, 50),
        actor,
      });
      const trackedUrl = `${effectiveOrigin}/go/${trackedLink.code}`;

      const generated = await generateTrendingPostWithAI({
        platform,
        format,
        destinationPath: trackedLink.destinationPath,
        voiceAngle,
        topic,
        sourceThreadTitle: req.body?.sourceThreadTitle,
        sourceThreadSnippet: req.body?.sourceThreadSnippet,
        trackedUrl,
        brandName: siteConfig.global.siteName,
        tagline: siteConfig.global.tagline,
      });

      res.json({ generated, trackedLink, trackedUrl });
    } catch (err: any) {
      console.error("POST /social-growth/generate-post error:", err);
      const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: err?.message || "Failed to generate trending post" });
    }
  }
);

// POST /api/v1/admin/social-growth/generate-replies
socialGrowthRouter.post(
  "/generate-replies",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const platform = (req.body?.platform || "reddit") as SocialPlatform;
      const threadTitle = typeof req.body?.threadTitle === "string" ? req.body.threadTitle.trim() : "";
      const threadSnippet = typeof req.body?.threadSnippet === "string" ? req.body.threadSnippet.trim() : "";
      const destinationPath = typeof req.body?.destinationPath === "string" ? req.body.destinationPath : "/search";

      if (!threadTitle) {
        res.status(400).json({ error: "Please select or enter a thread question to draft replies." });
        return;
      }

      const { settings, siteConfig } = await loadAiVisibilitySettings();
      const effectiveOrigin = resolveEffectiveOrigin(settings, getRequestOrigin(req));

      const trackedLink = await createTrackedShortLink({
        label: `Reply · ${threadTitle.slice(0, 60)}`,
        platform,
        destinationPath,
        utmCampaign: `reply-${threadTitle.slice(0, 40)}`,
        actor,
      });
      const trackedUrl = `${effectiveOrigin}/go/${trackedLink.code}`;

      const replies = await generateHelpfulRepliesWithAI({
        platform,
        threadTitle,
        threadSnippet,
        destinationPath: trackedLink.destinationPath,
        trackedUrl,
        brandName: siteConfig.global.siteName,
      });

      res.json({ replies, trackedLink, trackedUrl });
    } catch (err: any) {
      console.error("POST /social-growth/generate-replies error:", err);
      const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: err?.message || "Failed to draft replies" });
    }
  }
);

// Campaigns CRUD
socialGrowthRouter.post(
  "/campaigns",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const campaign = await saveSocialCampaign({
        platform: req.body?.platform || "facebook",
        format: req.body?.format || "POST",
        title: req.body?.title || "Untitled Campaign",
        hook: req.body?.hook || "",
        contentBlocks: req.body?.contentBlocks || [],
        callToAction: req.body?.callToAction || "",
        hashtags: req.body?.hashtags || [],
        firstComment: req.body?.firstComment || "",
        postingTip: req.body?.postingTip || "",
        destinationPath: req.body?.destinationPath || "/search",
        trackedLinkId: req.body?.trackedLinkId || null,
        sourceThreadId: req.body?.sourceThreadId || null,
        status: req.body?.status || "READY",
        publishedUrl: req.body?.publishedUrl || "",
        actor,
      });
      res.status(201).json({ campaign });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to save campaign" });
    }
  }
);

socialGrowthRouter.patch(
  "/campaigns/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid campaign ID" });
        return;
      }
      const campaign = await updateSocialCampaign(id, req.body || {});
      if (!campaign) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      res.json({ campaign });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to update campaign" });
    }
  }
);

socialGrowthRouter.delete(
  "/campaigns/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const deleted = await deleteSocialCampaign(id);
      if (!deleted) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      res.json({ success: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete campaign" });
    }
  }
);

// Manual Tracked Short Links CRUD
socialGrowthRouter.post(
  "/links",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.user?.email || req.user?.uid || "admin";
      const link = await createTrackedShortLink({
        label: req.body?.label || "Custom Social Link",
        platform: (req.body?.platform || "facebook") as SocialPlatform,
        destinationPath: req.body?.destinationPath || "/search",
        utmCampaign: req.body?.utmCampaign || req.body?.label || "social-link",
        actor,
      });
      res.status(201).json({ link });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to create tracked link" });
    }
  }
);

socialGrowthRouter.delete(
  "/links/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const deleted = await deleteTrackedShortLink(id);
      if (!deleted) {
        res.status(404).json({ error: "Tracked link not found" });
        return;
      }
      res.json({ success: true, id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to delete tracked link" });
    }
  }
);
