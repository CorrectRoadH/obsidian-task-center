import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "task-center",
  model: "gpt-6.3-astra",
  modelLabel: "GPT-6.3 Astra",
  reasoningEffort: "medium",
});
