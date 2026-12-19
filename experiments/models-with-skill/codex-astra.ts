import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "gpt-6.3-astra",
  modelLabel: "gpt-6.3-astra",
  reasoningEffort: "medium",
});
