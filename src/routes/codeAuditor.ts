import { Router, type Response } from "express";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  deleteFullAppCodeAudit,
  getFullAppCodeAuditById,
  getLatestFullAppCodeAudit,
  listFullAppCodeAuditHistory,
  runFullAppCodeAudit,
  runGeminiDeepCodeReview,
} from "../services/FullAppCodeAuditorService.ts";
import type { AuditDomain } from "../lib/codeAuditorTypes.ts";

export const codeAuditorRouter = Router();

codeAuditorRouter.use(requireAuth, requireRole(["ADMIN"]));

// GET /api/v1/admin/code-auditor/latest
codeAuditorRouter.get("/latest", async (_req: AuthRequest, res: Response) => {
  try {
    const [latest, history] = await Promise.all([
      getLatestFullAppCodeAudit(),
      listFullAppCodeAuditHistory(20),
    ]);
    res.json({ report: latest, history });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load latest full-app audit." });
  }
});

// GET /api/v1/admin/code-auditor/history
codeAuditorRouter.get("/history", async (req: AuthRequest, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 20;
    const history = await listFullAppCodeAuditHistory(limit);
    res.json({ history });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load audit history." });
  }
});

// GET /api/v1/admin/code-auditor/scans/:id
codeAuditorRouter.get("/scans/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid scan ID." });
      return;
    }
    const report = await getFullAppCodeAuditById(id);
    if (!report) {
      res.status(404).json({ error: "Audit scan not found." });
      return;
    }
    res.json({ report });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load audit scan." });
  }
});

// POST /api/v1/admin/code-auditor/scan
codeAuditorRouter.post("/scan", async (req: AuthRequest, res: Response) => {
  try {
    const scopes = Array.isArray(req.body?.scopes) ? (req.body.scopes as AuditDomain[]) : undefined;
    const actor = req.user?.email || req.user?.uid || "admin";
    const report = await runFullAppCodeAudit({ scopes, triggeredBy: actor });
    const history = await listFullAppCodeAuditHistory(20);
    res.status(201).json({ report, history });
  } catch (err: any) {
    console.error("POST /code-auditor/scan error:", err);
    res.status(500).json({ error: err?.message || "Failed to run full-app code audit." });
  }
});

// POST /api/v1/admin/code-auditor/scans/:id/ai-review
codeAuditorRouter.post("/scans/:id/ai-review", async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid scan ID." });
      return;
    }
    const report = await runGeminiDeepCodeReview(id);
    res.json({ report });
  } catch (err: any) {
    const status = err?.message?.includes("GEMINI_API_KEY") ? 503 : 500;
    res.status(status).json({ error: err?.message || "Gemini AI deep review failed." });
  }
});

// DELETE /api/v1/admin/code-auditor/scans/:id
codeAuditorRouter.delete("/scans/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid scan ID." });
      return;
    }
    const deleted = await deleteFullAppCodeAudit(id);
    if (!deleted) {
      res.status(404).json({ error: "Audit scan not found." });
      return;
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to delete audit scan." });
  }
});
