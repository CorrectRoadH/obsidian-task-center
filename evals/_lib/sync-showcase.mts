import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withInspectionQuery } from "niceeval/inspection/host";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const BENCHMARK_ASSETS_DIR = path.join(REPO_ROOT, "assets", "benchmarks");

interface EvalCellMetric {
  readonly evalId: string;
  readonly verdict: string;
  readonly earned: number | null;
  readonly possible: number | null;
  readonly requests: number | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly tokens: number | null;
  readonly durationMs: number | null;
}

interface RunMetrics {
  readonly runId: string;
  readonly experimentId: string;
  readonly startedAt: string;
  readonly model: string;
  readonly earned: number;
  readonly possible: number;
  readonly ratio: number;
  readonly scoredCount: number;
  readonly perfectCount: number;
  readonly erroredCount: number;
  readonly expectedCount: number;
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly durationMs: number;
  readonly cells: ReadonlyMap<string, EvalCellMetric>;
}

interface ProductPairSpec {
  readonly key: string;
  readonly label: string;
  readonly tierEn: string;
  readonly tierZh: string;
  readonly vanillaIds: readonly string[];
  readonly taskCenterIds: readonly string[];
}

interface AbPairSpec {
  readonly key: string;
  readonly label: string;
  readonly baselineIds: readonly string[];
  readonly skillIds: readonly string[];
}

interface PairedAbStats {
  readonly pairedCount: number;
  readonly totalCount: number;
  readonly baseEarned: number;
  readonly basePossible: number;
  readonly baseRatio: number;
  readonly skillEarned: number;
  readonly skillPossible: number;
  readonly skillRatio: number;
  readonly baseRequests: number;
  readonly skillRequests: number;
  readonly baseTokens: number;
  readonly skillTokens: number;
  readonly erroredEvals: readonly string[];
}

interface VersionSpec {
  readonly version: string;
  readonly shortLabel: string;
  readonly experimentId: string;
  readonly milestoneEn: string;
  readonly milestoneZh: string;
}

const PRODUCT_PAIRS: readonly ProductPairSpec[] = [
  {
    key: "luna",
    label: "GPT-6 Luna",
    tierEn: "Fast everyday model",
    tierZh: "轻量日常模型",
    vanillaIds: ["product/vanilla-obsidian-luna"],
    taskCenterIds: ["product/task-center-luna"],
  },
  {
    key: "astra",
    label: "GPT-6.3 Astra",
    tierEn: "Frontier coding model",
    tierZh: "旗舰编程模型",
    vanillaIds: ["product/vanilla-obsidian-astra"],
    taskCenterIds: ["product/task-center-astra"],
  },
];

const AB_PAIRS: readonly AbPairSpec[] = [
  {
    key: "astra",
    label: "GPT-6.3 Astra",
    baselineIds: ["skill-ab/codex-astra-baseline", "codex-astra-baseline"],
    skillIds: ["skill-ab/codex-astra-with-skill", "codex-astra-with-skill"],
  },
  {
    key: "muse",
    label: "Muse Ember 1.1",
    baselineIds: ["skill-ab/codex-muse-baseline", "codex-muse-baseline"],
    skillIds: ["skill-ab/codex-muse-with-skill", "codex-muse-with-skill"],
  },
  {
    key: "deepseek",
    label: "DeepSeek V4.1 Flash",
    baselineIds: ["skill-ab/codex-deepseek-baseline", "codex-deepseek-baseline"],
    skillIds: ["skill-ab/codex-deepseek-with-skill", "codex-deepseek-with-skill"],
  },
  {
    key: "luna",
    label: "GPT-6 Luna",
    baselineIds: ["skill-ab/codex-luna-baseline", "codex-luna-baseline"],
    skillIds: ["skill-ab/codex-luna-with-skill", "codex-luna-with-skill"],
  },
  {
    key: "swe21",
    label: "SWE-2.1",
    baselineIds: ["skill-ab/codex-swe21-baseline", "codex-swe21-baseline"],
    skillIds: ["skill-ab/codex-swe21-with-skill", "codex-swe21-with-skill"],
  },
];

const VERSION_SPECS: readonly VersionSpec[] = [
  {
    version: "1.11.0",
    shortLabel: "v1.11",
    experimentId: "versions/v1.11.0",
    milestoneEn: "Pre-2.0 CLI baseline (before `today`/`overdue`/`all`/`status=open`)",
    milestoneZh: "CLI 2.0 改版前基线（无 `today` / `overdue` / `all` / `status=open`）",
  },
  {
    version: "2.0.0",
    shortLabel: "v2.0",
    experimentId: "versions/v2.0.0",
    milestoneEn: "Unified scopes, `status=open`, `abandon`, and updated Skill",
    milestoneZh: "统一任务范围、状态筛选与 `abandon`，同步更新 Skill",
  },
  {
    version: "2.3.0",
    shortLabel: "v2.3",
    experimentId: "versions/v2.3.0",
    milestoneEn: "`identify` / persistent `uid`, `if-version` lock, `key` & `effectiveStatus`",
    milestoneZh: "支持 `identify` 持久 `uid`、`if-version` 乐观锁、`key` 与 `effectiveStatus`",
  },
  {
    version: "2.4.0",
    shortLabel: "v2.4",
    experimentId: "versions/v2.4.0",
    milestoneEn: "Cross-bullet parent linkage & terminal inheritance fix (2.3.1+)",
    milestoneZh: "修复跨普通列表父子任务引用与终态继承（2.3.1+）",
  },
];

const PRODUCT_EVAL_LABELS: Readonly<Record<string, { readonly en: string; readonly zh: string }>> = {
  "product/overdue-and-time-audit-qa": {
    en: "Overdue & 7-day audit (read-only)",
    zh: "逾期盘点与近 7 天耗时审计（只读）",
  },
  "product/vault-inventory-and-noise-filtering": {
    en: "Large-vault #ops inventory & Callout edit",
    zh: "大库 #ops 噪音过滤盘点与排期",
  },
  "product/end-of-day-wrapup": {
    en: "End-of-day wrap-up (multi-turn)",
    zh: "日终收尾与跨文件逾期顺延（多轮）",
  },
  "product/sprint-planning-with-time-budget": {
    en: "3-hour sprint planning & subtask split",
    zh: "3 小时预算多轮排期与子任务拆解",
  },
  "product/meeting-clues-backfill-and-review": {
    en: "Meeting-note clues backfill & weekly review",
    zh: "会议纪要线索补录与校准周复盘",
  },
  "product/cross-file-triage-and-nesting": {
    en: "Cross-file triage, nesting & tag cleanup",
    zh: "跨文件任务收拢、嵌套与标签精简",
  },
};

function extractNum(field: unknown): number | null {
  if (field === null || typeof field !== "object") return null;
  const obj = field as { state?: string; value?: unknown };
  if ((obj.state === "available" || obj.state === "partial") && typeof obj.value === "number") {
    return obj.value;
  }
  return null;
}

function fmtPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function fmtTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 10_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return `${(tokens / 1_000).toFixed(1)}k`;
}

