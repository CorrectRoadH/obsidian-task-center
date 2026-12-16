import { TFile, type App } from "obsidian";
import { shortHash } from "./parser";
import { TaskWriterError, type UndoOp } from "./task-block";

const storage = "task-center:pending-move";
const active = new WeakSet<App>();
type Change = { file: TFile; before: string; after: string };
type Evidence = { path: string; before: string; after: string };
type Receipt = { source: Evidence; target: Evidence; line: number; count: number };

function evidence(change: Change): Evidence {
  return { path: change.file.path, before: shortHash(change.before), after: shortHash(change.after) };
}

function fileAt(app: App, path: string) {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) throw new TaskWriterError("not_found", path);
  return file;
}

function replace(app: App, change: Change) {
  return app.vault.process(change.file, current => {
    if (current !== change.before) throw new TaskWriterError("write_conflict", change.file.path);
    return change.after;
  });
}

export function pendingMove(app: App): Receipt | null {
  return app.loadLocalStorage(storage) as Receipt | null;
}

export async function commitMove(app: App, source: Change, target: Change, line: number, count: number, sourceLine: number) {
  if (active.has(app) || pendingMove(app)) throw new TaskWriterError("nest_partial", "Task Center: recover pending move");
  const receipt: Receipt = { source: evidence(source), target: evidence(target), line, count };
  active.add(app);
  try {
    app.saveLocalStorage(storage, receipt);
    if (JSON.stringify(pendingMove(app)) !== JSON.stringify(receipt)) throw new TaskWriterError("write_conflict", storage);
    await replace(app, target);
    if (await app.vault.read(target.file) !== target.after) throw new TaskWriterError("write_conflict", target.file.path);
    await replace(app, source);
    app.saveLocalStorage(storage, null);
    return receipt;
  } catch (error) {
    throw new TaskWriterError("nest_partial", `${source.file.path}:L${sourceLine + 1} → ${target.file.path}:L${line + 1}. Task Center: recover pending move. ${String(error)}`);
  } finally {
    active.delete(app);
  }
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/workflow.md#recover
export async function recoverMove(app: App, apply = false) {
  const receipt = pendingMove(app);
  if (!receipt) return "empty";
  if (active.has(app)) return "busy";
  active.add(app);
  try {
    const { source, target, line, count } = receipt;
    const from = fileAt(app, source.path);
    const to = fileAt(app, target.path);
    const current = await app.vault.read(to);
    const original = shortHash(await app.vault.read(from));
    const copy = shortHash(current);
    if ((original === source.after && copy === target.after) ||
        (original === source.before && copy === target.before)) {
      app.saveLocalStorage(storage, null);
      return "settled";
    }
    if (original !== source.before || copy !== target.after) return "conflict";
    const eol = current.includes("\r\n") ? "\r\n" : "\n";
    const lines = current.split(eol);
    lines.splice(line, count);
    const restored = lines.join(eol);
    if (shortHash(restored) !== target.before) return "conflict";
    if (!apply) return "ready";
    await replace(app, { file: to, before: current, after: restored });
    app.saveLocalStorage(storage, null);
    return "restored";
  } finally {
    active.delete(app);
  }
}

export async function undoMove(app: App, remove: UndoOp, insert: UndoOp) {
  const source = fileAt(app, remove.path);
  const target = fileAt(app, insert.path);
  const from = await app.vault.read(source);
  const to = await app.vault.read(target);
  if (shortHash(from) !== remove.expected || shortHash(to) !== insert.expected) {
    throw new TaskWriterError("undo_diverged", remove.path + " → " + insert.path);
  }
  const sourceEol = remove.eol ?? "\n";
  const targetEol = insert.eol ?? "\n";
  const a = from.split(sourceEol);
  const b = to.split(targetEol);
  a.splice(remove.line, remove.after.length);
  if (to === "" && insert.soleBlock) b.length = 0;
  b.splice(insert.line, 0, ...insert.before);
  await commitMove(app, { file: source, before: from, after: a.join(sourceEol) },
    { file: target, before: to, after: b.join(targetEol) }, insert.line, insert.before.length, remove.line);
}
