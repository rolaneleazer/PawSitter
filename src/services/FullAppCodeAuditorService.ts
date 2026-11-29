import crypto from "crypto";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { pool } from "../db/index.ts";
import { OwaspAuditService } from "./OwaspAuditService.ts";
import {
  ALL_AUDIT_DOMAINS,
  SEVERITY_ORDER,
  type AuditDomain,
  type AuditDomainSummary,
  type AuditFinding,
  type AuditSeverity,
  type FeatureCoverageMap,
  type FullAppAuditHistoryItem,
  type FullAppAuditReport,
} from "../lib/codeAuditorTypes.ts";

let auditTableReady = false;

export async function ensureFullAppCodeAuditorTable(): Promise<void> {
  if (!pool || auditTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS full_app_code_audits (
      id SERIAL PRIMARY KEY,
      scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
      total_files_scanned INTEGER NOT NULL DEFAULT 0,
      total_lines_scanned INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      total_issues INTEGER NOT NULL DEFAULT 0,
      critical_count INTEGER NOT NULL DEFAULT 0,
      high_count INTEGER NOT NULL DEFAULT 0,
      medium_count INTEGER NOT NULL DEFAULT 0,
      low_count INTEGER NOT NULL DEFAULT 0,
      info_count INTEGER NOT NULL DEFAULT 0,
      owasp_score INTEGER NOT NULL DEFAULT 100,
      owasp_grade TEXT NOT NULL DEFAULT 'A+',
      report_json JSONB NOT NULL,
      ai_deep_review_markdown TEXT,
      ai_deep_review_model TEXT,
      ai_deep_reviewed_at TIMESTAMP,
      triggered_by TEXT DEFAULT 'admin',
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  auditTableReady = true;
}

const WORKSPACE_ROOT = path.resolve(process.cwd());
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  ".next",
  ".vercel",
  "coverage",
  "build",
  "drizzle",
  ".aistudio",
]);
const ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".html", ".json"]);
const ROOT_EXTRA_FILES = new Set([
  "server.ts",
  "index.html",
  "package.json",
  "vite.config.ts",
  "tsconfig.json",
  ".env.example",
  "vercel.json",
]);
// Avoid self-matching regex rule definitions inside scanner files
const SELF_EXCLUDED_REL_PATHS = new Set([
  "src/services/FullAppCodeAuditorService.ts",
  "src/services/OwaspAuditService.ts",
]);

function isPathStrictlyInsideWorkspace(absPath: string): boolean {
  const resolved = path.resolve(absPath);
  return resolved.startsWith(WORKSPACE_ROOT + path.sep);
}

interface ScannedFile {
  relPath: string;
  absPath: string;
  content: string;
  lines: string[];
}

function walkWorkspaceSourceFiles(): ScannedFile[] {
  const collected: ScannedFile[] = [];

  const readIfSafe = (absPath: string) => {
    if (!isPathStrictlyInsideWorkspace(absPath)) return;
    const relPath = path.relative(WORKSPACE_ROOT, absPath).split(path.sep).join("/");
    if (relPath.startsWith(".env") && relPath !== ".env.example") return;
    if (SELF_EXCLUDED_REL_PATHS.has(relPath)) return;

    try {
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size > 450 * 1024) return;
      const content = fs.readFileSync(absPath, "utf8");
      collected.push({
        relPath,
        absPath,
        content,
        lines: content.split(/\r?\n/),
      });
    } catch {
      // Skip unreadable files
    }
  };

  // Root config & entry files
  for (const rootFile of ROOT_EXTRA_FILES) {
    const candidate = path.resolve(WORKSPACE_ROOT, rootFile);
    if (fs.existsSync(candidate)) {
      readIfSafe(candidate);
    }
  }

  // Recursive walk under src/ and api/
  const walkDir = (dirAbs: string) => {
    if (!isPathStrictlyInsideWorkspace(dirAbs) && dirAbs !== WORKSPACE_ROOT) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".env")) continue;
      const fullPath = path.resolve(dirAbs, entry.name);
      if (!isPathStrictlyInsideWorkspace(fullPath)) continue;

      if (entry.isDirectory()) {
        walkDir(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ALLOWED_EXTENSIONS.has(ext)) {
          readIfSafe(fullPath);
        }
      }
    }
  };

  for (const sub of ["src", "api"]) {
    const target = path.resolve(WORKSPACE_ROOT, sub);
    if (fs.existsSync(target)) walkDir(target);
  }

  return collected;
}

/**
 * Automatically redacts any potential secret literal, credential, or token
 * so raw secrets never appear in the DB, UI, or copied AI repair prompt.
 */
