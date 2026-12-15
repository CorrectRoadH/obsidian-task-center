import { deadlineRisk } from "../presentation";
import { Notice, setIcon } from "obsidian";
import type { TaskCenterView } from "../../view";

import type { EffectiveTask } from "../../task-tree";
import { t as tr } from "../../i18n";
import { todayISO, daysBetween } from "../../dates";
import { formatMinutes } from "../../parser";


import { attachCardGestures } from "../touch";

import { isQueryDate } from "../../query/schema";
import { compactPath } from "../paths";
import { renderTaskTags } from "./card-bits";


function statusIcon(s: string): string {
  if (s === "done") return "✔";
  if (s === "dropped") return "✕";
  if (s === "in_progress") return "◐";
  return "○";
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dailyFormat() {
  const locale = tr("meta.dateLocale");
  let format = dateFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    dateFormats.set(locale, format);
  }
  return format;
}

// @concord-code
// @concord-implements docs/feature/task-board/README.md
export function renderCard(
  v: TaskCenterView,
  parent: HTMLElement,
  t: EffectiveTask,
  contextDate: string | null = null,
): void {
  const card = parent.createDiv({ cls: "bt-card" });
  card.dataset.taskId = t.id;
  if (v.contentEl.dataset.mobileLayout !== "true") card.draggable = true;
  if (v.state.selectedTaskId === t.id) card.addClass("selected");

  const risk = t.effectiveDeadline ? deadlineRisk(t.effectiveStatus, daysBetween(todayISO(), t.effectiveDeadline)) : null;
  if (risk === "overdue") {
    card.addClass("bt-overdue");
    card.dataset.overdue = "true";
  } else if (risk === "soon") {
    card.addClass("bt-near-deadline");
    card.dataset.nearDeadline = "true";
  }

  const titleRow = card.createDiv({ cls: "bt-card-title-row" });
  const check = titleRow.createEl("button", { cls: "bt-check" });
  check.type = "button";
  check.addClass(`bt-check-${t.effectiveStatus}`);
  check.setText(statusIcon(t.effectiveStatus));
  check.title = t.effectiveStatus === "done" ? tr("ctx.markTodo") : tr("ctx.markDone");
  check.setAttr("aria-label", `${check.title} · ${t.title}`);
  check.addEventListener("click", (e) => {
    void (async () => {
      e.stopPropagation();
      await v.toggleDone(t);
    })();
  });

  const title = titleRow.createDiv({ cls: "bt-card-title", text: t.title });
  title.title = t.title; // tooltip for long titles
  if (t.effectiveStatus === "done") card.addClass("done");
  // US-153: mark cards that are only still here because they were just
  // completed in this session, so the in-place re-render keeps them and e2e
  // can assert "it lingered". Plain done cards (e.g. in the Completed view)
  // are not flagged.
  if (v.justCompletedIds.has(t.id)) card.dataset.justCompleted = "true";

  renderTaskTags(card, t.tags, "bt-card-tags");

  // Meta row
  const meta = card.createDiv({ cls: "bt-card-meta" });
  // task #43: route est/act labels through tr() so a CN session reads
  // "预估 30m / 实际 25m" instead of the raw English literals.
  if (t.estimate) meta.createSpan({ text: tr("meta.est", { dur: formatMinutes(t.estimate) }), cls: "bt-meta-est" });
  if (t.effectiveDeadline) {
    const due = meta.createSpan({ cls: "bt-meta-deadline" });
    const label = risk === "overdue" ? tr("meta.overdue") : risk === "soon" ? tr("meta.soon") : tr("meta.due");
    setIcon(due.createSpan(), "calendar-clock");
    due.createSpan({ text: `${label} ${t.effectiveDeadline}` });
  }
  if (t.actual) meta.createSpan({ text: tr("meta.act", { dur: formatMinutes(t.actual) }), cls: "bt-meta-actual" });
  // US-150: hide the `⏳ {date}` badge when the card is rendered in a
  // column whose day already implies it. Otherwise (unscheduled pool /
  // completed view / etc.) the badge stays — date isn't implied by
  // position there, and the user needs to see when it was scheduled.
  if (t.effectiveScheduled && t.effectiveScheduled !== contextDate) {
    const scheduled = meta.createSpan({ cls: "bt-meta-sched" });
    setIcon(scheduled.createSpan(), "calendar-days");
    scheduled.createSpan({ text: `${tr("meta.scheduled")} ${t.effectiveScheduled}` });
  }
  const daily = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/.exec(t.path);
  const source = daily && isQueryDate(daily[1])
    ? dailyFormat().format(new Date(daily[1] + "T12:00:00"))
    : compactPath(t.path);
  const path = meta.createSpan({ text: source, cls: "bt-meta-path" });
  path.title = t.path;

  renderBranch(v, titleRow, card, t, 0);
  wireCardEvents(v, card, t);
}

