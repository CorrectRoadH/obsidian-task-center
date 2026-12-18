import { defineExperiment } from "niceeval";
import { createCodexAdapter, createVanillaObsidianSandbox } from "../../evals/_lib/sandbox.ts";
import { withLargeVault } from "../../evals/_lib/vault-large.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · GPT-6.3 Astra (v2 · 413 notes)",
  description: "对照组 v2（原始 Obsidian · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill，仅提供文件读写、Shell 与原生 Obsidian CLI",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "vanilla-obsidian", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "gpt-6.3-astra",
    setup: "vanilla-obsidian",
  },
  sandbox: withLargeVault(createVanillaObsidianSandbox()),
});
