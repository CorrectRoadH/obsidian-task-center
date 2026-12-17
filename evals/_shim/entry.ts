import fs from "node:fs";
import path from "node:path";
import { TFile, TFolder, normalizePath, moment } from "obsidian";
import { TaskCache } from "../../src/cache";
import { TaskCenterApi } from "../../src/api";
import { TaskCli } from "../../src/cli-handlers";
import { DEFAULT_SETTINGS, type TaskCenterSettings } from "../../src/types";
import { ensureBuiltinQueryPresets } from "../../src/saved-views";

interface CliHandlerEntry {
  command: string;
  description: string;
  flags: Record<string, { value?: string; description?: string; required?: boolean }>;
  handler: (args: Record<string, string>) => Promise<string> | string;
}

function installDeterministicClock(vaultRoot: string): void {
  let today = process.env.OBSIDIAN_EVAL_TODAY?.trim();
  if (!today) {
    const clockPath = path.join(vaultRoot, ".obsidian", "eval-clock.json");
    if (fs.existsSync(clockPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(clockPath, "utf8")) as { today?: string };
        if (typeof parsed.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.today)) {
          today = parsed.today;
        }
      } catch {
        // Ignore malformed clock file
      }
    }
  }
  if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return;

  const [y, m, d] = today.split("-").map((x) => Number.parseInt(x, 10));
  const RealDate = globalThis.Date;
  const fixedMs = new RealDate(y, m - 1, d, 12, 0, 0, 0).getTime();

  class FixedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixedMs);
      } else {
        // @ts-expect-error Forwarding variadic Date constructor args
        super(...args);
      }
    }
    static override now(): number {
      return fixedMs;
    }
  }
  globalThis.Date = FixedDate as DateConstructor;
}

