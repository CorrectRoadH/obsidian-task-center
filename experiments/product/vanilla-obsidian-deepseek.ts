import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  vanillaObsidianLargeSandbox,
} from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · DeepSeek V4.1 Flash",
  description: "对照组（真实原始 Obsidian · DeepSeek V4.1 Flash · 413 篇笔记 / 669 条任务）：无 Task Center 插件与 Skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    before: [BLOCK_GITHUB_EGRESS],
  }),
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
  sandbox: vanillaObsidianLargeSandbox,
});
