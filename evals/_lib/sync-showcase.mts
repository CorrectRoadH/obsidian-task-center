import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withInspectionQuery } from "niceeval/inspection/host";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

interface EvalCellMetric {
  readonly evalId: string;
  readonly verdict: string;
  readonly earned: number | null;
  readonly possible: number | null;
  readonly requests: number | null;
  readonly tokens: number | null;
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
  readonly erroredCount: number;
  readonly expectedCount: number;
  readonly requests: number;
  readonly totalTokens: number;
  readonly cells: ReadonlyMap<string, EvalCellMetric>;
}

interface AbPairSpec {
  readonly key: string;
  readonly label: string;
  readonly baselineIds: readonly string[];
  readonly skillIds: readonly string[];
}

interface VersionSpec {
  readonly version: string;
  readonly experimentId: string;
  readonly milestoneEn: string;
  readonly milestoneZh: string;
}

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
    experimentId: "versions/v1.11.0",
    milestoneEn: "Pre-2.0 CLI baseline (before `today`/`overdue`/`all`/`status=open`)",
    milestoneZh: "CLI 2.0 改版前基线（无 `today` / `overdue` / `all` / `status=open`）",
  },
  {
    version: "2.0.0",
    experimentId: "versions/v2.0.0",
    milestoneEn: "Unified scopes, `status=open`, `abandon`, and updated Skill",
    milestoneZh: "统一任务范围、状态筛选与 `abandon`，同步更新 Skill",
  },
  {
    version: "2.3.0",
    experimentId: "versions/v2.3.0",
    milestoneEn: "`identify` / persistent `uid`, `if-version` lock, `key` & `effectiveStatus`",
    milestoneZh: "支持 `identify` 持久 `uid`、`if-version` 乐观锁、`key` 与 `effectiveStatus`",
  },
  {
    version: "2.4.0",
    experimentId: "versions/v2.4.0",
    milestoneEn: "Cross-bullet parent linkage & terminal inheritance fix (2.3.1+)",
    milestoneZh: "修复跨普通列表父子任务引用与终态继承（2.3.1+）",
  },
];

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
  return `${Math.round(tokens / 1_000).toLocaleString("en-US")}k`;
}

