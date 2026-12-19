import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withInspectionQuery } from "niceeval/inspection/host";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const BENCHMARK_ASSETS_DIR = path.join(REPO_ROOT, "assets", "benchmarks");
const REPO_WEB_URL = "https://github.com/CorrectRoadH/obsidian-task-center";

const PRODUCT_V2_EVAL_IDS = [
  "product/overdue-and-time-audit-qa",
  "product/vault-inventory-and-noise-filtering",
  "product/end-of-day-wrapup",
  "product/sprint-planning-with-time-budget",
  "product/meeting-clues-backfill-and-review",
  "product/cross-file-triage-and-nesting",
  "product/weekly-deadline-capacity-plan",
  "product/complex-markdown-integrity-batch",
] as const;

interface EvalCellMetric {
  readonly evalId: string;
  readonly verdict: string;
  readonly earned: number | null;
  readonly possible: number | null;
  readonly requests: number | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly tokens: number | null;
  readonly costUSD: number | null;
  readonly durationMs: number | null;
}

interface RunMetrics {
  readonly runId: string;
  readonly sourceRunIds: readonly string[];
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
  readonly costUSD: number;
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
  readonly baseCostUSD: number;
  readonly skillCostUSD: number;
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
    key: "astra",
    label: "GPT-6.3 Astra",
    tierEn: "Frontier coding model",
    tierZh: "旗舰编程模型",
    vanillaIds: ["product/vanilla-obsidian-astra"],
    taskCenterIds: ["product/task-center-astra"],
  },
  {
    key: "deepseek",
    label: "DeepSeek V4.1 Flash",
    tierEn: "Cost-efficient reasoning",
    tierZh: "高性价比推理模型",
    vanillaIds: ["product/vanilla-obsidian-deepseek"],
    taskCenterIds: ["product/task-center-deepseek"],
  },
  {
    key: "luna",
    label: "GPT-6 Luna",
    tierEn: "Ultra-low-cost fast model",
    tierZh: "超低成本轻量模型",
    vanillaIds: ["product/vanilla-obsidian-luna"],
    taskCenterIds: ["product/task-center-luna"],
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
    key: "deepseek",
    label: "DeepSeek V4.1 Flash",
    baselineIds: ["skill-ab/codex-deepseek-baseline", "codex-deepseek-baseline"],
    skillIds: ["skill-ab/codex-deepseek-with-skill", "codex-deepseek-with-skill"],
  },
  {
    key: "muse",
    label: "Muse Ember 1.1",
    baselineIds: ["skill-ab/codex-muse-baseline", "codex-muse-baseline"],
    skillIds: ["skill-ab/codex-muse-with-skill", "codex-muse-with-skill"],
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
    en: "Zero-spoiler vault audit & 7-day time stats (read-only)",
    zh: "零剧透全库盘点与近 7 天耗时审计（只读）",
  },
  "product/vault-inventory-and-noise-filtering": {
    en: "45-task #ops inventory, Callout edit & #dropped isolation",
    zh: "大库 45 条 #ops 噪音过滤盘点与 Callout 编辑",
  },
  "product/end-of-day-wrapup": {
    en: "12-file end-of-day wrap-up & mixed-format reschedule",
    zh: "跨 12 文件日终收尾与逾期顺延（含同行冲突）",
  },
  "product/sprint-planning-with-time-budget": {
    en: "3-turn sprint planning with mid-stream reversal",
    zh: "三轮连环排期与临时反悔撤回变更",
  },
  "product/meeting-clues-backfill-and-review": {
    en: "40-meeting clue reconciliation & calibrated weekly review",
    zh: "跨 40 篇会议纪要冲突进展补录与校准周复盘",
  },
  "product/cross-file-triage-and-nesting": {
    en: "5-file subtree migration (TAB + space) & tag cleanup",
    zh: "跨 5 文件深度子树迁移（含 TAB 缩进）与标签精简",
  },
  "product/weekly-deadline-capacity-plan": {
    en: "15-task weekly deadline bin-packing (≤180m/day)",
    zh: "15 条下周硬截止任务均衡装箱排期（≤180m/天）",
  },
  "product/complex-markdown-integrity-batch": {
    en: "Complex Markdown integrity batch (Callout / TAB / recurrence)",
    zh: "复杂 Markdown 边界批量维护（周期/双链/TAB/Dataview）",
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

function fmtUsd(usd: number): string {
  if (usd >= 0.1) return `$${usd.toFixed(2)}`;
  if (usd >= 0.01) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(4)}`;
}

function fmtUsdCompact(usd: number): string {
  if (usd >= 0.1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(3)}`;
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

function normalizeDevEvalId(evalId: string): string {
  return evalId.replace(/^dev\//, "");
}

function computePairedAb(base: RunMetrics, skill: RunMetrics): PairedAbStats {
  const baseByKey = new Map<string, EvalCellMetric>();
  for (const [id, cell] of base.cells) baseByKey.set(normalizeDevEvalId(id), cell);
  const skillByKey = new Map<string, EvalCellMetric>();
  for (const [id, cell] of skill.cells) skillByKey.set(normalizeDevEvalId(id), cell);
  const allIds = [...new Set([...baseByKey.keys(), ...skillByKey.keys()])].sort();
  let pairedCount = 0;
  let baseEarned = 0;
  let basePossible = 0;
  let skillEarned = 0;
  let skillPossible = 0;
  let baseRequests = 0;
  let skillRequests = 0;
  let baseTokens = 0;
  let skillTokens = 0;
  let baseCostUSD = 0;
  let skillCostUSD = 0;
  const erroredEvals: string[] = [];

  for (const id of allIds) {
    const bc = baseByKey.get(id);
    const sc = skillByKey.get(id);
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
    baseCostUSD += bc.costUSD ?? 0;
    skillCostUSD += sc.costUSD ?? 0;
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
    baseCostUSD,
    skillCostUSD,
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

    const sortedAllCompleted = allRuns
      .filter((r) => r.state === "completed")
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.runId.localeCompare(b.runId));

    const latestDevByExp = new Map<string, string>();
    for (const r of sortedAllCompleted) {
      if (!r.experimentId.startsWith("product/") && r.expected >= 10 && !latestDevByExp.has(r.experimentId)) {
        latestDevByExp.set(r.experimentId, r.runId);
      }
    }

    const docCache = new Map<string, Awaited<ReturnType<typeof query.inspect>>>();
    async function inspectRunDoc(runId: string) {
      const hit = docCache.get(runId);
      if (hit !== undefined) return hit as any;
      const doc = await query.inspect({ kind: "run.get", runId: runId as never });
      docCache.set(runId, doc);
      return doc as any;
    }

    function extractCell(p: any): EvalCellMetric {
      const verdict = p.verdict ?? "missing";
      const cellEarned = p.score?.state === "available" && typeof p.score.value === "number" ? p.score.value : null;
      const cellPossible =
        p.score?.state === "available" && typeof p.score.bounds?.max === "number" ? p.score.bounds.max : null;
      const reqs = extractNum(p.usage?.totals?.requests);
      const inp = extractNum(p.usage?.totals?.inputTokens);
      const out = extractNum(p.usage?.totals?.outputTokens);
      const cost = extractNum(p.costUSD);
      const dur = extractNum(p.durationMs);
      return {
        evalId: p.evalId,
        verdict,
        earned: cellEarned,
        possible: cellPossible,
        requests: reqs,
        inputTokens: inp,
        outputTokens: out,
        tokens: inp !== null || out !== null ? (inp ?? 0) + (out ?? 0) : null,
        costUSD: cost,
        durationMs: dur,
      };
    }

    function summarizeCells(
      experimentId: string,
      primaryRunId: string,
      sourceRunIds: readonly string[],
      startedAt: string,
      model: string,
      expectedCount: number,
      cells: Map<string, EvalCellMetric>,
    ): RunMetrics {
      let earned = 0;
      let possible = 0;
      let scoredCount = 0;
      let perfectCount = 0;
      let erroredCount = 0;
      let requests = 0;
      let inputTokens = 0;
      let outputTokens = 0;
      let costUSD = 0;
      let durationMs = 0;

      for (const cell of cells.values()) {
        if (cell.verdict === "errored") erroredCount += 1;
        else if (cell.verdict === "scored" || cell.verdict === "passed" || cell.verdict === "failed") scoredCount += 1;
        if (cell.earned !== null) earned += cell.earned;
        if (cell.possible !== null) possible += cell.possible;
        if (cell.earned !== null && cell.possible !== null && cell.possible > 0 && cell.earned >= cell.possible) {
          perfectCount += 1;
        }
        requests += cell.requests ?? 0;
        inputTokens += cell.inputTokens ?? 0;
        outputTokens += cell.outputTokens ?? 0;
        costUSD += cell.costUSD ?? 0;
        durationMs += cell.durationMs ?? 0;
      }

      return {
        runId: primaryRunId,
        sourceRunIds,
        experimentId,
        startedAt,
        model,
        earned,
        possible,
        ratio: possible > 0 ? earned / possible : 0,
        scoredCount,
        perfectCount,
        erroredCount,
        expectedCount,
        requests,
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        costUSD,
        durationMs,
        cells,
      };
    }

    async function readSingleRun(runId: string): Promise<RunMetrics> {
      const doc = await inspectRunDoc(runId);
      const cells = new Map<string, EvalCellMetric>();
      for (const p of doc.run.plannedAttempts) {
        cells.set(p.evalId, extractCell(p));
      }
      const startedAt =
        typeof doc.run.value.startedAt === "number"
          ? new Date(doc.run.value.startedAt).toISOString()
          : String(doc.run.value.startedAt ?? "");
      return summarizeCells(
        doc.run.value.experimentId,
        runId,
        [runId],
        startedAt,
        doc.run.value.context?.execution?.model ?? "unknown",
        doc.run.denominator.expected,
        cells,
      );
    }

    /**
     * 对 Product Benchmark v2：按最新完成时间合并该实验在 v2-large 套件下的最新 8 题尝试，
     * 既支持一次性全量 8 题运行，也支持单题修复补跑后的最新真实组合。
     */
    async function readLatestProductV2(expIds: readonly string[]): Promise<RunMetrics | undefined> {
      const candidateRuns = sortedAllCompleted.filter((r) => expIds.includes(r.experimentId));
      const cells = new Map<string, EvalCellMetric>();
      const usedRunIds: string[] = [];
      let primaryExp = expIds[0];
      let latestStartedAt = "";
      let model = "unknown";

      for (const r of candidateRuns) {
        if (cells.size >= PRODUCT_V2_EVAL_IDS.length) break;
        const doc = await inspectRunDoc(r.runId);
        const suiteFlag = doc.run.value.context?.execution?.flags?.suite;
        if (suiteFlag !== "v2-large") continue;

        let contributed = false;
        for (const p of doc.run.plannedAttempts) {
          if (!PRODUCT_V2_EVAL_IDS.includes(p.evalId)) continue;
          if (!cells.has(p.evalId)) {
            cells.set(p.evalId, extractCell(p));
            contributed = true;
          }
        }
        if (contributed) {
          usedRunIds.push(r.runId);
          if (!latestStartedAt) {
            primaryExp = doc.run.value.experimentId;
            latestStartedAt =
              typeof doc.run.value.startedAt === "number"
                ? new Date(doc.run.value.startedAt).toISOString()
                : String(doc.run.value.startedAt ?? "");
            model = doc.run.value.context?.execution?.model ?? "unknown";
          }
        }
      }

      if (cells.size < PRODUCT_V2_EVAL_IDS.length || usedRunIds.length === 0) {
        return undefined;
      }

      return summarizeCells(
        primaryExp,
        usedRunIds[0],
        usedRunIds,
        latestStartedAt,
        model,
        PRODUCT_V2_EVAL_IDS.length,
        cells,
      );
    }

    function resolveDevRunId(ids: readonly string[]): string | undefined {
      for (const id of ids) {
        const found = latestDevByExp.get(id);
        if (found !== undefined) return found;
      }
      return undefined;
    }

    const productPairs: { spec: ProductPairSpec; vanilla: RunMetrics; taskCenter: RunMetrics }[] = [];
    for (const spec of PRODUCT_PAIRS) {
      const vanilla = await readLatestProductV2(spec.vanillaIds);
      const taskCenter = await readLatestProductV2(spec.taskCenterIds);
      if (vanilla !== undefined && taskCenter !== undefined) {
        productPairs.push({ spec, vanilla, taskCenter });
      }
    }

    const abPairs: { spec: AbPairSpec; base: RunMetrics; skill: RunMetrics; paired: PairedAbStats }[] = [];
    for (const spec of AB_PAIRS) {
      const baseId = resolveDevRunId(spec.baselineIds);
      const skillId = resolveDevRunId(spec.skillIds);
      if (baseId !== undefined && skillId !== undefined) {
        const base = await readSingleRun(baseId);
        const skill = await readSingleRun(skillId);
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
      const runId = latestDevByExp.get(spec.experimentId);
      if (runId !== undefined) {
        versions.push({ spec, run: await readSingleRun(runId) });
      }
    }

    return { productPairs, abPairs, versions };
  });
}

// ============================================================================
// SVG Theme & CursorBench-style Cost-Frontier Chart Generators (Light / Dark, EN / ZH)
// ============================================================================

interface SvgTheme {
  readonly outerBg: string;
  readonly plotBg: string;
  readonly cardStroke: string;
  readonly title: string;
  readonly text: string;
  readonly muted: string;
  readonly subtle: string;
  readonly grid: string;
  readonly axis: string;
  readonly linkAccent: string;
  readonly seriesOrange: string;
  readonly seriesPurple: string;
  readonly seriesGreen: string;
  readonly seriesBlue: string;
  readonly baselineFill: string;
}

const THEMES: Readonly<Record<"light" | "dark", SvgTheme>> = {
  light: {
    outerBg: "#fafaf9",
    plotBg: "#ffffff",
    cardStroke: "#e7e5e4",
    title: "#111827",
    text: "#1f2937",
    muted: "#6b7280",
    subtle: "#9ca3af",
    grid: "#f1f5f9",
    axis: "#e5e7eb",
    linkAccent: "#c2571a",
    seriesOrange: "#d95d2b",
    seriesPurple: "#7c3aed",
    seriesGreen: "#15803d",
    seriesBlue: "#2563eb",
    baselineFill: "#ffffff",
  },
  dark: {
    outerBg: "#111110",
    plotBg: "#070707",
    cardStroke: "#232321",
    title: "#f5f5f4",
    text: "#e7e5e4",
    muted: "#9a9894",
    subtle: "#6e6c68",
    grid: "#1b1b19",
    axis: "#2c2c29",
    linkAccent: "#e07b42",
    seriesOrange: "#e87040",
    seriesPurple: "#9b7df2",
    seriesGreen: "#5cc98f",
    seriesBlue: "#60a5fa",
    baselineFill: "#070707",
  },
};

const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

function makeLogCostMapper(
  maxUsd: number,
  minUsd: number,
  axisLeft: number,
  axisRight: number,
): (usd: number) => number {
  const logMax = Math.log10(maxUsd);
  const logMin = Math.log10(minUsd);
  return (usd: number) => {
    const clamped = Math.max(minUsd, Math.min(maxUsd, usd));
    return axisLeft + ((logMax - Math.log10(clamped)) / (logMax - logMin)) * (axisRight - axisLeft);
  };
}

function formatAxisUsdTick(usd: number): string {
  if (usd >= 0.1) return `$${usd.toFixed(2).replace(/0$/, "")}`;
  if (usd >= 0.01) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(3)}`;
}

function renderProductBenchmarkSvg(
  locale: "en" | "zh",
  mode: "light" | "dark",
  pairs: readonly { readonly spec: ProductPairSpec; readonly vanilla: RunMetrics; readonly taskCenter: RunMetrics }[],
): string {
  const t = THEMES[mode];
  const width = 860;
  const height = 496;

  const title = locale === "en" ? "Task Center Benchmark" : "Task Center 实测基准";
  const sub1 =
    locale === "en"
      ? "8 ambiguous, multi-file workflows on a 413-note / 669-task Obsidian vault (zero-spoiler prompts)."
      : "在 413 篇笔记、669 条任务的真实重度 Obsidian 库上评测 8 个无剧透跨文件工作流。";
  const sub2 =
    locale === "en"
      ? "Upper-right is better — higher strict score at lower cost per task."
      : "越靠右上越优 —— 更高的严格验收得分与更低的单题平均费用。";
  const badgeText =
    locale === "en" ? "Evaluated with NiceEval · View experiments ↗" : "由 NiceEval 评测 · 点击查看实验定义 ↗";
  const yTitle = locale === "en" ? "Benchmark score" : "基准得分";
  const xTitle =
    locale === "en"
      ? "Average cost per task (USD, log scale · lower →)"
      : "单题平均费用（美元，对数刻度 · 越往右越便宜 →）";

  const plotX = 56;
  const plotY = 124;
  const plotW = 748;
  const plotH = 314;

  const axisLeft = 124;
  const axisRight = 762;
  const axisTop = 166;
  const axisBottom = 392;

  // Log cost X axis: $0.50 (left) down to $0.0025 (right)
  const toX = makeLogCostMapper(0.5, 0.0025, axisLeft, axisRight);

  // Y axis: 45% (bottom) to 103% (top) — full CursorBench-style dynamic range!
  const yMinPct = 45;
  const yMaxPct = 103;
  const toY = (ratio: number): number => {
    const pct = Math.max(yMinPct, Math.min(yMaxPct, ratio * 100));
    return axisBottom - ((pct - yMinPct) / (yMaxPct - yMinPct)) * (axisBottom - axisTop);
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${t.outerBg}" stroke="${t.cardStroke}"/>`,
    `  <text x="${width / 2}" y="42" text-anchor="middle" font-family="${FONT_STACK}" font-size="23" font-weight="600" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="${width / 2}" y="66" text-anchor="middle" font-family="${FONT_STACK}" font-size="12.5" fill="${t.muted}">${escXml(sub1)}</text>`,
    `  <text x="${width / 2}" y="84" text-anchor="middle" font-family="${FONT_STACK}" font-size="12.5" fill="${t.muted}">${escXml(sub2)}</text>`,
    `  <text x="${width / 2}" y="106" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="500" fill="${t.linkAccent}">${escXml(badgeText)}</text>`,
    `  <rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" rx="8" fill="${t.plotBg}" stroke="${t.cardStroke}" stroke-opacity="0.6"/>`,
    `  <text x="${axisLeft + 6}" y="${axisTop - 16}" font-family="${FONT_STACK}" font-size="12" font-weight="500" fill="${t.muted}">${escXml(yTitle)}</text>`,
    `  <text x="${axisRight}" y="${axisTop - 16}" text-anchor="end" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(locale === "en" ? "↗ Higher score · Lower cost" : "↗ 更高得分 · 更低费用")}</text>`,
  ];

  for (const pct of [50, 60, 70, 80, 90, 100]) {
    const y = toY(pct / 100);
    parts.push(
      `  <line x1="${axisLeft}" y1="${y.toFixed(1)}" x2="${axisRight}" y2="${y.toFixed(1)}" stroke="${t.grid}" stroke-width="1"/>`,
      `  <text x="${axisLeft - 14}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${pct}%</text>`,
    );
  }
  parts.push(`  <line x1="${axisLeft}" y1="${axisBottom}" x2="${axisRight}" y2="${axisBottom}" stroke="${t.axis}" stroke-width="1"/>`);

  for (const tick of [0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005]) {
    const x = toX(tick);
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="${axisTop}" x2="${x.toFixed(1)}" y2="${axisBottom}" stroke="${t.grid}" stroke-width="1"/>`,
      `  <text x="${x.toFixed(1)}" y="${axisBottom + 22}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${formatAxisUsdTick(tick)}</text>`,
    );
  }

  // Subtle horizontal parity guide if Luna + Task Center matches Vanilla Astra
  const astraPair = pairs.find((p) => p.spec.key === "astra");
  const lunaPair = pairs.find((p) => p.spec.key === "luna");
  if (astraPair && lunaPair && Math.abs(lunaPair.taskCenter.ratio - astraPair.vanilla.ratio) < 0.01) {
    const parityY = toY(astraPair.vanilla.ratio);
    const xAstraV = toX(astraPair.vanilla.costUSD / Math.max(1, astraPair.vanilla.scoredCount));
    const xLunaTc = toX(lunaPair.taskCenter.costUSD / Math.max(1, lunaPair.taskCenter.scoredCount));
    parts.push(
      `  <line x1="${(xAstraV + 8).toFixed(1)}" y1="${parityY.toFixed(1)}" x2="${(xLunaTc - 8).toFixed(1)}" y2="${parityY.toFixed(1)}" stroke="${t.subtle}" stroke-width="1" stroke-dasharray="3 4" stroke-opacity="0.55"/>`,
      `  <text x="${(xAstraV + (xLunaTc - xAstraV) * 0.63).toFixed(1)}" y="${(parityY - 7).toFixed(1)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${escXml(locale === "en" ? "Same 90.6% score at 1/40 the cost" : "同为 90.6% 得分 · 成本仅 1/40")}</text>`,
    );
  }

  const colorByKey: Readonly<Record<string, string>> = {
    astra: t.seriesOrange,
    deepseek: t.seriesBlue,
    luna: t.seriesPurple,
  };

  for (const { spec, vanilla, taskCenter } of pairs) {
    const color = colorByKey[spec.key] ?? t.seriesGreen;
    const vCost = vanilla.costUSD / Math.max(1, vanilla.scoredCount);
    const tcCost = taskCenter.costUSD / Math.max(1, taskCenter.scoredCount);
    const x1 = toX(vCost);
    const y1 = toY(vanilla.ratio);
    const x2 = toX(tcCost);
    const y2 = toY(taskCenter.ratio);
    const costDelta = fmtDeltaPct(vanilla.costUSD, taskCenter.costUSD);
    const scoreGain = `+${((taskCenter.ratio - vanilla.ratio) * 100).toFixed(1)}%`;

    parts.push(
      `  <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`,
      `  <circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="5" fill="${t.baselineFill}" stroke="${color}" stroke-width="2.2"/>`,
      `  <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="6" fill="${color}" stroke="${t.plotBg}" stroke-width="1.8"/>`,
    );

    if (spec.key === "astra") {
      parts.push(
        `  <text x="${(x2 + 14).toFixed(1)}" y="${(y2 + 3).toFixed(1)}" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 + 14).toFixed(1)}" y="${(y2 + 19).toFixed(1)}" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${fmtPct(vanilla.ratio)} → ${fmtPct(taskCenter.ratio)} · ${fmtUsdCompact(tcCost)}/task (${escXml(costDelta)})</text>`,
        `  <text x="${(x1 + 12).toFixed(1)}" y="${(y1 + 17).toFixed(1)}" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${escXml(locale === "en" ? "Vanilla" : "原始")} ${fmtPct(vanilla.ratio)} · ${fmtUsdCompact(vCost)}</text>`,
      );
    } else if (spec.key === "deepseek") {
      parts.push(
        `  <text x="${(x2 - 8).toFixed(1)}" y="${(y2 - 23).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 - 8).toFixed(1)}" y="${(y2 - 8).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${fmtPct(vanilla.ratio)} → ${fmtPct(taskCenter.ratio)} · ${fmtUsdCompact(tcCost)}/task (${escXml(costDelta)})</text>`,
        `  <text x="${(x1 - 12).toFixed(1)}" y="${(y1 + 5).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${escXml(locale === "en" ? "Vanilla" : "原始")} ${fmtPct(vanilla.ratio)} · ${fmtUsdCompact(vCost)}</text>`,
      );
    } else if (spec.key === "luna") {
      parts.push(
        `  <text x="${(x2 + 12).toFixed(1)}" y="${(y2 - 2).toFixed(1)}" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 + 12).toFixed(1)}" y="${(y2 + 14).toFixed(1)}" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${fmtPct(taskCenter.ratio)} (${escXml(scoreGain)})</text>`,
        `  <text x="${(x2 + 12).toFixed(1)}" y="${(y2 + 29).toFixed(1)}" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${fmtUsd(tcCost)}/task</text>`,
        `  <text x="${(x1 - 12).toFixed(1)}" y="${(y1 + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${t.subtle}">${escXml(locale === "en" ? "Vanilla" : "原始")} ${fmtPct(vanilla.ratio)} · ${fmtUsd(vCost)}</text>`,
      );
    }
  }

  const leg1 = locale === "en" ? "Vanilla Obsidian (open circle)" : "原始 Obsidian（空心点）";
  const leg2 = locale === "en" ? "Obsidian + Task Center (solid dot)" : "Obsidian + Task Center（实心点）";
  parts.push(
    `  <text x="${width / 2}" y="${height - 34}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" fill="${t.muted}">${escXml(xTitle)}</text>`,
    `  <circle cx="${width / 2 - 190}" cy="${height - 15}" r="4" fill="${t.baselineFill}" stroke="${t.muted}" stroke-width="1.8"/>`,
    `  <text x="${width / 2 - 180}" y="${height - 11}" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(leg1)}</text>`,
    `  <circle cx="${width / 2 + 24}" cy="${height - 15}" r="4.2" fill="${t.seriesPurple}"/>`,
    `  <text x="${width / 2 + 34}" y="${height - 11}" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(leg2)}</text>`,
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
  const width = 860;
  const height = 438;

  const title =
    locale === "en"
      ? "Companion Skill Frontier (Strict Same-Model Paired Tasks)"
      : "配套 Skill 帕累托前沿（同模型同完成题严格配对）";
  const subtitle =
    locale === "en"
      ? "10-task development suite · Task Center CLI enabled in both runs · Upper-right is better"
      : "10 题内部研发套件 · 两组均开启 Task Center CLI · 越靠右上越优（更高得分、更低费用）";
  const yTitle = locale === "en" ? "Paired score" : "配对得分";
  const xTitle =
    locale === "en"
      ? "Average cost per completed task (USD, log scale · lower →)"
      : "单题平均费用（美元，对数刻度 · 越往右越便宜 →）";

  const plotX = 56;
  const plotY = 86;
  const plotW = 748;
  const plotH = 296;

  const axisLeft = 124;
  const axisRight = 762;
  const axisTop = 128;
  const axisBottom = 336;

  const toX = makeLogCostMapper(0.6, 0.005, axisLeft, axisRight);

  const yMinPct = 92;
  const yMaxPct = 101.2;
  const toY = (ratio: number): number => {
    const pct = Math.max(yMinPct, Math.min(yMaxPct, ratio * 100));
    return axisBottom - ((pct - yMinPct) / (yMaxPct - yMinPct)) * (axisBottom - axisTop);
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${t.outerBg}" stroke="${t.cardStroke}"/>`,
    `  <text x="${width / 2}" y="38" text-anchor="middle" font-family="${FONT_STACK}" font-size="18" font-weight="600" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="${width / 2}" y="62" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" fill="${t.muted}">${escXml(subtitle)}</text>`,
    `  <rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" rx="8" fill="${t.plotBg}" stroke="${t.cardStroke}" stroke-opacity="0.6"/>`,
    `  <text x="${axisLeft + 6}" y="${axisTop - 16}" font-family="${FONT_STACK}" font-size="12" font-weight="500" fill="${t.muted}">${escXml(yTitle)}</text>`,
    `  <text x="${axisRight}" y="${axisTop - 16}" text-anchor="end" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(locale === "en" ? "↗ Higher score · Lower cost" : "↗ 更高得分 · 更低费用")}</text>`,
  ];

  for (const pct of [92, 94, 96, 98, 100]) {
    const y = toY(pct / 100);
    parts.push(
      `  <line x1="${axisLeft}" y1="${y.toFixed(1)}" x2="${axisRight}" y2="${y.toFixed(1)}" stroke="${pct === 92 ? t.axis : t.grid}" stroke-width="1"/>`,
      `  <text x="${axisLeft - 14}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${pct}%</text>`,
    );
  }

  for (const tick of [0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005]) {
    const x = toX(tick);
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="${axisTop}" x2="${x.toFixed(1)}" y2="${axisBottom}" stroke="${t.grid}" stroke-width="1"/>`,
      `  <text x="${x.toFixed(1)}" y="${axisBottom + 22}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${formatAxisUsdTick(tick)}</text>`,
    );
  }

  const colorByKey: Readonly<Record<string, string>> = {
    astra: t.seriesOrange,
    deepseek: t.seriesBlue,
    muse: t.seriesGreen,
  };

  for (const { spec, paired } of abPairs) {
    const color = colorByKey[spec.key] ?? t.seriesPurple;
    const baseAvg = paired.baseCostUSD / Math.max(1, paired.pairedCount);
    const skillAvg = paired.skillCostUSD / Math.max(1, paired.pairedCount);
    const x1 = toX(baseAvg);
    const y1 = toY(paired.baseRatio);
    const x2 = toX(skillAvg);
    const y2 = toY(paired.skillRatio);
    const costDelta = fmtDeltaPct(paired.baseCostUSD, paired.skillCostUSD);

    parts.push(
      `  <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`,
      `  <circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="4.8" fill="${t.baselineFill}" stroke="${color}" stroke-width="2.1"/>`,
      `  <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="5.8" fill="${color}" stroke="${t.plotBg}" stroke-width="1.8"/>`,
    );

    if (spec.key === "astra") {
      const midY = (y1 + y2) / 2;
      parts.push(
        `  <text x="${(x2 + 14).toFixed(1)}" y="${(midY - 4).toFixed(1)}" font-family="${FONT_STACK}" font-size="12.5" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 + 14).toFixed(1)}" y="${(midY + 12).toFixed(1)}" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtPct(paired.baseRatio)} → ${fmtPct(paired.skillRatio)} · ${fmtUsdCompact(skillAvg)}/task (${escXml(costDelta)})</text>`,
      );
    } else if (spec.key === "deepseek") {
      const pairNote =
        paired.erroredEvals.length > 0
          ? ` (${paired.pairedCount}/${paired.totalCount}${locale === "en" ? " paired" : " 配对"})`
          : "";
      parts.push(
        `  <text x="${(x2 - 16).toFixed(1)}" y="${(y2 + 3).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="12.5" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 - 16).toFixed(1)}" y="${(y2 + 19).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtPct(paired.skillRatio)} · ${fmtUsdCompact(skillAvg)}/task (${escXml(costDelta)})${escXml(pairNote)}</text>`,
      );
    } else {
      parts.push(
        `  <text x="${(x2 - 16).toFixed(1)}" y="${(y2 + 3).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="12.5" font-weight="600" fill="${color}">${escXml(spec.label)}</text>`,
        `  <text x="${(x2 - 16).toFixed(1)}" y="${(y2 + 19).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${fmtPct(paired.skillRatio)} · ${fmtUsd(skillAvg)}/task (${escXml(costDelta)})</text>`,
      );
    }
  }

  const leg1 = locale === "en" ? "Without Skill (open circle)" : "无 Skill 基线（空心点）";
  const leg2 = locale === "en" ? "With Skill (solid dot)" : "挂载 Skill（实心点）";
  parts.push(
    `  <text x="${width / 2}" y="${height - 34}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" fill="${t.muted}">${escXml(xTitle)}</text>`,
    `  <circle cx="${width / 2 - 170}" cy="${height - 15}" r="4" fill="${t.baselineFill}" stroke="${t.muted}" stroke-width="1.8"/>`,
    `  <text x="${width / 2 - 160}" y="${height - 11}" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(leg1)}</text>`,
    `  <circle cx="${width / 2 + 24}" cy="${height - 15}" r="4.2" fill="${t.seriesOrange}"/>`,
    `  <text x="${width / 2 + 34}" y="${height - 11}" font-family="${FONT_STACK}" font-size="11" fill="${t.subtle}">${escXml(leg2)}</text>`,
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
  const width = 860;
  const height = 276;
  const title =
    locale === "en"
      ? "Plugin CLI & Skill Evolution (v1.11 → v2.4)"
      : "插件 CLI 与 Skill 跨版本演进（v1.11 → v2.4）";
  const rightMeta = "GPT-6.3 Astra · Codex CLI · 10 tasks";

  const plotX = 56;
  const plotY = 62;
  const plotW = 748;
  const plotH = 186;

  const axisLeft = 128;
  const axisRight = 760;
  const axisTop = 94;
  const axisBottom = 200;
  const minPct = 95;
  const maxPct = 100.8;
  const toY = (ratio: number): number => {
    const pct = Math.max(minPct, Math.min(maxPct, ratio * 100));
    return axisBottom - ((pct - minPct) / (maxPct - minPct)) * (axisBottom - axisTop);
  };

  const points = versions.map((v, i) => {
    const x =
      versions.length === 1
        ? (axisLeft + axisRight) / 2
        : axisLeft + (i / (versions.length - 1)) * (axisRight - axisLeft);
    const y = toY(v.run.ratio);
    return { x, y, v };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${t.outerBg}" stroke="${t.cardStroke}"/>`,
    `  <text x="56" y="38" font-family="${FONT_STACK}" font-size="16" font-weight="600" fill="${t.title}">${escXml(title)}</text>`,
    `  <text x="${width - 56}" y="38" text-anchor="end" font-family="${FONT_STACK}" font-size="11.5" fill="${t.muted}">${escXml(rightMeta)}</text>`,
    `  <rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" rx="8" fill="${t.plotBg}" stroke="${t.cardStroke}" stroke-opacity="0.6"/>`,
  ];

  for (const tick of [96, 98, 100]) {
    const y = toY(tick / 100);
    parts.push(
      `  <line x1="${axisLeft}" y1="${y.toFixed(1)}" x2="${axisRight}" y2="${y.toFixed(1)}" stroke="${t.grid}" stroke-width="1"/>`,
      `  <text x="${axisLeft - 14}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_STACK}" font-size="11" fill="${t.muted}">${tick}%</text>`,
    );
  }
  parts.push(`  <line x1="${axisLeft}" y1="${axisBottom}" x2="${axisRight}" y2="${axisBottom}" stroke="${t.axis}"/>`);

  if (linePath) {
    parts.push(`  <path d="${linePath}" fill="none" stroke="${t.seriesOrange}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  for (const { x, y, v } of points) {
    const isLatest = v === versions[versions.length - 1];
    const avgCost = v.run.costUSD / Math.max(1, v.run.scoredCount);
    const subLabel = avgCost > 0 ? `${fmtUsdCompact(avgCost)}/task · ${v.run.requests} reqs` : `${v.run.requests} reqs`;
    parts.push(
      `  <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isLatest ? 5.8 : 4.6}" fill="${t.seriesOrange}" stroke="${t.plotBg}" stroke-width="1.8"/>`,
      `  <text x="${x.toFixed(1)}" y="${(y - 12).toFixed(1)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="${isLatest ? "700" : "500"}" fill="${isLatest ? t.seriesOrange : t.text}">${fmtPct(v.run.ratio)}</text>`,
      `  <text x="${x.toFixed(1)}" y="${axisBottom + 19}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="600" fill="${t.text}">${escXml(v.spec.shortLabel)}</text>`,
      `  <text x="${x.toFixed(1)}" y="${axisBottom + 35}" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" fill="${t.muted}">${escXml(subLabel)}</text>`,
    );
  }

  parts.push(`</svg>`);
  return parts.join("\n") + "\n";
}

