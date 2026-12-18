import { defineExperiment } from "niceeval";
import { createCodexAdapter, createVanillaObsidianSandbox } from "../../evals/_lib/sandbox.ts";
import { withLargeVault } from "../../evals/_lib/vault-large.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · GPT-6 Luna (v2 · 413 notes)",
  description: "对照组 v2（原始 Obsidian · GPT-6 Luna · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "vanilla-obsidian", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "gpt-6-luna",
    setup: "vanilla-obsidian",
  },
  sandbox: withLargeVault(createVanillaObsidianSandbox()),
});
