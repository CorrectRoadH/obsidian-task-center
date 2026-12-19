import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "devin/swe-2-1",
  modelLabel: "SWE-2.1",
});
