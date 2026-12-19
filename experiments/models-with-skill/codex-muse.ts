import { devExperiment } from "../../evals/_lib/experiments.ts";

export default devExperiment({
  study: "models-with-skill",
  withSkill: true,
  model: "muse-ember-1.1",
  modelLabel: "Muse Ember 1.1",
});
