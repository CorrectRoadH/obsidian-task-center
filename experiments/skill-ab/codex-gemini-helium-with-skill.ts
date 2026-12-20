import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex Gemini Helium + skill",
  description: "Codex CLI + Gemini Helium 挂载 obsidian-task-center skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "google-vertex-global/gemini-helium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "google-vertex-global/gemini-helium",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