function readJsonIfExists<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function createFsApp(vaultRoot: string) {
  const toDisk = (rel: string): string => path.join(vaultRoot, normalizePath(rel));

  const makeTFile = (rel: string): TFile => {
    const normalized = normalizePath(rel);
    const full = toDisk(normalized);
    const st = fs.statSync(full);
    return new TFile(normalized, {
      ctime: st.ctimeMs,
      mtime: st.mtimeMs,
      size: st.size,
    });
  };

  const walkMarkdown = (dir: string, relBase = ""): TFile[] => {
    const out: TFile[] = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...walkMarkdown(full, rel));
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        out.push(makeTFile(rel));
      }
    }
    return out;
  };

  const vault = {
    adapter: {
      getBasePath: () => vaultRoot,
    },
    getMarkdownFiles(): TFile[] {
      return walkMarkdown(vaultRoot);
    },
    getAbstractFileByPath(rel: string): TFile | TFolder | null {
      const normalized = normalizePath(rel);
      if (!normalized) return new TFolder("");
      const full = toDisk(normalized);
      if (!fs.existsSync(full)) return null;
      const st = fs.statSync(full);
      if (st.isDirectory()) return new TFolder(normalized);
      if (st.isFile()) return makeTFile(normalized);
      return null;
    },
    async read(file: TFile): Promise<string> {
      return fs.readFileSync(toDisk(file.path), "utf8");
    },
    async cachedRead(file: TFile): Promise<string> {
      return fs.readFileSync(toDisk(file.path), "utf8");
    },
    async create(rel: string, data: string): Promise<TFile> {
      const normalized = normalizePath(rel);
      const full = toDisk(normalized);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, data, "utf8");
      return makeTFile(normalized);
    },
    async createFolder(rel: string): Promise<void> {
      const normalized = normalizePath(rel);
      if (!normalized) return;
      fs.mkdirSync(toDisk(normalized), { recursive: true });
    },
    async modify(file: TFile, data: string): Promise<void> {
      const full = toDisk(file.path);
      fs.writeFileSync(full, data, "utf8");
      const st = fs.statSync(full);
      file.stat = { ctime: st.ctimeMs, mtime: st.mtimeMs, size: st.size };
    },
    async process(file: TFile, fn: (data: string) => string): Promise<string> {
      const full = toDisk(file.path);
      const before = fs.readFileSync(full, "utf8");
      const after = fn(before);
      if (after !== before) {
        fs.writeFileSync(full, after, "utf8");
        const st = fs.statSync(full);
        file.stat = { ctime: st.ctimeMs, mtime: st.mtimeMs, size: st.size };
      }
      return after;
    },
    async delete(file: TFile): Promise<void> {
      const full = toDisk(file.path);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    },
    async rename(file: TFile, newPath: string): Promise<void> {
      const normalized = normalizePath(newPath);
      const fullNew = toDisk(normalized);
      fs.mkdirSync(path.dirname(fullNew), { recursive: true });
      fs.renameSync(toDisk(file.path), fullNew);
      file.path = normalized;
    },
    on() {
      return {};
    },
  };

  const metadataCache = {
    getCachedFiles(): string[] {
      return vault.getMarkdownFiles().map((f) => f.path);
    },
    getCache(): null {
      return null;
    },
    getFileCache(): null {
      return null;
    },
    on() {
      return {};
    },
  };

  const corePlugins = readJsonIfExists<Record<string, boolean>>(
    path.join(vaultRoot, ".obsidian", "core-plugins.json"),
    { "daily-notes": true },
  );
  const dailyNotesOpts = readJsonIfExists<{ folder?: string; format?: string; template?: string }>(
    path.join(vaultRoot, ".obsidian", "daily-notes.json"),
    { folder: "Daily", format: "YYYY-MM-DD" },
  );

  const internalPlugins = {
    plugins: {
      "daily-notes": {
        enabled: corePlugins["daily-notes"] !== false,
        instance: {
          options: dailyNotesOpts,
        },
      },
    },
  };

  const localStoragePath = path.join(vaultRoot, ".obsidian", "plugins", "task-center", ".local-storage.json");

  return {
    vault,
    metadataCache,
    internalPlugins,
    loadLocalStorage(key: string): unknown {
      const store = readJsonIfExists<Record<string, unknown>>(localStoragePath, {});
      return store[key] ?? null;
    },
    saveLocalStorage(key: string, value: unknown): void {
      const store = readJsonIfExists<Record<string, unknown>>(localStoragePath, {});
      if (value === null || value === undefined) {
        delete store[key];
      } else {
        store[key] = value;
      }
      fs.mkdirSync(path.dirname(localStoragePath), { recursive: true });
      fs.writeFileSync(localStoragePath, JSON.stringify(store, null, 2) + "\n", "utf8");
    },
    workspace: {
      onLayoutReady(cb: () => void) {
        cb();
      },
    },
  };
}

function unescapeObsidianContent(raw: string): string {
  return raw.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}

function resolveNotePath(vaultRoot: string, args: Record<string, string>): string | null {
  if (args.path) return normalizePath(args.path);
  if (args.file) {
    const target = args.file;
    const direct = target.endsWith(".md") ? target : `${target}.md`;
    if (fs.existsSync(path.join(vaultRoot, direct))) return normalizePath(direct);
    const walk = (dir: string, relBase = ""): string | null => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const hit = walk(full, rel);
          if (hit) return hit;
        } else if (entry.isFile()) {
          if (entry.name === target || entry.name === direct || entry.name.replace(/\.md$/, "") === target) {
            return rel;
          }
        }
      }
      return null;
    };
    return walk(vaultRoot);
  }
  return null;
}

function getDailyNotePath(vaultRoot: string): string {
  const dn = readJsonIfExists<{ folder?: string; format?: string }>(
    path.join(vaultRoot, ".obsidian", "daily-notes.json"),
    { folder: "Daily", format: "YYYY-MM-DD" },
  );
  const folder = (dn.folder ?? "Daily").replace(/\/+$/, "");
  const name = moment().format(dn.format || "YYYY-MM-DD");
  return folder ? `${folder}/${name}.md` : `${name}.md`;
}

