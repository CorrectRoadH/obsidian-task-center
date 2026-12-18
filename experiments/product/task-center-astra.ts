import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Obsidian + Task Center · GPT-6.3 Astra",
  description: "实验组（Obsidian + Task Center）：安装 Task Center 插件 CLI 与配套 Skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "task-center" },
  labels: {
    study: "product-benchmark",
    agent: "codex",
    model: "gpt-6.3-astra",
    setup: "task-center",
  },
  sandbox: taskCenterSandbox,
});
