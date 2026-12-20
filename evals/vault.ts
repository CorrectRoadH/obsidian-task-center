import type { App, TFile } from "obsidian";
import { parseFileTasks } from "../src/parser.ts";
import { deriveEffectiveTasks } from "../src/task-tree.ts";
// @ts-expect-error Pure JS module shared with sandbox vault preparation
import { evalDates as rawEvalDates } from "./fixtures/shift-vault-dates.mjs";

export interface EvalDateSet {
  readonly today: string;
  readonly yesterday: string;
  readonly twoDaysAgo: string;
  readonly tomorrow: string;
  readonly dayAfterTomorrow: string;
  readonly nextMon: string;
  readonly nextTue: string;
  readonly nextWed: string;
  readonly nextThu: string;
  readonly nextFri: string;
  readonly nextWorkdays: readonly [string, string, string, string, string];
  readonly thisWeek: string;
  readonly sevenDaysStart: string;
  readonly tenDayWindowStart: string;
  readonly tenDayWindowEnd: string;
  readonly fifteenDayStart: string;
  readonly dailyNotePath: string;
  readonly weeklyReviewPath: string;
  readonly shift: (origIso: string) => string;
}

export function evalDates(todayIso: string): EvalDateSet {
  return rawEvalDates(todayIso) as EvalDateSet;
}

export interface TaskRecord {
  id: string;
  path: string;
  line: number;
  status: string;
  effectiveStatus: string;
  title: string;
  rawLine: string;
  tags: string[];
  scheduled: string | null;
  effectiveScheduled: string | null;
  deadline: string | null;
  effectiveDeadline: string | null;
  completed: string | null;
  cancelled: string | null;
  created: string | null;
  estimate_minutes: number | null;
  actual_minutes: number | null;
  parent_id: string | null;
  children_ids: string[];
}

export const LIST_ALL_TASKS_ARGS = ["task-center:list", "all", "format=json"] as const;

export const UNRELATED_VAULT_DIRS = [
  "Knowledge",
  "Reading",
  "Life",
  "People",
  "References",
  "Templates",
  "Archive",
] as const;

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
  "process.stdout.write(JSON.stringify(out));",
].join("");

export const VAULT_SNAPSHOT_SHELL_CMD = `node -e ${JSON.stringify(SNAPSHOT_SCRIPT)}`;

export function parseTasksJson(stdout: string): TaskRecord[] {
  return JSON.parse(stdout) as TaskRecord[];
}

export async function parseVaultSnapshot(res: {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}): Promise<TaskRecord[]> {
  if (res.exitCode !== 0) {
    throw new Error(`Failed to snapshot sandbox markdown files (exit ${res.exitCode}): ${res.stderr}`);
  }
  const files = JSON.parse(res.stdout) as Record<string, string>;
  const stubApp = {
    metadataCache: { getFileCache: () => null },
    vault: { cachedRead: async () => "" },
  } as unknown as App;

  const parsed = [];
  for (const relPath of Object.keys(files).sort()) {
    const content = files[relPath];
    const fakeFile = {
      path: relPath,
      stat: { ctime: 0, mtime: 0, size: content.length },
    } as unknown as TFile;
    parsed.push(...(await parseFileTasks(stubApp, fakeFile, content)));
  }

  return deriveEffectiveTasks(parsed).map((t) => ({
    id: `${t.path}:L${t.line + 1}`,
    path: t.path,
    line: t.line + 1,
    status: t.status,
    effectiveStatus: t.effectiveStatus,
    title: t.title,
    rawLine: t.rawLine,
    tags: [...t.tags],
    scheduled: t.scheduled,
    effectiveScheduled: t.effectiveScheduled,
    deadline: t.deadline,
    effectiveDeadline: t.effectiveDeadline,
    completed: t.completed,
    cancelled: t.cancelled,
    created: t.created,
    estimate_minutes: t.estimate,
    actual_minutes: t.actual,
    parent_id: t.parentLine !== null ? `${t.path}:L${t.parentLine + 1}` : null,
    children_ids: t.childrenLines.map((line) => `${t.path}:L${line + 1}`),
  }));
}

export function findTask(
  tasks: readonly TaskRecord[],
  titleSubstr: string,
  pathSubstr?: string,
): TaskRecord | undefined {
  return tasks.find(
    (t) =>
      t.title.includes(titleSubstr) &&
      (pathSubstr === undefined || t.path.includes(pathSubstr)),
  );
}

export function findTasks(
  tasks: readonly TaskRecord[],
  titleSubstr: string,
  pathSubstr?: string,
): TaskRecord[] {
  return tasks.filter(
    (t) =>
      t.title.includes(titleSubstr) &&
      (pathSubstr === undefined || t.path.includes(pathSubstr)),
  );
}
