import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6-luna + skill",
  description: "Codex CLI + gpt-6-luna 挂载 obsidian-task-center skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "gpt-6-luna",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
