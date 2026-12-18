import { defineExperiment } from "niceeval";
import { createCodexAdapter, taskCenterSandbox } from "../../evals/_lib/sandbox.ts";

const MAGPIE_BASE_URL = process.env.MAGPIE_BASE_URL?.trim() || "https://magpie.350124.xyz/v1";
const SWE_MODEL = process.env.MAGPIE_SWE_MODEL?.trim() || "devin/swe-2-1";

export default defineExperiment({
  displayName: "Codex SWE-2.1 (no skill · magpie)",
  description: "Codex CLI + SWE-2.1（经 magpie.350124.xyz）不挂载 skill 对照组",
  adapter: createCodexAdapter({
    withSkill: false,
    apiKey: () => process.env.MAGPIE_API_KEY?.trim() ?? "",
    baseUrl: MAGPIE_BASE_URL,
  }),
  model: SWE_MODEL,
  attempts: 1,
  flags: { skill: false, provider: "magpie" },
  labels: { study: "skill-ab", agent: "codex", model: "swe-2.1", provider: "magpie", skill: "baseline" },
  sandbox: taskCenterSandbox,
});
