import type { TaskFormatFlavor } from "./types";

const escapeRegExp = (text: string) => text.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

// US-407: Obsidian resolves `^id` only at the end of the line, so new tokens go before it.
export function appendToken(line: string, token: string): string {
  const blockId = /\s+\^[a-zA-Z0-9_-]+\s*$/.exec(line);
  const body = blockId ? line.slice(0, blockId.index) : line;
  return `${body.trimEnd()} ${token}${blockId?.[0] ?? ""}`;
}

// Inject or replace an emoji+date field (⏳ / 📅 / ✅ / 🛫 / ❌ / ➕).
// A single existing date changes in place. Duplicates (manual edits) are
// removed and one fresh date goes before any trailing Dataview inline field.
export function setEmojiDate(line: string, emoji: string, date: string | null): string {
  const re = new RegExp(`(\\s*${escapeRegExp(emoji)}\\s*)\\d{4}-\\d{2}-\\d{2}`, "g");
  if (date !== null && line.match(re)?.length === 1) return line.replace(re, (_match, prefix: string) => prefix + date);
  const stripped = line.replace(re, "");
  if (date === null) return stripped;
  const token = `${emoji} ${date}`;
  const trailingIdx = stripped.search(/(\s*\[[a-z]+::)/i);
  if (trailingIdx === -1) return appendToken(stripped, token);
  return `${stripped.slice(0, trailingIdx).trimEnd()} ${token}${stripped.slice(trailingIdx)}`;
}

// Inject an inline Dataview field, or replace its value in place. Exported for unit tests.
export function setInlineField(line: string, name: string, value: string | null): string {
  const re = new RegExp(`(\\s*\\[${escapeRegExp(name)}::\\s*)[^\\]]*\\]`, "i");
  if (value === null) return line.replace(re, "");
  if (re.test(line)) return line.replace(re, (_match, prefix: string) => `${prefix}${value}]`);
  return appendToken(line, `[${name}:: ${value}]`);
}

function clearInlineFieldAll(line: string, name: string): string {
  const re = new RegExp(`\\s*\\[${escapeRegExp(name)}::\\s*[^\\]]*\\]`, "gi");
  return line.replace(re, "");
}

export function setScheduledLine(
  line: string,
  date: string | null,
  flavor: TaskFormatFlavor = "tasks",
): string {
  return setTaskDateLine(line, "scheduled", date, flavor);
}

type TaskDateField = "scheduled" | "due" | "created" | "completion" | "cancelled";

export const TASK_DATE_EMOJI: Record<TaskDateField, string> = {
  scheduled: "⏳",
  due: "📅",
  created: "➕",
  completion: "✅",
  cancelled: "❌",
};

export function setTaskDateLine(
  line: string,
  field: TaskDateField,
  date: string | null,
  flavor: TaskFormatFlavor = "tasks",
): string {
  const emoji = TASK_DATE_EMOJI[field];
  if (date === null) return clearInlineFieldAll(setEmojiDate(line, emoji, null), field);
  if (flavor === "tasks") return setEmojiDate(clearInlineFieldAll(line, field), emoji, date);
  const next = setEmojiDate(line, emoji, null);
  const fields = next.match(new RegExp(`\\[${field}::`, "gi"))?.length ?? 0;
  return setInlineField(fields > 1 ? clearInlineFieldAll(next, field) : next, field, date);
}

// Swap the checkbox character — accepts callout `> ` prefix(es). Exported for unit tests.
export function setCheckbox(line: string, char: string): string {
  return line.replace(/^(\s*(?:>\s*)*[-+*]\s+\[).(\])/, `$1${char}$2`);
}


export function markDoneLine(raw: string, at: string | null, dateStr: string, flavor: TaskFormatFlavor): string | null {
  if (
    /^\s*(?:>\s*)*[-+*]\s+\[[xX]\]/.test(raw) &&
    (at === null || new RegExp(`✅\\s*${dateStr}`).test(raw) ||
      new RegExp(`\\[completion::\\s*${dateStr}\\]`, "i").test(raw))
  ) {
    return null;
  }
  let nl = setCheckbox(raw, "x");
  nl = setTaskDateLine(nl, "cancelled", null);
  nl = setTaskDateLine(nl, "completion", dateStr, flavor);
  return nl === raw ? null : nl;
}

export function markDroppedLine(raw: string, at: string | null, dateStr: string, flavor: TaskFormatFlavor): string | null {
  if (
    /^\s*(?:>\s*)*[-+*]\s+\[-\]/.test(raw) &&
    (at === null || new RegExp(`❌\\s*${dateStr}`).test(raw) ||
      new RegExp(`\\[cancelled::\\s*${dateStr}\\]`, "i").test(raw))
  ) {
    return null;
  }
  let nl = setCheckbox(raw, "-");
  nl = setTaskDateLine(nl, "completion", null);
  nl = setTaskDateLine(nl, "cancelled", dateStr, flavor);
  // Cleanup legacy: strip a pre-existing #dropped tag (old convention)
  nl = nl.replace(/\s*#dropped\b/g, "");
  return nl === raw ? null : nl;
}
