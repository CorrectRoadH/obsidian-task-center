import { setScheduledLine } from "./task-line";
import type { ParsedTask } from "./types";

export class TaskWriterError extends Error {
  code: string;
  hint: string;
  constructor(code: string, hint: string) {
    super(`${code}: ${hint}`);
    this.code = code;
    this.hint = hint;
  }
}

// ---------- Nest (move a task to become a subtask of another) ----------

/**
 * Length of the leading indent prefix, counting whitespace AND any callout
 * markers (`>` chains). Used to compare nesting depth between lines.
 */
export function indentLen(line: string): number {
  const m = line.match(/^(\s*(?:>\s*)*)/);
  return m ? m[0].length : 0;
}

/**
 * Slice out a task's full subtree: starting at `startLine`, every following
 * line whose indent depth is greater than `parentIndentLen`. Blank lines
 * interspersed *between* descendants are kept; trailing blanks are trimmed
 * (they belong to the file structure, not the subtree).
 */
export function extractTaskBlock(
  lines: string[],
  startLine: number,
  parentIndentLen: number,
): string[] {
  let cursor = startLine + 1;
  let lastDescendantEnd = startLine + 1;
  while (cursor < lines.length) {
    const l = lines[cursor];
    if (l.trim() === "") {
      cursor++;
      continue;
    }
    if (indentLen(l) <= parentIndentLen) break;
    cursor++;
    lastDescendantEnd = cursor;
  }
  return lines.slice(startLine, lastDescendantEnd);
}

/**
 * Index in `lines` immediately after `parentLine`'s last descendant — i.e.
 * the right place to splice in a new child so it stays inside the parent's
 * list. Trailing blank lines AFTER the descendants are *not* skipped past:
 * inserting after a blank makes Obsidian's markdown parser detach the new
 * item from the list, turning it into a sibling instead of a child.
 *
 * Blank lines BETWEEN descendants are kept (we only stop on a non-blank
 * line whose indent reaches the parent's level).
 */
export function findChildrenEnd(
  lines: string[],
  parentLine: number,
  parentIndentLen: number,
): number {
  let i = parentLine + 1;
  let lastDescendantEnd = parentLine + 1;
  while (i < lines.length) {
    const l = lines[i];
    if (l.trim() === "") {
      i++;
      continue;
    }
    if (indentLen(l) <= parentIndentLen) break;
    i++;
    lastDescendantEnd = i;
  }
  return lastDescendantEnd;
}

/**
 * Re-indent every line in `block`: drop the first `oldIndentLen` chars (the
 * old common prefix) and prepend `newIndent`. Descendants keep their relative
 * extra indent because we only touch the prefix portion shared with the root.
 */
export function reindentBlock(
  block: string[],
  oldIndentLen: number,
  newIndent: string,
): string[] {
  return block.map((l) => newIndent + l.slice(oldIndentLen));
}

/**
 * A reversible mutation. The forward operation replaced `before` with `after`
 * at (path, line). To undo, replace `after` with `before` — matching drift
 * is detected via the `after` lines. Empty `before`/`after` arrays model
 * pure insertions / pure deletions.
 */
export interface UndoOp {
  expected?: string;
  soleBlock?: boolean;
  eol?: string;
  path: string;
  line: number;
  before: string[];
  after: string[];
}

/**
 * task #57: pick the indent string a new direct child should use under
 * `parent`. If the parent already has at least one direct child, use
 * that first child's indent verbatim — this is the only safe way to
 * survive mixed-indent files (e.g. a subtree where existing siblings
 * use `\t` but a stray sibling uses `    `; CommonMark's "deepest
 * preceding match wins" rule means any new child whose indent column
 * doesn't match the established pattern gets re-parented under the
 * last sibling whose column is `<=` the new line's column).
 *
 * If the parent has NO existing direct children, fall back to
 * `parentIndent + "    "` to preserve the prior single-child default
 * (which task #37's existing fixture relies on).
 *
 * "Direct child" here = the FIRST line below `parent.line` whose
 * `indentLen` is strictly greater than `parent.indentLen` and whose
 * indent depth would put it at parent + 1 nesting level. We just take
 * the first descendant for simplicity — deeper grandchildren are
 * always indented further than a direct child, so the first descendant
 * line is by construction either a direct child OR a grandchild. We
 * don't try to distinguish: if the first descendant is a grandchild,
 * matching its indent would over-indent and we still get the bug. The
 * heuristic that works in practice: copy whatever the FIRST line below
 * the parent uses, because in real notes that's almost always a direct
 * child line. The `parentIndent + "    "` fallback handles the empty
 * case.
 */
export function pickChildIndent(
  lines: string[],
  parentLine: number,
  parentIndent: string,
  parentIndentLen: number,
): string {
  for (let i = parentLine + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() === "") continue;
    if (indentLen(l) <= parentIndentLen) break;
    const m = l.match(/^(\s*(?:>\s*)*)/);
    if (m) return m[0];
  }
  return parentIndent + "    ";
}

/**
 * Pure planner for the same-file nest case. Returns the post-nest file lines
 * plus the forward ops that produced them — callers feed the ops into
 * `applyUndoOps` (in reverse) to undo the change.
 *
 * US-126: rejects nests that would create a cycle — if the chosen
 * `parent.line` falls inside the child's own subtree window, throw
 * `invalid_nest` rather than reorder bytes into a self-referencing
 * tree. The `nestUnder` entry point also guards against the trivial
 * self-nest (child === parent) before reaching here.
 * see USER_STORIES.md
 */
