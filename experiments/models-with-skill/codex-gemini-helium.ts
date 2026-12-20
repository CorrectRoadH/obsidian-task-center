import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · Gemini Helium",
  description: "多模型挂载 skill 横向对比：Codex CLI + Gemini Helium",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "google-vertex-global/gemini-helium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "models-with-skill",
    agent: "codex",
    model: "google-vertex-global/gemini-helium",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