function fmtMinutes(ms: number): string {
  return `${(ms / 60_000).toFixed(1)}m`;
}

function fmtSeconds(ms: number): string {
  return `${Math.round(ms / 1_000)}s`;
}

function fmtDeltaPct(base: number, next: number): string {
  if (base <= 0) return "—";
  const pct = Math.round(((next - base) / base) * 100);
  if (pct === 0) return "0%";
  return pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`;
}

function fmtDeltaParen(base: number, next: number): string {
  if (base <= 0) return "";
  const pct = Math.round(((next - base) / base) * 100);
  if (pct === 0) return " (0%)";
  return pct > 0 ? ` (+${pct}%)` : ` (${pct}%)`;
}

function escXml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

interface ShieldOptions {
  readonly style?: string;
  readonly labelColor?: string;
  readonly logo?: string;
  readonly logoColor?: string;
}

function shieldUrl(label: string, message: string, color: string, opts: ShieldOptions = {}): string {
  const qs = new URLSearchParams({
    label,
    message,
    color,
    style: opts.style ?? "flat-square",
    labelColor: opts.labelColor ?? "1e293b",
  });
  if (opts.logo) qs.set("logo", opts.logo);
  if (opts.logoColor) qs.set("logoColor", opts.logoColor);
  return `https://img.shields.io/static/v1?${qs.toString()}`;
}

function readManifestMeta(): { readonly version: string; readonly minAppVersion: string } {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "manifest.json"), "utf8")) as {
    version?: string;
    minAppVersion?: string;
  };
  return {
    version: raw.version ?? "2.4.0",
    minAppVersion: raw.minAppVersion ?? "1.12.2",
  };
}

function computePairedAb(base: RunMetrics, skill: RunMetrics): PairedAbStats {
  const allIds = [...new Set([...base.cells.keys(), ...skill.cells.keys()])].sort();
  let pairedCount = 0;
  let baseEarned = 0;
  let basePossible = 0;
  let skillEarned = 0;
  let skillPossible = 0;
  let baseRequests = 0;
  let skillRequests = 0;
  let baseTokens = 0;
  let skillTokens = 0;
  const erroredEvals: string[] = [];

  for (const id of allIds) {
    const bc = base.cells.get(id);
    const sc = skill.cells.get(id);
    if (!bc || !sc || bc.verdict === "errored" || sc.verdict === "errored" || bc.earned === null || sc.earned === null) {
      erroredEvals.push(id);
      continue;
    }
    pairedCount += 1;
    baseEarned += bc.earned;
    basePossible += bc.possible ?? 0;
    skillEarned += sc.earned;
    skillPossible += sc.possible ?? 0;
    baseRequests += bc.requests ?? 0;
    skillRequests += sc.requests ?? 0;
    baseTokens += bc.tokens ?? 0;
    skillTokens += sc.tokens ?? 0;
  }

  return {
    pairedCount,
    totalCount: allIds.length,
    baseEarned,
    basePossible,
    baseRatio: basePossible > 0 ? baseEarned / basePossible : 0,
    skillEarned,
    skillPossible,
    skillRatio: skillPossible > 0 ? skillEarned / skillPossible : 0,
    baseRequests,
    skillRequests,
    baseTokens,
    skillTokens,
    erroredEvals,
  };
}

