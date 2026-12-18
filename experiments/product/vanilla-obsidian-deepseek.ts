import { defineExperiment } from "niceeval";
import { createCodexAdapter, createVanillaObsidianSandbox } from "../../evals/_lib/sandbox.ts";
import { withLargeVault } from "../../evals/_lib/vault-large.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · DeepSeek V4.1 Flash (v2 · 413 notes)",
  description: "对照组 v2（原始 Obsidian · DeepSeek V4.1 Flash · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "vanilla-obsidian", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    setup: "vanilla-obsidian",
  },
  sandbox: withLargeVault(createVanillaObsidianSandbox()),
});
