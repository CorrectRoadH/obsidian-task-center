import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "skill-ab",
  withSkill: false,
  model: "google-vertex-global/gemini-helium",
  modelLabel: "Gemini Helium",
});
