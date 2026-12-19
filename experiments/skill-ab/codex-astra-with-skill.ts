import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "skill-ab",
  withSkill: true,
  model: "gpt-6.3-astra",
  modelLabel: "gpt-6.3-astra",
  reasoningEffort: "medium",
});
