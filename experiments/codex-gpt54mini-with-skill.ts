import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-5.4-mini + skill",
  description: "Codex (gpt-5.4-mini) 挂载 obsidian-task-center skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-5.4-mini",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: true },
  labels: { agent: "codex", model: "gpt-5.4-mini", skill: "with-skill" },
  sandbox: taskCenterSandbox,
});
