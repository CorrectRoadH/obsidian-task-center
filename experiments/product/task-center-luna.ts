import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "task-center",
  model: "gpt-6-luna",
  modelLabel: "GPT-6 Luna",
  reasoningEffort: "medium",
});
