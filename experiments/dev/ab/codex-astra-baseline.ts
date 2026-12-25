import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  taskCenterSandbox,
} from "../../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex gpt-6.3-astra (no skill)",
  description: "Codex CLI + gpt-6.3-astra 不挂载 skill 对照组",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    before: [BLOCK_GITHUB_EGRESS],
  }),
  model: "gpt-6.3-astra",
  reasoningEffort: "medium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: false },
  labels: {
    study: "dev-ab",
    agent: "codex",
    model: "gpt-6.3-astra",
    skill: "baseline",
  },
  sandbox: taskCenterSandbox,
});
