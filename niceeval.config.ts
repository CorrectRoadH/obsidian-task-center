import { defineConfig } from "niceeval";
import { OpenAIProvider } from "niceeval/judge";
import { Remote } from "niceeval/reporters";

const JUDGE_BASE_URL = process.env.JUDGE_BASE_URL?.trim() || process.env.CODEX_BASE_URL?.trim();
const REPORT_URL = process.env.NICEEVAL_REPORT_URL?.trim() || process.env.EVAL_CENTER_URL?.trim();

export default defineConfig({
  ...(REPORT_URL
    ? {
        reporters: [
          Remote({
            url: REPORT_URL,
            project: "obsidian-task-center",
            projectName: "Obsidian Task Center",
          }),
        ],
      }
    : {}),
  pauseOnFailure: !process.env.CI,
  judgeProvider: OpenAIProvider({
    model: "gpt-6.3-astra",
    contextWindow: 128_000,
    ...(JUDGE_BASE_URL ? { baseUrl: JUDGE_BASE_URL } : {}),
    apiKeyEnv: ["JUDGE_API_KEY", "CODEX_API_KEY"],
    timeoutMs: 120_000,
  }),
  maxConcurrency: 6,
  timeoutMs: 10 * 60 * 1000,
});
