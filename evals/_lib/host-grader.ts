import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseTasksJson, type TaskRecord } from "./vault.ts";

function resolveHostShimPath(): string {
  const candidates = [
    ...(typeof __dirname === "string"
      ? [path.resolve(__dirname, "..", "_shim", "dist", "obsidian.mjs")]
      : []),
    path.resolve(process.cwd(), "evals", "_shim", "dist", "obsidian.mjs"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Could not locate host obsidian shim in: ${candidates.join(", ")}`);
}

const SNAPSHOT_SCRIPT = [
  "const fs=require('fs'),path=require('path');",
  "const out={};",
  "function walk(dir,base){",
  "  for(const e of fs.readdirSync(dir,{withFileTypes:true})){",
  "    if(e.name.startsWith('.')) continue;",
  "    const rel=base?base+'/'+e.name:e.name;",
  "    const full=path.join(dir,e.name);",
  "    if(e.isDirectory()) walk(full,rel);",
  "    else if(e.isFile()&&e.name.endsWith('.md')) out[rel]=fs.readFileSync(full,'utf8');",
  "  }",
  "}",
  "walk(process.cwd(),'');",
  "for(const cfg of ['.obsidian/eval-clock.json','.obsidian/daily-notes.json','.obsidian/core-plugins.json','.obsidian/plugins/task-center/data.json']){",
  "  if(fs.existsSync(cfg)) out[cfg]=fs.readFileSync(cfg,'utf8');",
  "}",
  "process.stdout.write(JSON.stringify(out));",
].join("");

/**
 * 在 eval 的 `test(t)` 中直接传给 `t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD)`，
 * 避免把 `t.sandbox` 传给外部函数导致 NiceEval 触发 `dynamic-module-unresolved`。
 */
export const VAULT_SNAPSHOT_SHELL_CMD = `node -e ${JSON.stringify(SNAPSHOT_SCRIPT)}`;

/**
 * 宿主侧任务解析器（纯函数）：接收 `t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD)` 的返回结果，
 * 在宿主临时目录中调用 `obsidian.mjs task-center:list all format=json` 统一解析为 TaskRecord[]。
 *
 * 无论是原始 Obsidian 对照组（沙箱内无 task-center）还是安装插件的实验组，
 * 都使用完全同一套解析器判分，且不会向对照组沙箱泄漏任何插件信息。
 */
export function parseVaultSnapshotHost(res: {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}): TaskRecord[] {
  if (res.exitCode !== 0) {
    throw new Error(`Failed to snapshot sandbox markdown files (exit ${res.exitCode}): ${res.stderr}`);
  }
  const files = JSON.parse(res.stdout) as Record<string, string>;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-host-grade-"));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(tmpDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, "utf8");
    }
    const stdout = execFileSync(
      process.execPath,
      [resolveHostShimPath(), "task-center:list", "all", "format=json"],
      {
        cwd: tmpDir,
        env: {
          ...process.env,
          OBSIDIAN_VAULT_PATH: tmpDir,
          OBSIDIAN_AUDIT_LOG: path.join(tmpDir, ".grader-audit.jsonl"),
        },
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    return parseTasksJson(stdout);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
