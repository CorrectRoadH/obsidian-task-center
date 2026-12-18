import { defineExperiment } from "niceeval";
import { createCodexAdapter, vanillaObsidianSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · DeepSeek V4.1 Flash",
  description: "对照组（原始 Obsidian · DeepSeek V4.1 Flash）：无 Task Center 插件与 Skill，仅提供文件读写、Shell 与原生 Obsidian CLI",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "vanilla-obsidian" },
  labels: {
    study: "product-benchmark",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    setup: "vanilla-obsidian",
  },
  sandbox: vanillaObsidianSandbox,
});
