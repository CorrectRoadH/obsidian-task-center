import { defineConfig } from "niceeval";
import { OpenAIProvider } from "niceeval/judge";
import { Remote } from "niceeval/reporters";

const JUDGE_BASE_URL = process.env.JUDGE_BASE_URL?.trim() || process.env.CODEX_BASE_URL?.trim();

export default defineConfig({
  reporters: [
    Remote({
      url: "https://eval.350124.xyz",
      project: "obsidian-task-center",
      projectName: "Obsidian Task Center",
    }),
  ],
  judgeProvider: OpenAIProvider({
    model: "gpt-6-luna",
    ...(JUDGE_BASE_URL ? { baseUrl: JUDGE_BASE_URL } : {}),
    apiKeyEnv: ["JUDGE_API_KEY", "CODEX_API_KEY"],
    timeoutMs: 120_000,
    maxOutputTokens: 1024,
  }),
  maxConcurrency: 6,
  timeoutMs: 10 * 60 * 1000,
});
