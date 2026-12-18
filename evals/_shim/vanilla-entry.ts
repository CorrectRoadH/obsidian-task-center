import fs from "node:fs";
import path from "node:path";
import { normalizePath, moment } from "obsidian";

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

function walkMarkdownPaths(vaultRoot: string, dir = vaultRoot, relBase = ""): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMarkdownPaths(vaultRoot, full, rel));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(normalizePath(rel));
    }
  }
  return out;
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

function runCoreCommand(
  vaultRoot: string,
  command: string,
  args: Record<string, string>,
): string | null {
  switch (command) {
    case "version":
      return "1.16.1";
    case "vaults":
      return path.basename(vaultRoot);
    case "plugins:enabled": {
      const enabled = readJsonIfExists<string[]>(
        path.join(vaultRoot, ".obsidian", "community-plugins.json"),
        [],
      );
      return enabled.join("\n");
    }
    case "help": {
      return [
        "Obsidian CLI",
        "",
        "Core commands:",
        "  help, version, vaults, plugins:enabled, files, read, create, append, prepend,",
        "  search, daily:read, daily:append, tasks, tags, move, rename, delete, property:set",
      ].join("\n");
    }
    case "files": {
      const folder = args.folder ? normalizePath(args.folder) : "";
      const prefix = folder ? `${folder}/` : "";
      const files = walkMarkdownPaths(vaultRoot)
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
      for (const filePath of walkMarkdownPaths(vaultRoot).sort()) {
        if (prefix && !filePath.startsWith(prefix)) continue;
        const lines = fs.readFileSync(path.join(vaultRoot, filePath), "utf8").split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(query)) {
            hits.push(`${filePath}:L${i + 1}: ${lines[i]}`);
            if (hits.length >= limit) break;
          }
        }
        if (hits.length >= limit) break;
      }
      return hits.join("\n");
    }
    case "daily:read": {
      const corePlugins = readJsonIfExists<Record<string, boolean>>(
        path.join(vaultRoot, ".obsidian", "core-plugins.json"),
        { "daily-notes": true },
      );
      if (corePlugins["daily-notes"] === false) {
        return "Error: Daily notes core plugin is disabled.";
      }
      const rel = getDailyNotePath(vaultRoot);
      const full = path.join(vaultRoot, rel);
      if (!fs.existsSync(full)) return `Error: Daily note does not exist: ${rel}`;
      return fs.readFileSync(full, "utf8");
    }
    case "daily:append": {
      const corePlugins = readJsonIfExists<Record<string, boolean>>(
        path.join(vaultRoot, ".obsidian", "core-plugins.json"),
        { "daily-notes": true },
      );
      if (corePlugins["daily-notes"] === false) {
        return "Error: Daily notes core plugin is disabled.";
      }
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
          : walkMarkdownPaths(vaultRoot).sort();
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
      for (const filePath of walkMarkdownPaths(vaultRoot)) {
        const content = fs.readFileSync(path.join(vaultRoot, filePath), "utf8");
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

function main() {
  const vaultRoot = path.resolve(process.env.OBSIDIAN_VAULT_PATH || process.cwd());
  installDeterministicClock(vaultRoot);

  const { command, args } = parseArgv(process.argv.slice(2));
  const coreOut = runCoreCommand(vaultRoot, command, args);
  if (coreOut !== null) {
    recordAudit(command, args, coreOut);
    process.stdout.write(coreOut.endsWith("\n") ? coreOut : `${coreOut}\n`);
    return;
  }

  const msg = `Command "${command}" not found. Run "obsidian help".`;
  recordAudit(command, args, `Error: ${msg}`);
  process.stdout.write(`Error: ${msg}\n`);
}

main();
