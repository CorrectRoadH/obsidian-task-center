import type { ParsedTask } from "./types";
import { shortHash } from "./parser";
import { TaskWriterError } from "./task-block";

const valid = /^[A-Za-z0-9_-]{1,80}$/;

export function stableRef(task: ParsedTask): string | undefined {
  const ids = task.inlineFields?.["tc-id"];
  return ids?.length === 1 && valid.test(ids[0]) ? "uid:" + ids[0] : undefined;
}

export function revision(task: ParsedTask): string {
  return shortHash(JSON.stringify([task.path, task.line, task.rawLine]));
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/workflow.md#identity
export function findStable(tasks: ParsedTask[], ref: string): ParsedTask | null {
  const key = ref.slice(4);
  if (!valid.test(key)) throw new TaskWriterError("invalid_arg", ref);
  const matches = tasks.filter(t => t.inlineFields?.["tc-id"]?.includes(key));
  if (matches.length === 0) return null;
  if (matches.length > 1 || stableRef(matches[0]) !== ref) {
    throw new TaskWriterError("ambiguous_slug", matches.map(t => t.id).join(", "));
  }
  return matches[0];
}

// Serialize retries for the same vault, including calls from board snapshots.
const pending = new WeakMap<object, Promise<unknown>>();
export async function serializedCreate<T>(vault: object, create: () => Promise<T>): Promise<T> {
  const previous = pending.get(vault);
  const result = previous ? previous.then(create, create) : create();
  pending.set(vault, result);
  try { return await result; }
  finally { if (pending.get(vault) === result) pending.delete(vault); }
}
