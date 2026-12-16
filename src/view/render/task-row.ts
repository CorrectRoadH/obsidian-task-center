import { cardTitle, renderTitle } from "./title";
import { type App, setIcon } from "obsidian";
import type { EffectiveTask, TaskTree } from "../../task-tree";
import { t as tr } from "../../i18n";
import { formatMinutes } from "../../parser";

interface TaskRows {
  outline?: boolean;
  app: App;
  tree: TaskTree;
  children: (id: string) => EffectiveTask[];
  collapsed: Set<string>;
  redraw: () => void;
  toggle: (task: EffectiveTask) => void;
  open?: (task: EffectiveTask) => void;
  bind?: (row: HTMLElement, task: EffectiveTask) => void;
}

export function statusIcon(s: string): string {
  if (s === "done") return "✔";
  if (s === "dropped") return "✕";
  if (s === "in_progress") return "◐";
  return "○";
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/practice.md#branch
export function renderBranch(v: TaskRows, row: HTMLElement, container: HTMLElement, task: EffectiveTask, depth: number) {
  const inline = v.children(task.id);
  const children = v.tree.direct(task.id);
  if (!children.length) return;
  const done = children.filter(c => c.effectiveStatus === "done").length;
  const complete = done === children.length;
  const progress = (complete ? "✓ " : "") + done + "/" + children.length;
  if (!inline.length) {
    row.createSpan({ cls: "bt-tree-progress", text: progress }).toggleClass("tc-branch-done", complete);
    return;
  }
  const key = task.id + ":" + task.hash;
  const collapsed = v.collapsed.has(key);
  const toggle = row.createEl("button", { cls: "bt-tree-toggle" });
  toggle.type = "button";
  if (v.outline) {
    row.prepend(toggle);
    row.createSpan({ cls: "bt-tree-progress", text: progress }).toggleClass("tc-branch-done", complete);
  } else {
    toggle.toggleClass("tc-branch-done", complete);
    toggle.createSpan({ text: progress });
  }
  toggle.setAttr("aria-expanded", String(!collapsed));
  toggle.setAttr("aria-label", tr("tree.toggle") + " · " + task.title + " " + progress);
  setIcon(toggle.createSpan(), collapsed ? "chevron-right" : "chevron-down");
  toggle.onclick = event => {
    event.stopPropagation();
    if (collapsed) v.collapsed.delete(key);
    else v.collapsed.add(key);
    v.redraw();
  };
  if (collapsed) return;
  const group = container.createDiv({ cls: "bt-card-children" });
  if (depth >= 3) group.addClass("bt-deep-branch");
  renderRows(v, group, inline, depth + 1);
}

export function renderRows(rows: TaskRows, container: HTMLElement, tasks: EffectiveTask[], depth = 0) {
  for (const task of tasks) renderSubcard(rows, container, task, depth);
}

function renderSubcard(
  v: TaskRows,
  container: HTMLElement,
  c: EffectiveTask,
  depth: number,
): void {
  const subCard = container.createDiv({ cls: "bt-subcard" });
  subCard.dataset.taskId = c.id;
  const check = subCard.createEl("button", { cls: "bt-sub-check", text: statusIcon(c.effectiveStatus) });
  check.type = "button";
  check.addClass(`bt-sub-check-${c.effectiveStatus}`);
  check.dataset.cardAction = "done";
  check.title = c.effectiveStatus === "done" ? tr("ctx.markTodo") : tr("ctx.markDone");
  check.setAttr("aria-label", `${check.title} · ${c.title}`);
  check.addEventListener("click", e => {
    e.stopPropagation();
    v.toggle(c);
  });

  const title = v.open ? subCard.createDiv({ cls: "bt-subcard-title" }) : cardTitle(subCard, "bt-subcard-title");
  renderTitle(title, c, v.app);
  title.dataset.cardAction = "open";

  if (v.open) {
    title.dataset.relatedTask = c.id;
    title.onclick = () => v.open?.(c);
  }
  if (c.estimate) subCard.createDiv({ cls: "bt-sub-est", text: formatMinutes(c.estimate) });
  if (c.effectiveStatus === "done") subCard.addClass("done");
  v.bind?.(subCard, c);
  renderBranch(v, subCard, container, c, depth);
}
