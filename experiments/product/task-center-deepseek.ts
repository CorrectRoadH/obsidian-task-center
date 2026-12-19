import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "task-center",
  model: "deepseek-v4.1-flash",
  modelLabel: "DeepSeek V4.1 Flash",
});
