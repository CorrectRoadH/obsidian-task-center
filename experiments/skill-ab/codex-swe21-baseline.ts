import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "skill-ab",
  withSkill: false,
  model: "devin/swe-2-1",
  modelLabel: "SWE-2.1",
});
