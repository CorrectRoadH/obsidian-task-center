import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, createTaskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Task Center 2.4.0 · Codex gpt-6.3-astra",
  description: "obsidian-task-center 2.4.0（修复跨普通列表父子任务引用与终态继承后的稳定版）+ 同版本 skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [
      {
        kind: "repo",
        source: "CorrectRoadH/obsidian-task-center",
        ref: "2.4.0",
        skills: ["obsidian-task-center"],
      },
    ],
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true, pluginVersion: "2.4.0" },
  labels: {
    study: "versions",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "with-skill",
    pluginVersion: "2.4.0",
    line: "codex-gpt-6.3-astra",
  },
  sandbox: createTaskCenterSandbox({ pluginVersion: "2.4.0" }),
});
