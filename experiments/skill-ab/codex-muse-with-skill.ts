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
  displayName: `Codex Muse Ember 1.1 + skill (${target.provider})`,
  description: `Codex CLI + Meta Muse Ember 1.1（${target.provider}）挂载 obsidian-task-center skill`,
  adapter: createCodexAdapter({
    withSkill: true,
    apiKey: target.apiKey,
    baseUrl: target.baseUrl,
  }),
  model: target.model,
  attempts: 1,
  flags: { skill: true, provider: target.provider },
  labels: {
    study: "skill-ab",
    agent: "codex",
    model: "muse-ember-1.1",
    provider: target.provider,
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