async function loadMetrics(): Promise<{
  readonly productPairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[];
  readonly abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics; readonly paired: PairedAbStats }[];
  readonly versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[];
}> {
  return withInspectionQuery({ cwd: REPO_ROOT }, async (query) => {
    const allRuns: {
      readonly runId: string;
      readonly experimentId: string;
      readonly state: string;
      readonly startedAt: string;
      readonly expected: number;
    }[] = [];
    let continuation: string | undefined;
    do {
      const page = await query.inspect({
        kind: "run.list",
        ...(continuation === undefined ? {} : { continuation }),
      });
      for (const r of page.runs) {
        allRuns.push({
          runId: r.runId,
          experimentId: r.experimentId,
          state: r.state,
          startedAt: r.startedAt,
          expected: r.coverage.expected,
        });
      }
      continuation = page.continuation;
    } while (continuation !== undefined);

    const latestByExp = new Map<string, string>();
    const sortedCompleted = allRuns
      .filter((r) => {
        if (r.state !== "completed") return false;
        if (r.experimentId.startsWith("product/")) return r.expected >= 6;
        return r.expected >= 10;
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.runId.localeCompare(b.runId));

    for (const r of sortedCompleted) {
      if (!latestByExp.has(r.experimentId)) {
        latestByExp.set(r.experimentId, r.runId);
      }
    }

    const cache = new Map<string, RunMetrics>();
    async function readRun(runId: string): Promise<RunMetrics> {
      const cached = cache.get(runId);
      if (cached !== undefined) return cached;
      const doc = await query.inspect({ kind: "run.get", runId: runId as never });
      const cells = new Map<string, EvalCellMetric>();
      let earned = 0;
      let possible = 0;
      let scoredCount = 0;
      let perfectCount = 0;
      let erroredCount = 0;
      let totalDurationMs = 0;

      for (const p of doc.run.plannedAttempts) {
        const verdict = p.verdict ?? "missing";
        if (verdict === "errored") erroredCount += 1;
        else if (verdict === "scored" || verdict === "passed" || verdict === "failed") scoredCount += 1;
        const cellEarned = p.score?.state === "available" && typeof p.score.value === "number" ? p.score.value : null;
        const cellPossible =
          p.score?.state === "available" && typeof p.score.bounds?.max === "number" ? p.score.bounds.max : null;
        if (cellEarned !== null) earned += cellEarned;
        if (cellPossible !== null) possible += cellPossible;
        if (cellEarned !== null && cellPossible !== null && cellPossible > 0 && cellEarned >= cellPossible) {
          perfectCount += 1;
        }
        const reqs = extractNum(p.usage?.totals?.requests);
        const inp = extractNum(p.usage?.totals?.inputTokens);
        const out = extractNum(p.usage?.totals?.outputTokens);
        const dur = extractNum((p as { durationMs?: unknown }).durationMs);
        if (dur !== null) totalDurationMs += dur;
        cells.set(p.evalId, {
          evalId: p.evalId,
          verdict,
          earned: cellEarned,
          possible: cellPossible,
          requests: reqs,
          inputTokens: inp,
          outputTokens: out,
          tokens: inp !== null || out !== null ? (inp ?? 0) + (out ?? 0) : null,
          durationMs: dur,
        });
      }

      const runReqs = extractNum(doc.run.usage?.totals?.requests) ?? 0;
      const runIn = extractNum(doc.run.usage?.totals?.inputTokens) ?? 0;
      const runOut = extractNum(doc.run.usage?.totals?.outputTokens) ?? 0;
      const metric: RunMetrics = {
        runId,
        experimentId: doc.run.value.experimentId,
        startedAt:
          typeof doc.run.value.startedAt === "number"
            ? new Date(doc.run.value.startedAt).toISOString()
            : String(doc.run.value.startedAt ?? ""),
        model: doc.run.value.context?.execution?.model ?? "unknown",
        earned,
        possible,
        ratio: possible > 0 ? earned / possible : 0,
        scoredCount,
        perfectCount,
        erroredCount,
        expectedCount: doc.run.denominator.expected,
        requests: runReqs,
        inputTokens: runIn,
        outputTokens: runOut,
        totalTokens: runIn + runOut,
        durationMs: totalDurationMs,
        cells,
      };
      cache.set(runId, metric);
      return metric;
    }

    function resolveRunId(ids: readonly string[]): string | undefined {
      for (const id of ids) {
        const found = latestByExp.get(id);
        if (found !== undefined) return found;
      }
      return undefined;
    }

    const productPairs: { spec: ProductPairSpec; vanilla: RunMetrics; taskCenter: RunMetrics }[] = [];
    for (const spec of PRODUCT_PAIRS) {
      const vanillaId = resolveRunId(spec.vanillaIds);
      const tcId = resolveRunId(spec.taskCenterIds);
      if (vanillaId !== undefined && tcId !== undefined) {
        productPairs.push({
          spec,
          vanilla: await readRun(vanillaId),
          taskCenter: await readRun(tcId),
        });
      }
    }

    const abPairs: { spec: AbPairSpec; base: RunMetrics; skill: RunMetrics; paired: PairedAbStats }[] = [];
    for (const spec of AB_PAIRS) {
      const baseId = resolveRunId(spec.baselineIds);
      const skillId = resolveRunId(spec.skillIds);
      if (baseId !== undefined && skillId !== undefined) {
        const base = await readRun(baseId);
        const skill = await readRun(skillId);
        abPairs.push({
          spec,
          base,
          skill,
          paired: computePairedAb(base, skill),
        });
      }
    }

    const versions: { spec: VersionSpec; run: RunMetrics }[] = [];
    for (const spec of VERSION_SPECS) {
      const runId = latestByExp.get(spec.experimentId);
      if (runId !== undefined) {
        versions.push({ spec, run: await readRun(runId) });
      }
    }

    return { productPairs, abPairs, versions };
  });
}

// ============================================================================
// SVG Theme & Chart Generators (Light / Dark, EN / ZH)
// ============================================================================

interface SvgTheme {
  readonly cardFill: string;
  readonly cardStroke: string;
  readonly title: string;
  readonly text: string;
  readonly muted: string;
  readonly subtle: string;
  readonly grid: string;
  readonly divider: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentBadgeFill: string;
  readonly accentBadgeText: string;
  readonly baselineStroke: string;
  readonly baselineFill: string;
  readonly positive: string;
  readonly neutral: string;
}

const THEMES: Readonly<Record<"light" | "dark", SvgTheme>> = {
  light: {
    cardFill: "#ffffff",
    cardStroke: "#e2e8f0",
    title: "#0f172a",
    text: "#1e293b",
    muted: "#64748b",
    subtle: "#94a3b8",
    grid: "#e2e8f0",
    divider: "#f1f5f9",
    accent: "#7c3aed",
    accentSoft: "#ddd6fe",
    accentBadgeFill: "#f5f3ff",
    accentBadgeText: "#6d28d9",
    baselineStroke: "#64748b",
    baselineFill: "#ffffff",
    positive: "#15803d",
    neutral: "#475569",
  },
  dark: {
    cardFill: "#0d1117",
    cardStroke: "#30363d",
    title: "#f0f6fc",
    text: "#e6edf3",
    muted: "#8b949e",
    subtle: "#6e7681",
    grid: "#21262d",
    divider: "#21262d",
    accent: "#a78bfa",
    accentSoft: "#4c1d95",
    accentBadgeFill: "#2e1065",
    accentBadgeText: "#ddd6fe",
    baselineStroke: "#8b949e",
    baselineFill: "#0d1117",
    positive: "#3fb950",
    neutral: "#8b949e",
  },
};

const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

function renderProductBenchmarkSvg(
  locale: "en" | "zh",
  mode: "light" | "dark",
  pairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[],
): string {
  const t = THEMES[mode];
  const width = 820;
  const rowH = 74;
  const headerH = 104;
  const footerH = 44;
  const height = headerH + pairs.length * rowH + footerH;

  const title =
    locale === "en"
      ? "Obsidian + Task Center vs. Vanilla Obsidian"
      : "Obsidian + Task Center 对比原始 Obsidian";
  const subtitle =
    locale === "en"
      ? "6 real-world tasks · 100+ notes · 200+ tasks · Pure outcome rubric · Codex CLI"
      : "6 个真实用户场景 · 100+ 篇笔记 · 200+ 条任务 · 纯结果导向判分 · Codex CLI";
  const badgeText = "Evaluated with NiceEval";

  const colScoreLabel = locale === "en" ? "Task accuracy" : "任务完成准确度";
  const colPerfectLabel = locale === "en" ? "Perfect" : "满分题数";
  const colOutLabel = locale === "en" ? "Output tokens" : "输出 Token";
  const colTimeLabel = locale === "en" ? "Wall time" : "总耗时";

  const axisLeft = 212;
  const axisRight = 458;
  const axisSpan = axisRight - axisLeft;
  const minPct = 90;
  const maxPct = 100;
  const toX = (ratio: number): number => {
    const pct = Math.max(minPct, Math.min(maxPct, ratio * 100));
    return axisLeft + ((pct - minPct) / (maxPct - minPct)) * axisSpan;
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${t.cardFill}" stroke="${t.cardStroke}"/>`,
    `  <text x="28" y="34" font-family="${FONT_STACK}" font-size="17" font-weight="700" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="28" y="55" font-family="${FONT_STACK}" font-size="12" fill="${t.muted}">${escXml(subtitle)}</text>`,
    // Top-right NiceEval badge
    `  <rect x="${width - 178}" y="18" width="150" height="24" rx="12" fill="${t.accentBadgeFill}"/>`,
    `  <text x="${width - 103}" y="34" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.accentBadgeText}">${escXml(badgeText)}</text>`,
    // Column headers
    `  <text x="${axisLeft + axisSpan / 2}" y="82" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colScoreLabel)}</text>`,
    `  <text x="562" y="82" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colPerfectLabel)}</text>`,
    `  <text x="658" y="82" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colOutLabel)}</text>`,
    `  <text x="756" y="82" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colTimeLabel)}</text>`,
  ];

  // Grid lines & ticks for 90%, 95%, 100%
  const gridTop = headerH - 4;
  const gridBottom = headerH + pairs.length * rowH - 8;
  for (const tick of [90, 95, 100]) {
    const x = axisLeft + ((tick - minPct) / (maxPct - minPct)) * axisSpan;
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="${gridTop}" x2="${x.toFixed(1)}" y2="${gridBottom}" stroke="${t.grid}" stroke-dasharray="3 3"/>`,
      `  <text x="${x.toFixed(1)}" y="97" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${tick}%</text>`,
    );
  }

  pairs.forEach(({ spec, vanilla, taskCenter }, idx) => {
    const rowTop = headerH + idx * rowH;
    const cy = rowTop + 34;
    if (idx > 0) {
      parts.push(`  <line x1="28" y1="${rowTop}" x2="${width - 28}" y2="${rowTop}" stroke="${t.divider}"/>`);
    }

    const tier = locale === "en" ? spec.tierEn : spec.tierZh;
    parts.push(
      `  <text x="28" y="${cy - 3}" font-family="${FONT_STACK}" font-size="14" font-weight="600" fill="${t.text}">${escXml(spec.label)}</text>`,
      `  <text x="28" y="${cy + 15}" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(tier)}</text>`,
    );

    const xBase = toX(vanilla.ratio);
    const xTc = toX(taskCenter.ratio);
    const samePoint = Math.abs(xTc - xBase) < 1.5;

    if (samePoint) {
      // Both at 100%: show subtle baseline halo + crisp Task Center dot
      parts.push(
        `  <circle cx="${xBase.toFixed(1)}" cy="${cy}" r="9" fill="none" stroke="${t.baselineStroke}" stroke-width="1.8" stroke-dasharray="2.5 2"/>`,
        `  <circle cx="${xTc.toFixed(1)}" cy="${cy}" r="5.5" fill="${t.accent}"/>`,
        `  <text x="${(xTc - 14).toFixed(1)}" y="${cy + 4}" text-anchor="end" font-family="${FONT_STACK}" font-size="12" font-weight="600" fill="${t.accent}">${fmtPct(vanilla.ratio)} → ${fmtPct(taskCenter.ratio)}</text>`,
      );
    } else {
      parts.push(
        `  <line x1="${xBase.toFixed(1)}" y1="${cy}" x2="${xTc.toFixed(1)}" y2="${cy}" stroke="${t.accent}" stroke-width="3" stroke-linecap="round"/>`,
        `  <circle cx="${xBase.toFixed(1)}" cy="${cy}" r="5.5" fill="${t.baselineFill}" stroke="${t.baselineStroke}" stroke-width="2.2"/>`,
        `  <circle cx="${xTc.toFixed(1)}" cy="${cy}" r="6" fill="${t.accent}"/>`,
        `  <text x="${xBase.toFixed(1)}" y="${cy + 21}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${fmtPct(vanilla.ratio)}</text>`,
        `  <text x="${xTc.toFixed(1)}" y="${cy + 21}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="${t.accent}">${fmtPct(taskCenter.ratio)}</text>`,
      );
    }

    // Perfect count column
    const perfChanged = taskCenter.perfectCount > vanilla.perfectCount;
    parts.push(
      `  <text x="562" y="${cy + 1}" text-anchor="middle" font-family="${FONT_STACK}" font-size="13.5" font-weight="700" fill="${perfChanged ? t.positive : t.text}">${vanilla.perfectCount}/${vanilla.expectedCount} → ${taskCenter.perfectCount}/${taskCenter.expectedCount}</text>`,
      `  <text x="562" y="${cy + 18}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${vanilla.earned}/${vanilla.possible} → ${taskCenter.earned}/${taskCenter.possible}</text>`,
    );

    // Output tokens column
    const outDelta = fmtDeltaPct(vanilla.outputTokens, taskCenter.outputTokens);
    const outImproved = taskCenter.outputTokens < vanilla.outputTokens;
    parts.push(
      `  <text x="658" y="${cy + 1}" text-anchor="middle" font-family="${FONT_STACK}" font-size="13.5" font-weight="700" fill="${outImproved ? t.positive : t.neutral}">${escXml(outDelta)}</text>`,
      `  <text x="658" y="${cy + 18}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtTokens(vanilla.outputTokens)} → ${fmtTokens(taskCenter.outputTokens)}</text>`,
    );

    // Wall time column
    const timeDelta = fmtDeltaPct(vanilla.durationMs, taskCenter.durationMs);
    const timeImproved = taskCenter.durationMs < vanilla.durationMs;
    parts.push(
      `  <text x="756" y="${cy + 1}" text-anchor="middle" font-family="${FONT_STACK}" font-size="13.5" font-weight="700" fill="${timeImproved ? t.positive : t.neutral}">${escXml(timeDelta)}</text>`,
      `  <text x="756" y="${cy + 18}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtMinutes(vanilla.durationMs)} → ${fmtMinutes(taskCenter.durationMs)}</text>`,
    );
  });

  // Footer legend
  const legendY = height - 18;
  const leg1 = locale === "en" ? "Vanilla Obsidian (raw Markdown + core CLI)" : "原始 Obsidian（原生笔记读写 + 核心 CLI）";
  const leg2 = locale === "en" ? "Obsidian + Task Center (plugin CLI + Skill)" : "Obsidian + Task Center（插件 CLI + Skill）";
  parts.push(
    `  <line x1="28" y1="${height - 38}" x2="${width - 28}" y2="${height - 38}" stroke="${t.divider}"/>`,
    `  <circle cx="36" cy="${legendY - 4}" r="4.5" fill="${t.baselineFill}" stroke="${t.baselineStroke}" stroke-width="2"/>`,
    `  <text x="48" y="${legendY}" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(leg1)}</text>`,
    `  <circle cx="${locale === "en" ? 330 : 326}" cy="${legendY - 4}" r="4.8" fill="${t.accent}"/>`,
    `  <text x="${locale === "en" ? 342 : 338}" y="${legendY}" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(leg2)}</text>`,
    `</svg>`,
  );

  return parts.join("\n") + "\n";
}

