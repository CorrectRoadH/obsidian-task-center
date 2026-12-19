import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "gpt-6-luna",
  modelLabel: "gpt-6-luna",
  reasoningEffort: "medium",
});
