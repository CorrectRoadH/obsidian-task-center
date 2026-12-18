import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

export default defineExperiment({
  displayName: "Models + skill · gpt-6-luna",
  description: "多模型挂载 skill 横向对比：Codex CLI + gpt-6-luna",
  adapter: createCodexAdapter({ withSkill: true }),
  model: "gpt-6-luna",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: true },
  labels: { study: "models-with-skill", agent: "codex", model: "gpt-6-luna", skill: "with-skill" },
  sandbox: taskCenterSandbox,
});
