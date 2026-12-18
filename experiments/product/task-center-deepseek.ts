import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Obsidian + Task Center · DeepSeek V4.1 Flash",
  description: "实验组（Obsidian + Task Center · DeepSeek V4.1 Flash）：安装 Task Center 插件 CLI 与配套 Skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "task-center" },
  labels: {
    study: "product-benchmark",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    setup: "task-center",
  },
  sandbox: taskCenterSandbox,
});
