import { productExperiment } from "../../evals/_lib/experiments.ts";

export default productExperiment({
  setup: "vanilla-obsidian",
  model: "deepseek-v4.1-flash",
  modelLabel: "DeepSeek V4.1 Flash",
});