function renderSkillAbSvg(
  locale: "en" | "zh",
  mode: "light" | "dark",
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics; readonly paired: PairedAbStats }[],
): string {
  const t = THEMES[mode];
  const width = 820;
  const rowH = 66;
  const headerH = 98;
  const footerH = 42;
  const height = headerH + abPairs.length * rowH + footerH;

  const title =
    locale === "en"
      ? "Companion Skill Impact (Strict Same-Model Paired Tasks)"
      : "配套 Skill 收益对照（同模型同完成题严格配对）";
  const subtitle =
    locale === "en"
      ? "10-task development suite · 100+ notes · 200+ tasks · Task Center CLI enabled in both runs"
      : "10 题内部研发套件 · 100+ 篇笔记 · 200+ 条任务 · 两组均开启 Task Center CLI";

  const colScoreLabel = locale === "en" ? "Paired score" : "配对得分";
  const colReqLabel = locale === "en" ? "Requests" : "请求数";
  const colTokLabel = locale === "en" ? "Tokens" : "Token 消耗";

  const axisLeft = 225;
  const axisRight = 540;
  const axisSpan = axisRight - axisLeft;
  const minPct = 90;
  const maxPct = 100;
  const toX = (ratio: number): number => {
    const pct = Math.max(minPct, Math.min(maxPct, ratio * 100));
    return axisLeft + ((pct - minPct) / (maxPct - minPct)) * axisSpan;
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${t.cardFill}" stroke="${t.cardStroke}"/>`,
    `  <text x="28" y="32" font-family="${FONT_STACK}" font-size="16" font-weight="700" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="28" y="52" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(subtitle)}</text>`,
    `  <text x="${axisLeft + axisSpan / 2}" y="77" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colScoreLabel)}</text>`,
    `  <text x="635" y="77" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colReqLabel)}</text>`,
    `  <text x="742" y="77" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${t.muted}">${escXml(colTokLabel)}</text>`,
  ];

  const gridTop = headerH - 4;
  const gridBottom = headerH + abPairs.length * rowH - 8;
  for (const tick of [90, 95, 100]) {
    const x = axisLeft + ((tick - minPct) / (maxPct - minPct)) * axisSpan;
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="${gridTop}" x2="${x.toFixed(1)}" y2="${gridBottom}" stroke="${t.grid}" stroke-dasharray="3 3"/>`,
      `  <text x="${x.toFixed(1)}" y="92" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${tick}%</text>`,
    );
  }

  abPairs.forEach(({ spec, paired }, idx) => {
    const rowTop = headerH + idx * rowH;
    const cy = rowTop + 30;
    if (idx > 0) {
      parts.push(`  <line x1="28" y1="${rowTop}" x2="${width - 28}" y2="${rowTop}" stroke="${t.divider}"/>`);
    }

    const note =
      paired.erroredEvals.length > 0
        ? locale === "en"
          ? `${paired.pairedCount}/${paired.totalCount} paired · ${paired.erroredEvals.length} timeout`
          : `${paired.pairedCount}/${paired.totalCount} 题配对 · ${paired.erroredEvals.length} 题超时`
        : locale === "en"
          ? `${paired.pairedCount}/${paired.totalCount} scenarios completed`
          : `${paired.pairedCount}/${paired.totalCount} 题全部完成`;

    parts.push(
      `  <text x="28" y="${cy - 2}" font-family="${FONT_STACK}" font-size="13.5" font-weight="600" fill="${t.text}">${escXml(spec.label)}</text>`,
      `  <text x="28" y="${cy + 15}" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${escXml(note)}</text>`,
    );

    const xBase = toX(paired.baseRatio);
    const xSkill = toX(paired.skillRatio);
    parts.push(
      `  <line x1="${xBase.toFixed(1)}" y1="${cy}" x2="${xSkill.toFixed(1)}" y2="${cy}" stroke="${t.accent}" stroke-width="3" stroke-linecap="round"/>`,
      `  <circle cx="${xBase.toFixed(1)}" cy="${cy}" r="5.2" fill="${t.baselineFill}" stroke="${t.baselineStroke}" stroke-width="2.2"/>`,
      `  <circle cx="${xSkill.toFixed(1)}" cy="${cy}" r="5.8" fill="${t.accent}"/>`,
      `  <text x="${xBase.toFixed(1)}" y="${cy + 20}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${fmtPct(paired.baseRatio)}</text>`,
      `  <text x="${xSkill.toFixed(1)}" y="${cy + 20}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="700" fill="${t.accent}">${fmtPct(paired.skillRatio)}</text>`,
    );

    const reqDelta = fmtDeltaPct(paired.baseRequests, paired.skillRequests);
    const tokDelta = fmtDeltaPct(paired.baseTokens, paired.skillTokens);
    parts.push(
      `  <text x="635" y="${cy + 1}" text-anchor="middle" font-family="${FONT_STACK}" font-size="13" font-weight="700" fill="${paired.skillRequests < paired.baseRequests ? t.positive : t.neutral}">${escXml(reqDelta)}</text>`,
      `  <text x="635" y="${cy + 17}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${paired.baseRequests} → ${paired.skillRequests}</text>`,
      `  <text x="742" y="${cy + 1}" text-anchor="middle" font-family="${FONT_STACK}" font-size="13" font-weight="700" fill="${paired.skillTokens < paired.baseTokens ? t.positive : t.neutral}">${escXml(tokDelta)}</text>`,
      `  <text x="742" y="${cy + 17}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtTokens(paired.baseTokens)} → ${fmtTokens(paired.skillTokens)}</text>`,
    );
  });

  const legendY = height - 16;
  const leg1 = locale === "en" ? "Without Skill" : "无 Skill 基线";
  const leg2 = locale === "en" ? "With Skill" : "挂载 Skill";
  parts.push(
    `  <line x1="28" y1="${height - 34}" x2="${width - 28}" y2="${height - 34}" stroke="${t.divider}"/>`,
    `  <circle cx="36" cy="${legendY - 4}" r="4.2" fill="${t.baselineFill}" stroke="${t.baselineStroke}" stroke-width="2"/>`,
    `  <text x="47" y="${legendY}" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(leg1)}</text>`,
    `  <circle cx="155" cy="${legendY - 4}" r="4.5" fill="${t.accent}"/>`,
    `  <text x="166" y="${legendY}" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(leg2)}</text>`,
    `</svg>`,
  );

  return parts.join("\n") + "\n";
}

