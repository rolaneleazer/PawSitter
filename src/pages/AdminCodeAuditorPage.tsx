import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Download,
  Search,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Trash2,
  ExternalLink,
  CheckSquare,
  Square,
  FileCode2,
  AlertTriangle,
  Layers,
  History,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import {
  ALL_AUDIT_DOMAINS,
  SEVERITY_ORDER,
  buildConsolidatedRepairPrompt,
  type AiPromptStyle,
  type AuditDomain,
  type AuditFinding,
  type AuditSeverity,
  type FullAppAuditHistoryItem,
  type FullAppAuditReport,
} from "../lib/codeAuditorTypes";

function severityTextClass(sev: AuditSeverity): string {
  switch (sev) {
    case "CRITICAL":
      return "text-rose-700 font-bold";
    case "HIGH":
      return "text-amber-700 font-bold";
    case "MEDIUM":
      return "text-amber-600 font-semibold";
    case "LOW":
      return "text-slate-600 font-semibold";
    default:
      return "text-slate-500 font-medium";
  }
}

export function AdminCodeAuditorPage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [report, setReport] = useState<FullAppAuditReport | null>(null);
  const [history, setHistory] = useState<FullAppAuditHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [runningAiReview, setRunningAiReview] = useState(false);

  // Selected scopes for next scan
  const [selectedScopes, setSelectedScopes] = useState<AuditDomain[]>(
    ALL_AUDIT_DOMAINS.map((d) => d.id)
  );

  // Navigation & filter state
  const [activeTab, setActiveTab] = useState<"findings" | "coverage" | "history">("findings");
  const [domainFilter, setDomainFilter] = useState<string>("ALL");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Consolidated 1-Text AI Repair Prompt state
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [promptStyle, setPromptStyle] = useState<AiPromptStyle>("aistudio");
  const [customInstructions, setCustomInstructions] = useState("");
  const [includeAiReview, setIncludeAiReview] = useState(true);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const getToken = useCallback(async () => {
    return (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const hydrateReport = useCallback((nextReport: FullAppAuditReport | null) => {
    setReport(nextReport);
    if (nextReport && Array.isArray(nextReport.findings)) {
      // Pre-select all actionable findings (Critical, High, Medium, Low) by default
      const actionable = nextReport.findings
        .filter((f) => f.severity !== "INFO")
        .map((f) => f.id);
      setCheckedIds(
        new Set(actionable.length > 0 ? actionable : nextReport.findings.map((f) => f.id))
      );
    } else {
      setCheckedIds(new Set());
    }
  }, []);

  const loadLatest = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/code-auditor/latest", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      hydrateReport(data.report || null);
      if (Array.isArray(data.history)) setHistory(data.history);
    } catch {
      addToast("Could not load full-app audit history", "error");
    } finally {
      setLoading(false);
    }
  }, [getToken, hydrateReport, addToast]);

  useEffect(() => {
    loadLatest();
  }, [loadLatest]);

  const toggleScope = (domain: AuditDomain) => {
    setSelectedScopes((prev) => {
      if (prev.includes(domain)) {
        if (prev.length === 1) return prev; // Keep at least one scope enabled
        return prev.filter((d) => d !== domain);
      }
      return [...prev, domain];
    });
  };

  const handleRunFullScan = async () => {
    setScanning(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/code-auditor/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopes: selectedScopes }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Full-app scan failed", "error");
        return;
      }
      hydrateReport(data.report);
      if (Array.isArray(data.history)) setHistory(data.history);
      setActiveTab("findings");
      addToast(
        `Scanned ${data.report.totalFilesScanned} files and found ${data.report.totalIssues} item(s).`,
        "success"
      );
    } catch {
      addToast("Network error running full-app scan", "error");
    } finally {
      setScanning(false);
    }
  };

  const handleRunGeminiDeepReview = async () => {
    if (!report?.id) {
      addToast("Run a scan first before requesting Gemini AI Deep Review", "info");
      return;
    }
    setRunningAiReview(true);
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/code-auditor/scans/${report.id}/ai-review`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Gemini AI deep review unavailable", "error");
        return;
      }
      setReport(data.report);
      setIncludeAiReview(true);
      addToast("Gemini AI Deep Review added to your consolidated repair prompt", "success");
    } catch {
      addToast("Could not complete Gemini AI Deep Review", "error");
    } finally {
      setRunningAiReview(false);
    }
  };

  const handleLoadHistoricalScan = async (scanId: number) => {
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/code-auditor/scans/${scanId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        addToast("Failed to load scan report", "error");
        return;
      }
      const data = await res.json();
      hydrateReport(data.report);
      setActiveTab("findings");
      addToast(`Loaded Audit #${scanId}`, "info");
    } catch {
      addToast("Network error loading scan", "error");
    }
  };

  const handleDeleteHistoricalScan = async (scanId: number) => {
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/code-auditor/scans/${scanId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        addToast("Failed to delete scan", "error");
        return;
      }
      setHistory((prev) => prev.filter((h) => h.id !== scanId));
      if (report?.id === scanId) {
        hydrateReport(null);
      }
      addToast(`Deleted Audit #${scanId}`, "success");
    } catch {
      addToast("Network error deleting scan", "error");
    }
  };

  const filteredFindings = useMemo(() => {
    if (!report) return [] as AuditFinding[];
    const q = searchQuery.trim().toLowerCase();
    return report.findings.filter((f) => {
      if (domainFilter !== "ALL" && f.domain !== domainFilter) return false;
      if (severityFilter !== "ALL" && f.severity !== severityFilter) return false;
      if (q) {
        const hay = `${f.title} ${f.filePath} ${f.description} ${f.ruleId} ${f.evidence}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, domainFilter, severityFilter, searchQuery]);

  const consolidatedPrompt = useMemo(() => {
    if (!report) return "";
    return buildConsolidatedRepairPrompt({
      report,
      selectedFindingIds: Array.from(checkedIds),
      style: promptStyle,
      customInstructions,
      includeAiReview,
    });
  }, [report, checkedIds, promptStyle, customInstructions, includeAiReview]);

  const toggleFindingCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFindings = () => {
    if (!report) return;
    setCheckedIds(new Set(report.findings.map((f) => f.id)));
  };

  const selectCriticalAndHigh = () => {
    if (!report) return;
    setCheckedIds(
      new Set(
        report.findings
          .filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH")
          .map((f) => f.id)
      )
    );
  };

  const selectVisibleOnly = () => {
    setCheckedIds(new Set(filteredFindings.map((f) => f.id)));
  };

  const clearSelection = () => {
    setCheckedIds(new Set());
  };

  const handleCopyPrompt = async () => {
    if (!consolidatedPrompt || checkedIds.size === 0) return;
    try {
      await navigator.clipboard.writeText(consolidatedPrompt);
      setCopiedPrompt(true);
      addToast(`Copied consolidated repair prompt (${checkedIds.size} issues)`, "success");
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      addToast("Clipboard copy blocked — please select and copy the text box", "error");
    }
  };

  const handleDownloadPrompt = (ext: "txt" | "md") => {
    if (!consolidatedPrompt || checkedIds.size === 0) return;
    const blob = new Blob([consolidatedPrompt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pawshield-master-ai-repair-prompt-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const criticalHighTotal = report
    ? report.severityCounts.CRITICAL + report.severityCounts.HIGH
    : 0;

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Full-App Code &amp; Feature Auditor
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Reuses your OWASP 2026 engine to scan all source files, routes, API auth guards,
            secrets, and error handling—then consolidates every finding into one copyable AI repair
            prompt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/security-owasp"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
            <span>OWASP 2026 Security</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
          <button
            type="button"
            onClick={handleRunFullScan}
            disabled={scanning}
            className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
            <span>{scanning ? "Scanning Entire App..." : "Run Full-App Audit"}</span>
          </button>
        </div>
      </div>

      {/* 5-Domain Interactive Scan Scope Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Audit Scopes ({selectedScopes.length} of {ALL_AUDIT_DOMAINS.length} active)
          </span>
          <span className="text-[11px] text-slate-400">
            Read-only workspace scan · Automatic secret masking enabled
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ALL_AUDIT_DOMAINS.map((domain) => {
            const enabled = selectedScopes.includes(domain.id);
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => toggleScope(domain.id)}
                title={domain.description}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  enabled
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {enabled ? (
                  <CheckSquare className="w-3.5 h-3.5 text-teal-300" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{domain.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-400">
          Loading latest codebase audit...
        </div>
      ) : !report ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <FileCode2 className="w-9 h-9 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">No Full-App Audit Run Yet</h2>
          <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
            Run your first scan to inspect every source file, route, API endpoint, configuration,
            and OWASP 2026 check, and generate a single consolidated AI repair prompt.
          </p>
          <button
            type="button"
            onClick={handleRunFullScan}
            disabled={scanning}
            className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
            <span>{scanning ? "Scanning..." : "Run First Full-App Audit"}</span>
          </button>
        </div>
      ) : (
        <>
          {/* KPI Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Files Scanned
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {report.totalFilesScanned}
              </p>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                {report.totalLinesScanned.toLocaleString()} lines · {report.durationMs}ms
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Routes &amp; APIs Mapped
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                {report.featureCoverage.registeredRoutesCount +
                  report.featureCoverage.apiEndpointsCount}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {report.featureCoverage.registeredRoutesCount} UI routes ·{" "}
                {report.featureCoverage.apiEndpointsCount} API handlers
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Findings
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {report.totalIssues}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                OWASP 2026: {report.owaspScoreSnapshot.score}/100 ({report.owaspScoreSnapshot.grade}
                )
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Critical &amp; High
              </p>
              <p
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  criticalHighTotal > 0 ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {criticalHighTotal}
              </p>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                Crit {report.severityCounts.CRITICAL} · High {report.severityCounts.HIGH} · Med{" "}
                {report.severityCounts.MEDIUM}
              </p>
            </div>
          </div>

          {/* View Switcher Tabs */}
          <div className="bg-white border border-slate-200 rounded-2xl p-2 flex items-center gap-1.5 overflow-x-auto">
            {[
              {
                id: "findings",
                label: `Findings & 1-Click Master Prompt (${report.totalIssues})`,
                icon: AlertTriangle,
              },
              {
                id: "coverage",
                label: `Feature & Route Map (${report.featureCoverage.registeredRoutesCount} routes)`,
                icon: Layers,
              },
              {
                id: "history",
                label: `Audit History (${history.length})`,
                icon: History,
              },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === "findings" && (
            <div className="space-y-5">
              {/* Domain Breakdown Strip (click to filter) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {report.domainSummaries.map((ds) => {
                  const active = domainFilter === ds.domain;
                  return (
                    <button
                      key={ds.domain}
                      type="button"
                      onClick={() =>
                        setDomainFilter((prev) => (prev === ds.domain ? "ALL" : ds.domain))
                      }
                      className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                        active
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-900 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-xs font-bold truncate">{ds.label}</div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="text-lg font-bold font-mono tabular-nums">
                          {ds.total}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            active
                              ? "text-teal-300"
                              : ds.status === "CRITICAL_ACTION"
                              ? "text-rose-700"
                              : ds.status === "NEEDS_ATTENTION"
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {ds.status === "CLEAN"
                            ? "Clean"
                            : ds.status === "CRITICAL_ACTION"
                            ? "Critical"
                            : "Review"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Main 2-Column Workbench: Findings List + 1-Text Consolidated AI Repair Prompt */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* LEFT: Filterable Findings Workbench with Checkboxes */}
                <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  {/* Filter Controls */}
                  <div className="p-4 border-b border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter by file path, route, rule, or message..."
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                        />
                      </div>

                      <select
                        aria-label="Filter by severity"
                        value={severityFilter}
                        onChange={(e) => setSeverityFilter(e.target.value)}
                        className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-semibold text-slate-700"
                      >
                        <option value="ALL">All Severities</option>
                        {SEVERITY_ORDER.map((sev) => (
                          <option key={sev} value={sev}>
                            {sev} ({report.severityCounts[sev]})
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filter by domain"
                        value={domainFilter}
                        onChange={(e) => setDomainFilter(e.target.value)}
                        className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-semibold text-slate-700"
                      >
                        <option value="ALL">All Domains</option>
                        {ALL_AUDIT_DOMAINS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Bulk Checkbox Selection Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-500 font-semibold mr-1">Include in Prompt:</span>
                        <button
                          type="button"
                          onClick={selectAllFindings}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Select All ({report.totalIssues})
                        </button>
                        <button
                          type="button"
                          onClick={selectCriticalAndHigh}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Critical &amp; High ({criticalHighTotal})
                        </button>
                        <button
                          type="button"
                          onClick={selectVisibleOnly}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Visible ({filteredFindings.length})
                        </button>
                        <button
                          type="button"
                          onClick={clearSelection}
                          className="px-2.5 py-1 rounded-lg text-slate-500 hover:text-slate-900 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Clear
                        </button>
                      </div>
                      <span className="font-mono font-semibold text-teal-700">
                        {checkedIds.size} selected
                      </span>
                    </div>
                  </div>

                  {/* Findings Rows */}
                  <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
                    {filteredFindings.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-400">
                        No findings match the current filter.
                      </div>
                    ) : (
                      filteredFindings.map((finding) => {
                        const checked = checkedIds.has(finding.id);
                        const expanded = expandedId === finding.id;
                        const domainMeta = ALL_AUDIT_DOMAINS.find((d) => d.id === finding.domain);

                        return (
                          <div
                            key={finding.id}
                            className={`p-3.5 transition-colors ${
                              checked ? "bg-teal-50/30" : "bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFindingCheck(finding.id)}
                                aria-label={`Include ${finding.title} in consolidated prompt`}
                                className="mt-1 rounded border-slate-300 text-teal-700 cursor-pointer shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedId((prev) => (prev === finding.id ? null : finding.id))
                                  }
                                  className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 leading-snug">
                                      {finding.title}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                                      <span className={severityTextClass(finding.severity)}>
                                        {finding.severity}
                                      </span>
                                      <span className="text-slate-300">·</span>
                                      <span className="font-mono text-slate-700">
                                        {finding.filePath}
                                        {finding.line > 0 ? `:${finding.line}` : ""}
                                      </span>
                                      <span className="text-slate-300">·</span>
                                      <span>{domainMeta?.shortLabel || finding.domain}</span>
                                    </div>
                                  </div>
                                  {expanded ? (
                                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                  )}
                                </button>

                                {expanded && (
                                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 text-xs">
                                    <p className="text-slate-600 leading-relaxed">
                                      {finding.description}
                                    </p>
                                    {finding.evidence && (
                                      <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-[11px] text-slate-800 overflow-x-auto">
                                        {finding.evidence}
                                      </div>
                                    )}
                                    <p className="text-slate-800">
                                      <strong className="font-semibold text-teal-800">
                                        Repair Guidance:{" "}
                                      </strong>
                                      {finding.fixInstruction}
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* RIGHT: 1-Text Consolidated AI Repair Prompt Studio */}
                <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 sticky top-20">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Consolidated 1-Text AI Repair Prompt
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Paste this single block into an AI assistant to repair all checked issues in
                        priority order.
                      </p>
                    </div>
                  </div>

                  {/* Prompt Style & Optional Gemini AI Deep Review */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Target AI Format
                      </label>
                      <select
                        value={promptStyle}
                        onChange={(e) => setPromptStyle(e.target.value as AiPromptStyle)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-semibold text-slate-700"
                      >
                        <option value="aistudio">AI Studio / Gemini</option>
                        <option value="cursor_claude">Cursor / Claude Code</option>
                        <option value="general">General AI Assistant</option>
                      </select>
                    </div>

                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={handleRunGeminiDeepReview}
                        disabled={runningAiReview || !report.id}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                        <span>
                          {runningAiReview
                            ? "Analyzing with Gemini..."
                            : report.aiDeepReviewMarkdown
                            ? "Refresh Gemini Review"
                            : "Optional Gemini AI Review"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {report.aiDeepReviewMarkdown && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAiReview}
                        onChange={(e) => setIncludeAiReview(e.target.checked)}
                        className="rounded border-slate-300 text-teal-700"
                      />
                      <span>
                        Include Gemini root-cause strategy ({report.aiDeepReviewModel}) in master
                        prompt
                      </span>
                    </label>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Optional Extra Instructions (appended to top)
                    </label>
                    <input
                      type="text"
                      value={customInstructions}
                      onChange={(e) => setCustomInstructions(e.target.value)}
                      placeholder="e.g., Keep existing Tailwind styling and do not rename database tables"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                    />
                  </div>

                  {/* Single Consolidated Copyable Text Output */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
                      <span className="font-semibold">Single Consolidated Repair Text</span>
                      <span className="font-mono tabular-nums">
                        {checkedIds.size} issues · {consolidatedPrompt.length.toLocaleString()} chars
                      </span>
                    </div>
                    <textarea
                      readOnly
                      rows={16}
                      value={consolidatedPrompt}
                      className="w-full p-3.5 text-[11px] font-mono leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none resize-y"
                    />
                  </div>

                  {/* Copy & Download Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      disabled={checkedIds.size === 0}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedPrompt ? "Copied Master Prompt!" : "Copy 1-Click Master Prompt"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPrompt("txt")}
                      disabled={checkedIds.size === 0}
                      className="px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.txt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPrompt("md")}
                      disabled={checkedIds.size === 0}
                      className="px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.md</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "coverage" && (
            <div className="space-y-5">
              {/* Broken Links & Unmounted Pages */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Broken or Unregistered Internal Links (
                    {report.featureCoverage.brokenInternalLinks.length})
                  </h2>
                  {report.featureCoverage.brokenInternalLinks.length === 0 ? (
                    <p className="text-xs text-emerald-700 font-medium">
                      All static internal navigation links match registered routes in App.tsx.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                      {report.featureCoverage.brokenInternalLinks.map((b, i) => (
                        <div key={`${b.filePath}-${b.line}-${i}`} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-slate-700">
                            {b.filePath}:{b.line}
                          </span>
                          <span className="font-mono text-rose-700 font-semibold">
                            {b.targetPath}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Unmounted Page Files ({report.featureCoverage.unmountedPageFiles.length})
                  </h2>
                  {report.featureCoverage.unmountedPageFiles.length === 0 ? (
                    <p className="text-xs text-emerald-700 font-medium">
                      Every page module in src/pages/ is mounted in App.tsx.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                      {report.featureCoverage.unmountedPageFiles.map((f) => (
                        <div key={f} className="py-2 font-mono text-slate-700">
                          {f}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Mounted API Routers & Frontend Routes Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200">
                    <h3 className="text-sm font-bold text-slate-900">
                      Backend API Router Mounts ({report.featureCoverage.apiMounts.length})
                    </h3>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-4">Prefix</th>
                          <th className="py-2.5 px-3">Router</th>
                          <th className="py-2.5 px-4 text-right">Top-Level Auth</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.featureCoverage.apiMounts.map((m) => (
                          <tr key={`${m.prefix}-${m.routerName}`}>
                            <td className="py-2 px-4 font-mono text-slate-900">{m.prefix}</td>
                            <td className="py-2 px-3 font-mono text-slate-600">{m.routerName}</td>
                            <td className="py-2 px-4 text-right font-semibold">
                              {m.requiresAuth ? (
                                <span className="text-emerald-700">requireAuth</span>
                              ) : (
                                <span className="text-slate-500">Route-level / Public</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200">
                    <h3 className="text-sm font-bold text-slate-900">
                      Registered Frontend Routes ({report.featureCoverage.frontendRoutes.length})
                    </h3>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-4">Route Path</th>
                          <th className="py-2.5 px-3">Component</th>
                          <th className="py-2.5 px-4 text-right">Access</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.featureCoverage.frontendRoutes.map((r, idx) => (
                          <tr key={`${r.path}-${idx}`}>
                            <td className="py-2 px-4 font-mono text-slate-900">{r.path}</td>
                            <td className="py-2 px-3 text-slate-600 truncate max-w-[160px]">
                              {r.component}
                            </td>
                            <td className="py-2 px-4 text-right text-slate-600 whitespace-nowrap">
                              {r.isAdmin ? "Admin" : r.isProtected ? "Protected" : "Public"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              {history.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No historical full-app scans recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4">Scan</th>
                        <th className="py-3 px-3">Date &amp; Actor</th>
                        <th className="py-3 px-3">Files</th>
                        <th className="py-3 px-3">Issues</th>
                        <th className="py-3 px-3">Crit / High</th>
                        <th className="py-3 px-3">OWASP</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {history.map((item, idx) => {
                        const prev = history[idx + 1];
                        const delta = prev ? item.totalIssues - prev.totalIssues : null;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-mono font-bold text-slate-900">
                              #{item.id}
                              {report?.id === item.id && (
                                <span className="ml-1.5 text-[10px] font-sans font-semibold text-teal-700">
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-slate-600">
                              <div>{new Date(item.createdAt).toLocaleString()}</div>
                              <div className="text-[11px] text-slate-400">
                                {item.triggeredBy}
                                {item.hasAiReview ? " · Gemini Review" : ""}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                              {item.totalFilesScanned}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums font-semibold text-slate-900">
                              {item.totalIssues}
                              {delta !== null && delta !== 0 && (
                                <span
                                  className={`ml-1.5 text-[11px] ${
                                    delta < 0 ? "text-emerald-700" : "text-rose-700"
                                  }`}
                                >
                                  ({delta > 0 ? `+${delta}` : delta})
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                              {item.criticalCount} / {item.highCount}
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-700">
                              {item.owaspScore}/100 ({item.owaspGrade})
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => handleLoadHistoricalScan(item.id)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteHistoricalScan(item.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer align-middle"
                                aria-label={`Delete audit #${item.id}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
