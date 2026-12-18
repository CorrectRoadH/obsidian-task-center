import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6-luna + skill",
  description: "Codex (gpt-6-luna) 挂载 obsidian-task-center skill",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: true },
  labels: { study: "skill-ab", agent: "codex", model: "gpt-6-luna", skill: "with-skill" },
  sandbox: taskCenterSandbox,
});