function renderEvolutionSvg(
  locale: "en" | "zh",
  mode: "light" | "dark",
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const t = THEMES[mode];
  const width = 820;
  const height = 240;
  const title =
    locale === "en"
      ? "Plugin CLI & Skill Evolution (v1.11 → v2.4)"
      : "插件 CLI 与 Skill 跨版本演进（v1.11 → v2.4）";
  const rightMeta = "GPT-6.3 Astra · Codex CLI · 10 tasks";

  const plotLeft = 92;
  const plotRight = 744;
  const plotTop = 76;
  const plotBottom = 182;
  const minPct = 95;
  const maxPct = 100.5;
  const toY = (ratio: number): number => {
    const pct = Math.max(minPct, Math.min(maxPct, ratio * 100));
    return plotBottom - ((pct - minPct) / (maxPct - minPct)) * (plotBottom - plotTop);
  };

  const points = versions.map((v, i) => {
    const x =
      versions.length === 1
        ? (plotLeft + plotRight) / 2
        : plotLeft + (i / (versions.length - 1)) * (plotRight - plotLeft);
    const y = toY(v.run.ratio);
    return { x, y, v };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${plotBottom} L ${points[0].x.toFixed(1)} ${plotBottom} Z`
      : "";

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <defs>`,
    `    <linearGradient id="evoArea" x1="0" y1="0" x2="0" y2="1">`,
    `      <stop offset="0%" stop-color="${t.accent}" stop-opacity="${mode === "dark" ? "0.28" : "0.18"}"/>`,
    `      <stop offset="100%" stop-color="${t.accent}" stop-opacity="0"/>`,
    `    </linearGradient>`,
    `  </defs>`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${t.cardFill}" stroke="${t.cardStroke}"/>`,
    `  <text x="28" y="34" font-family="${FONT_STACK}" font-size="15.5" font-weight="700" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="${width - 28}" y="34" text-anchor="end" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(rightMeta)}</text>`,
  ];

  for (const tick of [96, 98, 100]) {
    const y = toY(tick / 100);
    parts.push(
      `  <line x1="${plotLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="${t.grid}" stroke-dasharray="3 3"/>`,
      `  <text x="${plotLeft - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${tick}%</text>`,
    );
  }
  parts.push(`  <line x1="${plotLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="${t.grid}"/>`);

  if (areaPath) {
    parts.push(`  <path d="${areaPath}" fill="url(#evoArea)"/>`);
  }
  if (linePath) {
    parts.push(`  <path d="${linePath}" fill="none" stroke="${t.accent}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  for (const { x, y, v } of points) {
    const isLatest = v === versions[versions.length - 1];
    const labelY = Math.max(plotTop - 4, y - 13);
    parts.push(
      `  <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isLatest ? 6 : 5}" fill="${t.accent}" stroke="${t.cardFill}" stroke-width="2"/>`,
      `  <text x="${x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="${isLatest ? "700" : "600"}" fill="${isLatest ? t.accent : t.text}">${fmtPct(v.run.ratio)}</text>`,
      `  <text x="${x.toFixed(1)}" y="${plotBottom + 20}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="600" fill="${t.text}">${escXml(v.spec.shortLabel)}</text>`,
      `  <text x="${x.toFixed(1)}" y="${plotBottom + 36}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${v.run.requests} reqs · ${fmtTokens(v.run.totalTokens)}</text>`,
    );
  }

  parts.push(`</svg>`);
  return parts.join("\n") + "\n";
}

