import type { TaskFormatFlavor } from "./types";

// Inject or replace an emoji+date field (⏳ / 📅 / ✅ / 🛫 / ❌ / ➕).
// Removes all occurrences (defensively — duplicates shouldn't exist but can
// creep in from manual edits) then appends a fresh one before any trailing
// Dataview inline field. Exported for unit tests.
export function setEmojiDate(line: string, emoji: string, date: string | null): string {
  const escaped = emoji.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  const re = new RegExp(`\\s*${escaped}\\s*\\d{4}-\\d{2}-\\d{2}`, "g");
  const stripped = line.replace(re, "");
  if (date === null) return stripped;
  const trailingIdx = stripped.search(/(\s*\[[a-z]+::)/i);
  const injection = ` ${emoji} ${date}`;
  if (trailingIdx === -1) {
    return stripped.trimEnd() + injection;
  }
  return stripped.slice(0, trailingIdx).trimEnd() + injection + stripped.slice(trailingIdx);
}

// Inject or replace an inline Dataview field. Exported for unit tests.
export function setInlineField(line: string, name: string, value: string | null): string {
  const escaped = name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  const re = new RegExp(`\\s*\\[${escaped}::\\s*[^\\]]*\\]`, "i");
  const stripped = line.replace(re, "");
  if (value === null) return stripped;
  return stripped.trimEnd() + ` [${name}:: ${value}]`;
}

function clearInlineFieldAll(line: string, name: string): string {
  const escaped = name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  const re = new RegExp(`\\s*\\[${escaped}::\\s*[^\\]]*\\]`, "gi");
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
  let next = setEmojiDate(line, TASK_DATE_EMOJI[field], null);
  next = clearInlineFieldAll(next, field);
  if (date === null) return next;
  return flavor === "dataview"
    ? setInlineField(next, field, date)
    : setEmojiDate(next, TASK_DATE_EMOJI[field], date);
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
