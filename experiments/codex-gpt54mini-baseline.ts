import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-5.4-mini (no skill)",
  description: "Codex (gpt-5.4-mini) 不挂载 skill 对照组",
  adapter: createCodexAdapter({ withSkill: false }),
  model: "gpt-5.4-mini",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: false },
  labels: { agent: "codex", model: "gpt-5.4-mini", skill: "baseline" },
  sandbox: taskCenterSandbox,
});
