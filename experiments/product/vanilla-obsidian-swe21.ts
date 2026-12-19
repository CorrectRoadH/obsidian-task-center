import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "vanilla-obsidian",
  model: "devin/swe-2-1",
  modelLabel: "SWE-2.1",
});