function recordAudit(command: string, args: Record<string, string>, output: string): void {
  const auditPath = process.env.OBSIDIAN_AUDIT_LOG || "/tmp/obsidian-cli-audit.jsonl";
  try {
    const firstLine = output.split("\n")[0] ?? "";
    const entry = {
      ts: new Date().toISOString(),
      command,
      args,
      isError: firstLine.startsWith("error ") || firstLine.startsWith("Error:"),
      outputHead: firstLine.slice(0, 200),
    };
    fs.appendFileSync(auditPath, JSON.stringify(entry) + "\n", "utf8");
  } catch {
    // Best effort only
  }
}

function parseArgv(argv: string[]): { vault?: string; command: string; args: Record<string, string> } {
  const tokens = [...argv];
  let vault: string | undefined;
  if (tokens[0]?.startsWith("vault=")) {
    vault = tokens.shift()!.slice("vault=".length);
  }
  const command = tokens.shift() ?? "help";
  const args: Record<string, string> = {};
  for (const tok of tokens) {
    if (tok === "--json") {
      if (!args.format) args.format = "json";
      continue;
    }
    if (tok === "--copy" || tok === "--md" || tok === "--tsv" || tok === "--csv") {
      continue;
    }
    const eq = tok.indexOf("=");
    if (eq > 0) {
      args[tok.slice(0, eq)] = tok.slice(eq + 1);
    } else if (tok.startsWith("--")) {
      args[tok.slice(2)] = "true";
    } else {
      args[tok] = "true";
    }
  }
  return { vault, command, args };
}

