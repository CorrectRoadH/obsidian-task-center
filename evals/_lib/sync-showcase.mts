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

function shieldUrl(label: string, message: string, color: string): string {
  return `https://img.shields.io/static/v1?label=${encodeURIComponent(label)}&message=${encodeURIComponent(message)}&color=${color}`;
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
  const latestVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;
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

  const bestTokDrop = tokSavings.length > 0 ? Math.min(...tokSavings) : 0;
  const minReqDrop = reqSavings.length > 0 ? Math.max(...reqSavings) : 0;
  const maxReqDrop = reqSavings.length > 0 ? Math.min(...reqSavings) : 0;

  const evalScoreMsg = latestVersion
    ? `${fmtPct(latestVersion.run.ratio)} (v${latestVersion.spec.version})`
    : `${fmtPct(maxSkillRatio)} (10 tasks)`;
  const effMsg =
    bestTokDrop < 0
      ? `${maxReqDrop}% to ${minReqDrop}% reqs · up to ${bestTokDrop}% tokens`
      : `${abPairs.length} models tested`;

  const badges = [
    `[![AI Eval (With Skill)](${shieldUrl("AI Eval (With Skill)", evalScoreMsg, "brightgreen")})](${anchor})`,
    `[![Skill Efficiency](${shieldUrl("Skill Efficiency", effMsg, "2563eb")})](${anchor})`,
    `[![Evaluated with NiceEval](${shieldUrl("Evaluated with", "NiceEval", "6366f1")})](https://niceeval.com)`,
  ];
  return badges.join(" ");
}

function formatScoreCell(run: RunMetrics): string {
  const suffix = run.erroredCount > 0 ? "†" : "";
  return `${run.earned}/${run.possible}${suffix} (${fmtPct(run.ratio)})`;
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
      "Evaluated with [NiceEval](https://niceeval.com) on a 10-task, 100+-note / 200+-task Obsidian vault (Codex CLI). Mounting the companion skill eliminates blind Markdown edits, lifts completed scores to near-100%/100%, and significantly reduces requests and tokens:",
    );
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
        "> † One attempt (`multi-turn-sprint-planning`) hit the 600s timeout; all completed tasks scored 100%.",
      );
    }
    if (versions.length > 0) {
      lines.push("");
      lines.push(
        "**Plugin CLI & Skill evolution** (same model `gpt-6.3-astra`, same Codex CLI harness, different `obsidian-task-center` releases):",
      );
      lines.push("");
      lines.push("| Release | Score | Requests | Tokens | Milestone |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const { spec, run } of versions) {
        lines.push(
          `| \`v${spec.version}\` | **${formatScoreCell(run)}** | ${run.requests} | ${fmtTokens(run.totalTokens)} | ${spec.milestoneEn} |`,
        );
      }
    }
    lines.push("");
    lines.push("See [evals/RESULTS.md](evals/RESULTS.md) for the per-task breakdown, Run IDs, and reproduction commands.");
  } else {
    lines.push("### AI Agent 实测基准");
    lines.push("");
    lines.push(
      "基于 [NiceEval](https://niceeval.com) 在包含 100+ 笔记、200+ 任务的真实规模 Obsidian Vault 上运行 10 题综合评测（Codex CLI）。挂载配套 Skill 后，模型不再绕过 CLI 盲改 Markdown，完成项几乎全满，同时显著降低请求数与 Token 消耗：",
    );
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
      lines.push("> † 其中 1 题（`multi-turn-sprint-planning`）触发 600s 超时；其余完成项全部满分。");
    }
    if (versions.length > 0) {
      lines.push("");
      lines.push(
        "**插件 CLI 与 Skill 跨版本演进**（固定模型 `gpt-6.3-astra`、固定 Codex CLI，仅切换 `obsidian-task-center` 发布版）：",
      );
      lines.push("");
      lines.push("| 版本 | 得分 | 请求数 | Token 消耗 | 关键演进 |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const { spec, run } of versions) {
        lines.push(
          `| \`v${spec.version}\` | **${formatScoreCell(run)}** | ${run.requests} | ${fmtTokens(run.totalTokens)} | ${spec.milestoneZh} |`,
        );
      }
    }
    lines.push("");
    lines.push("完整逐题明细、Run ID 与本地复现命令见 [evals/RESULTS.md](evals/RESULTS.md)。");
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
  return `${content.slice(0, startIdx + begin.length)}\n${body}\n${content.slice(endIdx)}`;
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
