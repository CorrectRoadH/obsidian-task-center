import { openQuickAdd } from "../source-actions";
import { titleText } from "../task-title";
// 周/月日历渲染（按分栏宽度排版），从 TaskCenterView god class 抽出
// （ARCHITECTURE §7.7 CalendarRenderPort / §7.14 step9）。收 v: TaskCenterView——
// 网格数学走纯函数 calendar-grid，卡片走 card.ts，区域头/导航/空态/drop zone 仍
// 复用壳的渲染 helper（renderAreaHead / renderRangeNav / makeDropZone …）。
// 导出 renderWeek / renderMonth（area projector 调）；renderDayOutline
// 为模块内部。后续可收窄为 CalendarRenderPort + PresentationCtx。

import { areaWeekStartsOn } from "../../areas";
import type { TaskCenterView } from "../../view";
import type { EffectiveTask } from "../../task-tree";
import type { WeekAreaConfig, MonthAreaConfig } from "../../types";
import { t as tr } from "../../i18n";
import { todayISO, fromISO, addDays, daysBetween, pad } from "../../dates";
import { weekdayLabel } from "../../weekday";
import { recomputeTopLevelInQuery } from "../../task-tree";
import {
  columnStats,
  deadlineRiskStats,
  buildWeekDays,
  buildMonthGrid,
  bucketByScheduledDay,
} from "./calendar-grid";
import { renderCard, wireCardEvents } from "./card";