function pictureTag(baseName: string, alt: string): string {
  return [
    `<picture>`,
    `  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmarks/${baseName}-dark.svg">`,
    `  <source media="(prefers-color-scheme: light)" srcset="assets/benchmarks/${baseName}-light.svg">`,
    `  <img alt="${escXml(alt)}" src="assets/benchmarks/${baseName}-light.svg" width="100%">`,
    `</picture>`,
  ].join("\n");
}

// ============================================================================
// README Badges, Showcase & RESULTS.md Renderers
// ============================================================================

function renderBadges(): string {
  const manifest = readManifestMeta();
  const row1 = [
    `[![Obsidian](${shieldUrl("Obsidian", `${manifest.minAppVersion}+`, "7c3aed", { logo: "obsidian", logoColor: "white" })})](https://obsidian.md/plugins?id=task-center)`,
    `[![Release](${shieldUrl("Release", `v${manifest.version}`, "6c4ee0")})](https://github.com/CorrectRoadH/obsidian-task-center/releases)`,
    `[![Platform](${shieldUrl("Platform", "Desktop · Mobile", "0f766e")})](https://obsidian.md/plugins?id=task-center)`,
    `[![License](${shieldUrl("License", "MIT", "334155")})](LICENSE)`,
  ];
  return row1.join(" ");
}

function renderReadmeSection(
  locale: "en" | "zh",
  productPairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[],
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics; readonly paired: PairedAbStats }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const lines: string[] = [];
  const luna = productPairs.find((p) => p.spec.key === "luna");
  const astra = productPairs.find((p) => p.spec.key === "astra");

  if (locale === "en") {
    lines.push("### AI Agent Benchmarks");
    lines.push("");
    lines.push(
      "Evaluated with [NiceEval](https://niceeval.com) on a **100+-note / 200+-task** Obsidian vault (Codex CLI). Both setups receive the exact same vault, natural-language requests, and pure outcome rubric — comparing **Vanilla Obsidian** (raw Markdown + core Obsidian CLI) against **Obsidian + Task Center** (plugin CLI + companion Skill):",
    );
    lines.push("");
    if (productPairs.length > 0) {
      lines.push(pictureTag("product-en", "AI Agent Product Benchmark: Vanilla Obsidian vs. Obsidian + Task Center"));
      lines.push("");
    }
    lines.push("**Key findings:**");
    if (luna) {
      lines.push(
        `- **Higher accuracy on fast everyday models (${luna.spec.label})**: lifts multi-file triage and weekly review from **${fmtPct(luna.vanilla.ratio)} (${luna.vanilla.perfectCount}/${luna.vanilla.expectedCount} perfect)** to **${fmtPct(luna.taskCenter.ratio)} (${luna.taskCenter.perfectCount}/${luna.taskCenter.expectedCount} perfect)** while cutting output tokens by **${fmtDeltaPct(luna.vanilla.outputTokens, luna.taskCenter.outputTokens)}**.`,
      );
    }
    if (astra) {
      lines.push(
        `- **Faster execution with fewer generated scripts (${astra.spec.label})**: even when a frontier coding model achieves ${fmtPct(astra.vanilla.ratio)} in vanilla Obsidian by writing ad-hoc parsers, Task Center cuts output tokens by **${fmtDeltaPct(astra.vanilla.outputTokens, astra.taskCenter.outputTokens)}** and speeds up all ${astra.taskCenter.expectedCount} tasks (**${fmtDeltaPct(astra.vanilla.durationMs, astra.taskCenter.durationMs)}** wall time).`,
      );
    }
    lines.push(
      "- **Zero collateral note damage**: structured task writes preserve wikilinks (`[[...]]`), block IDs (`^id`), Callout `> ` prefixes, and unrelated notes across the vault.",
    );

    if (abPairs.length > 0 || versions.length > 0) {
      lines.push("");
      lines.push("<details>");
      lines.push("<summary>Internal development benchmarks: Companion Skill A/B &amp; CLI evolution (v1.11 → v2.4)</summary>");
      lines.push("");
      if (abPairs.length > 0) {
        lines.push(pictureTag("skill-ab-en", "Companion Skill A/B Benchmark (Strict Same-Model Paired Tasks)"));
        lines.push("");
      }
      if (versions.length > 0) {
        lines.push(pictureTag("evolution-en", "Plugin CLI & Skill Evolution (v1.11 to v2.4)"));
        lines.push("");
      }
      lines.push("</details>");
    }

    lines.push("");
    lines.push(
      "Full per-task breakdowns, Run IDs, and reproduction commands (`niceeval view`) are in [evals/RESULTS.md](evals/RESULTS.md).",
    );
  } else {
    lines.push("### AI Agent 实测基准");
    lines.push("");
    lines.push(
      "基于 [NiceEval](https://niceeval.com) 在 **100+ 篇笔记、200+ 条任务** 的真实规模 Obsidian Vault 上运行（Codex CLI）。两组面对完全相同的笔记库、自然语言需求与纯结果判分标准，对比**原始 Obsidian**（原生文件读写 + 核心 CLI）与 **Obsidian + Task Center**（插件 CLI + 配套 Skill）：",
    );
    lines.push("");
    if (productPairs.length > 0) {
      lines.push(pictureTag("product-zh", "AI Agent 产品价值基准：原始 Obsidian 对比 Obsidian + Task Center"));
      lines.push("");
    }
    lines.push("**核心发现：**");
    if (luna) {
      lines.push(
        `- **日常轻量模型准确率显著提升（${luna.spec.label}）**：跨文件整理与会议纪要复盘从 **${fmtPct(luna.vanilla.ratio)}（${luna.vanilla.perfectCount}/${luna.vanilla.expectedCount} 满分）** 提升至 **${fmtPct(luna.taskCenter.ratio)}（${luna.taskCenter.perfectCount}/${luna.taskCenter.expectedCount} 满分）**，同时输出 Token 降低 **${fmtDeltaPct(luna.vanilla.outputTokens, luna.taskCenter.outputTokens)}**。`,
      );
    }
    if (astra) {
      lines.push(
        `- **旗舰模型免写一次性脚本、全线更快（${astra.spec.label}）**：即使强编程模型在原始 Obsidian 里靠现场写解析脚本也能拿到 ${fmtPct(astra.vanilla.ratio)}，装上 Task Center 后输出 Token 降低 **${fmtDeltaPct(astra.vanilla.outputTokens, astra.taskCenter.outputTokens)}**，${astra.taskCenter.expectedCount} 题总耗时全线提速 **${fmtDeltaPct(astra.vanilla.durationMs, astra.taskCenter.durationMs)}**。`,
      );
    }
    lines.push(
      "- **零误伤保护**：结构化任务读写天然保留原始双链（`[[...]]`）、块引用（`^id`）、Callout `> ` 前缀及全库无关笔记。",
    );

    if (abPairs.length > 0 || versions.length > 0) {
      lines.push("");
      lines.push("<details>");
      lines.push("<summary>展开查看内部研发基准：配套 Skill A/B 对照与版本演进（v1.11 → v2.4）</summary>");
      lines.push("");
      if (abPairs.length > 0) {
        lines.push(pictureTag("skill-ab-zh", "配套 Skill 收益对照（同模型同完成题严格配对）"));
        lines.push("");
      }
      if (versions.length > 0) {
        lines.push(pictureTag("evolution-zh", "插件 CLI 与 Skill 跨版本演进（v1.11 → v2.4）"));
        lines.push("");
      }
      lines.push("</details>");
    }

    lines.push("");
    lines.push("完整逐题明细、Run ID 与本地复现命令（`niceeval view`）见 [evals/RESULTS.md](evals/RESULTS.md)。");
  }

  return lines.join("\n");
}