function renderBranch(v: TaskCenterView, row: HTMLElement, container: HTMLElement, task: EffectiveTask, depth: number) {
  const inline = v.getEffectiveChildren(task.id);
  const children = v.tree.direct(task.id);
  if (!children.length) return;
  const progress = children.filter(c => c.effectiveStatus === "done").length + "/" + children.length;
  if (!inline.length) {
    row.createSpan({ cls: "bt-tree-progress", text: progress });
    return;
  }
  const key = task.id + ":" + task.hash;
  const collapsed = v.collapsedBranches.has(key);
  const toggle = row.createEl("button", { cls: "bt-tree-toggle" });
  toggle.type = "button";
  toggle.setAttr("aria-expanded", String(!collapsed));
  toggle.setAttr("aria-label", tr("tree.toggle") + " · " + task.title + " " + progress);
  toggle.createSpan({ text: progress });
  setIcon(toggle.createSpan(), collapsed ? "chevron-right" : "chevron-down");
  toggle.onclick = event => {
    event.stopPropagation();
    if (collapsed) v.collapsedBranches.delete(key);
    else v.collapsedBranches.add(key);
    v.render();
  };
  if (collapsed) return;
  const group = container.createDiv({ cls: "bt-card-children" });
  if (depth >= 3) group.addClass("bt-deep-branch");
  for (const child of inline) renderSubcard(v, group, child, depth + 1);
}

function wireTouch(v: TaskCenterView, card: HTMLElement, t: EffectiveTask) {
  if (v.contentEl.dataset.mobileLayout === "true") {
    // Unified mobile gesture controller (UX-mobile §13 #6): long-press,
    // scroll cancellation, and swipe share one state machine.
    //   US-506: hold N ms still → task detail (same grouped
    //           sheet a tap opens; long-press is just a second way in, so
    //           there is no cryptic flat duplicate action menu anymore).
    //   US-507: no mobile drag/drop; movement routes to scroll/swipe.
    //   US-508: swipe ≥ 50% left → done; ≥ 50% right → drop. Visual
    //           feedback appears only after crossing the half-card threshold.
    //   US-510: swipe is opt-out via settings (platform-conditional UI).
    // see USER_STORIES.md
    const settings = v.plugin.settings;
    attachCardGestures(card, {
      longPressMs: settings.mobileLongPressMs,
      moveThresholdPx: 4,
      swipeThresholdRatio: 0.5,
      onLongPress: () => v.detail.open(t),
      onSwipeProgress: (el, direction, progress) => {
        if (direction === null || progress < 1) {
          delete el.dataset.swipeReady;
          delete el.dataset.swipeDirection;
          delete el.dataset.swipeLabel;
          return;
        }
        el.dataset.swipeReady = "true";
        el.dataset.swipeDirection = direction;
        el.dataset.swipeLabel = direction === "left" ? tr("sheet.done") : tr("sheet.drop");
      },
      // Per US-510, swipe is opt-out via settings. When disabled the
      // gesture controller still parses left/right but never commits.
      onSwipeLeft: settings.mobileSwipeEnabled
        ? () => { if (t.effectiveStatus !== "done") void v.toggleDone(t); }
        : undefined,
      onSwipeRight: settings.mobileSwipeEnabled
        ? () => { void swipeDrop(v, t); }
        : undefined,
    });
  }
}

/**
 * US-508: commit a swipe action. `recordUndoableWrite` pushes the byte-level
 * diff (parent + cascaded children) onto the undo stack AND shows a toast
 * with a tappable Undo — on mobile there is no Ctrl/Cmd+Z, so the toast is
 * the only reachable undo entry point for a swipe.
 */
async function swipeDrop(v: TaskCenterView, t: EffectiveTask): Promise<void> {
  try {
    const r = await v.api.drop(t.id);
    v.recordUndoableWrite("swipe drop", t, r, tr("trash.dropped"));
  } catch (err) {
    new Notice(tr("notice.error", { msg: (err as Error).message }), 4000);
  }
  v.scheduleRefresh();
}

function renderSubcard(
  v: TaskCenterView,
  container: HTMLElement,
  c: EffectiveTask,
  depth: number,
): void {
  const subCard = container.createDiv({ cls: "bt-subcard" });
  subCard.dataset.taskId = c.id;
  if (v.contentEl.dataset.mobileLayout !== "true") subCard.draggable = true;
  if (v.state.selectedTaskId === c.id) subCard.addClass("selected");

  const check = subCard.createEl("button", { cls: "bt-sub-check", text: statusIcon(c.effectiveStatus) });
  check.type = "button";
  check.addClass(`bt-sub-check-${c.effectiveStatus}`);
  check.dataset.cardAction = "done";
  check.title = c.effectiveStatus === "done" ? tr("ctx.markTodo") : tr("ctx.markDone");
  check.setAttr("aria-label", `${check.title} · ${c.title}`);
  check.addEventListener("click", e => {
    e.stopPropagation();
    void v.toggleDone(c);
  });

  const title = subCard.createDiv({ cls: "bt-subcard-title", text: c.title });
  title.dataset.cardAction = "open";
  title.title = c.title;

  // (Previous `bt-sub-sched` badge for cross-day subtasks removed —
  //  US-148 now surfaces such subtasks as standalone top-level cards
  //  on their own day, so the inline badge can never trigger. Subcards
  //  reaching this branch always share their parent's `⏳` or have
  //  none of their own; no badge needed in either case.)
  if (c.estimate) subCard.createDiv({ cls: "bt-sub-est", text: formatMinutes(c.estimate) });
  if (c.effectiveStatus === "done") subCard.addClass("done");
  // task #37: subcards are drag SOURCES but not nest drop targets. The
  // browser's hit-test lands on the deepest DOM node under the cursor, so
  // a drop visually aimed at the parent card's body would otherwise nest
  // under the subcard the cursor happened to be over. Letting the drop
  // event bubble up to the enclosing `.bt-card` makes the drop land where
  // the user expects (the parent). To explicitly nest under a subcard the
  // user can still drop onto its top-level card rendering on its own day
  // when it has its own ⏳.
  wireCardEvents(v, subCard, c, { acceptNestDrop: false });

  renderBranch(v, subCard, container, c, depth);
}