async function runCoreCommand(
  vaultRoot: string,
  command: string,
  args: Record<string, string>,
  pluginCommands: Map<string, CliHandlerEntry>,
): Promise<string | null> {
  const app = createFsApp(vaultRoot);

  switch (command) {
    case "version":
      return "1.16.1 (task-center eval shim)";
    case "vaults":
      return path.basename(vaultRoot);
    case "plugins:enabled": {
      const enabled = readJsonIfExists<string[]>(
        path.join(vaultRoot, ".obsidian", "community-plugins.json"),
        ["task-center"],
      );
      return enabled.join("\n");
    }
    case "help": {
      const lines = [
        "Obsidian CLI (Task Center Eval Environment)",
        "",
        "Core commands:",
        "  help, version, vaults, plugins:enabled, files, read, create, append, prepend,",
        "  search, daily:read, daily:append, tasks, tags, move, rename, delete, property:set",
        "",
        "Plugin commands (task-center):",
        ...Array.from(pluginCommands.values()).map((c) => `  ${c.command} — ${c.description}`),
      ];
      return lines.join("\n");
    }
    case "files": {
      const folder = args.folder ? normalizePath(args.folder) : "";
      const prefix = folder ? `${folder}/` : "";
      const files = app.vault
        .getMarkdownFiles()
        .map((f) => f.path)
        .filter((p) => !prefix || p.startsWith(prefix))
        .sort();
      if (args.total === "true") return String(files.length);
      if (args.format === "json") return JSON.stringify(files, null, 2);
      return files.join("\n");
    }
    case "read": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel) return "Error: File not found.";
      return fs.readFileSync(path.join(vaultRoot, rel), "utf8");
    }
    case "create": {
      const rawName = args.path ?? args.name;
      if (!rawName) return "Error: Missing path or name.";
      const rel = normalizePath(rawName.includes(".") ? rawName : `${rawName}.md`);
      const full = path.join(vaultRoot, rel);
      if (fs.existsSync(full) && args.overwrite !== "true") {
        return `Error: File already exists: ${rel}`;
      }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, unescapeObsidianContent(args.content ?? ""), "utf8");
      return `Created ${rel}`;
    }
    case "append": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel) return "Error: File not found.";
      const full = path.join(vaultRoot, rel);
      const existing = fs.readFileSync(full, "utf8");
      const text = unescapeObsidianContent(args.content ?? "");
      const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
      fs.writeFileSync(full, `${existing}${sep}${text}\n`, "utf8");
      return `Appended to ${rel}`;
    }
    case "prepend": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel) return "Error: File not found.";
      const full = path.join(vaultRoot, rel);
      const existing = fs.readFileSync(full, "utf8");
      const text = unescapeObsidianContent(args.content ?? "");
      fs.writeFileSync(full, `${text}\n${existing}`, "utf8");
      return `Prepended to ${rel}`;
    }
    case "search": {
      const query = (args.query ?? "").toLowerCase();
      if (!query) return "Error: Missing query.";
      const folder = args.path ? normalizePath(args.path) : args.folder ? normalizePath(args.folder) : "";
      const prefix = folder ? `${folder}/` : "";
      const limit = args.limit ? Number.parseInt(args.limit, 10) : 50;
      const hits: string[] = [];
      for (const file of app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path))) {
        if (prefix && !file.path.startsWith(prefix)) continue;
        const lines = fs.readFileSync(path.join(vaultRoot, file.path), "utf8").split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(query)) {
            hits.push(`${file.path}:L${i + 1}: ${lines[i]}`);
            if (hits.length >= limit) break;
          }
        }
        if (hits.length >= limit) break;
      }
      return hits.join("\n");
    }
    case "daily:read": {
      const rel = getDailyNotePath(vaultRoot);
      const full = path.join(vaultRoot, rel);
      if (!fs.existsSync(full)) return `Error: Daily note does not exist: ${rel}`;
      return fs.readFileSync(full, "utf8");
    }
    case "daily:append": {
      const rel = getDailyNotePath(vaultRoot);
      const full = path.join(vaultRoot, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const existing = fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
      const text = unescapeObsidianContent(args.content ?? "");
      const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
      fs.writeFileSync(full, `${existing}${sep}${text}\n`, "utf8");
      return `Appended to ${rel}`;
    }
    case "tasks": {
      const files =
        args.daily === "true"
          ? [getDailyNotePath(vaultRoot)].filter((p) => fs.existsSync(path.join(vaultRoot, p)))
          : app.vault.getMarkdownFiles().map((f) => f.path).sort();
      const rows: string[] = [];
      for (const rel of files) {
        const lines = fs.readFileSync(path.join(vaultRoot, rel), "utf8").split("\n");
        lines.forEach((line, idx) => {
          const m = line.match(/^\s*-\s+\[(.)\]\s+(.*)$/);
          if (!m) return;
          const box = m[1];
          if (args.todo === "true" && box !== " ") return;
          if (args.done === "true" && box !== "x" && box !== "X") return;
          rows.push(`${rel}:L${idx + 1} ${line.trim()}`);
        });
      }
      if (args.total === "true") return String(rows.length);
      if (args.format === "json") return JSON.stringify(rows, null, 2);
      return rows.join("\n");
    }
    case "tags": {
      const counts = new Map<string, number>();
      for (const file of app.vault.getMarkdownFiles()) {
        const content = fs.readFileSync(path.join(vaultRoot, file.path), "utf8");
        for (const m of content.matchAll(/(?:^|\s)(#[\p{L}\p{N}_/-]+)/gu)) {
          counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
        }
      }
      const entries = Array.from(counts.entries()).sort((a, b) =>
        args.sort === "count" ? b[1] - a[1] || a[0].localeCompare(b[0]) : a[0].localeCompare(b[0]),
      );
      return entries.map(([tag, n]) => (args.counts === "true" ? `${tag}\t${n}` : tag)).join("\n");
    }
    case "move": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel || !args.to) return "Error: Missing path or to.";
      const to = normalizePath(args.to);
      const dest = to.endsWith(".md") ? to : `${to}/${path.basename(rel)}`;
      const fullDest = path.join(vaultRoot, dest);
      fs.mkdirSync(path.dirname(fullDest), { recursive: true });
      fs.renameSync(path.join(vaultRoot, rel), fullDest);
      return `Moved ${rel} -> ${dest}`;
    }
    case "rename": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel || !args.name) return "Error: Missing path or name.";
      const newName = args.name.includes(".") ? args.name : `${args.name}.md`;
      const dest = path.posix.join(path.posix.dirname(rel), newName);
      fs.renameSync(path.join(vaultRoot, rel), path.join(vaultRoot, dest));
      return `Renamed ${rel} -> ${dest}`;
    }
    case "delete": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel) return "Error: File not found.";
      fs.unlinkSync(path.join(vaultRoot, rel));
      return `Deleted ${rel}`;
    }
    case "property:set": {
      const rel = resolveNotePath(vaultRoot, args);
      if (!rel || !args.name || args.value === undefined) return "Error: Missing file/path, name, or value.";
      const full = path.join(vaultRoot, rel);
      const raw = fs.readFileSync(full, "utf8");
      const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?/);
      if (fmMatch) {
        const lines = fmMatch[1].split("\n");
        const idx = lines.findIndex((l) => l.startsWith(`${args.name}:`));
        if (idx >= 0) lines[idx] = `${args.name}: ${args.value}`;
        else lines.push(`${args.name}: ${args.value}`);
        const updated = `---\n${lines.join("\n")}\n---\n${raw.slice(fmMatch[0].length)}`;
        fs.writeFileSync(full, updated, "utf8");
      } else {
        fs.writeFileSync(full, `---\n${args.name}: ${args.value}\n---\n${raw}`, "utf8");
      }
      return `Set ${args.name}=${args.value} on ${rel}`;
    }
    default:
      return null;
  }
}

