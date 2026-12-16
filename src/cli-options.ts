import type { CliData, CliFlags } from "obsidian";
import type { ListFilters } from "./query/reports";
import { TaskWriterError } from "./writer";

export const shortcutDescriptions = {
  today: "Due or scheduled today, excluding overdue tasks",
  tomorrow: "Open tasks scheduled tomorrow",
  week: "Open tasks scheduled this week",
  inbox: "Unscheduled tasks outside today's and overdue groups",
  overdue: "Past scheduled date or deadline",
};
export const shortcuts = Object.keys(shortcutDescriptions) as (keyof typeof shortcutDescriptions)[];
export const listStatuses = ["open", "todo", "in_progress", "done", "dropped", "cancelled", "custom"] as const;
export const outputFlags = {
  limit: { value: "<n>", description: "Maximum results (positive integer)" },
  format: { value: "text|compact|json", description: "Output format (default: text)" },
};

function invalid(message: string): never {
  throw new TaskWriterError("invalid_arg", message);
}

// Suggest one insertion, deletion, substitution or adjacent transposition.
function similar(key: string, candidate: string): boolean {
  if (Math.abs(key.length - candidate.length) > 1) return false;
  let i = 0;
  while (i < key.length && key[i] === candidate[i]) i++;
  if (key.length > candidate.length) return key.slice(i + 1) === candidate.slice(i);
  if (key.length < candidate.length) return key.slice(i) === candidate.slice(i + 1);
  return key.slice(i + 1) === candidate.slice(i + 1) ||
    (key[i] === candidate[i + 1] && key[i + 1] === candidate[i] && key.slice(i + 2) === candidate.slice(i + 2));
}

export function validateOptions(command: string, flags: CliFlags, args: CliData) {
  for (const key of Object.keys(args)) {
    if (!Object.prototype.hasOwnProperty.call(flags, key)) {
      const match = Object.keys(flags).find(name => similar(key, name));
      invalid(`Unknown argument "${key}". ${match ? `Did you mean ${match}?` : `Run obsidian help ${command}`}`);
    }
    if (key === "format" && !flags.format?.value?.split("|").includes(args[key])) {
      invalid(`format=${flags.format?.value}`);
    }
  }
}

// @concord-code
// @concord-implements docs/feature/task-cli/use-case/daily.md
export function listOptions(args: CliData) {
  for (const [key, value] of Object.entries(args)) {
    if (!value.trim() || (key === "tag" && !value.replace(/[,\s]/g, ""))) invalid(`Missing value for ${key}`);
  }
  const bare = Object.keys(args).every(key => key === "format" || key === "limit");
  const modes = shortcuts.filter(key => args[key] !== undefined && !(key === "overdue" && args[key] === "false"));
  for (const key of modes) {
    if (args[key] !== "true") invalid(`Use ${key} without a value`);
  }
  if (modes.length > 1) invalid("Choose one list shortcut");
  const mode = modes[0];
  const filters: ListFilters = {};
  if (mode === "tomorrow" || mode === "week") {
    if (args.scheduled && args.scheduled !== mode) invalid(`${mode} conflicts with scheduled`);
    filters.scheduled = mode;
  } else {
    if (mode && args.scheduled) invalid("Choose a daily group or scheduled=<when>");
    if (mode) filters.bucket = mode;
    if (args.scheduled) filters.scheduled = args.scheduled;
  }
  if (args.all !== undefined && args.all !== "true") invalid("Use all without a value");
  if (args.all && (args.status || mode || args.done)) invalid("Choose all or a status or group");
  if (args.done && args.status && args.status !== "done") invalid("done requires completed tasks");
  if (args.done === "unscheduled") invalid("Use scheduled=unscheduled");
  if (args.done && args.done !== "true") filters.done = args.done;
  const status = args.status ?? (args.done ? "done" : "open");
  const scope = listStatuses.find(value => value === status);
  if (!scope) invalid(`status=${listStatuses.join("|")}`);
  if (mode || args["past-deadline"] === "true") {
    if (args.all || (scope !== "open" && scope !== "todo" && scope !== "in_progress")) {
      invalid("Daily groups and past-deadline require open tasks");
    }
    filters.openOnly = true;
  }
  filters.scope = args.all ? "all" : scope;
  return { filters, limit: args.limit ?? (bare ? "20" : undefined) };
}
