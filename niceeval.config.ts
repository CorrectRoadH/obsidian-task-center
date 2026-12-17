import { defineConfig } from "niceeval";
import { loadRepoEnv } from "./evals/_lib/env.ts";

loadRepoEnv();

export default defineConfig({
  maxConcurrency: 6,
  timeoutMs: 10 * 60 * 1000,
});
