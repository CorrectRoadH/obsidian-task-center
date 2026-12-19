import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "task-center",
  model: "google-vertex-global/gemini-helium",
  modelLabel: "Gemini Helium",
});
