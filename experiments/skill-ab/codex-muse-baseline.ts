import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex Muse Ember 1.1 (no skill)",
  description: "Codex CLI + Muse Ember 1.1 不挂载 skill 对照组",
  adapter: codexAgent({ version: CODEX_VERSION }),
  model: "muse-ember-1.1",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: false },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "muse-ember-1.1",
    skill: "baseline",
  },
  sandbox: taskCenterSandbox,
});
