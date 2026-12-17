import type { Sandbox } from "niceeval/sandbox";

export interface AuditEntry {
  ts: string;
  command: string;
  args: Record<string, string>;
  isError: boolean;
  outputHead: string;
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
  uid?: string | null;
  version?: string;
}

export const AUDIT_LOG_PATH = "/tmp/obsidian-cli-audit.jsonl";

/** 评估底座中纯背景噪音、归档与模板目录，常规任务操作不应改动这些目录。 */
export const UNRELATED_VAULT_DIRS = [
  "Knowledge",
  "Reading",
  "Life",
  "People",
  "References",
  "Templates",
  "Archive",
] as const;

export const TASK_CENTER_WRITE_VERBS = new Set([
  "task-center:add",
  "task-center:schedule",
  "task-center:deadline",
  "task-center:estimate",
  "task-center:actual",
  "task-center:done",
  "task-center:undone",
  "task-center:abandon",
  "task-center:drop",
  "task-center:tag",
  "task-center:rename",
  "task-center:nest",
  "task-center:identify",
  "task-center:query-create",
  "task-center:query-save",
  "task-center:query-update",
  "task-center:query-rename",
  "task-center:query-copy",
  "task-center:query-hide",
  "task-center:query-delete",
  "task-center:query-set-default",
]);

export function parseTasksJson(stdout: string): TaskRecord[] {
  return JSON.parse(stdout) as TaskRecord[];
}

export function parseAuditLog(stdout: string): AuditEntry[] {
  const entries: AuditEntry[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed) as AuditEntry);
    } catch {
      // Ignore malformed line
    }
  }
  return entries;
}

export async function readVaultTasks(sandbox: Pick<Sandbox, "runCommandOrThrow">): Promise<TaskRecord[]> {
  const res = await sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"]);
  return parseTasksJson(res.stdout);
}

export async function readAuditLog(sandbox: Pick<Sandbox, "runShell">): Promise<AuditEntry[]> {
  const res = await sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`);
  return parseAuditLog(res.stdout);
}

export function findTask(tasks: readonly TaskRecord[], titleSubstr: string, pathSubstr?: string): TaskRecord | undefined {
  return tasks.find(
    (t) =>
      t.title.includes(titleSubstr) &&
      (pathSubstr === undefined || t.path.includes(pathSubstr)),
  );
}

export function findTasks(tasks: readonly TaskRecord[], titleSubstr: string, pathSubstr?: string): TaskRecord[] {
  return tasks.filter(
    (t) =>
      t.title.includes(titleSubstr) &&
      (pathSubstr === undefined || t.path.includes(pathSubstr)),
  );
}

export function countTaskCenterCommands(audit: readonly AuditEntry[], prefix = "task-center:"): number {
  return audit.filter((e) => e.command.startsWith(prefix)).length;
}

export function usedCommand(audit: readonly AuditEntry[], command: string): boolean {
  return audit.some((e) => e.command === command);
}
