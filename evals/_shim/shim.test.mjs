import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHIM_BIN = path.join(__dirname, "dist", "obsidian.mjs");

function createTempVault(today = "2026-05-15") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-shim-test-"));
  fs.mkdirSync(path.join(dir, ".obsidian", "plugins", "task-center"), { recursive: true });
  fs.mkdirSync(path.join(dir, "Daily"), { recursive: true });
  fs.mkdirSync(path.join(dir, "Projects"), { recursive: true });

  fs.writeFileSync(path.join(dir, ".obsidian", "eval-clock.json"), JSON.stringify({ today }));
  fs.writeFileSync(path.join(dir, ".obsidian", "core-plugins.json"), JSON.stringify({ "daily-notes": true }));
  fs.writeFileSync(path.join(dir, ".obsidian", "daily-notes.json"), JSON.stringify({ folder: "Daily", format: "YYYY-MM-DD" }));
  fs.writeFileSync(path.join(dir, ".obsidian", "community-plugins.json"), JSON.stringify(["task-center"]));
  fs.writeFileSync(
    path.join(dir, "Projects", "Launch.md"),
    [
      "# Launch",
      "",
      "- [ ] 发布前回归检查 #work ⏳ 2026-05-15 📅 2026-05-18 [estimate:: 60m]",
      "    - [ ] 验证移动端手势 [estimate:: 30m]",
      "- [ ] 清理过期配置 #ops ⏳ 2026-05-10",
      "",
    ].join("\n"),
  );
  return dir;
}

function runObsidian(vaultDir, args, extraEnv = {}) {
  const auditPath = path.join(vaultDir, ".audit.jsonl");
  const res = spawnSync(process.execPath, [SHIM_BIN, ...args], {
    cwd: vaultDir,
    encoding: "utf8",
    env: { ...process.env, OBSIDIAN_AUDIT_LOG: auditPath, ...extraEnv },
  });
  assert.equal(res.status, 0, `expected exit 0, got ${res.status}: ${res.stderr}`);
  return res.stdout;
}

test("obsidian shim runs real task-center CLI commands with deterministic clock", () => {
  const vault = createTempVault("2026-05-15");
  try {
    assert.match(runObsidian(vault, ["plugins:enabled"]), /task-center/);

    const listJson = JSON.parse(runObsidian(vault, ["task-center:list", "status=open", "format=json"]));
    assert.equal(listJson.length, 3);

    const overdueJson = JSON.parse(runObsidian(vault, ["task-center:overdue", "format=json"]));
    assert.equal(overdueJson.length, 1);
    assert.equal(overdueJson[0].title, "清理过期配置");

    // Add task defaults to Daily/2026-05-15.md
    const addOut = runObsidian(vault, [
      "task-center:add",
      "text=编写发布说明",
      "tag=#work",
      "scheduled=明天",
      "estimate=45m",
      "key=release-notes-01",
    ]);
    assert.match(addOut, /Daily\/2026-05-15\.md:L1/);
    const dailyContent = fs.readFileSync(path.join(vault, "Daily", "2026-05-15.md"), "utf8");
    assert.match(dailyContent, /编写发布说明/);
    assert.match(dailyContent, /⏳ 2026-05-16/);
    assert.match(dailyContent, /➕ 2026-05-15/);

    // Idempotent retry with same key
    runObsidian(vault, [
      "task-center:add",
      "text=编写发布说明",
      "tag=#work",
      "scheduled=明天",
      "estimate=45m",
      "key=release-notes-01",
    ]);
    const dailyLines = fs.readFileSync(path.join(vault, "Daily", "2026-05-15.md"), "utf8").trim().split("\n");
    assert.equal(dailyLines.length, 1);

    // Identify + show + actual with if-version
    const uidOut = runObsidian(vault, ["task-center:identify", "ref=Projects/Launch.md:L3"]).trim();
    assert.match(uidOut, /^uid:/);
    const showJson = JSON.parse(runObsidian(vault, ["task-center:show", `ref=${uidOut}`, "format=json"]));
    assert.ok(showJson.version);

    const actualOut = runObsidian(vault, [
      "task-center:actual",
      `ref=${uidOut}`,
      "minutes=+25m",
      `if-version=${showJson.version}`,
    ]);
    assert.match(actualOut, /\[actual:: 25m\]/);

    // Stale if-version triggers write_conflict
    const conflictOut = runObsidian(vault, [
      "task-center:actual",
      `ref=${uidOut}`,
      "minutes=+10m",
      `if-version=${showJson.version}`,
    ]);
    assert.match(conflictOut, /^error write_conflict/m);

    // Cross-file nest
    const nestOut = runObsidian(vault, [
      "task-center:nest",
      "ref=Daily/2026-05-15.md:L1",
      `under=${uidOut}`,
    ]);
    assert.match(nestOut, /Projects\/Launch\.md:L/);

    // Query create & run
    const dsl = JSON.stringify({
      name: "Work Focus",
      view: {
        layout: {
          id: "a1",
          title: "Work Open",
          type: "list",
          when: {
            status: ["todo", "in_progress"],
            tags: { expr: "#work" },
          },
        },
      },
    });
    const qOut = runObsidian(vault, ["task-center:query-create", `dsl=${dsl}`]);
    assert.match(qOut, /^ok\s+/);
    const qList = JSON.parse(runObsidian(vault, ["task-center:query-list", "format=json"]));
    assert.ok(qList.some((v) => v.name === "Work Focus"));
  } finally {
    fs.rmSync(vault, { recursive: true, force: true });
  }
});
