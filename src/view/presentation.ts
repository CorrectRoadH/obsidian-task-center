export type PaneLayout = "narrow" | "compact" | "wide";

/**
 * US-514: layout follows the plugin pane, not the application window.
 * Input modality is deliberately absent: a narrow desktop pane is still a
 * pointer surface and keeps drag, hover, right click, and keyboard behavior.
 */
export function classifyPaneLayout(width: number): PaneLayout {
  if (width < 600) return "narrow";
  if (width < 1120) return "compact";
  return "wide";
}

/** US-303: ratio compares only tasks with both measurements. */
export function summarizeAreaTasks(tasks: ReadonlyArray<{
  estimate: number | null;
  actual: number | null;
  effectiveStatus: string;
}>): { count: number; estimate: number; actual: number; hasDone: boolean; percent: number | null } {
  let estimate = 0;
  let actual = 0;
  let pairedEstimate = 0;
  let pairedActual = 0;
  let hasDone = false;
  for (const task of tasks) {
    estimate += task.estimate ?? 0;
    actual += task.actual ?? 0;
    if (task.effectiveStatus === "done") hasDone = true;
    if (task.estimate != null && task.actual != null) {
      pairedEstimate += task.estimate;
      pairedActual += task.actual;
    }
  }
  return { count: tasks.length, estimate, actual, hasDone,
    percent: pairedEstimate > 0 ? Math.round(pairedActual / pairedEstimate * 100) : null };
}

// @concord-code
// @concord-implements docs/feature/task-board/README.md
export function deadlineRisk(status: string, remaining: number): "overdue" | "soon" | null {
  if (status !== "todo") return null;
  if (remaining < 0) return "overdue";
  return remaining <= 3 ? "soon" : null;
}

export function summarizeFooter(tasks: ReadonlyArray<{
  effectiveStatus: string;
  isTopLevelInQuery: boolean;
  effectiveDeadline: string | null;
}>, today: string): { todo: number; done: number; overdue: number } {
  let todo = 0, done = 0, overdue = 0;
  for (const task of tasks) {
    if (task.effectiveStatus === "done") done++;
    if (task.effectiveStatus !== "todo") continue;
    todo++;
    // Subtasks inherit the deadline, so only the card itself is overdue.
    if (task.isTopLevelInQuery && task.effectiveDeadline && task.effectiveDeadline < today) overdue++;
  }
  return { todo, done, overdue };
}

export function countGroupTasks(roots: readonly string[], children: ReadonlyMap<string, readonly { id: string }[]>): number {
  const pending = [...roots];
  const seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const child of children.get(id) ?? []) pending.push(child.id);
  }
  return seen.size;
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/customize.md#periods
export function groupPeriodRoots<T extends { id: string }>(
  ids: readonly string[],
  parentOf?: (id: string) => T | undefined,
) {
  type Block = { parent?: T; ids: string[] };
  const blocks: Block[] = [];
  const siblings = new Map<string, Block>();
  for (const id of ids) {
    const parent = parentOf?.(id);
    const first = parent && siblings.get(parent.id);
    if (first) {
      first.parent = parent;
      first.ids.push(id);
    } else {
      const block = { ids: [id] };
      blocks.push(block);
      if (parent) siblings.set(parent.id, block);
    }
  }
  return blocks;
}
