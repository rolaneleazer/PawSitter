import type { OwaspCategory } from "../types/owasp";

export type AuditDomain =
  | "SECURITY_OWASP"
  | "API_AUTH_VALIDATION"
  | "FRONTEND_ROUTES_LINKS"
  | "SECRETS_DEPS_CONFIG"
  | "CODE_QUALITY_ERRORS";

export type AuditSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type AiPromptStyle = "general" | "aistudio" | "cursor_claude";

export const ALL_AUDIT_DOMAINS: Array<{
  id: AuditDomain;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "SECURITY_OWASP",
    label: "Security & OWASP 2026",
    shortLabel: "Security & OWASP",
    description: "Reused OWASP 2026 engine plus static XSS, SQLi, command injection, and CORS checks.",
  },
  {
    id: "API_AUTH_VALIDATION",
    label: "API Auth, RBAC & Validation",
    shortLabel: "API Auth & RBAC",
    description: "Express route authentication guards, role checks, parameter validation, and token hygiene.",
  },
  {
    id: "FRONTEND_ROUTES_LINKS",
    label: "Frontend Pages, Routes & Links",
    shortLabel: "Routes & Links",
    description: "React Router coverage, broken internal links, unmounted pages, and iframe-unsafe dialogs.",
  },
  {
    id: "SECRETS_DEPS_CONFIG",
    label: "Secrets, Dependencies & Config",
    shortLabel: "Secrets & Config",
    description: "Hardcoded secret detection (auto-masked), client env leaks, package hygiene, and .env.example parity.",
  },
  {
    id: "CODE_QUALITY_ERRORS",
    label: "Code Quality & Error Handling",
    shortLabel: "Quality & Errors",
    description: "Unhandled async routes, swallowed catch blocks, unsafe JSON.parse, and suppressed TypeScript checks.",
  },
];

export const SEVERITY_ORDER: AuditSeverity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];

export interface AuditFinding {
  id: string;
  ruleId: string;
  domain: AuditDomain;
  owaspCategory?: OwaspCategory;
  severity: AuditSeverity;
  title: string;
  filePath: string;
  line: number;
  description: string;
  evidence: string;
  fixInstruction: string;
  source: "STATIC_CODE_SCAN" | "OWASP_ENGINE";
}

export interface AuditDomainSummary {
  domain: AuditDomain;
  label: string;
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  status: "CLEAN" | "NEEDS_ATTENTION" | "CRITICAL_ACTION";
}

export interface FeatureCoverageMap {
  frontendPagesCount: number;
  registeredRoutesCount: number;
  apiRouterMountsCount: number;
  apiEndpointsCount: number;
  frontendRoutes: Array<{
    path: string;
    component: string;
    isProtected: boolean;
    isAdmin: boolean;
  }>;
  apiMounts: Array<{
    prefix: string;
    routerName: string;
    requiresAuth: boolean;
  }>;
  brokenInternalLinks: Array<{
    filePath: string;
    line: number;
    targetPath: string;
  }>;
  unmountedPageFiles: string[];
}

export interface FullAppAuditReport {
  id?: number;
  scopes: AuditDomain[];
  totalFilesScanned: number;
  totalLinesScanned: number;
  durationMs: number;
  totalIssues: number;
  severityCounts: Record<AuditSeverity, number>;
  domainSummaries: AuditDomainSummary[];
  findings: AuditFinding[];
  owaspScoreSnapshot: {
    score: number;
    grade: string;
    failedCount: number;
    warningCount: number;
  };
  featureCoverage: FeatureCoverageMap;
  aiDeepReviewMarkdown?: string;
  aiDeepReviewModel?: string;
  aiDeepReviewedAt?: string;
  triggeredBy: string;
  createdAt: string;
}

export interface FullAppAuditHistoryItem {
  id: number;
  totalFilesScanned: number;
  totalLinesScanned: number;
  totalIssues: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  owaspScore: number;
  owaspGrade: string;
  hasAiReview: boolean;
  durationMs: number;
  triggeredBy: string;
  createdAt: string;
}

