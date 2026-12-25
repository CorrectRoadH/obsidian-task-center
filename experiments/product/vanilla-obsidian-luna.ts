import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  vanillaObsidianLargeSandbox,
} from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · GPT-6 Luna",
  description: "对照组（真实原始 Obsidian · GPT-6 Luna · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    before: [BLOCK_GITHUB_EGRESS],
  }),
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
  sandbox: vanillaObsidianLargeSandbox,
});