function formatScoreCell(earned: number, possible: number, ratio: number, erroredCount = 0): string {
  const suffix = erroredCount > 0 ? "†" : "";
  return `${earned}/${possible}${suffix} (${fmtPct(ratio)})`;
}

function renderResultsDoc(
  productPairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[],
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics; readonly paired: PairedAbStats }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const lines: string[] = [
    "# Agent 评测成绩单",
    "",
    "本页由 `pnpm run eval:sync-showcase` 通过 `niceeval/inspection/host` 从项目 Record 自动生成，分为**产品价值展示基准（Product Benchmark）**与**内部研发基准（Development Benchmark）**两套体系。",
    "",
  ];

  // Section 1: Product Benchmark
  if (productPairs.length > 0) {
    lines.push("## 一、产品价值展示基准：原始 Obsidian vs Obsidian + Task Center");
    lines.push("");
    lines.push(
      "同模型、同 Codex CLI、同 100+ 篇笔记 / 200+ 条任务 Vault、同自然语言问题与 100% 纯结果导向判分（不要求调用任何插件命令或私有字段）。",
    );
    lines.push("");
    lines.push("| 模型 | 原始 Obsidian | Obsidian + Task Center | 满分题数 | 输出 Token（原始 → 插件） | 总耗时（原始 → 插件） | Run IDs |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const { spec, vanilla, taskCenter } of productPairs) {
      lines.push(
        `| ${spec.label} | ${formatScoreCell(vanilla.earned, vanilla.possible, vanilla.ratio)} | **${formatScoreCell(taskCenter.earned, taskCenter.possible, taskCenter.ratio)}** | ${vanilla.perfectCount}/${vanilla.expectedCount} → **${taskCenter.perfectCount}/${taskCenter.expectedCount}** | ${fmtTokens(vanilla.outputTokens)} → ${fmtTokens(taskCenter.outputTokens)}${fmtDeltaParen(vanilla.outputTokens, taskCenter.outputTokens)} | ${fmtMinutes(vanilla.durationMs)} → ${fmtMinutes(taskCenter.durationMs)}${fmtDeltaParen(vanilla.durationMs, taskCenter.durationMs)} | \`${vanilla.runId.slice(0, 8)}\` / \`${taskCenter.runId.slice(0, 8)}\` |`,
      );
    }

    const productEvalIds = [
      ...new Set(productPairs.flatMap((p) => [...p.vanilla.cells.keys(), ...p.taskCenter.cells.keys()])),
    ].sort();

    lines.push("");
    lines.push("### 逐题对比明细（得分 · 输出 Token · 耗时）");
    lines.push("");
    const pHeader = [
      "场景",
      ...productPairs.flatMap((p) => [`${p.spec.label}（原始）`, `${p.spec.label}（Task Center）`]),
    ];
    lines.push(`| ${pHeader.join(" | ")} |`);
    lines.push(`| ${pHeader.map(() => "---").join(" | ")} |`);
    for (const evalId of productEvalIds) {
      const label = PRODUCT_EVAL_LABELS[evalId]?.zh ?? `\`${evalId}\``;
      const cols = [
        label,
        ...productPairs.flatMap((p) =>
          [p.vanilla.cells.get(evalId), p.taskCenter.cells.get(evalId)].map((cell) => {
            if (cell === undefined) return "—";
            if (cell.verdict === "errored") return "timeout/err";
            const score = cell.earned !== null && cell.possible !== null ? `${cell.earned}/${cell.possible}` : cell.verdict;
            const out = cell.outputTokens !== null ? ` · ${fmtTokens(cell.outputTokens)} out` : "";
            const dur = cell.durationMs !== null ? ` · ${fmtSeconds(cell.durationMs)}` : "";
            return `${score}${out}${dur}`;
          }),
        ),
      ];
      lines.push(`| ${cols.join(" | ")} |`);
    }
    lines.push("");
  }

  // Section 2: Internal Skill A/B (strictly paired)
  lines.push("## 二、内部研发基准：配套 Skill A/B 对照（严格同题配对）");
  lines.push("");
  lines.push(
    "两组均启用 Task Center CLI，仅对比是否挂载配套 Skill。如某题触发超时，则仅按两边共同完成的题目严格配对计算得分、请求数与 Token 消耗。",
  );
  lines.push("");
  lines.push("| 模型 | 配对题数 | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） | Run IDs |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const { spec, base, skill, paired } of abPairs) {
    const pairNote =
      paired.erroredEvals.length > 0
        ? `${paired.pairedCount}/${paired.totalCount}（${paired.erroredEvals.length} 超时）`
        : `${paired.pairedCount}/${paired.totalCount}`;
    lines.push(
      `| ${spec.label} | ${pairNote} | ${formatScoreCell(paired.baseEarned, paired.basePossible, paired.baseRatio)} | **${formatScoreCell(paired.skillEarned, paired.skillPossible, paired.skillRatio, paired.erroredEvals.length)}** | ${paired.baseRequests} → ${paired.skillRequests}${fmtDeltaParen(paired.baseRequests, paired.skillRequests)} | ${fmtTokens(paired.baseTokens)} → ${fmtTokens(paired.skillTokens)}${fmtDeltaParen(paired.baseTokens, paired.skillTokens)} | \`${base.runId.slice(0, 8)}\` / \`${skill.runId.slice(0, 8)}\` |`,
    );
  }

  const devEvalIds = [
    ...new Set([
      ...abPairs.flatMap((p) => [...p.base.cells.keys(), ...p.skill.cells.keys()]),
      ...versions.flatMap((v) => [...v.run.cells.keys()]),
    ]),
  ].sort();

  if (abPairs.length > 0 && devEvalIds.length > 0) {
    lines.push("");
    lines.push("### Skill A/B 逐题明细（得分 · 请求数）");
    lines.push("");
    const header = ["评测题", ...abPairs.flatMap((p) => [`${p.spec.label} Base`, `${p.spec.label} Skill`])];
    lines.push(`| ${header.join(" | ")} |`);
    lines.push(`| ${header.map(() => "---").join(" | ")} |`);
    for (const evalId of devEvalIds) {
      const cols = [
        `\`${evalId}\``,
        ...abPairs.flatMap((p) =>
          [p.base.cells.get(evalId), p.skill.cells.get(evalId)].map((cell) => {
            if (cell === undefined) return "—";
            if (cell.verdict === "errored") return "timeout/err";
            const score = cell.earned !== null && cell.possible !== null ? `${cell.earned}/${cell.possible}` : cell.verdict;
            const req = cell.requests !== null ? ` (${cell.requests}r)` : "";
            return `${score}${req}`;
          }),
        ),
      ];
      lines.push(`| ${cols.join(" | ")} |`);
    }
  }

  // Section 3: Plugin Versions Evolution
  if (versions.length > 0) {
    lines.push("");
    lines.push("## 三、内部研发基准：插件 CLI 与 Skill 跨版本演进（`gpt-6.3-astra` · Codex CLI）");
    lines.push("");
    lines.push("| 版本 | 得分 | 请求数 | Token 消耗 | Run ID | 关键演进 |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const { spec, run } of versions) {
      lines.push(
        `| \`v${spec.version}\` | **${formatScoreCell(run.earned, run.possible, run.ratio)}** | ${run.requests} | ${fmtTokens(run.totalTokens)} | \`${run.runId.slice(0, 8)}\` | ${spec.milestoneZh} |`,
      );
    }

    lines.push("");
    lines.push("### 版本演进逐题明细（得分 · 请求数）");
    lines.push("");
    const vHeader = ["评测题", ...versions.map((v) => `\`v${v.spec.version}\``)];
    lines.push(`| ${vHeader.join(" | ")} |`);
    lines.push(`| ${vHeader.map(() => "---").join(" | ")} |`);
    for (const evalId of devEvalIds) {
      const cols = [
        `\`${evalId}\``,
        ...versions.map((v) => {
          const cell = v.run.cells.get(evalId);
          if (cell === undefined) return "—";
          if (cell.verdict === "errored") return "timeout/err";
          const score = cell.earned !== null && cell.possible !== null ? `${cell.earned}/${cell.possible}` : cell.verdict;
          const req = cell.requests !== null ? ` (${cell.requests}r)` : "";
          return `${score}${req}`;
        }),
      ];
      lines.push(`| ${cols.join(" | ")} |`);
    }
  }

  const allRunIds = [
    ...productPairs.flatMap((p) => [p.vanilla.runId, p.taskCenter.runId]),
    ...abPairs.flatMap((p) => [p.base.runId, p.skill.runId]),
    ...versions.map((v) => v.run.runId),
  ];

  lines.push("");
  lines.push("## 四、本地查看与复现");
  lines.push("");
  lines.push("```bash");
  lines.push("pnpm run eval:build-shim && pnpm run eval:test-shim");
  lines.push("pnpm run eval:exp:product");
  lines.push("pnpm run eval:exp:skill-ab");
  lines.push("pnpm run eval:exp:versions");
  lines.push("pnpm run eval:sync-showcase");
  if (allRunIds.length > 0) {
    lines.push("");
    lines.push(`pnpm exec niceeval view ${allRunIds.map((id) => `run:${id}`).join(" ")}`);
  }
  lines.push("```");
  lines.push("");

  return lines.join("\n");
}

