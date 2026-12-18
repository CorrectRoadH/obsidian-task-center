import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

const MAGPIE_BASE_URL = process.env.MAGPIE_BASE_URL?.trim() || "https://magpie.350124.xyz/v1";
const SWE_MODEL = process.env.MAGPIE_SWE_MODEL?.trim() || "devin/swe-2-1";

export default defineExperiment({
  displayName: "Models + skill · SWE-2.1 (magpie)",
  description: "多模型挂载 skill 横向对比：Codex CLI + SWE-2.1（经 magpie.350124.xyz）",
  adapter: createCodexAdapter({
    withSkill: true,
    apiKey: () => process.env.MAGPIE_API_KEY?.trim() ?? "",
    baseUrl: MAGPIE_BASE_URL,
  }),
  model: SWE_MODEL,
  attempts: 1,
  flags: { skill: true, provider: "magpie" },
  labels: {
    study: "models-with-skill",
    agent: "codex",
    model: "swe-2.1",
    provider: "magpie",
    skill: "with-skill",
  },
  sandbox: taskCenterSandbox,
});