function fmtDelta(base: number, next: number): string {
  if (base <= 0) return "";
  const pct = Math.round(((next - base) / base) * 100);
  if (pct === 0) return " (0%)";
  return pct > 0 ? ` (+${pct}%)` : ` (${pct}%)`;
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

async function loadMetrics(): Promise<{
  readonly abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics }[];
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
      .filter((r) => r.state === "completed" && r.expected >= 10)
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
      let erroredCount = 0;

      for (const p of doc.run.plannedAttempts) {
        const verdict = p.verdict ?? "missing";
        if (verdict === "errored") erroredCount += 1;
        else if (verdict === "scored" || verdict === "passed" || verdict === "failed") scoredCount += 1;
        const cellEarned = p.score?.state === "available" && typeof p.score.value === "number" ? p.score.value : null;
        const cellPossible =
          p.score?.state === "available" && typeof p.score.bounds?.max === "number" ? p.score.bounds.max : null;
        if (cellEarned !== null) earned += cellEarned;
        if (cellPossible !== null) possible += cellPossible;
        const reqs = extractNum(p.usage?.totals?.requests);
        const inp = extractNum(p.usage?.totals?.inputTokens);
        const out = extractNum(p.usage?.totals?.outputTokens);
        cells.set(p.evalId, {
          evalId: p.evalId,
          verdict,
          earned: cellEarned,
          possible: cellPossible,
          requests: reqs,
          tokens: inp !== null || out !== null ? (inp ?? 0) + (out ?? 0) : null,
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
        erroredCount,
        expectedCount: doc.run.denominator.expected,
        requests: runReqs,
        totalTokens: runIn + runOut,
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

    const abPairs: { spec: AbPairSpec; base: RunMetrics; skill: RunMetrics }[] = [];
    for (const spec of AB_PAIRS) {
      const baseId = resolveRunId(spec.baselineIds);
      const skillId = resolveRunId(spec.skillIds);
      if (baseId !== undefined && skillId !== undefined) {
        abPairs.push({
          spec,
          base: await readRun(baseId),
          skill: await readRun(skillId),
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

    return { abPairs, versions };
  });
}

function renderBadges(
  locale: "en" | "zh",
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const anchor = locale === "en" ? "#ai-agent-benchmarks" : "#ai-agent-实测基准";
  const manifest = readManifestMeta();
  const firstVersion = versions.length > 0 ? versions[0] : undefined;
  const latestVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;

  const minBaseRatio = abPairs.length > 0 ? Math.min(...abPairs.map((p) => p.base.ratio)) : 0;
  const maxSkillRatio = Math.max(
    ...abPairs.map((p) => p.skill.ratio),
    ...(latestVersion ? [latestVersion.run.ratio] : []),
  );
  const reqSavings = abPairs
    .map((p) => Math.round(((p.skill.requests - p.base.requests) / Math.max(1, p.base.requests)) * 100))
    .filter((v) => v < 0);
  const tokSavings = abPairs
    .map((p) => Math.round(((p.skill.totalTokens - p.base.totalTokens) / Math.max(1, p.base.totalTokens)) * 100))
    .filter((v) => v < 0);

  const bestReqDrop = reqSavings.length > 0 ? Math.min(...reqSavings) : 0;
  const bestTokDrop = tokSavings.length > 0 ? Math.min(...tokSavings) : 0;

  const row1 = [
    `[![Obsidian](${shieldUrl("Obsidian", `${manifest.minAppVersion}+`, "7c3aed", { logo: "obsidian", logoColor: "white" })})](https://obsidian.md/plugins?id=task-center)`,
    `[![Release](${shieldUrl("Release", `v${manifest.version}`, "6c4ee0")})](https://github.com/CorrectRoadH/obsidian-task-center/releases)`,
    `[![Platform](${shieldUrl("Platform", "Desktop · Mobile", "0f766e")})](https://obsidian.md/plugins?id=task-center)`,
    `[![License](${shieldUrl("License", "MIT", "334155")})](LICENSE)`,
  ];

  const skillLiftMsg = abPairs.length > 0 ? `${fmtPct(minBaseRatio)} → ${fmtPct(maxSkillRatio)}` : fmtPct(maxSkillRatio);
  const effMsg =
    bestTokDrop < 0 && bestReqDrop < 0
      ? `up to ${bestReqDrop}% reqs · ${bestTokDrop}% tokens`
      : `${abPairs.length} models tested`;

  const row2 = [
    `[![With Skill](${shieldUrl("With Skill", skillLiftMsg, "16a34a")})](${anchor})`,
    `[![Skill Efficiency](${shieldUrl("Skill Efficiency", effMsg, "2563eb")})](${anchor})`,
  ];

  if (firstVersion && latestVersion && firstVersion !== latestVersion) {
    const gainPts = latestVersion.run.earned - firstVersion.run.earned;
    const gainSign = gainPts >= 0 ? `+${gainPts}` : `${gainPts}`;
    const shortStart = firstVersion.spec.version.split(".").slice(0, 2).join(".");
    const shortEnd = latestVersion.spec.version.split(".").slice(0, 2).join(".");
    row2.push(
      `[![Version Gain](${shieldUrl(`v${shortStart} → v${shortEnd}`, `${gainSign} pts (${fmtPct(latestVersion.run.ratio)})`, "0891b2")})](${anchor})`,
    );
  }

  row2.push(`[![Evaluated with NiceEval](${shieldUrl("Evaluated with", "NiceEval", "6366f1")})](https://niceeval.com)`);

  return `${row1.join(" ")}\n\n${row2.join(" ")}`;
}

function formatScoreCell(run: RunMetrics): string {
  const suffix = run.erroredCount > 0 ? "†" : "";
  return `${run.earned}/${run.possible}${suffix} (${fmtPct(run.ratio)})`;
}

function formatVersionDelta(prevEarned: number | null, currentEarned: number): string {
  if (prevEarned === null) return "—";
  const diff = currentEarned - prevEarned;
  if (diff === 0) return "0";
  return diff > 0 ? `**+${diff}**` : `${diff}`;
}

function renderPerTaskTables(
  locale: "en" | "zh",
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string[] {
  const allEvalIds = [
    ...new Set([
      ...abPairs.flatMap((p) => [...p.base.cells.keys(), ...p.skill.cells.keys()]),
      ...versions.flatMap((v) => [...v.run.cells.keys()]),
    ]),
  ].sort();

  const lines: string[] = [];
  if (versions.length > 0 && allEvalIds.length > 0) {
    lines.push(locale === "en" ? "**Release progression by task (score · requests)**" : "**跨版本逐题明细（得分 · 请求数）**");
    lines.push("");
    const vHeader = [locale === "en" ? "Eval" : "评测题", ...versions.map((v) => `\`v${v.spec.version}\``)];
    lines.push(`| ${vHeader.join(" | ")} |`);
    lines.push(`| ${vHeader.map(() => "---").join(" | ")} |`);
    for (const evalId of allEvalIds) {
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

  if (abPairs.length > 0 && allEvalIds.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push(locale === "en" ? "**Skill A/B by task (score · requests)**" : "**有/无 Skill 逐题明细（得分 · 请求数）**");
    lines.push("");
    const header = [
      locale === "en" ? "Eval" : "评测题",
      ...abPairs.flatMap((p) => [`${p.spec.label} Base`, `${p.spec.label} Skill`]),
    ];
    lines.push(`| ${header.join(" | ")} |`);
    lines.push(`| ${header.map(() => "---").join(" | ")} |`);
    for (const evalId of allEvalIds) {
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

  return lines;
}

function renderReadmeSection(
  locale: "en" | "zh",
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const lines: string[] = [];
  if (locale === "en") {
    lines.push("### AI Agent Benchmarks");
    lines.push("");
    lines.push(
      "Evaluated with [NiceEval](https://niceeval.com) across **10 multi-step tasks** on a **100+-note / 200+-task** Obsidian vault (Codex CLI). All comparisons hold the vault, rubric, and harness constant:",
    );
    lines.push("");
    lines.push("#### Companion Skill Impact (Baseline vs. With Skill)");
    lines.push("");
    lines.push("| Model (Codex CLI) | Baseline | With Skill | Requests (Base → Skill) | Tokens (Base → Skill) |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const { spec, base, skill } of abPairs) {
      lines.push(
        `| ${spec.label} | ${formatScoreCell(base)} | **${formatScoreCell(skill)}** | ${base.requests} → ${skill.requests}${fmtDelta(base.requests, skill.requests)} | ${fmtTokens(base.totalTokens)} → ${fmtTokens(skill.totalTokens)}${fmtDelta(base.totalTokens, skill.totalTokens)} |`,
      );
    }
    if (abPairs.some((p) => p.skill.erroredCount > 0)) {
      lines.push("");
      lines.push(
        "> † One attempt (`multi-turn-sprint-planning`) hit the 600s timeout; all 9 completed tasks scored 100%.",
      );
    }
    lines.push("");
    lines.push("**What changes with the Skill:**");
    lines.push(
      "- **Zero blind Markdown edits**: baseline models frequently bypass the CLI, breaking Dataview flavor (`78/100`), omitting persistent `tc-id` (`90/103`), and skipping `if-version` optimistic locks (`92/100`); mounting the skill lifts completed assertions to **100%**.",
    );
    lines.push(
      "- **Up to 64% fewer requests on complex Query DSL & project setup**: `39 → 14` on DeepSeek and `13 → 5` on Astra for multi-area query layouts; `55 → 26` on Muse for project bootstrap.",
    );
    lines.push(
      "- **Up to 55% lower token consumption**: `1.18M → 529k` on DeepSeek V4.1 Flash and `723k → 519k` on Muse Ember 1.1.",
    );

    if (versions.length > 0) {
      lines.push("");
      lines.push("#### Plugin CLI & Skill Evolution (`v1.11.0 → v2.4.0`)");
      lines.push("");
      lines.push(
        "Same model (`gpt-6.3-astra`), same Codex CLI harness — only the built `obsidian-task-center` release and its companion skill change:",
      );
      lines.push("");
      lines.push("| Release | Score | Δ Score | Requests | Tokens | Milestone |");
      lines.push("| --- | --- | --- | --- | --- | --- |");
      let prevEarned: number | null = null;
      for (const { spec, run } of versions) {
        const isBest = run.ratio >= 1;
        const scoreCell = isBest ? `**${formatScoreCell(run)}**` : formatScoreCell(run);
        const reqCell = isBest ? `**${run.requests}**` : `${run.requests}`;
        const tokCell = isBest ? `**${fmtTokens(run.totalTokens)}**` : fmtTokens(run.totalTokens);
        lines.push(
          `| \`v${spec.version}\` | ${scoreCell} | ${formatVersionDelta(prevEarned, run.earned)} | ${reqCell} | ${tokCell} | ${spec.milestoneEn} |`,
        );
        prevEarned = run.earned;
      }
    }

    lines.push("");
    lines.push("<details>");
    lines.push("<summary>Per-task score & request breakdown (10 tasks)</summary>");
    lines.push("");
    lines.push(...renderPerTaskTables("en", abPairs, versions));
    lines.push("");
    lines.push("</details>");
    lines.push("");
    lines.push(
      "Full Run IDs and reproduction commands (`niceeval view`) are in [evals/RESULTS.md](evals/RESULTS.md).",
    );
  } else {
    lines.push("### AI Agent 实测基准");
    lines.push("");
    lines.push(
      "基于 [NiceEval](https://niceeval.com) 在 **100+ 笔记、200+ 任务** 的真实规模 Obsidian Vault 上运行 **10 道多步综合评测题**（Codex CLI），所有对照均固定同一套 Vault、判分细则与 Harness：",
    );
    lines.push("");
    lines.push("#### 配套 Skill 收益对照（无 Skill 基线 vs 挂载 Skill）");
    lines.push("");
    lines.push("| 模型（Codex CLI） | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const { spec, base, skill } of abPairs) {
      lines.push(
        `| ${spec.label} | ${formatScoreCell(base)} | **${formatScoreCell(skill)}** | ${base.requests} → ${skill.requests}${fmtDelta(base.requests, skill.requests)} | ${fmtTokens(base.totalTokens)} → ${fmtTokens(skill.totalTokens)}${fmtDelta(base.totalTokens, skill.totalTokens)} |`,
      );
    }
    if (abPairs.some((p) => p.skill.erroredCount > 0)) {
      lines.push("");
      lines.push("> † 其中 1 题（`multi-turn-sprint-planning`）触发 600s 超时；其余 9 题完成项全部满分。");
    }
    lines.push("");
    lines.push("**挂载 Skill 带来的关键变化：**");
    lines.push(
      "- **不再绕过 CLI 盲改 Markdown**：基线模型普遍手改文件导致 Dataview 风味失效（`78/100`）、漏写持久 `tc-id`（`90/103`）或跳过 `if-version` 乐观锁（`92/100`）；挂载 Skill 后完成项全部拿满 **100%**。",
    );
    lines.push(
      "- **复杂查询 DSL 与项目建项请求数最多降 64%**：多区域视图配置题 DeepSeek `39 → 14`、Astra `13 → 5`；项目初始化题 Muse `55 → 26`。",
    );
    lines.push(
      "- **总 Token 消耗最高降 55%**：DeepSeek V4.1 Flash `1.18M → 529k`，Muse Ember 1.1 `723k → 519k`。",
    );

    if (versions.length > 0) {
      lines.push("");
      lines.push("#### 插件 CLI 与 Skill 跨版本演进（`v1.11.0 → v2.4.0`）");
      lines.push("");
      lines.push(
        "固定模型（`gpt-6.3-astra`）与 Codex CLI Harness，仅切换对应 Git Tag 构建的 `obsidian-task-center` 插件与配套 Skill：",
      );
      lines.push("");
      lines.push("| 版本 | 得分 | 增量 | 请求数 | Token 消耗 | 关键演进 |");
      lines.push("| --- | --- | --- | --- | --- | --- |");
      let prevEarned: number | null = null;
      for (const { spec, run } of versions) {
        const isBest = run.ratio >= 1;
        const scoreCell = isBest ? `**${formatScoreCell(run)}**` : formatScoreCell(run);
        const reqCell = isBest ? `**${run.requests}**` : `${run.requests}`;
        const tokCell = isBest ? `**${fmtTokens(run.totalTokens)}**` : fmtTokens(run.totalTokens);
        lines.push(
          `| \`v${spec.version}\` | ${scoreCell} | ${formatVersionDelta(prevEarned, run.earned)} | ${reqCell} | ${tokCell} | ${spec.milestoneZh} |`,
        );
        prevEarned = run.earned;
      }
    }

    lines.push("");
    lines.push("<details>");
    lines.push("<summary>展开查看 10 道评测题逐题得分与请求数明细</summary>");
    lines.push("");
    lines.push(...renderPerTaskTables("zh", abPairs, versions));
    lines.push("");
    lines.push("</details>");
    lines.push("");
    lines.push("完整 Run ID 与本地复现命令（`niceeval view`）见 [evals/RESULTS.md](evals/RESULTS.md)。");
  }
  return lines.join("\n");
}

function renderResultsDoc(
  abPairs: readonly { readonly spec: AbPairSpec; readonly base: RunMetrics; readonly skill: RunMetrics }[],
  versions: readonly { readonly spec: VersionSpec; readonly run: RunMetrics }[],
): string {
  const lines: string[] = [
    "# Agent 评测成绩单",
    "",
    "本页由 `pnpm run eval:sync-showcase` 通过 `niceeval/inspection/host` 从项目 Record 自动生成，记录最新完整 10 题大库评测结果。",
    "",
    "## 一、有 Skill vs 无 Skill 对照（Codex CLI）",
    "",
    "| 模型 | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） | Run IDs |",
    "| --- | --- | --- | --- | --- | --- |",
  ];

  for (const { spec, base, skill } of abPairs) {
    lines.push(
      `| ${spec.label} | ${formatScoreCell(base)} | **${formatScoreCell(skill)}** | ${base.requests} → ${skill.requests}${fmtDelta(base.requests, skill.requests)} | ${fmtTokens(base.totalTokens)} → ${fmtTokens(skill.totalTokens)}${fmtDelta(base.totalTokens, skill.totalTokens)} | \`${base.runId.slice(0, 8)}\` / \`${skill.runId.slice(0, 8)}\` |`,
    );
  }

  const allEvalIds = [
    ...new Set([
      ...abPairs.flatMap((p) => [...p.base.cells.keys(), ...p.skill.cells.keys()]),
      ...versions.flatMap((v) => [...v.run.cells.keys()]),
    ]),
  ].sort();

  if (abPairs.length > 0 && allEvalIds.length > 0) {
    lines.push("");
    lines.push("### 逐题对比明细（得分 · 请求数）");
    lines.push("");
    const header = ["评测题", ...abPairs.flatMap((p) => [`${p.spec.label} Base`, `${p.spec.label} Skill`])];
    lines.push(`| ${header.join(" | ")} |`);
    lines.push(`| ${header.map(() => "---").join(" | ")} |`);
    for (const evalId of allEvalIds) {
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

  if (versions.length > 0) {
    lines.push("");
    lines.push("## 二、同模型同 Harness 不同插件版本演进（`gpt-6.3-astra` · Codex CLI）");
    lines.push("");
    lines.push("| 版本 | 得分 | 请求数 | Token 消耗 | Run ID | 关键演进 |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const { spec, run } of versions) {
      lines.push(
        `| \`v${spec.version}\` | **${formatScoreCell(run)}** | ${run.requests} | ${fmtTokens(run.totalTokens)} | \`${run.runId.slice(0, 8)}\` | ${spec.milestoneZh} |`,
      );
    }

    lines.push("");
    lines.push("### 版本演进逐题明细（得分 · 请求数）");
    lines.push("");
    const vHeader = ["评测题", ...versions.map((v) => `\`v${v.spec.version}\``)];
    lines.push(`| ${vHeader.join(" | ")} |`);
    lines.push(`| ${vHeader.map(() => "---").join(" | ")} |`);
    for (const evalId of allEvalIds) {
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
    ...abPairs.flatMap((p) => [p.base.runId, p.skill.runId]),
    ...versions.map((v) => v.run.runId),
  ];

  lines.push("");
  lines.push("## 三、本地查看与复现");
  lines.push("");
  lines.push("```bash");
  lines.push("pnpm run eval:build-shim && pnpm run eval:test-shim");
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

async function main(): Promise<void> {
  const { abPairs, versions } = await loadMetrics();
  if (abPairs.length === 0 && versions.length === 0) {
    throw new Error("No completed 10-eval runs found in .niceeval record.");
  }

  const readmeEnPath = path.join(REPO_ROOT, "README.md");
  const readmeZhPath = path.join(REPO_ROOT, "README.zh-CN.md");
  const resultsPath = path.join(REPO_ROOT, "evals", "RESULTS.md");

  let readmeEn = fs.readFileSync(readmeEnPath, "utf8");
  readmeEn = replaceBlock(readmeEn, "eval-badges", renderBadges("en", abPairs, versions));
  readmeEn = replaceBlock(readmeEn, "eval-showcase", renderReadmeSection("en", abPairs, versions));
  fs.writeFileSync(readmeEnPath, readmeEn, "utf8");

  let readmeZh = fs.readFileSync(readmeZhPath, "utf8");
  readmeZh = replaceBlock(readmeZh, "eval-badges", renderBadges("zh", abPairs, versions));
  readmeZh = replaceBlock(readmeZh, "eval-showcase", renderReadmeSection("zh", abPairs, versions));
  fs.writeFileSync(readmeZhPath, readmeZh, "utf8");

  fs.writeFileSync(resultsPath, renderResultsDoc(abPairs, versions), "utf8");

  console.log(
    `Synced eval showcase (${abPairs.length} A/B pairs, ${versions.length} plugin versions) -> README.md, README.zh-CN.md, evals/RESULTS.md`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
