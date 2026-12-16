import type { ParsedTask } from "../types";

// A parent and its descendants always share a file. Keep its nodes only if
// every parsed row is still the same object, including non-visible ancestors.
export function unchangedFiles(before: ParsedTask[], after: ParsedTask[]) {
  const remaining = new Set(before);
  const changed = new Set<string>();
  for (const task of after) if (!remaining.delete(task)) changed.add(task.path);
  for (const task of remaining) changed.add(task.path);
  return new Set(after.map(t => t.path).filter(path => !changed.has(path)));
}

const rendered = new WeakMap<HTMLElement, { path: string; key: string }>();
export function trackCard(node: HTMLElement, path: string, key: string) {
  rendered.set(node, { path, key });
}

export class CardReuse {
  private readonly cards = new Map<string, HTMLElement[]>();

  constructor(root: HTMLElement, unchanged: Set<string>) {
    for (const card of Array.from(root.querySelectorAll<HTMLElement>(".bt-card[data-task-id]"))) {
      const record = rendered.get(card);
      if (!record || !unchanged.has(record.path) || card.matches(".dragging, [data-swipe-ready], [style*='transform']")) continue;
      const pool = this.cards.get(record.key) ?? [];
      pool.push(card);
      this.cards.set(record.key, pool);
    }
  }

  take(key: string) { return this.cards.get(key)?.pop(); }
}