export function redactSensitiveSnippet(rawLine: string): string {
  let clean = rawLine.trim().slice(0, 180);
  clean = clean.replace(/AIza[0-9A-Za-z\-_]{16,}/g, "[REDACTED_GOOGLE_KEY]");
  clean = clean.replace(/sk-(?:live|test|proj)?-?[0-9A-Za-z\-_]{12,}/g, "[REDACTED_SECRET_KEY]");
  clean = clean.replace(/gh[pousr]_[0-9A-Za-z]{16,}/g, "[REDACTED_GITHUB_TOKEN]");
  clean = clean.replace(/eyJ[0-9A-Za-z\-_]{15,}\.[0-9A-Za-z\-_]{10,}\.?[0-9A-Za-z\-_]*/g, "[REDACTED_JWT]");
  clean = clean.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)([^@\s]+)(@)/gi, "$1[REDACTED_DB_PASS]$3");
  clean = clean.replace(
    /((?:password|passwd|secret|api_?key|auth_?code|smtp_?pass|private_?key|token)\s*[:=]\s*["'`])([^"'`]{3,})(["'`])/gi,
    "$1[REDACTED_SECRET]$3"
  );
  return clean;
}

function makeFindingId(ruleId: string, filePath: string, line: number): string {
  return crypto
    .createHash("sha1")
    .update(`${ruleId}|${filePath}|${line}`)
    .digest("hex")
    .slice(0, 12);
}

function isCommentOnlyLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("<!--");
}

function buildRouteMatcher(registeredPaths: string[]): (targetPath: string) => boolean {
  const regexes: RegExp[] = [];
  for (const raw of registeredPaths) {
    const clean = raw.replace(/\/+$/, "") || "/";
    if (clean === "*") continue;
    const escaped = clean
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/:[A-Za-z0-9_]+/g, "[^/]+")
      .replace(/\\\*/g, ".*");
    regexes.push(new RegExp(`^${escaped}$`));
  }

  return (targetPath: string) => {
    const stripped = targetPath.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
    if (
      stripped.startsWith("/api/") ||
      stripped.startsWith("/go/") ||
      stripped === "/sitemap.xml" ||
      stripped === "/robots.txt" ||
      stripped === "/llms.txt" ||
      stripped === "/llms-full.txt" ||
      stripped === "/ads.txt"
    ) {
      return true;
    }
    return regexes.some((rx) => rx.test(stripped));
  };
}

function analyzeFeatureCoverage(files: ScannedFile[]): FeatureCoverageMap {
  const appFile = files.find((f) => f.relPath === "src/App.tsx");
  const serverFile = files.find((f) => f.relPath === "server.ts");
  const pageFiles = files.filter((f) => /^src\/pages\/[^/]+\.tsx$/.test(f.relPath));

  const frontendRoutes: FeatureCoverageMap["frontendRoutes"] = [];
  const registeredPaths: string[] = ["/"];

  if (appFile) {
    let insideAdminBlock = false;
    for (let i = 0; i < appFile.lines.length; i++) {
      const line = appFile.lines[i];
      if (line.includes('path="admin"')) {
        insideAdminBlock = true;
        registeredPaths.push("/admin");
      }
      if (insideAdminBlock && line.includes("{/* Fallback */}")) {
        insideAdminBlock = false;
      }

      const routeMatch = line.match(/<Route\s+[^>]*path="([^"]+)"/);
      if (routeMatch) {
        const rawPath = routeMatch[1];
        if (rawPath === "*") continue;
        const normalized = insideAdminBlock && !rawPath.startsWith("/") && rawPath !== "admin"
          ? `/admin/${rawPath}`
          : rawPath.startsWith("/")
          ? rawPath
          : `/${rawPath}`;

        const compMatch = line.match(/element=\{<([A-Za-z0-9_]+)/);
        const component = compMatch ? compMatch[1] : "ProtectedRoute";
        const isProtected = line.includes("ProtectedRoute") || insideAdminBlock;
        const isAdmin = normalized.startsWith("/admin");

        if (!registeredPaths.includes(normalized)) {
          registeredPaths.push(normalized);
        }
        frontendRoutes.push({
          path: normalized,
          component,
          isProtected,
          isAdmin,
        });
      }
    }
  }

  // Detect unmounted page files (pages not imported in App.tsx)
  const appContent = appFile?.content || "";
  const unmountedPageFiles: string[] = [];
  for (const pf of pageFiles) {
    const baseName = path.basename(pf.relPath, ".tsx");
    if (!appContent.includes(baseName)) {
      unmountedPageFiles.push(pf.relPath);
    }
  }

  // Extract API router mounts from server.ts
  const apiMounts: FeatureCoverageMap["apiMounts"] = [];
  if (serverFile) {
    const mountRegex = /app\.use\(\s*["'](\/api[^"']*)["']\s*,\s*([^)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mountRegex.exec(serverFile.content)) !== null) {
      const prefix = m[1];
      const args = m[2];
      const requiresAuth = args.includes("requireAuth");
      const parts = args.split(",").map((p) => p.trim());
      const routerName = parts[parts.length - 1] || "router";
      apiMounts.push({ prefix, routerName, requiresAuth });
    }
  }

  // Count backend API route handlers across src/routes/*.ts and server.ts
  let apiEndpointsCount = 0;
  for (const file of files) {
    if (file.relPath === "server.ts" || file.relPath.startsWith("src/routes/")) {
      const matches = file.content.match(/\b(?:app|router|[a-zA-Z0-9_]+Router)\.(get|post|put|patch|delete)\s*\(/g);
      apiEndpointsCount += matches ? matches.length : 0;
    }
  }

  // Scan internal links across frontend files to detect broken links
  const matchesRegisteredRoute = buildRouteMatcher(registeredPaths);
  const brokenInternalLinks: FeatureCoverageMap["brokenInternalLinks"] = [];
  const seenBroken = new Set<string>();

  for (const file of files) {
    if (!file.relPath.startsWith("src/pages/") && !file.relPath.startsWith("src/components/")) {
      continue;
    }
    for (let i = 0; i < file.lines.length; i++) {
      const line = file.lines[i];
      if (isCommentOnlyLine(line)) continue;
      // Match static internal <Link to="/..."> or navigate("/...")
      const linkMatches = line.matchAll(/(?:to=|navigate\()\s*["'](\/[a-zA-Z0-9\-_/]*)["']/g);
      for (const lm of linkMatches) {
        const target = lm[1];
        if (!target || target === "/") continue;
        if (!matchesRegisteredRoute(target)) {
          const key = `${file.relPath}:${i + 1}:${target}`;
          if (!seenBroken.has(key)) {
            seenBroken.add(key);
            brokenInternalLinks.push({
              filePath: file.relPath,
              line: i + 1,
              targetPath: target,
            });
          }
        }
      }
    }
  }

  return {
    frontendPagesCount: pageFiles.length,
    registeredRoutesCount: registeredPaths.length,
    apiRouterMountsCount: apiMounts.length,
    apiEndpointsCount,
    frontendRoutes,
    apiMounts,
    brokenInternalLinks,
    unmountedPageFiles,
  };
}

export async function runFullAppCodeAudit(params: {
  scopes?: AuditDomain[];
  triggeredBy: string;
}): Promise<FullAppAuditReport> {
  const startTime = Date.now();
  const validDomains = new Set<AuditDomain>(ALL_AUDIT_DOMAINS.map((d) => d.id));
  const requestedScopes: AuditDomain[] =
    Array.isArray(params.scopes) && params.scopes.length > 0
      ? params.scopes.filter((s): s is AuditDomain => validDomains.has(s))
      : ALL_AUDIT_DOMAINS.map((d) => d.id);
  const activeScopes = new Set<AuditDomain>(requestedScopes);

  const files = walkWorkspaceSourceFiles();
  const totalLinesScanned = files.reduce((sum, f) => sum + f.lines.length, 0);
  const featureCoverage = analyzeFeatureCoverage(files);

  const findings: AuditFinding[] = [];
  const seenFindingIds = new Set<string>();

  const pushFinding = (f: Omit<AuditFinding, "id">) => {
    const id = makeFindingId(f.ruleId, f.filePath, f.line);
    if (seenFindingIds.has(id)) return;
    seenFindingIds.add(id);
    findings.push({
      id,
      ...f,
      evidence: redactSensitiveSnippet(f.evidence),
    });
  };

  // ============================================================================
  // 1. REUSE EXISTING OWASP 2026 ENGINE + REAL STATIC SECURITY CHECKS
  // ============================================================================
  let owaspScoreSnapshot = {
    score: 100,
    grade: "A+",
    failedCount: 0,
    warningCount: 0,
  };

  if (activeScopes.has("SECURITY_OWASP")) {
    try {
      const owaspReport = await OwaspAuditService.runFullAudit(params.triggeredBy);
      owaspScoreSnapshot = {
        score: owaspReport.overallScore,
        grade: owaspReport.grade,
        failedCount: owaspReport.failedTests,
        warningCount: owaspReport.warningTests,
      };
      for (const test of owaspReport.testResults) {
        if (test.status === "FAILED" || test.status === "WARNING") {
          pushFinding({
            ruleId: `OWASP-${test.code}`,
            domain: "SECURITY_OWASP",
            owaspCategory: test.category,
            severity: test.severity,
            title: test.name,
            filePath: (test.targetFile || "server.ts").replace(/^\/+/, ""),
            line: 0,
            description: test.description,
            evidence: test.evidence,
            fixInstruction: test.remediationPrompt || test.recommendation,
            source: "OWASP_ENGINE",
          });
        }
      }
    } catch (err: any) {
      console.warn("OWASP reuse engine note:", err?.message || err);
    }

    // Real file-by-file security static checks
    for (const file of files) {
      const isCode = /\.(ts|tsx|js|jsx)$/.test(file.relPath);
      if (!isCode) continue;

      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i];
        if (isCommentOnlyLine(line)) continue;
        const lineNo = i + 1;

        // XSS: dangerouslySetInnerHTML / innerHTML / document.write
        if (/dangerouslySetInnerHTML|\.(?:innerHTML|outerHTML)\s*=|document\.write\s*\(/.test(line)) {
          pushFinding({
            ruleId: "SEC-XSS-RAW-HTML",
            domain: "SECURITY_OWASP",
            owaspCategory: "A03_INJECTION",
            severity: "HIGH",
            title: "Raw HTML injection sink detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Direct HTML injection bypasses React's automatic output escaping and can lead to Cross-Site Scripting (XSS) if any untrusted data reaches this sink.",
            evidence: line,
            fixInstruction:
              "Replace raw HTML injection with standard React JSX text/element rendering, or strictly sanitize trusted markup with a vetted allowlist sanitizer before rendering.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Dynamic code execution: eval / new Function
        if (/\beval\s*\(|new\s+Function\s*\(/.test(line)) {
          pushFinding({
            ruleId: "SEC-EVAL-EXEC",
            domain: "SECURITY_OWASP",
            owaspCategory: "A03_INJECTION",
            severity: "CRITICAL",
            title: "Dynamic code execution (eval / new Function)",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Executing strings as JavaScript allows arbitrary code execution if user-influenced input reaches this call.",
            evidence: line,
            fixInstruction:
              "Remove eval() / new Function() and replace with safe JSON parsing, explicit lookup maps, or structured logic.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Command injection: shell execution on backend
        if (
          (file.relPath === "server.ts" || file.relPath.startsWith("src/routes/") || file.relPath.startsWith("src/services/")) &&
          (/\bexecSync\s*\(|\bchild_process\b|shell\s*:\s*true/.test(line))
        ) {
          pushFinding({
            ruleId: "SEC-CMD-SHELL",
            domain: "SECURITY_OWASP",
            owaspCategory: "A03_INJECTION",
            severity: "HIGH",
            title: "Shell command execution surface detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Invoking OS shell commands from backend code creates command-injection risk if any user input is interpolated.",
            evidence: line,
            fixInstruction:
              "Avoid shell execution or use execFile/spawn with shell: false and strictly allowlisted static arguments.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // SQL template interpolation inside pool.query(`...${...}`)
        if (
          /pool\.query\s*\(\s*`[^`]*\$\{/.test(line) &&
          !/\$\{params\.length\}/.test(line)
        ) {
          pushFinding({
            ruleId: "SEC-SQL-INTERPOLATION",
            domain: "SECURITY_OWASP",
            owaspCategory: "A03_INJECTION",
            severity: "CRITICAL",
            title: "Template literal interpolation inside SQL query",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Interpolating variables directly into a SQL template literal can introduce SQL injection vulnerabilities.",
            evidence: line,
            fixInstruction:
              "Refactor to parameterized SQL placeholders ($1, $2, ...) with a separate values array, or validate dynamic SQL identifiers against a strict static allowlist.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Wildcard CORS header
        if (/Access-Control-Allow-Origin["']?\s*,\s*["']\*["']|origin\s*:\s*["']\*["']/.test(line)) {
          pushFinding({
            ruleId: "SEC-WILDCARD-CORS",
            domain: "SECURITY_OWASP",
            owaspCategory: "A05_SECURITY_MISCONFIGURATION",
            severity: "MEDIUM",
            title: "Wildcard CORS origin policy detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Permitting '*' in Access-Control-Allow-Origin lets any external website read responses from this endpoint.",
            evidence: line,
            fixInstruction:
              "Restrict CORS origins to your explicitly configured application origin(s) and never allow wildcard CORS on authenticated API routes.",
            source: "STATIC_CODE_SCAN",
          });
        }
      }
    }
  }

  // ============================================================================
  // 2. API AUTH, RBAC & INPUT VALIDATION COVERAGE
  // ============================================================================
  if (activeScopes.has("API_AUTH_VALIDATION")) {
    // Check router mounts in server.ts for sensitive prefixes missing requireAuth
    const sensitivePrefixes = ["/api/v1/admin", "/api/bookings", "/api/pets", "/api/payments", "/api/notifications"];
    for (const mount of featureCoverage.apiMounts) {
      if (sensitivePrefixes.some((sp) => mount.prefix.startsWith(sp)) && !mount.requiresAuth) {
        pushFinding({
          ruleId: "AUTH-UNPROTECTED-MOUNT",
          domain: "API_AUTH_VALIDATION",
          owaspCategory: "A01_BROKEN_ACCESS_CONTROL",
          severity: "HIGH",
          title: `Sensitive API mount '${mount.prefix}' missing top-level requireAuth`,
          filePath: "server.ts",
          line: 0,
          description: `Router '${mount.routerName}' mounted at '${mount.prefix}' does not include requireAuth middleware at mount level.`,
          evidence: `app.use("${mount.prefix}", ${mount.routerName})`,
          fixInstruction: `Ensure requireAuth is applied either at app.use("${mount.prefix}", requireAuth, ${mount.routerName}) or on every sensitive route inside ${mount.routerName}.`,
          source: "STATIC_CODE_SCAN",
        });
      }
    }

    // Check route files for admin mutations missing requireRole or client localStorage token usage
    for (const file of files) {
      if (file.relPath.startsWith("src/routes/")) {
        for (let i = 0; i < file.lines.length; i++) {
          const line = file.lines[i];
          if (isCommentOnlyLine(line)) continue;
          const lineNo = i + 1;

          // Look for admin-only route paths missing requireRole
          const routeDecl = line.match(/\.(post|put|patch|delete)\s*\(\s*["']([^"']+)["']/);
          if (routeDecl && file.relPath.includes("admin")) {
            const windowText = file.lines.slice(i, Math.min(i + 5, file.lines.length)).join(" ");
            if (!windowText.includes("requireRole")) {
              pushFinding({
                ruleId: "AUTH-ADMIN-MISSING-ROLE",
                domain: "API_AUTH_VALIDATION",
                owaspCategory: "A01_BROKEN_ACCESS_CONTROL",
                severity: "HIGH",
                title: `Admin mutation route '${routeDecl[2]}' missing explicit requireRole check`,
                filePath: file.relPath,
                line: lineNo,
                description:
                  "Write operations inside admin route modules should explicitly enforce requireRole(['ADMIN']) at the route or router level.",
                evidence: line,
                fixInstruction: `Add requireRole(["ADMIN"]) middleware to the ${routeDecl[1].toUpperCase()} "${routeDecl[2]}" handler (or apply router.use(requireRole(["ADMIN"])) at the top of the file).`,
                source: "STATIC_CODE_SCAN",
              });
            }
          }
        }
      }

      // Check frontend token persistence in localStorage (informational/medium security hygiene)
      if (file.relPath.startsWith("src/")) {
        for (let i = 0; i < file.lines.length; i++) {
          const line = file.lines[i];
          if (isCommentOnlyLine(line)) continue;
          if (/localStorage\.setItem\s*\(\s*["'][^"']*token/i.test(line)) {
            pushFinding({
              ruleId: "AUTH-LOCALSTORAGE-TOKEN",
              domain: "API_AUTH_VALIDATION",
              owaspCategory: "A07_AUTH_FAILURES",
              severity: "MEDIUM",
              title: "Auth session token stored in browser localStorage",
              filePath: file.relPath,
              line: i + 1,
              description:
                "Storing bearer tokens in localStorage makes them readable to any JavaScript running in the page context if an XSS vulnerability occurs.",
              evidence: line,
              fixInstruction:
                "Prefer keeping short-lived session tokens in React/JS memory or HttpOnly; Secure; SameSite=None; Partitioned cookies verified by the server.",
              source: "STATIC_CODE_SCAN",
            });
          }
        }
      }
    }
  }

  // ============================================================================
  // 3. FRONTEND PAGES, ROUTES & BROKEN LINK CHECKS
  // ============================================================================
  if (activeScopes.has("FRONTEND_ROUTES_LINKS")) {
    for (const broken of featureCoverage.brokenInternalLinks) {
      pushFinding({
        ruleId: "UI-BROKEN-INTERNAL-LINK",
        domain: "FRONTEND_ROUTES_LINKS",
        severity: "HIGH",
        title: `Broken or unregistered internal route '${broken.targetPath}'`,
        filePath: broken.filePath,
        line: broken.line,
        description: `Navigation target '${broken.targetPath}' does not match any registered <Route> in src/App.tsx and will fall through to the catch-all redirect.`,
        evidence: `Link/navigate -> "${broken.targetPath}"`,
        fixInstruction: `Update the link in ${broken.filePath}:${broken.line} to point to an active route, or register <Route path="${broken.targetPath.replace(/^\//, "")}" ... /> in src/App.tsx.`,
        source: "STATIC_CODE_SCAN",
      });
    }

    for (const unmounted of featureCoverage.unmountedPageFiles) {
      pushFinding({
        ruleId: "UI-UNMOUNTED-PAGE",
        domain: "FRONTEND_ROUTES_LINKS",
        severity: "LOW",
        title: `Unmounted page module '${path.basename(unmounted)}'`,
        filePath: unmounted,
        line: 1,
        description:
          "This page component exists in src/pages/ but is not imported or mounted in src/App.tsx.",
        evidence: `Page file not referenced in src/App.tsx: ${unmounted}`,
        fixInstruction:
          "Either wire this page to a route in src/App.tsx if it is an active feature, or remove it if it has been superseded to reduce dead code.",
        source: "STATIC_CODE_SCAN",
      });
    }

    for (const file of files) {
      if (!file.relPath.endsWith(".tsx")) continue;
      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i];
        if (isCommentOnlyLine(line)) continue;
        const lineNo = i + 1;

        // Browser alert/confirm/prompt break in sandboxed iframes
        if (/\bwindow\.(alert|confirm|prompt)\s*\(/.test(line)) {
          pushFinding({
            ruleId: "UI-WINDOW-DIALOG",
            domain: "FRONTEND_ROUTES_LINKS",
            severity: "MEDIUM",
            title: "Iframe-incompatible browser dialog (window.alert / confirm / prompt)",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Native browser dialogs can be silently blocked inside embedded iframe previews and interrupt mobile UX.",
            evidence: line,
            fixInstruction:
              "Replace window.alert/confirm/prompt with an inline confirmation dialog or useToast() notification.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Fragile external placeholder image hosts
        if (/via\.placeholder\.com|picsum\.photos/.test(line)) {
          pushFinding({
            ruleId: "UI-FRAGILE-IMAGE-HOST",
            domain: "FRONTEND_ROUTES_LINKS",
            severity: "LOW",
            title: "External placeholder image URL detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Third-party placeholder hosts can fail or get blocked in production sandboxes, causing broken images.",
            evidence: line,
            fixInstruction:
              "Replace with a local generated asset in /src/assets/images/ or a styled inline SVG fallback.",
            source: "STATIC_CODE_SCAN",
          });
        }
      }
    }
  }

  // ============================================================================
  // 4. SECRETS, DEPENDENCIES & CONFIG HYGIENE
  // ============================================================================
  if (activeScopes.has("SECRETS_DEPS_CONFIG")) {
    const envExampleFile = files.find((f) => f.relPath === ".env.example");
    const envExampleText = envExampleFile?.content || "";
    const pkgFile = files.find((f) => f.relPath === "package.json");

    // Check package.json dependencies & scripts
    if (pkgFile) {
      try {
        const pkg = JSON.parse(pkgFile.content);
        const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (allDeps["@google/generative-ai"]) {
          pushFinding({
            ruleId: "DEP-LEGACY-GEMINI-SDK",
            domain: "SECRETS_DEPS_CONFIG",
            owaspCategory: "A06_VULNERABLE_COMPONENTS",
            severity: "HIGH",
            title: "Legacy @google/generative-ai package still listed in package.json",
            filePath: "package.json",
            line: 1,
            description:
              "The legacy @google/generative-ai SDK is deprecated in favor of @google/genai.",
            evidence: `"@google/generative-ai": "${allDeps["@google/generative-ai"]}"`,
            fixInstruction:
              "Migrate any remaining imports to @google/genai and remove @google/generative-ai from package.json.",
            source: "STATIC_CODE_SCAN",
          });
        }
        for (const [dep, ver] of Object.entries(allDeps)) {
          if (ver === "*" || ver === "latest") {
            pushFinding({
              ruleId: "DEP-UNPINNED-VERSION",
              domain: "SECRETS_DEPS_CONFIG",
              owaspCategory: "A06_VULNERABLE_COMPONENTS",
              severity: "MEDIUM",
              title: `Unpinned dependency version for '${dep}'`,
              filePath: "package.json",
              line: 1,
              description: `Using "${ver}" for '${dep}' can introduce unexpected breaking changes or supply-chain regressions on fresh installs.`,
              evidence: `"${dep}": "${ver}"`,
              fixInstruction: `Pin '${dep}' to a specific semantic version range (e.g., ^x.y.z) in package.json.`,
              source: "STATIC_CODE_SCAN",
            });
          }
        }
      } catch {
        // ignore invalid json
      }
    }

    const referencedServerEnvVars = new Set<string>();

    for (const file of files) {
      if (file.relPath === ".env.example" || file.relPath === "package.json") continue;

      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i];
        if (isCommentOnlyLine(line)) continue;
        const lineNo = i + 1;

        // Hardcoded Google / OpenAI / Stripe / GitHub secret patterns
        if (/AIza[0-9A-Za-z\-_]{30,}|sk-(?:live|test|proj)-[0-9A-Za-z\-_]{20,}|gh[pousr]_[0-9A-Za-z]{24,}/.test(line)) {
          pushFinding({
            ruleId: "SEC-HARDCODED-KEY",
            domain: "SECRETS_DEPS_CONFIG",
            owaspCategory: "A02_CRYPTOGRAPHIC_FAILURES",
            severity: "CRITICAL",
            title: "Potential hardcoded API key or credential detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "A string matching an API key or access token format appears directly in source code. (Value has been automatically redacted.)",
            evidence: line,
            fixInstruction:
              "Rotate this credential immediately, remove the literal from source code, and read it strictly from server-side process.env.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Plaintext default/seed admin passwords
        if (
          /password_hash.*["']123["']|password\s*===?\s*["']123["']/.test(line)
        ) {
          pushFinding({
            ruleId: "SEC-WEAK-HARDCODED-PASS",
            domain: "SECRETS_DEPS_CONFIG",
            owaspCategory: "A07_AUTH_FAILURES",
            severity: "HIGH",
            title: "Weak hardcoded default password literal ('123') detected",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Seeded or fallback accounts with a hardcoded weak password ('123') create an authentication bypass risk in production deployments.",
            evidence: line,
            fixInstruction:
              "Remove plaintext weak default passwords, hash passwords with scrypt/bcrypt, and gate any dev-only seed passwords behind NODE_ENV !== 'production' or a server environment secret.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Private secret leaked via VITE_ client prefix
        if (/VITE_(?:STRIPE_SECRET|DATABASE_URL|SMTP_PASS|JWT_SECRET|GEMINI_API_KEY|FIREBASE_PRIVATE_KEY)/.test(line)) {
          pushFinding({
            ruleId: "SEC-VITE-SECRET-LEAK",
            domain: "SECRETS_DEPS_CONFIG",
            owaspCategory: "A02_CRYPTOGRAPHIC_FAILURES",
            severity: "CRITICAL",
            title: "Private server secret prefixed with VITE_ (exposed to browser bundle)",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Environment variables prefixed with VITE_ are inlined into client JavaScript bundles and visible to every browser visitor.",
            evidence: line,
            fixInstruction:
              "Remove the VITE_ prefix, move the API call to an Express server route, and access the secret strictly via server-side process.env.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Track process.env usage for .env.example parity
        const envMatches = line.matchAll(/process\.env\.([A-Z][A-Z0-9_]{2,})/g);
        for (const em of envMatches) {
          referencedServerEnvVars.add(em[1]);
        }
      }
    }

    // Check important custom env vars not documented in .env.example
    const standardRuntimeVars = new Set([
      "NODE_ENV",
      "PORT",
      "VERCEL",
      "VERCEL_URL",
      "VERCEL_PROJECT_PRODUCTION_URL",
      "SQL_HOST",
      "POSTGRES_URL",
      "POSTGRES_PRISMA_URL",
      "PWD",
      "HOME",
    ]);
    for (const envName of referencedServerEnvVars) {
      if (standardRuntimeVars.has(envName)) continue;
      if (!envExampleText.includes(`${envName}=`)) {
        pushFinding({
          ruleId: `CFG-ENV-UNDOCUMENTED-${envName}`,
          domain: "SECRETS_DEPS_CONFIG",
          owaspCategory: "A05_SECURITY_MISCONFIGURATION",
          severity: "INFO",
          title: `Environment variable '${envName}' missing from .env.example`,
          filePath: ".env.example",
          line: 1,
          description: `Server code references process.env.${envName}, but it is not documented as a placeholder in .env.example.`,
          evidence: `process.env.${envName}`,
          fixInstruction: `Add an empty placeholder entry '${envName}=' (no secret value) to .env.example so deployments document every required variable.`,
          source: "STATIC_CODE_SCAN",
        });
      }
    }
  }

  // ============================================================================
  // 5. CODE QUALITY, ERROR HANDLING & UNUSED SIGNALS
  // ============================================================================
  if (activeScopes.has("CODE_QUALITY_ERRORS")) {
    for (const file of files) {
      if (!/\.(ts|tsx)$/.test(file.relPath)) continue;

      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i];
        const lineNo = i + 1;

        // TypeScript suppression directives
        if (/\/\/\s*@ts-(?:ignore|nocheck)\b/.test(line)) {
          pushFinding({
            ruleId: "QUAL-TS-SUPPRESS",
            domain: "CODE_QUALITY_ERRORS",
            severity: "LOW",
            title: "TypeScript compiler check suppressed (@ts-ignore / @ts-nocheck)",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Suppressing TypeScript type checks can hide real null-pointer or schema mismatch bugs at runtime.",
            evidence: line,
            fixInstruction:
              "Remove the @ts-ignore / @ts-nocheck directive and add proper TypeScript types or narrowing guards.",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Sensitive keyword inside console.log
        if (/console\.log\s*\([^)]*(?:password|secret|token|authorization|smtp_?pass)/i.test(line)) {
          pushFinding({
            ruleId: "QUAL-SENSITIVE-LOG",
            domain: "CODE_QUALITY_ERRORS",
            owaspCategory: "A09_LOGGING_MONITORING",
            severity: "MEDIUM",
            title: "Potential sensitive value printed via console.log",
            filePath: file.relPath,
            line: lineNo,
            description:
              "Logging authentication tokens, passwords, or secrets can leak credentials into server or browser console logs.",
            evidence: line,
            fixInstruction:
              "Remove this console.log or log only non-sensitive metadata (e.g., user ID or boolean configured status).",
            source: "STATIC_CODE_SCAN",
          });
        }

        // Unwrapped async Express route handler (missing try/catch in Express 4)
        if (
          file.relPath.startsWith("src/routes/") &&
          /\.(get|post|put|patch|delete)\s*\([^)]*async\s*\([^)]*req[^)]*res[^)]*\)\s*=>\s*\{/.test(line)
        ) {
          const bodyPreview = file.lines.slice(i, Math.min(i + 10, file.lines.length)).join("\n");
          if (!bodyPreview.includes("try {") && !bodyPreview.includes("try{")) {
            pushFinding({
              ruleId: "QUAL-ASYNC-ROUTE-NO-TRY",
              domain: "CODE_QUALITY_ERRORS",
              owaspCategory: "A09_LOGGING_MONITORING",
              severity: "MEDIUM",
              title: "Async Express route handler without top-level try/catch",
              filePath: file.relPath,
              line: lineNo,
              description:
                "In Express 4, an unhandled exception inside an async route handler can leave the client request hanging or crash the process.",
              evidence: line,
              fixInstruction:
                "Wrap the async handler body in try { ... } catch (err) { res.status(500).json({ error: ... }); }.",
              source: "STATIC_CODE_SCAN",
            });
          }
        }
      }
    }
  }

  // Sort findings cleanly: Severity -> Domain -> File -> Line
  findings.sort((a, b) => {
    const sDiff = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    if (sDiff !== 0) return sDiff;
    const fDiff = a.filePath.localeCompare(b.filePath);
    if (fDiff !== 0) return fDiff;
    return a.line - b.line;
  });

  const severityCounts: Record<AuditSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    INFO: 0,
  };
  for (const f of findings) severityCounts[f.severity]++;

  const domainSummaries: AuditDomainSummary[] = ALL_AUDIT_DOMAINS.filter((d) =>
    activeScopes.has(d.id)
  ).map((d) => {
    const items = findings.filter((f) => f.domain === d.id);
    const critical = items.filter((f) => f.severity === "CRITICAL").length;
    const high = items.filter((f) => f.severity === "HIGH").length;
    const medium = items.filter((f) => f.severity === "MEDIUM").length;
    const low = items.filter((f) => f.severity === "LOW").length;
    const info = items.filter((f) => f.severity === "INFO").length;
    return {
      domain: d.id,
      label: d.shortLabel,
      total: items.length,
      critical,
      high,
      medium,
      low,
      info,
      status: critical > 0 ? "CRITICAL_ACTION" : high > 0 || medium > 0 ? "NEEDS_ATTENTION" : "CLEAN",
    };
  });

  const report: FullAppAuditReport = {
    scopes: requestedScopes,
    totalFilesScanned: files.length,
    totalLinesScanned,
    durationMs: Date.now() - startTime,
    totalIssues: findings.length,
    severityCounts,
    domainSummaries,
    findings,
    owaspScoreSnapshot,
    featureCoverage,
    triggeredBy: params.triggeredBy,
    createdAt: new Date().toISOString(),
  };

  if (pool) {
    await ensureFullAppCodeAuditorTable();
    const insertRes = await pool.query(
      `INSERT INTO full_app_code_audits (
        scopes, total_files_scanned, total_lines_scanned, duration_ms,
        total_issues, critical_count, high_count, medium_count, low_count, info_count,
        owasp_score, owasp_grade, report_json, triggered_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING id, created_at`,
      [
        JSON.stringify(report.scopes),
        report.totalFilesScanned,
        report.totalLinesScanned,
        report.durationMs,
        report.totalIssues,
        severityCounts.CRITICAL,
        severityCounts.HIGH,
        severityCounts.MEDIUM,
        severityCounts.LOW,
        severityCounts.INFO,
        owaspScoreSnapshot.score,
        owaspScoreSnapshot.grade,
        JSON.stringify(report),
        params.triggeredBy,
      ]
    );
    if (insertRes.rows[0]) {
      report.id = Number(insertRes.rows[0].id);
      report.createdAt = new Date(insertRes.rows[0].created_at).toISOString();
    }
  }

  return report;
}

export async function getLatestFullAppCodeAudit(): Promise<FullAppAuditReport | null> {
  if (!pool) return null;
  await ensureFullAppCodeAuditorTable();
  const res = await pool.query(
    "SELECT id, report_json, ai_deep_review_markdown, ai_deep_review_model, ai_deep_reviewed_at, created_at FROM full_app_code_audits ORDER BY id DESC LIMIT 1"
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    ...(row.report_json as FullAppAuditReport),
    id: Number(row.id),
    aiDeepReviewMarkdown: row.ai_deep_review_markdown || undefined,
    aiDeepReviewModel: row.ai_deep_review_model || undefined,
    aiDeepReviewedAt: row.ai_deep_reviewed_at
      ? new Date(row.ai_deep_reviewed_at).toISOString()
      : undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function getFullAppCodeAuditById(id: number): Promise<FullAppAuditReport | null> {
  if (!pool) return null;
  await ensureFullAppCodeAuditorTable();
  const res = await pool.query(
    "SELECT id, report_json, ai_deep_review_markdown, ai_deep_review_model, ai_deep_reviewed_at, created_at FROM full_app_code_audits WHERE id = $1 LIMIT 1",
    [id]
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    ...(row.report_json as FullAppAuditReport),
    id: Number(row.id),
    aiDeepReviewMarkdown: row.ai_deep_review_markdown || undefined,
    aiDeepReviewModel: row.ai_deep_review_model || undefined,
    aiDeepReviewedAt: row.ai_deep_reviewed_at
      ? new Date(row.ai_deep_reviewed_at).toISOString()
      : undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function listFullAppCodeAuditHistory(limit = 20): Promise<FullAppAuditHistoryItem[]> {
  if (!pool) return [];
  await ensureFullAppCodeAuditorTable();
  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const res = await pool.query(
    `SELECT id, total_files_scanned, total_lines_scanned, total_issues,
            critical_count, high_count, medium_count, low_count,
            owasp_score, owasp_grade, (ai_deep_review_markdown IS NOT NULL) AS has_ai_review,
            duration_ms, triggered_by, created_at
     FROM full_app_code_audits
     ORDER BY id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map((r: any) => ({
    id: Number(r.id),
    totalFilesScanned: Number(r.total_files_scanned || 0),
    totalLinesScanned: Number(r.total_lines_scanned || 0),
    totalIssues: Number(r.total_issues || 0),
    criticalCount: Number(r.critical_count || 0),
    highCount: Number(r.high_count || 0),
    mediumCount: Number(r.medium_count || 0),
    lowCount: Number(r.low_count || 0),
    owaspScore: Number(r.owasp_score || 100),
    owaspGrade: String(r.owasp_grade || "A+"),
    hasAiReview: Boolean(r.has_ai_review),
    durationMs: Number(r.duration_ms || 0),
    triggeredBy: String(r.triggered_by || "admin"),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function deleteFullAppCodeAudit(id: number): Promise<boolean> {
  if (!pool) return false;
  await ensureFullAppCodeAuditorTable();
  const res = await pool.query("DELETE FROM full_app_code_audits WHERE id = $1 RETURNING id", [id]);
  return res.rows.length > 0;
}

export async function runGeminiDeepCodeReview(auditId: number): Promise<FullAppAuditReport> {
  const report = await getFullAppCodeAuditById(auditId);
  if (!report) throw new Error("Audit report not found.");

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured in Settings > Secrets. The deterministic static repair prompt is still ready to copy."
    );
  }

  // Send only pre-redacted top findings so no secrets ever leave the server
  const topFindings = report.findings.slice(0, 40).map((f) => ({
    severity: f.severity,
    domain: f.domain,
    file: f.line > 0 ? `${f.filePath}:${f.line}` : f.filePath,
    title: f.title,
    evidence: redactSensitiveSnippet(f.evidence),
  }));

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const modelName = "gemini-4-hydrogen";
  const response = await ai.models.generateContent({
    model: modelName,
    contents: `Review these static & OWASP 2026 audit findings from a full-stack React + TypeScript + Express + PostgreSQL application.
Files scanned: ${report.totalFilesScanned}, Routes: ${report.featureCoverage.registeredRoutesCount}, API endpoints: ${report.featureCoverage.apiEndpointsCount}.
Severity counts: ${JSON.stringify(report.severityCounts)}.
Findings (redacted):
${JSON.stringify(topFindings, null, 2)}

Write a concise, actionable Markdown repair strategy (under 400 words) with:
1. Top 3 Root-Cause Clusters (grouping related findings across files so they can be fixed cleanly together).
2. Recommended Repair Order (Phase 1 Critical/Security -> Phase 2 Auth/Routes -> Phase 3 Hygiene).
3. Regression Guardrails to verify after applying the fixes.`,
    config: {
      systemInstruction:
        "You are a principal full-stack security & architecture reviewer. Provide direct, practical remediation strategy in clean Markdown without filler.",
    },
  });

  const markdown = (response.text || "").trim();
  const nowIso = new Date().toISOString();

  if (pool) {
    await pool.query(
      `UPDATE full_app_code_audits
       SET ai_deep_review_markdown = $1,
           ai_deep_review_model = $2,
           ai_deep_reviewed_at = NOW()
       WHERE id = $3`,
      [markdown, modelName, auditId]
    );
  }

  return {
    ...report,
    aiDeepReviewMarkdown: markdown,
    aiDeepReviewModel: modelName,
    aiDeepReviewedAt: nowIso,
  };
}
