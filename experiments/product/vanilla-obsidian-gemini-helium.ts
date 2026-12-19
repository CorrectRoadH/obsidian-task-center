import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "vanilla-obsidian",
  model: "google-vertex-global/gemini-helium",
  modelLabel: "Gemini Helium",
});
