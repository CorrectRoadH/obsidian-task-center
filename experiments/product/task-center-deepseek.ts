import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterLargeSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Obsidian + Task Center · DeepSeek V4.1 Flash",
  description: "实验组（真实 Obsidian + Task Center · DeepSeek V4.1 Flash · 413 篇笔记 / 669 条任务）",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "task-center", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    setup: "task-center",
  },
  sandbox: taskCenterLargeSandbox,
});