export function planSameFileNest(
  lines: string[],
  childLine: number,
  childIndentLen: number,
  parent: { line: number; indentLen: number },
): { newLines: string[]; undoOps: Array<Omit<UndoOp, "path">> } {
  const parentIndent = (lines[parent.line] ?? "").match(/^(\s*(?:>\s*)*)/)?.[0] ?? "";
  // task #57: match existing children's indent style to survive mixed
  // tab+space files. See `pickChildIndent` for the rationale.
  const newIndent = pickChildIndent(lines, parent.line, parentIndent, parent.indentLen);
  const block = extractTaskBlock(lines, childLine, childIndentLen);
  if (parent.line >= childLine && parent.line < childLine + block.length) {
    throw new TaskWriterError("invalid_nest", "cannot nest a task under its own descendant");
  }
  // VAL-CORE-011: clear ⏳ from the moved root task only; descendants keep theirs.
  // Uses a copy so the undo ops' `before` still carries the original ⏳ for restore.
  const clearedBlock = [setScheduledLine(block[0], null), ...block.slice(1)];
  const reindented = reindentBlock(clearedBlock, childIndentLen, newIndent);
  const without = lines.slice(0, childLine).concat(lines.slice(childLine + block.length));
  const adjustedParentLine =
    childLine < parent.line ? parent.line - block.length : parent.line;
  const insertIndex = findChildrenEnd(without, adjustedParentLine, parent.indentLen);
  const newLines = without
    .slice(0, insertIndex)
    .concat(reindented)
    .concat(without.slice(insertIndex));
  return {
    newLines,
    undoOps: [
      { line: childLine, before: block, after: [] },
      { line: insertIndex, before: [], after: reindented },
    ],
  };
}

/**
 * Pure planner for the cross-file nest case. Computes both files' new content
 * and the ordered forward ops tagged by which file they touch.
 */
export function planCrossFileNest(
  childLines: string[],
  childLine: number,
  childIndentLen: number,
  parentLines: string[],
  parent: { line: number; indentLen: number },
): {
  newChildLines: string[];
  newParentLines: string[];
  undoOps: Array<{ which: "child" | "parent" } & Omit<UndoOp, "path">>;
} {
  const parentIndent = (parentLines[parent.line] ?? "").match(/^(\s*(?:>\s*)*)/)?.[0] ?? "";
  // task #57: match existing children's indent style; see same comment
  // in planSameFileNest above.
  const newIndent = pickChildIndent(parentLines, parent.line, parentIndent, parent.indentLen);
  const block = extractTaskBlock(childLines, childLine, childIndentLen);
  // VAL-CORE-011: clear ⏳ from the moved root task only; descendants keep theirs.
  // Uses a copy so the undo ops' `before` still carries the original ⏳ for restore.
  const clearedBlock = [setScheduledLine(block[0], null), ...block.slice(1)];
  const reindented = reindentBlock(clearedBlock, childIndentLen, newIndent);
  const insertIndex = findChildrenEnd(parentLines, parent.line, parent.indentLen);
  const newParentLines = parentLines
    .slice(0, insertIndex)
    .concat(reindented)
    .concat(parentLines.slice(insertIndex));
  const newChildLines = childLines
    .slice(0, childLine)
    .concat(childLines.slice(childLine + block.length));
  return {
    newChildLines,
    newParentLines,
    undoOps: [
      { which: "parent", line: insertIndex, before: [], after: reindented },
      { which: "child", line: childLine, before: block, after: [] },
    ],
  };
}

/**
 * Apply a list of forward ops *in reverse* to undo them. `files` maps path →
 * current lines; returns a new map with the ops reversed. Throws if the
 * current content at any op's line no longer matches `after` (drift guard).
 */
export function applyUndoOps(
  files: Record<string, string[]>,
  ops: UndoOp[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const p of Object.keys(files)) out[p] = [...files[p]];
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    const lines = out[op.path];
    if (!lines) {
      throw new TaskWriterError("not_found", `undo: file missing ${op.path}`);
    }
    for (let j = 0; j < op.after.length; j++) {
      if (lines[op.line + j] !== op.after[j]) {
        throw new TaskWriterError(
          "undo_diverged",
          `content diverged at ${op.path}:L${op.line + j + 1}; mismatch during undo`,
        );
      }
    }
    out[op.path] = [
      ...lines.slice(0, op.line),
      ...op.before,
      ...lines.slice(op.line + op.after.length),
    ];
  }
  return out;
}


// US-802. Replace the parent range as one operation so undo checks siblings too.
export function planPromote(lines: string[], child: ParsedTask, parent: ParsedTask): UndoOp {
  const conflict = () => new TaskWriterError("write_conflict", child.id);
  if (parent.path !== child.path || child.parentLine !== parent.line ||
      child.line <= parent.line || lines[parent.line] !== parent.rawLine ||
      lines[child.line] !== child.rawLine || child.indent.length <= parent.indent.length) throw conflict();

  const before = extractTaskBlock(lines, parent.line, parent.indent.length);
  const start = child.line - parent.line;
  if (start >= before.length) throw conflict();
  // A new intervening parent or a changed indentation makes the old relation unsafe.
  for (let i = start - 1; i > 0; i--) {
    const line = before[i];
    if (!line.trim() || indentLen(line) > child.indent.length) continue;
    if (indentLen(line) < child.indent.length) throw conflict();
  }
  const after = before.slice();
  const block = after.splice(start, findChildrenEnd(before, start, child.indent.length) - start);
  for (const line of block) {
    if (!line.trim()) after.push(line);
    else {
      if (!line.startsWith(child.indent)) throw conflict();
      after.push(parent.indent + line.slice(child.indent.length));
    }
  }
  return { path: parent.path, line: parent.line, before, after };
}
