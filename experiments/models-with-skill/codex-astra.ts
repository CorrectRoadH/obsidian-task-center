import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · gpt-6.3-astra",
  description: "多模型挂载 skill 横向对比：Codex CLI + gpt-6.3-astra",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "models-with-skill",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
