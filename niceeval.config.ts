import { defineConfig } from "niceeval";
import { OpenAIProvider } from "niceeval/judge";
import { cloudflareAccessHeaders, loadRepoEnv } from "./evals/_lib/env.ts";
import { EvalCenterReporter } from "./evals/_lib/eval-center-reporter.ts";

loadRepoEnv();

const JUDGE_BASE_URL = process.env.JUDGE_BASE_URL?.trim() || process.env.CODEX_BASE_URL?.trim();
const JUDGE_API_KEY_ENV = process.env.JUDGE_API_KEY?.trim() ? "JUDGE_API_KEY" : "CODEX_API_KEY";
const JUDGE_HEADERS = process.env.JUDGE_BASE_URL?.trim() ? undefined : cloudflareAccessHeaders();

export default defineConfig({
  reporters: [
    EvalCenterReporter({
      url: "https://eval.350124.xyz",
      project: "obsidian-task-center",
      projectName: "Obsidian Task Center",
    }),
  ],
  judgeProvider: OpenAIProvider({
    model: "gpt-6-luna",
    ...(JUDGE_BASE_URL ? { baseUrl: JUDGE_BASE_URL } : {}),
    apiKeyEnv: JUDGE_API_KEY_ENV,
    ...(JUDGE_HEADERS ? { headers: JUDGE_HEADERS } : {}),
    timeoutMs: 120_000,
    maxOutputTokens: 1024,
  }),
  maxConcurrency: 6,
  timeoutMs: 10 * 60 * 1000,
});
