import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex DeepSeek V4.1 Flash + skill",
  description: "Codex CLI + DeepSeek V4.1 Flash 挂载 obsidian-task-center skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
