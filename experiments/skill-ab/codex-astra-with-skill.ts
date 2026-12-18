import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6.3-astra + skill",
  description: "Codex (gpt-6.3-astra) 挂载 obsidian-task-center skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: true },
  labels: { study: "skill-ab", agent: "codex", model: "gpt-6.3-astra", skill: "with-skill" },
  sandbox: taskCenterSandbox,
});
