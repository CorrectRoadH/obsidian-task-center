import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · Muse Ember 1.1",
  description: "多模型挂载 skill 横向对比：Codex CLI + Muse Ember 1.1",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "muse-ember-1.1",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "models-with-skill",
    agent: "codex",
    model: "muse-ember-1.1",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
