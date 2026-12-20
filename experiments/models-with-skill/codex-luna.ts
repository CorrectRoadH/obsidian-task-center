import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · gpt-6-luna",
  description: "多模型挂载 skill 横向对比：Codex CLI + gpt-6-luna",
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
    study: "models-with-skill",
    agent: "codex",
    model: "gpt-6-luna",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
