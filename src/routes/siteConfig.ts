import { Router, type Response } from "express";
import { pool } from "../db/index.ts";
import { AuthRequest, requireAuth, requireRole } from "../middleware/auth.ts";
import {
  DEFAULT_SITE_CMS_CONFIG,
  mergeSiteCmsConfig,
  type SiteCmsConfig,
} from "../lib/siteConfigTypes.ts";

export const siteConfigRouter = Router();

async function ensureSiteCmsTable() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_cms_configs (
      id SERIAL PRIMARY KEY,
      config_json JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

async function loadSiteCmsConfigFromDb(): Promise<SiteCmsConfig> {
  await ensureSiteCmsTable();
  const res = await pool.query(
    "SELECT config_json, updated_at FROM site_cms_configs ORDER BY id DESC LIMIT 1"
  );

  if (res.rows.length > 0 && res.rows[0].config_json) {
    return mergeSiteCmsConfig({
      ...res.rows[0].config_json,
      updatedAt: res.rows[0].updated_at
        ? new Date(res.rows[0].updated_at).toISOString()
        : new Date().toISOString(),
    });
  }

  // Migrate any existing brand/hero settings from homepage_configs if present
  let initial = DEFAULT_SITE_CMS_CONFIG;
  try {
    const hpRes = await pool.query(
      "SELECT * FROM homepage_configs ORDER BY id DESC LIMIT 1"
    );
    if (hpRes.rows.length > 0) {
      const hp = hpRes.rows[0];
      initial = mergeSiteCmsConfig({
        global: {
          ...DEFAULT_SITE_CMS_CONFIG.global,
          siteName: hp.logo_text || DEFAULT_SITE_CMS_CONFIG.global.siteName,
          tagline: hp.logo_tagline || DEFAULT_SITE_CMS_CONFIG.global.tagline,
          logoUrl: hp.logo_url || "",
        },
        pages: {
          ...DEFAULT_SITE_CMS_CONFIG.pages,
          home: {
            ...DEFAULT_SITE_CMS_CONFIG.pages.home,
            heroImageUrl: hp.hero_image_url || "",
            secondaryImageUrl: hp.services_image_url || "",
          },
        },
      });
    }
  } catch {
    // homepage_configs may not exist yet on fresh database; defaults remain valid
  }

  await pool.query(
    "INSERT INTO site_cms_configs (config_json, updated_by) VALUES ($1, $2)",
    [JSON.stringify(initial), "system_seed"]
  );

  return initial;
}

siteConfigRouter.get("/", async (_req, res: Response) => {
  try {
    const config = await loadSiteCmsConfigFromDb();
    res.json(config);
  } catch (err: any) {
    console.warn("GET /api/site-config fallback:", err?.message || err);
    res.json(DEFAULT_SITE_CMS_CONFIG);
  }
});

siteConfigRouter.put(
  "/",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      await ensureSiteCmsTable();
      const incoming = req.body as Partial<SiteCmsConfig>;
      const merged = mergeSiteCmsConfig({
        ...incoming,
        updatedAt: new Date().toISOString(),
      });

      const actor = req.user?.email || req.user?.uid || "admin";
      const existing = await pool.query(
        "SELECT id FROM site_cms_configs ORDER BY id DESC LIMIT 1"
      );

      if (existing.rows.length > 0) {
        await pool.query(
          "UPDATE site_cms_configs SET config_json = $1, updated_by = $2, updated_at = NOW() WHERE id = $3",
          [JSON.stringify(merged), actor, existing.rows[0].id]
        );
      } else {
        await pool.query(
          "INSERT INTO site_cms_configs (config_json, updated_by) VALUES ($1, $2)",
          [JSON.stringify(merged), actor]
        );
      }

      // Sync shared brand + Home fields back into homepage_configs for backward compatibility
      try {
        const hpCheck = await pool.query(
          "SELECT id FROM homepage_configs ORDER BY id DESC LIMIT 1"
        );
        if (hpCheck.rows.length > 0) {
          await pool.query(
            `UPDATE homepage_configs SET
              logo_url = $1,
              logo_text = $2,
              logo_tagline = $3,
              hero_headline = $4,
              hero_subheadline = $5,
              hero_primary_btn_text = $6,
              hero_secondary_btn_text = $7,
              hero_image_url = $8,
              services_image_url = $9,
              why_title = $10,
              why_subtitle = $11,
              editorial_title = $12,
              editorial_body = $13,
              seo_keywords = $14,
              updated_at = NOW()
            WHERE id = $15`,
            [
              merged.global.logoUrl || "",
              merged.global.siteName || "PawShield",
              merged.global.tagline || "Trusted Neighborhood Pet Care",
              merged.pages.home.headline,
              merged.pages.home.subheadline,
              merged.pages.home.primaryBtnText,
              merged.pages.home.secondaryBtnText,
              merged.pages.home.heroImageUrl || "",
              merged.pages.home.secondaryImageUrl || "",
              merged.pages.home.sectionTitle,
              merged.pages.home.sectionSubtitle,
              merged.pages.home.bodyTitle,
              merged.pages.home.bodyContent,
              JSON.stringify(merged.pages.home.seoKeywords || []),
              hpCheck.rows[0].id,
            ]
          );
        }
      } catch (syncErr) {
        console.warn("homepage_configs sync note:", syncErr);
      }

      res.json({ success: true, config: merged });
    } catch (err: any) {
      console.error("PUT /api/site-config error:", err);
      res.status(500).json({ error: "Failed to save site configuration" });
    }
  }
);

siteConfigRouter.post(
  "/reset",
  requireAuth,
  requireRole(["ADMIN"]),
  async (req: AuthRequest, res: Response) => {
    try {
      await ensureSiteCmsTable();
      const fresh = mergeSiteCmsConfig({
        ...DEFAULT_SITE_CMS_CONFIG,
        updatedAt: new Date().toISOString(),
      });
      const actor = req.user?.email || req.user?.uid || "admin";
      const existing = await pool.query(
        "SELECT id FROM site_cms_configs ORDER BY id DESC LIMIT 1"
      );

      if (existing.rows.length > 0) {
        await pool.query(
          "UPDATE site_cms_configs SET config_json = $1, updated_by = $2, updated_at = NOW() WHERE id = $3",
          [JSON.stringify(fresh), actor, existing.rows[0].id]
        );
      } else {
        await pool.query(
          "INSERT INTO site_cms_configs (config_json, updated_by) VALUES ($1, $2)",
          [JSON.stringify(fresh), actor]
        );
      }

      res.json({ success: true, config: fresh });
    } catch (err: any) {
      console.error("POST /api/site-config/reset error:", err);
      res.status(500).json({ error: "Failed to reset site configuration" });
    }
  }
);
