import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHIM_BIN = path.join(__dirname, "dist", "obsidian.mjs");
const VANILLA_SHIM_BIN = path.join(__dirname, "dist", "obsidian-vanilla.mjs");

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

    // Deleting a builtin view stays deleted across CLI invocations
    const delOut = runObsidian(vault, ["task-center:query-delete", "id=preset-dropped"]);
    assert.match(delOut, /^ok\s+/);
    const qListAfterDel = JSON.parse(runObsidian(vault, ["task-center:query-list", "hidden=true", "format=json"]));
    assert.equal(qListAfterDel.some((v) => v.id === "preset-dropped"), false);
  } finally {
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("eval vault fixture invariants hold under the real task-center CLI", () => {
  const fixtureDir = path.resolve(__dirname, "..", "fixtures", "vault");
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "tc-fixture-check-"));
  fs.cpSync(fixtureDir, tmpVault, { recursive: true });
  try {
    const mdFiles = JSON.parse(runObsidian(tmpVault, ["files", "format=json"]));
    assert.ok(mdFiles.length >= 100, `expected >= 100 markdown notes, got ${mdFiles.length}`);

    const meetings = JSON.parse(runObsidian(tmpVault, ["files", "folder=Meetings", "format=json"]));
    assert.equal(meetings.length, 8);

    const allTasks = JSON.parse(runObsidian(tmpVault, ["task-center:list", "all", "format=json"]));
    const openTasks = JSON.parse(runObsidian(tmpVault, ["task-center:list", "status=open", "format=json"]));
    const defaultList = JSON.parse(runObsidian(tmpVault, ["task-center:list", "format=json"]));

    assert.ok(allTasks.length >= 180, `expected >= 180 total tasks, got ${allTasks.length}`);
    assert.ok(openTasks.length >= 80, `expected >= 80 open tasks, got ${openTasks.length}`);
    assert.equal(defaultList.length, 20, "default list must trigger 20-item truncation");

    // Fenced codeblock fake tasks in Knowledge/ must not be parsed
    assert.equal(
      allTasks.some((t) => t.path.startsWith("Knowledge/") || t.path.startsWith("Reading/") || t.path.startsWith("Life/")),
      false,
      "background non-task folders must yield zero parsed tasks",
    );

    // Overdue ground truth
    const overdueWork = JSON.parse(runObsidian(tmpVault, ["task-center:list", "overdue", "tag=#work", "format=json"]));
    assert.equal(overdueWork.length, 4);
    const overduePersonal = JSON.parse(runObsidian(tmpVault, ["task-center:list", "overdue", "tag=#personal", "format=json"]));
    assert.equal(overduePersonal.length, 3);

    // #ops open count > 20 and includes callout task
    const openOps = JSON.parse(runObsidian(tmpVault, ["task-center:list", "status=open", "tag=#ops", "format=json"]));
    assert.equal(openOps.length, 24);
    assert.ok(openOps.some((t) => t.title.includes("验证泛域名证书轮换告警") && t.path === "Projects/Billing-Sync.md"));

    // Cross-bullet subtask parent linkage
    const alertChild = allTasks.find((t) => t.title.includes("补齐告警静默回归用例"));
    const alertParent = allTasks.find((t) => t.title.includes("升级告警路由规则"));
    assert.ok(alertChild && alertParent);
    assert.equal(alertChild.parent_id, alertParent.id);

    // Unscheduled active #mobile tasks across 3 files
    const unschedMobile = JSON.parse(
      runObsidian(tmpVault, ["task-center:list", "status=open", "scheduled=unscheduled", "tag=#mobile", "format=json"]),
    );
    assert.equal(unschedMobile.length, 3);
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test("historical release shims and skills build cleanly and preserve versioned CLI behavior", () => {
  const fixtureDir = path.resolve(__dirname, "..", "fixtures", "vault");
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "tc-versions-check-"));
  fs.cpSync(fixtureDir, tmpVault, { recursive: true });
  try {
    const runVersion = (version, args) => {
      const bin = path.join(__dirname, "dist", "versions", version, "obsidian.mjs");
      const skillFile = path.join(__dirname, "dist", "versions", version, "skills", "obsidian-task-center", "SKILL.md");
      assert.ok(fs.existsSync(bin), `missing built shim for ${version}: ${bin}`);
      assert.ok(fs.existsSync(skillFile), `missing extracted skill for ${version}: ${skillFile}`);
      const auditPath = path.join(tmpVault, `.audit-${version}.jsonl`);
      const res = spawnSync(process.execPath, [bin, ...args], {
        cwd: tmpVault,
        encoding: "utf8",
        env: { ...process.env, OBSIDIAN_AUDIT_LOG: auditPath },
      });
      assert.equal(res.status, 0, `${version} exited ${res.status}: ${res.stderr}`);
      return res.stdout;
    };

    const help111 = runVersion("1.11.0", ["task-center"]);
    assert.doesNotMatch(help111, /task-center:today/);
    assert.doesNotMatch(help111, /effectiveStatus/);

    const help200 = runVersion("2.0.0", ["task-center"]);
    assert.match(help200, /task-center:today/);
    assert.match(help200, /status=open/);
    assert.doesNotMatch(help200, /effectiveStatus/);

    const help230 = runVersion("2.3.0", ["task-center"]);
    assert.match(help230, /effectiveStatus/);
    assert.match(help230, /if-version/);

    const help240 = runVersion("2.4.0", ["task-center"]);
    assert.match(help240, /effectiveStatus/);
    const all240 = JSON.parse(runVersion("2.4.0", ["task-center:list", "all", "format=json"]));
    const child240 = all240.find((t) => t.title.includes("补齐告警静默回归用例"));
    const parent240 = all240.find((t) => t.title.includes("升级告警路由规则"));
    assert.ok(child240 && parent240);
    assert.equal(child240.parent_id, parent240.id);
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test("vanilla obsidian shim exposes core CLI only and omits task-center completely", () => {
  const vault = createTempVault("2026-05-15");
  try {
    fs.rmSync(path.join(vault, ".obsidian", "plugins", "task-center"), { recursive: true, force: true });
    fs.writeFileSync(path.join(vault, ".obsidian", "community-plugins.json"), "[]\n");

    const runVanilla = (args) => {
      const auditPath = path.join(vault, ".audit-vanilla.jsonl");
      const res = spawnSync(process.execPath, [VANILLA_SHIM_BIN, ...args], {
        cwd: vault,
        encoding: "utf8",
        env: { ...process.env, OBSIDIAN_AUDIT_LOG: auditPath },
      });
      assert.equal(res.status, 0, `expected exit 0, got ${res.status}: ${res.stderr}`);
      return res.stdout;
    };

    const help = runVanilla(["help"]);
    assert.match(help, /Core commands:/);
    assert.doesNotMatch(help, /task-center/);

    const enabled = runVanilla(["plugins:enabled"]).trim();
    assert.equal(enabled, "");

    const tasksOut = runVanilla(["tasks", "todo"]);
    assert.match(tasksOut, /Projects\/Launch\.md:L3/);

    const missing = runVanilla(["task-center:list"]);
    assert.match(missing, /Command "task-center:list" not found/);
  } finally {
    fs.rmSync(vault, { recursive: true, force: true });
  }
});
