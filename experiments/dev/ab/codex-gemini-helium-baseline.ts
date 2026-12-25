import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  taskCenterSandbox,
} from "../../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex Gemini Helium (no skill)",
  description: "Codex CLI + Gemini Helium 不挂载 skill 对照组",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    before: [BLOCK_GITHUB_EGRESS],
  }),
  model: "google-vertex-global/gemini-helium",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: false },
  labels: {
    study: "dev-ab",
    agent: "codex",
    model: "google-vertex-global/gemini-helium",
    skill: "baseline",
  },
  sandbox: taskCenterSandbox,
});