async function main() {
  const vaultRoot = path.resolve(process.env.OBSIDIAN_VAULT_PATH || process.cwd());
  installDeterministicClock(vaultRoot);

  const { command, args } = parseArgv(process.argv.slice(2));
  const app = createFsApp(vaultRoot);

  const settingsPath = path.join(vaultRoot, ".obsidian", "plugins", "task-center", "data.json");
  const saved = readJsonIfExists<Partial<TaskCenterSettings>>(settingsPath, {});
  const settings: TaskCenterSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
  };
  settings.queryPresets = ensureBuiltinQueryPresets(
    settings.queryPresets,
    {},
    settings.deletedBuiltinIds,
  );

  const cache = new TaskCache(app as never);
  const api = new TaskCenterApi(app as never, cache, () => ({
    taskFormatFlavor: settings.taskFormatFlavor,
    weekStartsOn: settings.weekStartsOn,
  }));

  const pluginCommands = new Map<string, CliHandlerEntry>();
  const host = {
    app,
    settings,
    cache,
    api,
    registerCliHandler(
      cmd: string,
      description: string,
      flags: Record<string, { value?: string; description?: string; required?: boolean }>,
      handler: (a: Record<string, string>) => Promise<string> | string,
    ) {
      pluginCommands.set(cmd, { command: cmd, description, flags, handler });
    },
    async saveSettings() {
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
      fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n", "utf8");
    },
    async refreshOpenViews() {
      // No GUI in CLI shim
    },
  };

  const cli = new TaskCli(host as never);
  cli.registerAllCliHandlers();

  const pluginEntry = pluginCommands.get(command);
  if (pluginEntry) {
    const out = await pluginEntry.handler(args);
    recordAudit(command, args, out);
    process.stdout.write(out.endsWith("\n") ? out : `${out}\n`);
    return;
  }

  const coreOut = await runCoreCommand(vaultRoot, command, args, pluginCommands);
  if (coreOut !== null) {
    recordAudit(command, args, coreOut);
    process.stdout.write(coreOut.endsWith("\n") ? coreOut : `${coreOut}\n`);
    return;
  }

  const msg = `Command "${command}" not found. Run "obsidian help" or "obsidian task-center".`;
  recordAudit(command, args, `Error: ${msg}`);
  process.stdout.write(`Error: ${msg}\n`);
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${msg}\n`);
  process.exit(1);
});
