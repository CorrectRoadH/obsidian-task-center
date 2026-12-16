export type MarkdownSourceOpenState = {
  active: boolean;
  state: { line: number };
  eState: { line: number };
};

export function markdownSourceOpenState(line: number, active: boolean): MarkdownSourceOpenState {
  return {
    active,
    state: { line },
    eState: { line },
  };
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/workflow.md#browse
export function sourcePosition(text: string, task: { line: number; rawLine: string; rawTitle: string }) {
  const lines = text.split(/\r?\n/);
  const raw = task.rawLine.replace(/\r$/, "");
  let line = task.line;
  if (lines[line] !== raw) {
    line = lines.indexOf(raw);
    if (line < 0 || lines.lastIndexOf(raw) !== line) return null;
  }
  return { line, ch: raw.length - task.rawTitle.trimStart().length };
}
