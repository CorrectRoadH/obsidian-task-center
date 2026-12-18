import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6.3-astra (no skill)",
  description: "Codex (gpt-6.3-astra) 不挂载 skill 对照组",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: false },
  labels: { study: "skill-ab", agent: "codex", model: "gpt-6.3-astra", skill: "baseline" },
  sandbox: taskCenterSandbox,
});
