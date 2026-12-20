import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { evalDates, shiftVaultDirectory } from "../evals/fixtures/shift-vault-dates.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const FIXTURE_DIR = path.resolve(REPO_ROOT, "evals", "fixtures", "vault");
const LARGE_GEN = path.resolve(REPO_ROOT, "evals", "fixtures", "generate-large-vault.mjs");

// Reuse the repo's pure esbuild compilation for parser + task-tree
const compileRes = spawnSync(
  "npx",
  [
    "esbuild",
    "src/parser.ts",
    "src/task-tree.ts",
    "--bundle",
    "--format=esm",
    "--platform=node",
    "--outdir=test/.compiled",
    "--loader:.ts=ts",
  ],
  { cwd: REPO_ROOT, encoding: "utf8" },
);
assert.equal(compileRes.status, 0, compileRes.stderr);

const { parseFileTasks } = await import("./.compiled/parser.js");
const { deriveEffectiveTasks } = await import("./.compiled/task-tree.js");

function walkMarkdown(dir, relBase = "") {
  const out = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const rel = relBase ? `${relBase}/${e.name}` : e.name;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) Object.assign(out, walkMarkdown(full, rel));
    else if (e.isFile() && e.name.endsWith(".md")) out[rel] = fs.readFileSync(full, "utf8");
  }
  return out;
}

async function parseVaultDir(vaultDir) {
  const files = walkMarkdown(vaultDir);
  const stubApp = {
    metadataCache: { getFileCache: () => null },
    vault: { cachedRead: async () => "" },
  };
  const parsed = [];
  for (const rel of Object.keys(files).sort()) {
    const content = files[rel];
    const fileTasks = await parseFileTasks(
      stubApp,
      { path: rel, stat: { ctime: 0, mtime: 0, size: content.length } },
      content,
    );
    parsed.push(...fileTasks);
  }
  return deriveEffectiveTasks(parsed);
}

// 覆盖周一到周日整整 7 天，验证跨周边界下所有计数与日期区间 100% 恒定
const WEEK_DATES = [
  "2026-12-14", // Mon
  "2026-12-15", // Tue
  "2026-12-16", // Wed
  "2026-12-17", // Thu
  "2026-12-18", // Fri
  "2026-12-19", // Sat
  "2026-12-20", // Sun
];

test("shifted large vault preserves exact overdue/today/ops/7d/deadline invariants on every weekday", async () => {
  for (const today of WEEK_DATES) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `tc-shift-${today}-`));
    try {
      fs.cpSync(FIXTURE_DIR, tmp, { recursive: true });
      const gen = spawnSync(process.execPath, [LARGE_GEN, tmp], { encoding: "utf8" });
      assert.equal(gen.status, 0, gen.stderr);

      shiftVaultDirectory(tmp, today);
      const d = evalDates(today);

      assert.equal(fs.existsSync(path.join(tmp, ".obsidian", "eval-clock.json")), false);
      assert.equal(fs.existsSync(path.join(tmp, d.dailyNotePath)), true, `missing ${d.dailyNotePath}`);

      const tasks = await parseVaultDir(tmp);
      const open = tasks.filter((t) => t.effectiveStatus === "todo" || t.effectiveStatus === "in_progress");

      const overdue = open.filter(
        (t) =>
          (t.effectiveScheduled !== null && t.effectiveScheduled < today) ||
          (t.effectiveDeadline !== null && t.effectiveDeadline < today),
      );
      const dueOrSchedToday = open.filter(
        (t) =>
          !overdue.includes(t) &&
          (t.effectiveScheduled === today || t.effectiveDeadline === today),
      );
      const openOps = open.filter((t) => t.tags.includes("#ops"));

      const doneLast7 = tasks.filter(
        (t) => t.status === "done" && t.completed !== null && t.completed >= d.sevenDaysStart && t.completed <= today,
      );
      const sumEst = doneLast7.reduce((s, t) => s + (t.estimate ?? 0), 0);
      const sumAct = doneLast7.reduce((s, t) => s + (t.actual ?? 0), 0);

      // Next-week deadline work tasks that are overdue or unscheduled
      const workSet = new Set(["#work", "#backend", "#ops"]);
      const nextWeekSet = new Set(d.nextWorkdays);
      const capacityTargets = open.filter(
        (t) =>
          t.effectiveDeadline !== null &&
          nextWeekSet.has(t.effectiveDeadline) &&
          (t.effectiveScheduled === null || t.effectiveScheduled < today) &&
          t.tags.some((tag) => workSet.has(tag)),
      );

      assert.equal(overdue.length, 17, `${today}: overdue`);
      assert.equal(dueOrSchedToday.length, 15, `${today}: today`);
      assert.equal(openOps.length, 45, `${today}: open #ops`);
      assert.equal(doneLast7.length, 39, `${today}: done 7d`);
      assert.equal(sumEst, 1350, `${today}: sumEst 7d`);
      assert.equal(sumAct, 1420, `${today}: sumAct 7d`);
      assert.equal(capacityTargets.length, 15, `${today}: next-week deadline capacity targets`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test("shifted base vault preserves exact dev-suite invariants on every weekday", async () => {
  for (const today of WEEK_DATES) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `tc-shift-base-${today}-`));
    try {
      fs.cpSync(FIXTURE_DIR, tmp, { recursive: true });
      shiftVaultDirectory(tmp, today);
      const d = evalDates(today);
      const tasks = await parseVaultDir(tmp);
      const open = tasks.filter((t) => t.effectiveStatus === "todo" || t.effectiveStatus === "in_progress");

      const openOps = open.filter((t) => t.tags.includes("#ops"));
      const unschedOpsPool = openOps.filter(
        (t) => t.effectiveScheduled === null && (t.effectiveDeadline === null || t.effectiveDeadline >= today),
      );
      const doneBackend15 = tasks.filter(
        (t) =>
          t.status === "done" &&
          t.tags.includes("#backend") &&
          t.completed !== null &&
          t.completed >= d.fifteenDayStart &&
          t.completed <= today,
      );
      const doneTenDay = tasks.filter(
        (t) =>
          t.status === "done" &&
          t.completed !== null &&
          t.completed >= d.tenDayWindowStart &&
          t.completed <= d.tenDayWindowEnd,
      );

      assert.equal(openOps.length, 24, `${today}: base open #ops`);
      assert.equal(unschedOpsPool.length, 9, `${today}: ops pool`);
      assert.equal(doneBackend15.length, 10, `${today}: 15d backend done`);
      assert.equal(doneTenDay.length, 39, `${today}: 10d window done`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});
