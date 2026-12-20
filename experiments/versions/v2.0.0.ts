import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, createTaskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Task Center 2.0.0 · Codex gpt-6.3-astra",
  description: "obsidian-task-center 2.0.0（统一任务范围、简报分组与状态筛选，移除旧 drop）+ 同版本 skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [
      {
        kind: "repo",
        source: "CorrectRoadH/obsidian-task-center",
        ref: "2.0.0",
        skills: ["obsidian-task-center"],
      },
    ],
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true, pluginVersion: "2.0.0" },
  labels: {
    study: "versions",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "with-skill",
    pluginVersion: "2.0.0",
    line: "codex-gpt-6.3-astra",
  },
  sandbox: createTaskCenterSandbox({ pluginVersion: "2.0.0" }),
});
