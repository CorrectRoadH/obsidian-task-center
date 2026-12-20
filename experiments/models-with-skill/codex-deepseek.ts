import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { CODEX_VERSION, taskCenterSandbox } from "../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · DeepSeek V4.1 Flash",
  description: "多模型挂载 skill 横向对比：Codex CLI + DeepSeek V4.1 Flash",
  adapter: codexAgent({
    version: CODEX_VERSION,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
  }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "models-with-skill",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
