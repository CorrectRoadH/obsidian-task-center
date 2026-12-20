import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, createTaskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Task Center 1.11.0 · Codex gpt-6.3-astra",
  description: "obsidian-task-center 1.11.0（CLI 2.0 统一改版前基线）+ 同版本 skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [
      {
        kind: "repo",
        source: "CorrectRoadH/obsidian-task-center",
        ref: "1.11.0",
        skills: ["obsidian-task-center"],
      },
    ],
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true, pluginVersion: "1.11.0" },
  labels: {
    study: "versions",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "with-skill",
    pluginVersion: "1.11.0",
    line: "codex-gpt-6.3-astra",
  },
  sandbox: createTaskCenterSandbox({ pluginVersion: "1.11.0" }),
});
