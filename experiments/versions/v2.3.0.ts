import { defineExperiment } from "niceeval";
import {
  createCodexAdapter,
  createTaskCenterSandbox,
  releaseVersionArtifacts,
} from "../../evals/_lib/sandbox.ts";

const VERSION = "2.3.0";
const artifacts = releaseVersionArtifacts(VERSION);

export default defineExperiment({
  displayName: `Task Center ${VERSION} · Codex gpt-6.3-astra`,
  description: "obsidian-task-center 2.3.0（区分原始/有效状态并按任务格式偏好展示日期）+ 同版本 skill",
  adapter: createCodexAdapter({
    withSkill: true,
    skillPath: artifacts.skillPath,
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  flags: { skill: true, pluginVersion: VERSION },
  labels: {
    study: "versions",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "with-skill",
    pluginVersion: VERSION,
    line: "codex-gpt-6.3-astra",
  },
  sandbox: createTaskCenterSandbox({ shimPath: artifacts.shimPath }),
});
