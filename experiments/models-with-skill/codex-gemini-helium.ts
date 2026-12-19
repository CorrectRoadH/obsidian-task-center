import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "google-vertex-global/gemini-helium",
  modelLabel: "Gemini Helium",
});
