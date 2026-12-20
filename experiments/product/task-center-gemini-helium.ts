import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterLargeSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Obsidian + Task Center · Gemini Helium",
  description: "实验组（真实 Obsidian + Task Center · Gemini Helium · 413 篇笔记 / 669 条任务）",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "google-vertex-global/gemini-helium",
  attempts: 1,
  evals: ["product/"],
  flags: { product: "task-center", suite: "v2-large" },
  labels: {
    study: "product-benchmark-v2",
    agent: "codex",
    model: "google-vertex-global/gemini-helium",
    setup: "task-center",
  },
  sandbox: taskCenterLargeSandbox,
});
