import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex Muse Ember 1.1 + skill",
  description: "Codex CLI + Muse Ember 1.1 挂载 obsidian-task-center skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "muse-ember-1.1",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "muse-ember-1.1",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