function renderDayNumber(v: TaskCenterView, head: HTMLElement, day: string, cls: string, compactLabel?: string) {
  if (compactLabel) {
    head.createSpan({ cls, text: compactLabel });
    return;
  }
  const number = head.createEl("button", { cls: cls + " tc-day-number", text: String(fromISO(day).getDate()) });
  number.title = tr("toolbar.add") + " · " + day;
  number.setAttr("aria-label", number.title);
  number.onclick = () => openQuickAdd(v, day);
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/workflow.md#browse
export function renderWeek(
  v: TaskCenterView,
  parent: HTMLElement,
  area: WeekAreaConfig,
  areaIndex: number,
): void {
  // US-109p9: shared area head (title + 日期导航 + 编辑 entry) — one row, same
  // component as list/grid. The range nav lives in this head on every platform.
  const weekStartsOn = areaWeekStartsOn(area, v.plugin.settings.weekStartsOn);
  v.renderAreaHead(parent, areaIndex, area, {
    title: v.resolveAreaHeadTitle(area),
    renderNav: (host) => v.renderRangeNav(host, "week", weekStartsOn),
  });
  const today = todayISO();
  const days = buildWeekDays(v.state.anchorISO, weekStartsOn);

  const filter = v.getTextFilter();
  const effectiveTasks = v.scopeTasksToArea(v.getEffectiveTasks(), area.when, weekStartsOn);
  // One pass over the task set instead of one full filter per day column.
  const dayBuckets = bucketByScheduledDay(effectiveTasks, filter);
  const isCompact = v.contentEl.dataset.paneLayout !== "wide";
  let selectedDay = v.state.selectedWeekDay;
  if (!selectedDay || !days.includes(selectedDay)) {
    selectedDay = days.includes(today) ? today : days[0];
  }
  let selectedDayTasks: EffectiveTask[] = [];

  const wrapper = parent.createDiv({ cls: `bt-week${isCompact ? " bt-week-compact" : ""}` });
  wrapper.dataset.view = "week";

  for (const day of days) {
    const dayTasks = dayBuckets.get(day) ?? [];
    // Recompute top-level after query filtering: children whose parent
    // was filtered out must appear as top-level cards rather than
    // being hidden behind a parent that isn't in the result.
    const dayTasksRecomputed = recomputeTopLevelInQuery(dayTasks);
    dayTasksRecomputed.sort((a, b) => {
      if (a.effectiveDeadline && b.effectiveDeadline) return a.effectiveDeadline.localeCompare(b.effectiveDeadline);
      if (a.effectiveDeadline) return -1;
      if (b.effectiveDeadline) return 1;
      return 0;
    });
    const topLevel = dayTasksRecomputed.filter((t) => t.isTopLevelInQuery);
    if (day === selectedDay) selectedDayTasks = topLevel;
    const isToday = day === today;
    let cls = "bt-week-col";
    if (isToday) cls += " today";
    if (isCompact && day === selectedDay) cls += " selected";
    const col = wrapper.createDiv({ cls });
    // e2e drop-target selector: `[data-date="YYYY-MM-DD"]`. Stable across
    // i18n / weekday labels.
    col.dataset.date = day;
    if (isToday) col.setAttr("aria-current", "date");
    const head = col.createDiv({ cls: "bt-week-head" });
    const d = fromISO(day);
    const narrow = v.contentEl.dataset.paneLayout === "narrow";
    const weekday = weekdayLabel(d.getDay());
    const summary = columnStats(dayTasksRecomputed);
    head.createSpan({ text: narrow ? weekday.replace(/^周/, "") : weekday, cls: "bt-week-dow" });
    const compactDate = narrow ? String(d.getDate()) : `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    renderDayNumber(v, head, day, "bt-week-date", isCompact ? compactDate : undefined);
    const stats = head.createSpan({
      text: narrow ? (dayTasksRecomputed.length ? String(dayTasksRecomputed.length) : "") : summary,
      cls: "bt-week-stats",
    });
    stats.title = summary;
    if (!dayTasksRecomputed.length || (!isCompact && summary === "1")) stats.hidden = true;
    col.title = `${weekday} ${day} · ${summary}`;
    if (isCompact) {
      renderDeadlineRisk(head, col, dayTasksRecomputed, today);
      bindDayKey(col, col.title, day === selectedDay, () => {
        v.state.selectedWeekDay = day;
        v.state.selectedTaskId = null;
        v.render();
      });
    }

    const list = col.createDiv({ cls: "bt-week-list" });
    // Drop handler on the COLUMN (which carries `data-date`), not the
    // inner list. The column is the published e2e drop target; if the
    // handler lives on a child the synthesized drop event from
    // `simulateDrag()` never reaches it.
    v.makeDropZone(col, day);
    // Compact date keys are navigation/drop targets only. Rendering hidden
    // full cards here would duplicate task IDs and make automation/keyboard
    // selection hit an invisible copy before the visible outline card.
    if (!isCompact) {
      for (const t of topLevel) renderCard(v, list, t, day);
    }
  }
  if (isCompact) {
    renderDayOutline(v, wrapper, selectedDay, selectedDayTasks, "week");
  }
}

function bindDayKey(key: HTMLElement, label: string, selected: boolean, select: () => void): void {
  key.tabIndex = 0;
  key.setAttr("role", "button");
  key.setAttr("aria-pressed", String(selected));
  key.setAttr("aria-label", [label, key.querySelector(".bt-calendar-risk")?.textContent].filter(Boolean).join(" · "));
  key.addEventListener("click", select);
  key.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    select();
  });
}

export function renderMonth(
  v: TaskCenterView,
  parent: HTMLElement,
  area: MonthAreaConfig,
  areaIndex: number,
): void {
  // US-109p9: shared area head (title + 日期导航 + 编辑 entry) — one row.
  const weekStartsOn = areaWeekStartsOn(area, v.plugin.settings.weekStartsOn);
  v.renderAreaHead(parent, areaIndex, area, {
    title: v.resolveAreaHeadTitle(area),
    renderNav: (host) => v.renderRangeNav(host, "month", weekStartsOn),
  });
  const today = todayISO();
  const { first, last, gridStart, gridDays } = buildMonthGrid(
    v.state.anchorISO,
    weekStartsOn,
  );

  const wrapper = parent.createDiv({ cls: "bt-month" });
  wrapper.dataset.view = "month";
  // DOW header
  const header = wrapper.createDiv({ cls: "bt-month-header" });
  for (let i = 0; i < 7; i++) {
    const d = fromISO(addDays(gridStart, i));
    header.createDiv({ text: weekdayLabel(d.getDay()), cls: "bt-month-dow" });
  }

  const effectiveTasks = v.scopeTasksToArea(v.getEffectiveTasks(), area.when, weekStartsOn);
  const filter = v.getTextFilter();
  // One pass over the task set instead of one full filter per grid cell
  // (up to 42 cells — the old per-cell sweep was O(cells × N)).
  const dayBuckets = bucketByScheduledDay(effectiveTasks, filter);

  const grid = wrapper.createDiv({ cls: "bt-month-grid" });
  const isCompact = v.contentEl.dataset.paneLayout !== "wide";
  let selectedDay = v.state.selectedMonthDay;
  if (!selectedDay || !gridDays.includes(selectedDay)) {
    selectedDay = today >= first && today <= last ? today : first;
  }
  let selectedDayTasks: EffectiveTask[] = [];
  for (const day of gridDays) {
    const dObj = fromISO(day);
    const isCurMonth = day >= first && day <= last;
    const cell = grid.createDiv({
      cls:
        "bt-month-cell" +
        (day === today ? " today" : "") +
        (isCurMonth ? "" : " other-month") +
        (isCompact && day === selectedDay ? " selected" : ""),
    });
    // e2e drop-target selector — same contract as the week view.
    cell.dataset.date = day;
    if (day === today) cell.setAttr("aria-current", "date");
    const dayTasksAll = dayBuckets.get(day) ?? [];
    // Recompute top-level after query filtering so children whose
    // parent was filtered out become top-level cards in the cell.
    const dayTasksRecomputed = recomputeTopLevelInQuery(dayTasksAll);
    const dayTasks = dayTasksRecomputed.filter((t) => t.isTopLevelInQuery);
    if (day === selectedDay) selectedDayTasks = dayTasks;
    const head = cell.createDiv({ cls: "bt-month-cell-head" });
    renderDayNumber(v, head, day, "bt-month-cell-date", isCompact ? String(dObj.getDate()) : undefined);
    if (dayTasks.length > (isCompact ? 0 : 1)) {
      head.createSpan({ text: `${dayTasks.length}`, cls: "bt-month-cell-count" });
    }
    if (isCompact) renderDeadlineRisk(head, cell, dayTasksRecomputed, today);
    const list = cell.createDiv({ cls: "bt-month-cell-list" });
    v.makeDropZone(cell, day);
    // A condensed month cell is navigation + a drop target, not a hidden
    // second task surface. Mount cards only in the selected-day outline so
    // task IDs and keyboard/pointer targets stay unique (US-515).
    if (!isCompact) {
      for (const t of dayTasks.slice(0, 6)) {
        const chip = list.createDiv({ cls: "bt-mini-card" });
        chip.dataset.taskId = t.id;
        chip.dataset.taskStatus = t.effectiveStatus;
        chip.addClass(`bt-mini-card-${t.effectiveStatus}`);
        chip.draggable = v.contentEl.dataset.mobileLayout !== "true";
        chip.setText(titleText(t.title));
        if (t.effectiveDeadline && t.effectiveStatus === "todo") {
          const deadlineDays = daysBetween(today, t.effectiveDeadline);
          if (deadlineDays < 0) chip.addClass("overdue");
          else if (deadlineDays <= 3) chip.addClass("near-deadline");
        }
        wireCardEvents(v, chip, t);
      }
      if (dayTasks.length > 6) {
        list.createDiv({ text: `+${dayTasks.length - 6} more`, cls: "bt-mini-more" });
      }
    }
    if (isCompact) {
      bindDayKey(cell, `${day} · ${columnStats(dayTasksRecomputed)}`, day === selectedDay, () => {
        v.state.selectedMonthDay = day;
        v.state.selectedTaskId = null;
        v.render();
      });
    }
  }
  if (isCompact) {
    renderDayOutline(v, wrapper, selectedDay, selectedDayTasks, "month");
  }
}

function renderDeadlineRisk(
  parent: HTMLElement,
  owner: HTMLElement,
  tasks: EffectiveTask[],
  today: string,
  fullLabels = false,
): void {
  const risk = deadlineRiskStats(tasks, today);
  owner.dataset.overdueCount = `${risk.overdue}`;
  owner.dataset.nearDeadlineCount = `${risk.nearDeadline}`;
  if (risk.overdue === 0 && risk.nearDeadline === 0) return;

  const badges = parent.createSpan({ cls: "bt-calendar-risk" });
  if (risk.overdue > 0) {
    const label = fullLabels ? tr("meta.overdue") + " " + risk.overdue : tr("calendar.overdueShort", { n: risk.overdue });
    const badge = badges.createSpan({ cls: "bt-calendar-risk-overdue", text: label });
    badge.setAttr("aria-label", label);
    badge.title = label;
  }
  if (risk.nearDeadline > 0) {
    const label = fullLabels ? tr("meta.soon") + " " + risk.nearDeadline : tr("calendar.nearDeadlineShort", { n: risk.nearDeadline });
    const badge = badges.createSpan({ cls: "bt-calendar-risk-near", text: label });
    badge.setAttr("aria-label", label);
    badge.title = label;
  }
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/mobile-plan.md#day
function renderDayOutline(
  v: TaskCenterView,
  parent: HTMLElement,
  day: string,
  dayTasks: EffectiveTask[],
  source: "week" | "month",
): void {
  const panel = parent.createDiv({ cls: "bt-month-day-panel" });
  panel.dataset.source = source;
  panel.dataset.date = day;

  const d = fromISO(day);
  const head = panel.createDiv({ cls: "bt-month-day-panel-head" });
  head.createSpan({
    cls: "bt-month-day-panel-title",
    text: tr("month.daySchedule", {
      date: `${weekdayLabel(d.getDay())} ${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    }),
  });
  head.createSpan({
    cls: "bt-month-day-panel-count",
    text: columnStats(dayTasks),
  });

  renderDeadlineRisk(head, panel, dayTasks, todayISO(), true);
  const list = panel.createDiv({ cls: "bt-month-day-panel-list" });
  if (dayTasks.length === 0) {
    list.createDiv({ cls: "bt-month-day-empty", text: tr("sheet.empty") });
    return;
  }
  for (const t of dayTasks) renderCard(v, list, t, day);
}
