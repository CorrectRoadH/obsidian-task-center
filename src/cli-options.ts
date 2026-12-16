import type { CliData, CliFlags } from "obsidian";
import { TaskWriterError } from "./writer";

const scheduledModes = ["today", "tomorrow", "week", "inbox"] as const;
export const shortcuts = [...scheduledModes, "overdue"] as const;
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
export function listOptions(input: CliData) {
  const args = { ...input };
  for (const [key, value] of Object.entries(args)) {
    if (!value.trim() || (key === "tag" && !value.replace(/[,\s]/g, ""))) invalid(`Missing value for ${key}`);
  }
  const modes = [...scheduledModes, "all"].filter(key => args[key] !== undefined);
  for (const mode of modes) {
    if (args[mode] !== "true") invalid(`Use ${mode} without a value`);
    delete args[mode];
  }
  if (args.done === "true") {
    modes.push("done");
    delete args.done;
  }
  if (modes.length > 1) invalid("Choose one list shortcut");
  const mode = modes[0];
  const bare = !mode && args.format !== "json" && Object.keys(args).every(key => key === "format" || key === "limit");
  if (mode === "all" && args.status !== undefined) invalid("Choose all or status");
  if (mode && mode !== "done" && mode !== "all") {
    const when = mode === "inbox" ? "unscheduled" : mode;
    if (args.scheduled !== undefined && args.scheduled !== when) invalid(`${mode} conflicts with scheduled`);
    args.scheduled = when;
  }
  if (bare || (mode && mode !== "all") || args.overdue === "true") {
    const status = mode === "done" ? "done" : "todo";
    if (status === "todo" && args.done !== undefined) invalid("Choose pending tasks or done=<when>");
    if (status === "done" && args.overdue === "true") invalid("Choose done or overdue");
    if (args.status && args.status !== status && !(status === "todo" && args.status === "in_progress")) {
      invalid(`Conflicting status, expected ${status}`);
    }
    args.status ??= status;
  }
  if (bare) args.limit ??= "20";
  return args;
}
