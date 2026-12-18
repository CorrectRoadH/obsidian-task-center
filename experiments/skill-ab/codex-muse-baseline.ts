import { defineExperiment } from "niceeval";
import {
  createCodexAdapter,
  resolveMagpieOrOpenCodeModel,
  taskCenterSandbox,
} from "../../evals/_lib/sandbox.ts";

const target = resolveMagpieOrOpenCodeModel({
  magpieModel: "group/muse-ember-1.1",
  opencodeModel: "muse-ember-1.1",
});

export default defineExperiment({
  displayName: `Codex Muse Ember 1.1 (no skill · ${target.provider})`,
  description: `Codex CLI + Meta Muse Ember 1.1（${target.provider}）不挂载 skill 对照组`,
  adapter: createCodexAdapter({
    withSkill: false,
    apiKey: target.apiKey,
    baseUrl: target.baseUrl,
  }),
  model: target.model,
  attempts: 1,
  flags: { skill: false, provider: target.provider },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "muse-ember-1.1",
    provider: target.provider,
    skill: "baseline",
  },
  sandbox: taskCenterSandbox,
});
