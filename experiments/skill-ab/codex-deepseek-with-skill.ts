import { defineExperiment } from "niceeval";
import {
  createCodexAdapter,
  resolveMagpieOrOpenCodeModel,
  taskCenterSandbox,
} from "../../evals/_lib/sandbox.ts";

const target = resolveMagpieOrOpenCodeModel({
  magpieModel: "group/deepseek-v4-1-flash",
  opencodeModel: "deepseek-v4.1-flash",
});

export default defineExperiment({
  displayName: `Codex DeepSeek V4.1 Flash + skill (${target.provider})`,
  description: `Codex CLI + DeepSeek V4.1 Flash（${target.provider}）挂载 obsidian-task-center skill`,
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
    model: "deepseek-v4.1-flash",
    provider: target.provider,
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
