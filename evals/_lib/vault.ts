export interface VaultSetupOptions {
  today?: string;
  dailyNotesEnabled?: boolean;
  dailyNotesFolder?: string;
  dailyNotesFormat?: string;
  taskFormatFlavor?: "tasks" | "dataview";
  weekStartsOn?: 0 | 1;
  extraSettings?: Record<string, unknown>;
  files: Record<string, string>;
}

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

export function buildVaultFiles(opts: VaultSetupOptions): Record<string, string> {
  const today = opts.today ?? "2026-05-15";
  const dailyEnabled = opts.dailyNotesEnabled ?? true;
  const dailyFolder = opts.dailyNotesFolder ?? "Daily";
  const dailyFormat = opts.dailyNotesFormat ?? "YYYY-MM-DD";

  const tcSettings: Record<string, unknown> = {
    taskFormatFlavor: opts.taskFormatFlavor ?? "tasks",
    weekStartsOn: opts.weekStartsOn ?? 1,
    stampCreated: true,
    ...opts.extraSettings,
  };

  return {
    ".obsidian/eval-clock.json": JSON.stringify({ today }, null, 2) + "\n",
    ".obsidian/core-plugins.json": JSON.stringify({ "daily-notes": dailyEnabled }, null, 2) + "\n",
    ".obsidian/daily-notes.json": JSON.stringify({ folder: dailyFolder, format: dailyFormat }, null, 2) + "\n",
    ".obsidian/community-plugins.json": JSON.stringify(["task-center"], null, 2) + "\n",
    ".obsidian/plugins/task-center/data.json": JSON.stringify(tcSettings, null, 2) + "\n",
    ...opts.files,
  };
}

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

export function findTask(tasks: TaskRecord[], titleSubstr: string, pathSubstr?: string): TaskRecord | undefined {
  return tasks.find(
    (t) =>
      t.title.includes(titleSubstr) &&
      (pathSubstr === undefined || t.path.includes(pathSubstr)),
  );
}

export function countTaskCenterCommands(audit: AuditEntry[], prefix = "task-center:"): number {
  return audit.filter((e) => e.command.startsWith(prefix)).length;
}

export function usedCommand(audit: AuditEntry[], command: string): boolean {
  return audit.some((e) => e.command === command);
}