export function buildConsolidatedRepairPrompt(params: {
  report: FullAppAuditReport;
  selectedFindingIds: string[];
  style?: AiPromptStyle;
  customInstructions?: string;
  includeAiReview?: boolean;
}): string {
  const { report, selectedFindingIds, style = "general", customInstructions = "", includeAiReview = true } = params;
  const selectedSet = new Set(selectedFindingIds);
  const chosen = report.findings.filter((f) => selectedSet.has(f.id));

  if (chosen.length === 0) {
    return "No issues are currently selected. Check one or more findings on the left to generate your consolidated single-text AI repair prompt.";
  }

  // Sort by severity then filePath then line so an AI can patch file-by-file cleanly
  const sorted = [...chosen].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    if (sevDiff !== 0) return sevDiff;
    const fileDiff = a.filePath.localeCompare(b.filePath);
    if (fileDiff !== 0) return fileDiff;
    return a.line - b.line;
  });

  const uniqueFiles = Array.from(new Set(sorted.map((f) => f.filePath)));
  const counts: Record<AuditSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    INFO: 0,
  };
  for (const item of sorted) counts[item.severity]++;

  const roleHeader =
    style === "aistudio"
      ? "You are a senior full-stack TypeScript & React engineer repairing verified audit findings in this full-stack Vite + React + Express + PostgreSQL application."
      : style === "cursor_claude"
      ? "Act as a principal full-stack security and reliability engineer. Apply surgical edits across the workspace files listed below to resolve every selected audit finding without breaking existing behavior."
      : "Act as a senior full-stack software & security engineer. Please inspect and repair all of the verified issues below across my React + TypeScript + Express + PostgreSQL codebase in a clean, coordinated pass.";

  const lines: string[] = [];
  lines.push("# MASTER FULL-APP CODE & SECURITY REPAIR PROMPT");
  lines.push("");
  lines.push(roleHeader);
  lines.push("");
  lines.push("## Audit Context");
  lines.push(`- Scan Timestamp: ${new Date(report.createdAt).toISOString()}`);
  lines.push(
    `- Workspace Coverage: ${report.totalFilesScanned} source files (${report.totalLinesScanned.toLocaleString()} lines), ${report.featureCoverage.registeredRoutesCount} frontend routes, ${report.featureCoverage.apiEndpointsCount} backend API handlers`
  );
  lines.push(
    `- Selected Issues to Repair: ${sorted.length} across ${uniqueFiles.length} file(s) [Critical: ${counts.CRITICAL}, High: ${counts.HIGH}, Medium: ${counts.MEDIUM}, Low: ${counts.LOW}, Info: ${counts.INFO}]`
  );
  lines.push(
    `- Reused OWASP 2026 Baseline: ${report.owaspScoreSnapshot.score}/100 (Grade ${report.owaspScoreSnapshot.grade})`
  );

  if (customInstructions.trim()) {
    lines.push("");
    lines.push("## Additional Project Instructions");
    lines.push(customInstructions.trim());
  }

  lines.push("");
  lines.push("## Repair Rules");
  lines.push("1. Fix issues in strict priority order: CRITICAL -> HIGH -> MEDIUM -> LOW -> INFO.");
  lines.push("2. Make surgical, minimal edits that preserve all existing working business logic, routes, and database compatibility.");
  lines.push("3. Never hardcode API keys, passwords, or secrets—read private credentials strictly from server-side environment variables.");
  lines.push("4. Use parameterized SQL queries ($1, $2...), safe React rendering, and verified server-side auth/role checks.");
  lines.push("5. After applying all fixes, run TypeScript typechecking and a production build to confirm zero compile or lint errors.");

  if (includeAiReview && report.aiDeepReviewMarkdown?.trim()) {
    lines.push("");
    lines.push("## Prioritized Root-Cause Strategy (Gemini Deep Review)");
    lines.push(report.aiDeepReviewMarkdown.trim());
  }

  lines.push("");
  lines.push("## Issues to Repair (Grouped by Severity & File)");

  let globalIndex = 1;
  for (const sev of SEVERITY_ORDER) {
    const sevItems = sorted.filter((f) => f.severity === sev);
    if (sevItems.length === 0) continue;

    lines.push("");
    lines.push(`### ${sev} PRIORITY (${sevItems.length})`);

    // Group by filePath inside each severity band for clean single-pass file edits
    const byFile = new Map<string, AuditFinding[]>();
    for (const item of sevItems) {
      const list = byFile.get(item.filePath) || [];
      list.push(item);
      byFile.set(item.filePath, list);
    }

    for (const [filePath, fileItems] of byFile.entries()) {
      lines.push("");
      lines.push(`#### File: \`${filePath}\``);
      for (const issue of fileItems) {
        const domainMeta = ALL_AUDIT_DOMAINS.find((d) => d.id === issue.domain);
        const locationTag = issue.line > 0 ? `${issue.filePath}:${issue.line}` : issue.filePath;
        lines.push(
          `${globalIndex}. **[${issue.severity}] ${issue.title}** (\`${locationTag}\` | ${
            domainMeta?.shortLabel || issue.domain
          }${issue.owaspCategory ? ` | ${issue.owaspCategory}` : ""})`
        );
        lines.push(`   - **Finding**: ${issue.description}`);
        if (issue.evidence) {
          lines.push(`   - **Observed Code / Evidence**: \`${issue.evidence.replace(/`/g, "'")}\``);
        }
        lines.push(`   - **Required Fix**: ${issue.fixInstruction}`);
        globalIndex++;
      }
    }
  }

  lines.push("");
  lines.push("## Post-Repair Verification Checklist");
  lines.push("- [ ] Confirm `npx tsc --noEmit` (lint) passes with zero errors.");
  lines.push("- [ ] Confirm `npm run build` succeeds cleanly.");
  lines.push("- [ ] Confirm every modified API route enforces authentication/role checks and parameterized SQL.");
  lines.push("- [ ] Re-run the Full-App Code & Feature Auditor in Admin Console and verify the selected findings clear.");

  return lines.join("\n");
}
