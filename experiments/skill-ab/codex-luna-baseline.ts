import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6-luna (no skill)",
  description: "Codex (gpt-6-luna) 不挂载 skill 对照组",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: false },
  labels: { study: "skill-ab", agent: "codex", model: "gpt-6-luna", skill: "baseline" },
  sandbox: taskCenterSandbox,
});