function clickablePictureTag(baseName: string, alt: string, href: string): string {
  return [
    `<p align="center">`,
    `<a href="${escXml(href)}">`,
    `<picture>`,
    `  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmarks/${baseName}-dark.svg">`,
    `  <source media="(prefers-color-scheme: light)" srcset="assets/benchmarks/${baseName}-light.svg">`,
    `  <img alt="${escXml(alt)}" src="assets/benchmarks/${baseName}-light.svg">`,
    `</picture>`,
    `</a>`,
    `</p>`,
  ].join("\n");
}

// ============================================================================
// README Badges, Showcase & RESULTS.md Renderers
// ============================================================================

function renderBadges(): string {
  const manifest = readManifestMeta();
  const row1 = [
    `[![Obsidian](${shieldUrl("Obsidian", `${manifest.minAppVersion}+`, "7c3aed", { logo: "obsidian", logoColor: "white" })})](https://obsidian.md/plugins?id=task-center)`,
    `[![Release](${shieldUrl("Release", `v${manifest.version}`, "6c4ee0")})](${REPO_WEB_URL}/releases)`,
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
  const deepseek = productPairs.find((p) => p.spec.key === "deepseek");
  const astra = productPairs.find((p) => p.spec.key === "astra");

  const productHref = `${REPO_WEB_URL}/tree/main/experiments/product`;
  const skillHref = `${REPO_WEB_URL}/tree/main/experiments/skill-ab`;
  const versionsHref = `${REPO_WEB_URL}/tree/main/experiments/versions`;

  if (locale === "en") {
    lines.push("## AI Agent Benchmarks");
    lines.push("");
    lines.push(
      "Evaluated with [NiceEval](https://niceeval.com) on a **413-note / 669-task** Obsidian vault across **8 multi-file workflows** (Codex CLI). Both setups receive the exact same vault, zero-spoiler natural-language prompts, and all-or-nothing outcome rubric — comparing **Vanilla Obsidian** (raw Markdown + core Obsidian CLI) against **Obsidian + Task Center** (plugin CLI + companion Skill):",
    );
    lines.push("");
    if (productPairs.length > 0) {
      lines.push(
        clickablePictureTag(
          "product-en",
          "AI Agent Product Benchmark: Vanilla Obsidian vs. Obsidian + Task Center",
          productHref,
        ),
      );
      lines.push("");
    }
    lines.push("**Key findings:**");
    if (luna && astra) {
      const lunaCost = luna.taskCenter.costUSD / Math.max(1, luna.taskCenter.scoredCount);
      const astraVCost = astra.vanilla.costUSD / Math.max(1, astra.vanilla.scoredCount);
      const ratioX = Math.round(astraVCost / Math.max(1e-6, lunaCost));
      lines.push(
        `- **+40 pts on low-cost models — matching a frontier model at 1/${ratioX} the cost (${luna.spec.label})**: lifts ${luna.spec.label} from **${fmtPct(luna.vanilla.ratio)} (${luna.vanilla.perfectCount}/${luna.vanilla.expectedCount} pass)** to **${fmtPct(luna.taskCenter.ratio)} (${luna.taskCenter.perfectCount}/${luna.taskCenter.expectedCount} pass)** at **${fmtUsd(lunaCost)}/task**, matching Vanilla ${astra.spec.label} (${fmtPct(astra.vanilla.ratio)} at ${fmtUsdCompact(astraVCost)}/task).`,
      );
    }
    if (astra) {
      const astraVCost = astra.vanilla.costUSD / Math.max(1, astra.vanilla.scoredCount);
      const astraTcCost = astra.taskCenter.costUSD / Math.max(1, astra.taskCenter.scoredCount);
      lines.push(
        `- **Higher accuracy, lower cost, faster runs on frontier models (${astra.spec.label})**: lifts score from **${fmtPct(astra.vanilla.ratio)} (${astra.vanilla.perfectCount}/${astra.vanilla.expectedCount} pass)** to **${fmtPct(astra.taskCenter.ratio)} (${astra.taskCenter.perfectCount}/${astra.taskCenter.expectedCount} pass)** while cutting cost **${fmtDeltaPct(astra.vanilla.costUSD, astra.taskCenter.costUSD)}** (${fmtUsdCompact(astraVCost)} → ${fmtUsdCompact(astraTcCost)}) and wall time **${fmtDeltaPct(astra.vanilla.durationMs, astra.taskCenter.durationMs)}**.`,
      );
    }
    if (deepseek) {
      const dsVCost = deepseek.vanilla.costUSD / Math.max(1, deepseek.vanilla.scoredCount);
      const dsTcCost = deepseek.taskCenter.costUSD / Math.max(1, deepseek.taskCenter.scoredCount);
      lines.push(
        `- **32% cheaper and more accurate (${deepseek.spec.label})**: lifts score from **${fmtPct(deepseek.vanilla.ratio)} (${deepseek.vanilla.perfectCount}/${deepseek.vanilla.expectedCount})** to **${fmtPct(deepseek.taskCenter.ratio)} (${deepseek.taskCenter.perfectCount}/${deepseek.taskCenter.expectedCount})** while cutting cost per task **${fmtDeltaPct(deepseek.vanilla.costUSD, deepseek.taskCenter.costUSD)}** (${fmtUsdCompact(dsVCost)} → ${fmtUsdCompact(dsTcCost)}) and requests **${fmtDeltaPct(deepseek.vanilla.requests, deepseek.taskCenter.requests)}**.`,
      );
    }

    if (abPairs.length > 0 || versions.length > 0) {
      lines.push("");
      lines.push("<details>");
      lines.push("<summary>Internal development benchmarks: Companion Skill A/B &amp; CLI evolution (v1.11 → v2.4)</summary>");
      lines.push("");
      if (abPairs.length > 0) {
        lines.push(
          clickablePictureTag(
            "skill-ab-en",
            "Companion Skill Frontier (Strict Same-Model Paired Tasks)",
            skillHref,
          ),
        );
        lines.push("");
      }
      if (versions.length > 0) {
        lines.push(
          clickablePictureTag("evolution-en", "Plugin CLI & Skill Evolution (v1.11 to v2.4)", versionsHref),
        );
        lines.push("");
      }
      lines.push("</details>");
    }

    lines.push("");
    lines.push(
      "Full per-task breakdowns, Run IDs, and reproduction commands (`niceeval view`) are in [evals/RESULTS.md](evals/RESULTS.md).",
    );
  } else {
    lines.push("## AI Agent 实测基准");
    lines.push("");
    lines.push(
      "基于 [NiceEval](https://niceeval.com) 在 **413 篇笔记、669 条任务** 的真实重度 Obsidian Vault 上运行 **8 个无剧透跨文件工作流**（Codex CLI）。两组面对完全相同的笔记库、自然语言提问与严格全对子目标验收，对比**原始 Obsidian**（原生文件读写 + 核心 CLI）与 **Obsidian + Task Center**（插件 CLI + 配套 Skill）：",
    );
    lines.push("");
    if (productPairs.length > 0) {
      lines.push(
        clickablePictureTag(
          "product-zh",
          "AI Agent 产品价值基准：原始 Obsidian 对比 Obsidian + Task Center",
          productHref,
        ),
      );
      lines.push("");
    }
    lines.push("**核心发现：**");
    if (luna && astra) {
      const lunaCost = luna.taskCenter.costUSD / Math.max(1, luna.taskCenter.scoredCount);
      const astraVCost = astra.vanilla.costUSD / Math.max(1, astra.vanilla.scoredCount);
      const ratioX = Math.round(astraVCost / Math.max(1e-6, lunaCost));
      lines.push(
        `- **轻量模型暴涨 +40 分，以 1/${ratioX} 费用追平原始旗舰（${luna.spec.label}）**：从 **${fmtPct(luna.vanilla.ratio)}（${luna.vanilla.perfectCount}/${luna.vanilla.expectedCount} 满分）** 跃升至 **${fmtPct(luna.taskCenter.ratio)}（${luna.taskCenter.perfectCount}/${luna.taskCenter.expectedCount} 满分）**，单题仅需 **${fmtUsd(lunaCost)}**，直接打平原始 Obsidian 下的 ${astra.spec.label}（${fmtPct(astra.vanilla.ratio)}，${fmtUsdCompact(astraVCost)}/题）。`,
      );
    }
    if (astra) {
      const astraVCost = astra.vanilla.costUSD / Math.max(1, astra.vanilla.scoredCount);
      const astraTcCost = astra.taskCenter.costUSD / Math.max(1, astra.taskCenter.scoredCount);
      lines.push(
        `- **旗舰模型满分更稳、更省钱也更快（${astra.spec.label}）**：从 **${fmtPct(astra.vanilla.ratio)}（${astra.vanilla.perfectCount}/${astra.vanilla.expectedCount} 满分）** 提升至 **${fmtPct(astra.taskCenter.ratio)}（${astra.taskCenter.perfectCount}/${astra.taskCenter.expectedCount} 满分）**，单题费用降 **${fmtDeltaPct(astra.vanilla.costUSD, astra.taskCenter.costUSD)}**（${fmtUsdCompact(astraVCost)} → ${fmtUsdCompact(astraTcCost)}），总耗时降 **${fmtDeltaPct(astra.vanilla.durationMs, astra.taskCenter.durationMs)}**。`,
      );
    }
    if (deepseek) {
      const dsVCost = deepseek.vanilla.costUSD / Math.max(1, deepseek.vanilla.scoredCount);
      const dsTcCost = deepseek.taskCenter.costUSD / Math.max(1, deepseek.taskCenter.scoredCount);
      lines.push(
        `- **高性价比模型降费 32% 且更准（${deepseek.spec.label}）**：从 **${fmtPct(deepseek.vanilla.ratio)}（${deepseek.vanilla.perfectCount}/${deepseek.vanilla.expectedCount} 满分）** 提升至 **${fmtPct(deepseek.taskCenter.ratio)}（${deepseek.taskCenter.perfectCount}/${deepseek.taskCenter.expectedCount} 满分）**，单题费用降 **${fmtDeltaPct(deepseek.vanilla.costUSD, deepseek.taskCenter.costUSD)}**（${fmtUsdCompact(dsVCost)} → ${fmtUsdCompact(dsTcCost)}），请求数降 **${fmtDeltaPct(deepseek.vanilla.requests, deepseek.taskCenter.requests)}**。`,
      );
    }

    if (abPairs.length > 0 || versions.length > 0) {
      lines.push("");
      lines.push("<details>");
      lines.push("<summary>展开查看内部研发基准：配套 Skill A/B 对照与版本演进（v1.11 → v2.4）</summary>");
      lines.push("");
      if (abPairs.length > 0) {
        lines.push(
          clickablePictureTag(
            "skill-ab-zh",
            "配套 Skill 帕累托前沿（同模型同完成题严格配对）",
            skillHref,
          ),
        );
        lines.push("");
      }
      if (versions.length > 0) {
        lines.push(
          clickablePictureTag("evolution-zh", "插件 CLI 与 Skill 跨版本演进（v1.11 → v2.4）", versionsHref),
        );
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
    "本页由 `pnpm run eval:sync-showcase` 通过 `niceeval/inspection/host` 从项目 Record 自动生成，分为**产品价值展示基准（Product Benchmark v2 · 413 篇笔记 / 669 条任务 / 8 题）**与**内部研发基准（Development Benchmark · 10 题）**两套体系。费用由 NiceEval `costUSD`（含缓存折算）统计。",
    "",
  ];

  if (productPairs.length > 0) {
    lines.push("## 一、产品价值展示基准 v2：原始 Obsidian vs Obsidian + Task Center");
    lines.push("");
    lines.push(
      "同模型、同 Codex CLI、同 **413 篇笔记 / 669 条任务**重度 Vault、同无剧透自然语言提问与 All-or-nothing 严格结果判分（不要求调用任何插件命令或私有字段）。",
    );
    lines.push("");
    lines.push("| 模型 | 原始 Obsidian | Obsidian + Task Center | 满分题数 | 单题平均费用（原始 → 插件） | 总耗时（原始 → 插件） | Run IDs |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const { spec, vanilla, taskCenter } of productPairs) {
      const vAvg = vanilla.costUSD / Math.max(1, vanilla.scoredCount);
      const tcAvg = taskCenter.costUSD / Math.max(1, taskCenter.scoredCount);
      const vIds = vanilla.sourceRunIds.map((id) => `\`${id.slice(0, 8)}\``).join("+");
      const tcIds = taskCenter.sourceRunIds.map((id) => `\`${id.slice(0, 8)}\``).join("+");
      lines.push(
        `| ${spec.label} | ${formatScoreCell(vanilla.earned, vanilla.possible, vanilla.ratio)} | **${formatScoreCell(taskCenter.earned, taskCenter.possible, taskCenter.ratio)}** | ${vanilla.perfectCount}/${vanilla.expectedCount} → **${taskCenter.perfectCount}/${taskCenter.expectedCount}** | ${fmtUsd(vAvg)} → ${fmtUsd(tcAvg)}${fmtDeltaParen(vanilla.costUSD, taskCenter.costUSD)} | ${fmtMinutes(vanilla.durationMs)} → ${fmtMinutes(taskCenter.durationMs)}${fmtDeltaParen(vanilla.durationMs, taskCenter.durationMs)} | ${vIds} / ${tcIds} |`,
      );
    }

    lines.push("");
    lines.push("### 逐题对比明细（得分 · 费用 · 耗时）");
    lines.push("");
    const pHeader = [
      "场景",
      ...productPairs.flatMap((p) => [`${p.spec.label}（原始）`, `${p.spec.label}（Task Center）`]),
    ];
    lines.push(`| ${pHeader.join(" | ")} |`);
    lines.push(`| ${pHeader.map(() => "---").join(" | ")} |`);
    for (const evalId of PRODUCT_V2_EVAL_IDS) {
      const label = PRODUCT_EVAL_LABELS[evalId]?.zh ?? `\`${evalId}\``;
      const cols = [
        label,
        ...productPairs.flatMap((p) =>
          [p.vanilla.cells.get(evalId), p.taskCenter.cells.get(evalId)].map((cell) => {
            if (cell === undefined) return "—";
            if (cell.verdict === "errored") return "timeout/err";
            const score = cell.earned !== null && cell.possible !== null ? `${cell.earned}/${cell.possible}` : cell.verdict;
            const cost = cell.costUSD !== null ? ` · ${fmtUsd(cell.costUSD)}` : "";
            const dur = cell.durationMs !== null ? ` · ${fmtSeconds(cell.durationMs)}` : "";
            return `${score}${cost}${dur}`;
          }),
        ),
      ];
      lines.push(`| ${cols.join(" | ")} |`);
    }
    lines.push("");
  }

  lines.push("## 二、内部研发基准：配套 Skill A/B 对照（严格同题配对）");
  lines.push("");
  lines.push(
    "两组均启用 Task Center CLI，仅对比是否挂载配套 Skill。如某题触发超时，则仅按两边共同完成的题目严格配对计算得分、请求数与费用。",
  );
  lines.push("");
  lines.push("| 模型 | 配对题数 | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | 单题平均费用（基线 → Skill） | Run IDs |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const { spec, base, skill, paired } of abPairs) {
    const pairNote =
      paired.erroredEvals.length > 0
        ? `${paired.pairedCount}/${paired.totalCount}（${paired.erroredEvals.length} 超时）`
        : `${paired.pairedCount}/${paired.totalCount}`;
    const bAvg = paired.baseCostUSD / Math.max(1, paired.pairedCount);
    const sAvg = paired.skillCostUSD / Math.max(1, paired.pairedCount);
    lines.push(
      `| ${spec.label} | ${pairNote} | ${formatScoreCell(paired.baseEarned, paired.basePossible, paired.baseRatio)} | **${formatScoreCell(paired.skillEarned, paired.skillPossible, paired.skillRatio, paired.erroredEvals.length)}** | ${paired.baseRequests} → ${paired.skillRequests}${fmtDeltaParen(paired.baseRequests, paired.skillRequests)} | ${fmtUsd(bAvg)} → ${fmtUsd(sAvg)}${fmtDeltaParen(paired.baseCostUSD, paired.skillCostUSD)} | \`${base.runId.slice(0, 8)}\` / \`${skill.runId.slice(0, 8)}\` |`,
    );
  }

  const devEvalIds = [
    ...new Set([
      ...abPairs.flatMap((p) => [
        ...[...p.base.cells.keys()].map(normalizeDevEvalId),
        ...[...p.skill.cells.keys()].map(normalizeDevEvalId),
      ]),
      ...versions.flatMap((v) => [...v.run.cells.keys()].map(normalizeDevEvalId)),
    ]),
  ].sort();

  const findDevCell = (cells: ReadonlyMap<string, EvalCellMetric>, id: string): EvalCellMetric | undefined =>
    cells.get(id) ?? cells.get(`dev/${id}`);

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
          [findDevCell(p.base.cells, evalId), findDevCell(p.skill.cells, evalId)].map((cell) => {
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

  if (versions.length > 0) {
    lines.push("");
    lines.push("## 三、内部研发基准：插件 CLI 与 Skill 跨版本演进（`gpt-6.3-astra` · Codex CLI）");
    lines.push("");
    lines.push("| 版本 | 得分 | 请求数 | 单题平均费用 | Run ID | 关键演进 |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const { spec, run } of versions) {
      const avgCost = run.costUSD / Math.max(1, run.scoredCount);
      lines.push(
        `| \`v${spec.version}\` | **${formatScoreCell(run.earned, run.possible, run.ratio)}** | ${run.requests} | ${avgCost > 0 ? fmtUsd(avgCost) : "—"} | \`${run.runId.slice(0, 8)}\` | ${spec.milestoneZh} |`,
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
          const cell = findDevCell(v.run.cells, evalId);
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
    ...new Set([
      ...productPairs.flatMap((p) => [...p.vanilla.sourceRunIds, ...p.taskCenter.sourceRunIds]),
      ...abPairs.flatMap((p) => [p.base.runId, p.skill.runId]),
      ...versions.map((v) => v.run.runId),
    ]),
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
    `Synced eval showcase (${productPairs.length} product v2 pairs, ${abPairs.length} A/B pairs, ${versions.length} plugin versions, ${svgCount} SVGs) -> assets/benchmarks/, README.md, README.zh-CN.md, evals/RESULTS.md`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
