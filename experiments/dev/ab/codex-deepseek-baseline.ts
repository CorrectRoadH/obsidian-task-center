import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  taskCenterSandbox,
} from "../../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex DeepSeek V4.1 Flash (no skill)",
  description: "Codex CLI + DeepSeek V4.1 Flash 不挂载 skill 对照组",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    before: [BLOCK_GITHUB_EGRESS],
  }),
  model: "deepseek-v4.1-flash",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: false },
  labels: {
    study: "dev-ab",
    agent: "codex",
    model: "deepseek-v4.1-flash",
    skill: "baseline",
  },
  sandbox: taskCenterSandbox,
});
