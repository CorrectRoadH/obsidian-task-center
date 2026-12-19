import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "task-center",
  model: "devin/swe-2-1",
  modelLabel: "SWE-2.1",
});
