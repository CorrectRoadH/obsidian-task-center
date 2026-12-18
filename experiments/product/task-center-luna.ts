import { defineExperiment } from "niceeval";
import { createCodexAdapter, createTaskCenterSandbox } from "../../evals/_lib/sandbox.ts";
import { withLargeVault } from "../../evals/_lib/vault-large.ts";

export default defineExperiment({
  displayName: "Obsidian + Task Center · GPT-6 Luna (v2 · 413 notes)",
  description: "实验组 v2（Obsidian + Task Center · GPT-6 Luna · 413 篇笔记 / 669 条任务）：安装 Task Center 插件 CLI 与配套 Skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "task-center", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "gpt-6-luna",
    setup: "task-center",
  },
  sandbox: withLargeVault(createTaskCenterSandbox()),
});
