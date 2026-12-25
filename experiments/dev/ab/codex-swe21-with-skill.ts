import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import {
  BLOCK_GITHUB_EGRESS,
  CODEX_CONFIG_FILE,
  CODEX_VERSION,
  taskCenterSandbox,
} from "../../../evals/sandbox.ts";

export default defineExperiment({
  displayName: "Codex SWE-2.1 + skill",
  description: "Codex CLI + SWE-2.1 挂载 obsidian-task-center skill",
  adapter: codexAgent({
    version: CODEX_VERSION,
    configFile: CODEX_CONFIG_FILE,
    skills: [{ kind: "local", path: "skills/obsidian-task-center" }],
    before: [BLOCK_GITHUB_EGRESS],
  }),
  model: "devin/swe-2-1",
  attempts: 1,
  evals: ["dev/"],
  flags: { skill: true },
  labels: {
    study: "dev-ab",
    agent: "codex",
    model: "devin/swe-2-1",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
