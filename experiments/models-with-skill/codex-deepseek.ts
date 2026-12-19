import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "deepseek-v4.1-flash",
  modelLabel: "DeepSeek V4.1 Flash",
});