export function wireCardEvents(
  v: TaskCenterView,
  el: HTMLElement,
  t: EffectiveTask,
  opts: { acceptNestDrop?: boolean } = {},
): void {
  const acceptNestDrop = opts.acceptNestDrop ?? true;
  // Drag source
  el.addEventListener("dragstart", (e) => {
    if (!e.dataTransfer) return;
    e.stopPropagation();
    e.dataTransfer.setData("text/task-id", t.id);
    e.dataTransfer.effectAllowed = "move";
    el.addClass("dragging");
    // View-wide "a drag is in progress" marker so drop zones (esp. the
    // abandon target can attract attention without waiting for direct hover.
    v.contentEl.addClass("dragging-active");
  });
  el.addEventListener("dragend", (e) => {
    e.stopPropagation();
    el.removeClass("dragging");
    v.contentEl.removeClass("dragging-active");
    v.masonry.refresh();
  });

  // Drop target: dropping another card onto this one nests it as a subtask
  // (works cross-file). stopPropagation prevents the underlying day column
  // from also receiving the drop and just rescheduling.
  //
  // Skipped for subcards (task #37): subcards live inside a parent card's
  // visible area, so registering them as drop targets would steal drops
  // aimed at the parent. Letting the event bubble up to the enclosing
  // `.bt-card` matches the user's visual intent (they see the parent card,
  // not the inner sub-row, as the drop target).
  if (acceptNestDrop) {
    el.addEventListener("dragover", (e) => {
      const dt = e.dataTransfer;
      if (!dt || !dt.types.includes("text/task-id")) return;
      if (el.classList.contains("dragging")) return; // self
      e.preventDefault();
      e.stopPropagation();
      dt.dropEffect = "move";
      el.addClass("nest-target");
    });
    el.addEventListener("dragleave", (e) => {
      // dragleave fires for child elements as the cursor moves between them;
      // only clear the class when the cursor truly leaves this card.
      const related = e.relatedTarget as Node | null;
      if (related && el.contains(related)) return;
      el.removeClass("nest-target");
    });
    el.addEventListener("drop", (e) => {
      void (async () => {
        const dt = e.dataTransfer;
        if (!dt) return;
        const droppedId = dt.getData("text/task-id");
        if (!droppedId || droppedId === t.id) return;
        e.preventDefault();
        e.stopPropagation();
        el.removeClass("nest-target");
        // Nest writes to one or two files (cross-file). Wait for metadataCache to
        // reparse them before rendering so the new parent shows the new child.
        const droppedTask = v.tasks.find((x) => x.id === droppedId);
        const awaitCachePaths = [t.path];
        if (droppedTask && droppedTask.path !== t.path) awaitCachePaths.push(droppedTask.path);
        try {
          await v.runWithRemoveAnim(droppedId, async () => {
            const r = await v.api.nest(droppedId, t.id);
            if (!r.unchanged) {
              if (r.undoOps && r.undoOps.length > 0) {
                v.undoStack.push({
                  label: `nest under "${t.title.slice(0, 20)}"`,
                  ops: r.undoOps,
                });
              }
              new Notice(
                tr("notice.nested", {
                  title: t.title,
                  where: r.crossFile ? tr("notice.crossFile") : "",
                }),
              );
            }
          }, { awaitCachePaths });
        } catch (err) {
          new Notice(tr("notice.error", { msg: (err as Error).message }), 6000);
          v.scheduleRefresh();
        }
      })();
    });
  }

  wireTouch(v, el, t);
  const title = el.querySelector<HTMLElement>(".bt-card-title, .bt-subcard-title");
  if (title) {
    title.tabIndex = 0;
    title.setAttr("role", "button");
    title.onkeydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      v.detail.open(t, event.shiftKey);
    };
  }
  el.addEventListener("click", e => {
    e.stopPropagation();
    v.detail.open(t);
  });

  // Right-click context menu. On mobile layout, Android webviews synthesize
  // `contextmenu` from a long-press — the pointer gesture controller already
  // opens the task detail sheet for that hold, so only swallow the event here
  // instead of stacking the desktop menu on top of the sheet.
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (v.contentEl.dataset.mobileLayout === "true") return;
    v.openContextMenu(e, t);
  });
}
