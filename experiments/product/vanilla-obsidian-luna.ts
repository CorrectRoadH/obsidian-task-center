import { defineExperiment } from "niceeval";
import { createCodexAdapter, vanillaObsidianSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Vanilla Obsidian · GPT-6 Luna",
  description: "对照组（原始 Obsidian · GPT-6 Luna）：无 Task Center 插件与 Skill，仅提供文件读写、Shell 与原生 Obsidian CLI",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "vanilla-obsidian" },
  labels: {
    study: "product-benchmark",
    agent: "codex",
    model: "gpt-6-luna",
    setup: "vanilla-obsidian",
  },
  sandbox: vanillaObsidianSandbox,
});
