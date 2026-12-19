import { defineExperiment } from "niceeval";
import {
  createCodexAdapter,
  createTaskCenterSandbox,
  releaseVersionArtifacts,
  taskCenterLargeSandbox,
  taskCenterSandbox,
  vanillaObsidianLargeSandbox,
} from "./sandbox.ts";

export interface ProductExperimentOptions {
  readonly setup: "vanilla-obsidian" | "task-center";
  readonly model: string;
  readonly modelLabel: string;
  readonly reasoningEffort?: "low" | "medium" | "high";
}

export function productExperiment(opts: ProductExperimentOptions) {
  const isTaskCenter = opts.setup === "task-center";
  const prefix = isTaskCenter ? "Obsidian + Task Center" : "Vanilla Obsidian";
  return defineExperiment({
    displayName: `${prefix} · ${opts.modelLabel} (v2 · 413 notes)`,
    description: isTaskCenter
      ? `实验组 v2（Obsidian + Task Center · ${opts.modelLabel} · 413 篇笔记 / 669 条任务）：安装 Task Center 插件 CLI 与配套 Skill`
      : `对照组 v2（原始 Obsidian · ${opts.modelLabel} · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill`,
    adapter: createCodexAdapter({ withSkill: isTaskCenter }),
    model: opts.model,
    ...(opts.reasoningEffort ? { reasoningEffort: opts.reasoningEffort } : {}),
    attempts: 1,
    evals: ["product/"],
    flags: { product: opts.setup, suite: "v2-large" },
    labels: {
      study: "product-benchmark-v2",
      agent: "codex",
      model: opts.model,
      setup: opts.setup,
    },
    sandbox: isTaskCenter ? taskCenterLargeSandbox : vanillaObsidianLargeSandbox,
  });
}

export interface DevExperimentOptions {
  readonly study: "skill-ab" | "models-with-skill";
  readonly withSkill: boolean;
  readonly model: string;
  readonly modelLabel: string;
  readonly reasoningEffort?: "low" | "medium" | "high";
}

export function devExperiment(opts: DevExperimentOptions) {
  const skillTag = opts.withSkill ? "with-skill" : "baseline";
  const displayName =
    opts.study === "models-with-skill"
      ? `Models + skill · ${opts.modelLabel}`
      : opts.withSkill
        ? `Codex ${opts.modelLabel} + skill`
        : `Codex ${opts.modelLabel} (no skill)`;
  const description =
    opts.study === "models-with-skill"
      ? `多模型挂载 skill 横向对比：Codex CLI + ${opts.modelLabel}`
      : opts.withSkill
        ? `Codex CLI + ${opts.modelLabel} 挂载 obsidian-task-center skill`
        : `Codex CLI + ${opts.modelLabel} 不挂载 skill 对照组`;

  return defineExperiment({
    displayName,
    description,
    adapter: createCodexAdapter({ withSkill: opts.withSkill }),
    model: opts.model,
    ...(opts.reasoningEffort ? { reasoningEffort: opts.reasoningEffort } : {}),
    attempts: 1,
    evals: ["dev/"],
    flags: { skill: opts.withSkill },
    labels: {
      study: opts.study,
      agent: "codex",
      model: opts.model,
      skill: skillTag,
    },
    sandbox: taskCenterSandbox,
  });
}

export interface VersionExperimentOptions {
  readonly version: string;
  readonly summary: string;
}

export function versionExperiment(opts: VersionExperimentOptions) {
  const artifacts = releaseVersionArtifacts(opts.version);
  return defineExperiment({
    displayName: `Task Center ${opts.version} · Codex gpt-6.3-astra`,
    description: `obsidian-task-center ${opts.version}（${opts.summary}）+ 同版本 skill`,
    adapter: createCodexAdapter({
      withSkill: true,
      skillPath: artifacts.skillPath,
    }),
    model: "gpt-6.3-astra",
    reasoningEffort: "medium",
    attempts: 1,
    evals: ["dev/"],
    flags: { skill: true, pluginVersion: opts.version },
    labels: {
      study: "versions",
      agent: "codex",
      model: "gpt-6.3-astra",
      skill: "with-skill",
      pluginVersion: opts.version,
      line: "codex-gpt-6.3-astra",
    },
    sandbox: createTaskCenterSandbox({ shimPath: artifacts.shimPath }),
  });
}