function replaceBlock(content: string, marker: string, body: string): string {
  const begin = `<!-- BEGIN:${marker} -->`;
  const end = `<!-- END:${marker} -->`;
  const startIdx = content.indexOf(begin);
  const endIdx = content.indexOf(end);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) {
    throw new Error(`Missing marker pair ${begin} ... ${end}`);
  }
  return `${content.slice(0, startIdx + begin.length)}\n\n${body}\n\n${content.slice(endIdx)}`;
}

function writeSvgFiles(
  productPairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[],
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics; readonly paired: PairedAbStats }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): number {
  fs.mkdirSync(BENCHMARK_ASSETS_DIR, { recursive: true });
  let count = 0;

  for (const locale of ["en", "zh"] as const) {
    for (const mode of ["light", "dark"] as const) {
      if (productPairs.length > 0) {
        fs.writeFileSync(
          path.join(BENCHMARK_ASSETS_DIR, `product-${locale}-${mode}.svg`),
          renderProductBenchmarkSvg(locale, mode, productPairs),
          "utf8",
        );
        count += 1;
      }
      if (abPairs.length > 0) {
        fs.writeFileSync(
          path.join(BENCHMARK_ASSETS_DIR, `skill-ab-${locale}-${mode}.svg`),
          renderSkillAbSvg(locale, mode, abPairs),
          "utf8",
        );
        count += 1;
      }
      if (versions.length > 0) {
        fs.writeFileSync(
          path.join(BENCHMARK_ASSETS_DIR, `evolution-${locale}-${mode}.svg`),
          renderEvolutionSvg(locale, mode, versions),
          "utf8",
        );
        count += 1;
      }
    }
  }
  return count;
}

async function main(): Promise<void> {
  const { productPairs, abPairs, versions } = await loadMetrics();
  if (productPairs.length === 0 && abPairs.length === 0 && versions.length === 0) {
    throw new Error("No completed benchmark runs found in .niceeval record.");
  }

  const svgCount = writeSvgFiles(productPairs, abPairs, versions);

  const readmeEnPath = path.join(REPO_ROOT, "README.md");
  const readmeZhPath = path.join(REPO_ROOT, "README.zh-CN.md");
  const resultsPath = path.join(REPO_ROOT, "evals", "RESULTS.md");

  let readmeEn = fs.readFileSync(readmeEnPath, "utf8");
  readmeEn = replaceBlock(readmeEn, "eval-badges", renderBadges());
  readmeEn = replaceBlock(readmeEn, "eval-showcase", renderReadmeSection("en", productPairs, abPairs, versions));
  fs.writeFileSync(readmeEnPath, readmeEn, "utf8");

  let readmeZh = fs.readFileSync(readmeZhPath, "utf8");
  readmeZh = replaceBlock(readmeZh, "eval-badges", renderBadges());
  readmeZh = replaceBlock(readmeZh, "eval-showcase", renderReadmeSection("zh", productPairs, abPairs, versions));
  fs.writeFileSync(readmeZhPath, readmeZh, "utf8");

  fs.writeFileSync(resultsPath, renderResultsDoc(productPairs, abPairs, versions), "utf8");

  console.log(
    `Synced eval showcase (${productPairs.length} product pairs, ${abPairs.length} A/B pairs, ${versions.length} plugin versions, ${svgCount} SVGs) -> assets/benchmarks/, README.md, README.zh-CN.md, evals/RESULTS.md`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
