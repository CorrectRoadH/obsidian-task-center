import { CardReuse, unchangedFiles } from "./view/card-reuse";
import { renderOnboarding } from "./view/practice";
import { BoardActions } from "./view/board-actions";
import { TaskDetail } from "./view/task-detail";
import { resolveScheduledDropDate } from "./areas";
import { ItemView, Scope, Modal, WorkspaceLeaf, Notice, Platform, setIcon } from "obsidian";
import { ParsedTask, VIEW_TYPE_TASK_CENTER } from "./types";
import { formatMinutes } from "./parser";
import { TaskCenterApi } from "./api";
import { todayISO, addDays, shiftMonth, startOfWeek, startOfMonth, isoWeekNumber } from "./dates";
import { t as tr } from "./i18n";
import { animateOut } from "./anim";
import { TabDwellTracker } from "./view/dnd";
import { UndoStack, UndoEntry, UndoOp, buildLineUndoOps } from "./view/undo";
import { shouldCloseFilterPopoverOnPointerDown, isClickInsideFilterControls } from "./view/filter-popover";
import { isMobileMode } from "./platform";
import { classifyPaneLayout, countGroupTasks, groupPeriodRoots, summarizeAreaTasks } from "./view/presentation";

import { mapAreaAt } from "./layout-ops";
import { renderTitle, TitleOverflow } from "./view/render/title";
import { Masonry, configureGrid } from "./view/masonry";
import { decorateLayout, attachScheduleStrip } from "./view/direct-layout";
import { QueryEditorView, type QueryEditorScope, type QueryEditorAreaTab } from "./view/query-editor";
import { renderMigrationGate } from "./view/migration-gate";
import type { FilterPopoverKey, TabKey, ViewState } from "./view/state";
import { inWorkflow, type Workflow, TaskTree } from "./task-tree";
import type { EffectiveTask } from "./task-tree";
import { projectListArea } from "./query/projection";
import { compileQueryFilter, applyQueryFilters, queryFilterHasActiveConditions } from "./query/filter";
import { TabOverflowMeasure } from "./view/tab-overflow";
import { suggestSavedViewName, askSavedViewName, saveCurrentView } from "./view/saved-view-actions";
import { openManageTabsSheet } from "./view/manage-tabs";
import { createCapture, openQuickAdd, openContextMenu as openTaskContextMenu } from "./view/source-actions";
import { renderCard } from "./view/render/card";
import { renderWeek, renderMonth } from "./view/render/calendar";
import { renderTabBar } from "./view/tabbar";
import { renderToolbar } from "./view/toolbar";
import { statusFilterLabel } from "./view/area-filter-model";
import {
  applyQueryPresetFilters,
  builtinSavedViewId,
  collectAreas,
  computeQueryPresetSnapshot,
  clearQueryPresetFilters as emptySavedViewFilters,
  sameQueryPresetContent,
  renameQueryPresetById,
  normalizeQueryPreset,
  normalizeQueryStatus,
  tagsToExpr,
  updateQueryPresetById,
  visibleQueryPresets,
  queryPresetTagString,
} from "./saved-views";
import type {
  AreaConfig,
  AreaType,
  GridAreaConfig,
  LayoutNode,
  ListAreaConfig,
  WeekAreaConfig,
  MonthAreaConfig,
  UnknownAreaConfig,
  QueryPreset,
  QueryPresetFilters,
  QueryPresetViewConfig,
} from "./types";
import { isStackNode } from "./types";
import { areaSupportsWhen, areaHandler } from "./areas";
import type { QueryTimeField } from "./types";
import type TaskCenterPlugin from "./main";

type FilterControlsRerender = () => void;
// `UndoOp` and `UndoEntry` re-exported from `./view/undo` (the canonical
// definitions). Local re-export so existing usage in this file compiles.
export type { UndoOp, UndoEntry };

function normalizeFilterTag(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("#") ? trimmed.toLowerCase() : `#${trimmed.toLowerCase()}`;
}

function parseFilterTags(value: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of value.split(",")) {
    const tag = normalizeFilterTag(part);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

class SwitchTabConfirmModal extends Modal {
  private onSave: () => void;
  private onSwitch: () => void;

  constructor(app: import("obsidian").App, onSave: () => void, onSwitch: () => void) {
    super(app);
    this.onSave = onSave;
    this.onSwitch = onSwitch;
  }

  onOpen() {
    this.modalEl.addClass("task-center-modal");
    this.titleEl.setText(tr("savedViews.switchDirtyTitle"));
    this.contentEl.createEl("p", { text: tr("savedViews.switchDirtyBody") });
    const row = this.contentEl.createDiv({ cls: "bt-confirm-row" });
    row.createEl("button", {
      text: tr("savedViews.switchDirtySave"),
      cls: "bt-confirm-btn bt-confirm-btn--primary",
    }).addEventListener("click", () => { this.close(); this.onSave(); });
    row.createEl("button", {
      text: tr("savedViews.switchDirtyDiscard"),
      cls: "bt-confirm-btn",
    }).addEventListener("click", () => { this.close(); this.onSwitch(); });
    row.createEl("button", {
      text: tr("savedViews.switchDirtyCancel"),
      cls: "bt-confirm-btn",
    }).addEventListener("click", () => this.close());
  }

  onClose() { this.contentEl.empty(); }
}

// Per-area render dispatch as a total registry, mirroring query/projection.ts
// AREA_PROJECTORS and areas.ts HANDLERS. Record<AreaType,…> keeps the renderer
// set exhaustive: a new AreaType with no renderer fails to compile. list/grid
// share renderListArea (grid is the multi-column CSS variant), same as
// AREA_PROJECTORS routes both to projectListArea. The `as XxxConfig` casts
// mirror AREA_PROJECTORS — the union is already narrowed by node.type at the
// call site. (REFACTOR.md §4.7: only this render-registry core was adopted.)
type AreaRenderer = (v: TaskCenterView, el: HTMLElement, area: AreaConfig, areaIndex: number) => void;
const AREA_RENDERERS: Record<AreaType | "unknown", AreaRenderer> = {
  list: (v, el, area, i) => v.renderListArea(el, area as ListAreaConfig, false, i),
  grid: (v, el, area, i) => v.renderListArea(el, area as GridAreaConfig, true, i),
  week: (v, el, area, i) => renderWeek(v, el, area as WeekAreaConfig, i),
  month: (v, el, area, i) => renderMonth(v, el, area as MonthAreaConfig, i),
  drop: (v, el, area) => v.renderTrashZone(el, area),
  unknown: (v, el, area) => v.renderUnknownArea(el, area as UnknownAreaConfig),
};

export class TaskCenterView extends ItemView {
  plugin: TaskCenterPlugin;
  api: TaskCenterApi;
  tasks: ParsedTask[] = [];
  tree = new TaskTree([]);
  readonly collapsedBranches = new Set<string>();
  readonly actions = new BoardActions(this);
  readonly detail = new TaskDetail(this);
  state: ViewState;
  private refreshTimer: number | null = null;
  private cacheVersion = 0;
  private lastSnapshot?: ParsedTask[];
  private readonly scrollByView = new Map<string, number>();
  cardReuse?: CardReuse;
  private renderedTasks?: ParsedTask[];
  private cacheOnly = true;
  private capture?: HTMLElement;
  workflow?: Workflow;

  async openSearchResult(task: ParsedTask) {
    await this.reloadTasks();
    const current = this.tree.byId.get(task.id);
    if (!current || current.rawLine !== task.rawLine) {
      new Notice(tr("tree.changed"));
      return;
    }
    this.detail.open(current);
  }

  private renderWorkflow(body: HTMLElement, group: Workflow) {
    const today = todayISO();
    const matches = this.tree.tasks.filter(t => inWorkflow(t, group, today));
    const list = body.createDiv({ cls: "tc-flow-list" });
    list.createEl("h3", { text: tr(`flow.${group}`) + " · " + matches.length });
    if (!matches.length) {
      list.createEl("p", { text: tr("flow.empty") });
      list.createEl("button", { text: tr("toolbar.add") }).onclick = () => openQuickAdd(this);
    }
    for (const task of matches) renderCard(this, list, task, null, true);
  }
  private railCollapsed = false;
  private editingId?: string;
  private editingDraft = false;
  private readonly areaKeys = new WeakMap<HTMLElement, string>();
  private retainedAreas?: Map<number, HTMLElement>;
  private readonly listResults = new Map<string, ReturnType<typeof projectListArea>>();

  get editingLayout(): boolean {
    return this.editingId === this.state.savedViewId && this.contentEl.dataset.mobileLayout !== "true";
  }

  toggleLayout(): void {
    this.editingId = this.editingLayout ? undefined : this.activeSavedView().id;
    this.render();
  }

  addLayoutArea(event: MouseEvent): void {
    this.queryEditor.openAddAreaMenu(event, []);
  }

  get usesRail(): boolean {
    return this.contentEl.dataset.paneLayout === "wide" && !this.railCollapsed;
  }

  toggleRail(): void {
    this.railCollapsed = !this.railCollapsed;
    this.render();
  }
  private cacheUnsub: (() => void) | null = null;
  // Cross-tab drag dwell: hovering a card over a tab head for 600ms switches
  // tabs. UX.md §6.1 / ARCHITECTURE.md §11. One tracker for the whole view —
  // tab heads route their dragover events through `update()`.
  dwellTracker = new TabDwellTracker<string>({
    durationMs: 600,
    onCommit: (id) => this.activateSavedViewById(id),
  });
  // US-128: Ctrl/Cmd+Z undo stack. Only records writes initiated from this
  // view (drag / keyboard / quick-add). CLI writes are not captured —
  // they're scriptable and idempotent enough that auto-undo would be more
  // confusing than helpful (UX.md §6.7). Capped at 20 entries (UndoStack.MAX).
  // see USER_STORIES.md
  undoStack: UndoStack;
  private dismissUndo?: () => void;
  // US-153: ids of tasks the user just marked done via the ✔ check *in this
  // view session*. They bypass the status filter (filter.ts exemptStatusIds),
  // so a freshly-completed card lingers in place — rendered in its done state
  // (US-152) but still interactive — instead of vanishing the instant it is
  // checked off. Cleared on every genuine "re-enter view" (onOpen / tab switch
  // / cache-driven full refresh), never by the in-place re-render that the
  // completion toggle itself triggers.
  justCompletedIds = new Set<string>();
  // US-153: our own ✔ write triggers a cache `changed` → debounced
  // scheduleRefresh. That refresh must NOT clear `justCompletedIds` (it isn't a
  // user re-entering the view, it's the echo of the completion we just made).
  // toggleDone sets this so the next scheduleRefresh skips the clear exactly
  // once; genuine external changes still clear.
  private skipNextRefreshClear = false;
  filterPopoverOpen: FilterPopoverKey | null = null;
  // US-109q: desktop "更多" overflow tabs dropdown open state. Mirrors the
  // per-area filter popover model — open/close is a render-time flag closed by
  // outside pointerdown / Esc / row select / button toggle (mobile uses a sheet).
  overflowTabsMenuOpen = false;
  // US-109q: desktop tab-overflow geometry (measured-width cache + fit state).
  readonly tabOverflow = new TabOverflowMeasure({
    visibleTabs: () => this.visibleQueryTabs(),
    usesRail: () => this.usesRail,
    findTabbar: () => this.contentEl.querySelector<HTMLElement>(".bt-tabbar"),
    requestRender: () => this.render(),
  });
  // Render-time DFS area counter, reset at the start of renderViewLayout so each
  // rendered area's index matches collectAreas(layout) order (for setAreaWhen).
  private renderAreaCounter = 0;
  // Whether the first content area has been seen this render pass — used to
  // give that area a title fallback (the tab name) so its header is labeled.
  private firstContentPlaced = false;
  // US-109p10: the Query editor panel (its render + transient scope/area state)
  // lives in view/query-editor.ts now; this view just holds the instance and
  // exposes the shared helpers it reads.
  private readonly queryEditor = new QueryEditorView(this);
  // US-109z2: secondary time fields (deadline/completed/created) the user has
  // progressively added in the area filter this session (scheduled is always
  // shown). Transient UI state — fields with a value show regardless.
  readonly areaFilterExtraFields = new Set<QueryTimeField>();
  // US-109z2: whether the area filter's tag select popover is open. A click-to-
  // open dropdown keeps the panel short when there are many tags.
  areaTagPopoverOpen = false;
  private dateCalendarAnchorISO = startOfMonth(todayISO());
  private pendingDateRangeStart: string | null = null;
  private readonly titleOverflow = new TitleOverflow();
  readonly masonry = new Masonry();
  private viewResizeObserver: ResizeObserver | null = null;
  tabDrafts = new Map<string, QueryPreset>();
  private readonly collapsedGroups = new Set<string>();
  private expandedListAreas = new Set<string>();

  constructor(leaf: WorkspaceLeaf, plugin: TaskCenterPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.api = plugin.api;
    this.undoStack = new UndoStack(this.app, {
      onTopChanged: () => this.dismissUndo?.(),
      onApplied: entry => {
        this.detail.afterUndo(entry);
        this.scheduleRefresh();
      },
      notify: (msg, ms) => new Notice(msg, ms),
    });
    const restoredSavedView = this.initialSavedViewFromSettings();
    const restoredFilters = restoredSavedView ? applyQueryPresetFilters(restoredSavedView) : emptySavedViewFilters();
    const restoredTab = restoredSavedView
      ? this.tabForSavedView(restoredSavedView, "today")
      : "today";
    this.state = {
      // Priority: last-saved query preset → default saved query preset → first visible query tab.
      tab: restoredTab,
      anchorISO: todayISO(),
      selectedTaskId: null,
      filter: restoredFilters.search,
      savedViewId: restoredFilters.savedViewId,
      savedViewTag: restoredFilters.tag,
      savedViewTime: restoredFilters.time,
      savedViewStatus: restoredFilters.status,
      showUnscheduledPool: true,
      collapsedWeeks: new Set(),
      selectedWeekDay: null,
      selectedMonthDay: null,
    };
  }

  getViewType(): string {
    return VIEW_TYPE_TASK_CENTER;
  }
  getDisplayText(): string {
    return "Task center";
  }
  getIcon(): string {
    return "kanban-square";
  }

  private initialSavedViewFromSettings(): QueryPreset | null {
    for (const preferredId of [this.plugin.settings.lastSavedViewId, this.plugin.settings.defaultSavedViewId]) {
      if (!preferredId) continue;
      const match = this.plugin.settings.queryPresets.find((view) => view.id === preferredId);
      if (match) {
        const normalized = normalizeQueryPreset(match);
        if (!normalized.hidden) return normalized;
      }
    }
    return visibleQueryPresets(this.plugin.settings.queryPresets)[0] ?? null;
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("task-center-view");
    // Immediate placeholder so the tab doesn't flash blank on slow-parse vaults.
    this.contentEl.empty();
    this.contentEl.createDiv({ cls: "bt-loading", text: tr("loading") }).setAttr("role", "status");
    // US-153: a fresh open starts a new view session — no lingering completions.
    this.justCompletedIds.clear();
    await this.reloadTasks();
    this.bumpCacheVersion();
    this.render();

    // Subscribe to the cache — and ONLY the cache. Vault and metadataCache
    // events are handled in one place (cache.bind in main.ts); the view reads
    // a settled snapshot via flatten() after each `cache.changed`. This is
    // the structural fix for #3 large-vault event-flood regression (double subscription → event flood).
    this.cacheUnsub = this.plugin.cache.on("changed", () => this.scheduleRefresh(true));

    // US-166: Obsidian handles Ctrl+number before DOM bubbling. A focused
    // view scope reserves these keys for the board instead of workspace tabs.
    this.scope = new Scope(this.app.scope);
    for (let index = 1; index <= 9; index++) {
      this.scope.register(["Ctrl"], String(index), (event) => {
        this.handleKey(event);
        return event.defaultPrevented ? false : undefined;
      });
    }
    // Keyboard
    this.contentEl.tabIndex = 0;
    this.registerDomEvent(this.contentEl, "keydown", (e) => this.handleKey(e));
    // 使用 capture 阶段确保在 Obsidian 可能阻止冒泡前捕获 pointerdown。
    // 使用 activeDocument 而非 document，保证 popout 窗口兼容。
    this.registerDomEvent(activeDocument, "pointerdown", (e) => this.handleFilterOutsidePointerDown(e), { capture: true });

    // US-502 / US-514: pane width controls presentation; real/forced mobile
    // controls input modality. A narrow desktop pane must keep pointer affordances.
    this.applyPresentation();
    this.registerDomEvent(window, "resize", () => {
      const layoutChanged = this.applyPresentation();
      this.detail.alignDock();
      this.tabOverflow.onResize();
      if (layoutChanged) this.render();
    });
    this.viewResizeObserver = new ResizeObserver(() => {
      const layoutChanged = this.applyPresentation();
      this.detail.alignDock();
      this.tabOverflow.onResize();
      if (layoutChanged) this.render();
    });
    this.viewResizeObserver.observe(this.contentEl);
    this.detail.alignDock();

    // US-408: refresh when the user changes Obsidian's UI language.
    // Obsidian fires `css-change` on every theme/language reload; that's
    // our cheapest cross-platform signal. `t()` already re-detects the
    // locale on each call (i18n.ts), so the normal debounced refresh path
    // produces localized strings without a separate locale cache.
    this.registerEvent(this.app.workspace.on("css-change", () => this.scheduleRefresh()));
  }

  /** Idempotent — write orthogonal pane-layout and interaction attributes. */
  private applyPresentation(): boolean {
    const measuredWidth = this.contentEl.getBoundingClientRect().width || this.contentEl.clientWidth;
    const paneLayout = measuredWidth ? classifyPaneLayout(measuredWidth) : (this.contentEl.dataset.paneLayout ?? "narrow");
    const mobileLayout = isMobileMode() || !!this.plugin.settings.mobileForceLayout;
    const changed = this.contentEl.dataset.paneLayout !== paneLayout;
    this.contentEl.dataset.paneLayout = paneLayout;
    this.contentEl.dataset.mobileLayout = mobileLayout ? "true" : "false";
    this.contentEl.dataset.obsidianMobile = Platform.isMobile ? "true" : "false";
    return changed;
  }

  onClose(): Promise<void> {
    this.dismissUndo?.();
    const closing = this.detail.close();
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    if (this.cacheUnsub) {
      this.cacheUnsub();
      this.cacheUnsub = null;
    }
    this.titleOverflow.disconnect();
    this.masonry.disconnect();
    this.viewResizeObserver?.disconnect();
    this.viewResizeObserver = null;
    this.dwellTracker.reset();
    this.scrollByView.clear();
    this.capture = undefined;
    this.renderedTasks = undefined;
    this.lastSnapshot = undefined;
    this.listResults.clear();
    this.editingId = undefined;
    this.tabDrafts.clear();
    this.expandedListAreas.clear();
    return closing;
  }

  scheduleRefresh(cacheOnly = false) {
    this.cacheOnly &&= cacheOnly;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      void (async () => {
        this.refreshTimer = null;
        const incremental = this.cacheOnly;
        this.cacheOnly = true;
        // US-153: a cache-driven full refresh is normally a genuine "re-enter
        // view" moment — drop the just-completed exemption so freshly-done
        // cards now settle out by the normal status filter. But skip the clear
        // once if this refresh is merely the echo of our own ✔ write.
        if (this.skipNextRefreshClear) {
          this.skipNextRefreshClear = false;
        } else {
          this.justCompletedIds.clear();
        }
        await this.reloadTasks();
        this.bumpCacheVersion();
        this.detail.syncSource();
        if (incremental) this.refreshCards();
        else this.render();
      })();
    }, 400);
  }

  private refreshCards() {
    if (!this.renderedTasks || this.editingLayout || this.contentEl.dataset.mobileLayout === "true") {
      this.render();
      return;
    }
    const focused = this.contentEl.ownerDocument.activeElement;
    const restoreFocus = focused instanceof HTMLElement && this.contentEl.contains(focused);
    this.cardReuse = new CardReuse(this.contentEl, unchangedFiles(this.renderedTasks, this.tasks));
    try { this.render(); }
    finally { this.cardReuse = undefined; }
    if (restoreFocus && focused.isConnected) focused.focus({ preventScroll: true });
  }

  bumpCacheVersion() {
    this.cacheVersion++;
    this.contentEl.dataset.testCacheVersion = String(this.cacheVersion);
  }

  private findCardEl(taskId: string): HTMLElement | null {
    return this.contentEl.querySelector(
      `[data-task-id="${CSS.escape(taskId)}"]`,
    );
  }

  /**
   * Animate the source card out while running the data mutation in parallel,
   * then refresh immediately (bypassing the debounce so there's no awkward
   * 400ms gap between the fade-out and the layout settling).
   *
   * If the action no-ops (e.g. drop on the same day), the card briefly fades
   * and then reappears in the next render — accepted as a minor cost in
   * exchange for keeping every removal-style action smooth.
   *
   * For actions that add/remove lines (nest, add) the metadata cache lags
   * the file write — its cached `listItems` line numbers point at the wrong
   * content until the cache reparses. Pass `awaitCachePaths` so we wait for
   * `metadataCache.on('changed')` on each affected file before the render.
   */
  // US-125 task #33 observability gate. Disabled in release builds so Task
  // Center does not read browser storage for ad-hoc debug flags.
  private isDebugLogging(): boolean {
    return false;
  }

  async runWithRemoveAnim(
    taskId: string,
    action: () => Promise<unknown>,
    opts: { awaitCachePaths?: string[] } = {},
  ): Promise<void> {
    const card = this.findCardEl(taskId);
    // Register the cache listener BEFORE kicking off the action so we can't
    // miss a 'changed' event that fires while our awaits are queued.
    const cacheReady = opts.awaitCachePaths && opts.awaitCachePaths.length > 0
      ? this.waitForCacheUpdate(opts.awaitCachePaths)
      : Promise.resolve();
    await Promise.all([
      card ? animateOut(card) : Promise.resolve(),
      action(),
    ]);
    await cacheReady;
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    await this.reloadTasks();
    this.render();
  }

  /**
   * US-153: toggle a card's done state from the ✔ check. Unlike
   * `runWithRemoveAnim`, the card does NOT fade out and vanish. The toggle is
   * symmetric in BOTH directions — whichever way the status flips, the card
   * lingers in place until the next genuine view re-entry:
   *
   *  - todo → done: in a TODO view the now-done card would normally be filtered
   *    out; the exemption keeps it visible (in its done state, US-152).
   *  - done → todo (undone): in a Completed view the now-todo card would
   *    normally be filtered out; the exemption keeps it visible too, so the user
   *    can re-toggle or act on it.
   *
   * So `justCompletedIds` holds every id whose status was just toggled here
   * (either direction) — it is a "recently toggled, exempt from status filter"
   * set, cleared only on real view re-entry (see `applySavedView`,
   * `scheduleRefresh`, `onOpen`). The in-place reload+render below deliberately
   * does NOT clear it, otherwise the card would vanish the instant we re-render.
   */
  private readonly toggling = new Set<string>();

  async toggleDone(t: EffectiveTask): Promise<void> {
    if (this.toggling.has(t.id)) return;
    if (this.tree.byId.get(t.id)?.hash !== t.hash) {
      new Notice(tr("tree.changed"));
      return;
    }
    this.toggling.add(t.id);
    try {
      await this.commitToggle(t);
    } catch (error) {
      new Notice(tr("notice.error", { msg: (error as Error).message }));
      this.scheduleRefresh();
    } finally {
      this.toggling.delete(t.id);
    }
  }

  private async commitToggle(t: EffectiveTask): Promise<void> {
    const wasDone = t.effectiveStatus === "done";
    const result = wasDone ? await this.api.undone(t.id) : await this.api.done(t.id);
    this.recordUndoableWrite(wasDone ? "mark undone" : "mark done", t, result, wasDone ? tr("notice.undone") : tr("sheet.done"));
    // Exempt this id from status filtering regardless of direction, so the card
    // stays put after either done or undone.
    this.justCompletedIds.add(t.id);
    // The file write above echoes back as a cache `changed` → debounced
    // scheduleRefresh. Tell that one refresh not to clear the exemption set,
    // so the just-toggled card keeps lingering.
    this.skipNextRefreshClear = true;
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    // US-153: the file write echoes back as an ASYNC cache reparse. Wait for it
    // before reload+render — otherwise the in-place re-render can read pre-reparse
    // state, so the lingering card (kept by the id-based justCompletedIds
    // exemption) renders its OLD status: it stays put but without the done class.
    // Mirrors runWithRemoveAnim / nestFromMobile, which already await the cache.
    await this.waitForCacheUpdate([t.path]);
    await this.reloadTasks();
    this.detail.afterToggle(t, result.after);
    this.render();
  }

  /**
   * Resolve once `TaskCache` has emitted `'changed'` for every file in
   * `paths` (or after `timeoutMs` as a safety net). Used after structural
   * mutations so the next render sees up-to-date list-item line numbers.
   *
   * Reads `cache.on("changed")` (post-reparse), not raw metadataCache
   * (ARCHITECTURE.md §3.1: cache is the sole subscriber to vault events).
   */
  waitForCacheUpdate(paths: string[], timeoutMs = 1500): Promise<void> {
    const remaining = new Set(paths);
    if (remaining.size === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let timer: number | null = null;
      const off = this.plugin.cache.on("changed", (changedPaths: Set<string>) => {
        for (const p of changedPaths) remaining.delete(p);
        if (remaining.size === 0) {
          if (timer !== null) window.clearTimeout(timer);
          off();
          resolve();
        }
      });
      timer = window.setTimeout(() => {
        off();
        resolve();
      }, timeoutMs);
    });
  }

  async reloadTasks() {
    // Wait for any in-flight single-file reparses to settle, so the snapshot
    // we take below reflects every metadataCache event Obsidian has dispatched
    // up to now. Without this, a write-then-reload race could read pre-parse
    // state.
    //
    // First reload also primes the cache (single full-vault pass, skipping
    // files Obsidian has confirmed task-free). Subsequent calls are cache
    // hits — `cache.ensureAll` returns the existing flatten().
    await this.plugin.cache.forFlush();
    const all = await this.plugin.cache.ensureAll();
    if (this.lastSnapshot === all) return;
    this.lastSnapshot = all;
    this.listResults.clear();
    // US-107: silently drop blank-title task lines from the board. They're
    // valid markdown (`- [ ] ⏳ 2026-04-25`) but produce no useful card.
    // Filtering here also removes them from tab counts and tree traversals.
    this.tasks = all.filter((t) => t.title.trim() !== "");
    this.api = this.plugin.api.forSnapshot(this.tasks);
    this.tree = new TaskTree(this.tasks);
    const keys = new Set(this.tasks.map(t => t.id + ":" + t.hash));
    for (const key of this.collapsedBranches) if (!keys.has(key)) this.collapsedBranches.delete(key);
  }

  getEffectiveTasks(): EffectiveTask[] { return this.tree.tasks; }

  getEffectiveChildren(parentId: string): EffectiveTask[] { return this.tree.visible(parentId); }

  /**
   * Test hook (ARCHITECTURE.md §8.5). Flushes the 400ms `scheduleRefresh`
   * debounce and any reparse the cache has in flight, so e2e can wait on a
   * single Promise instead of polling DOM versions.
   */
  async __forFlush(): Promise<void> {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
      await this.reloadTasks();
      this.bumpCacheVersion();
      this.render();
    }
    await this.plugin.cache.forFlush();
  }

  // US-405: persist the last-active tab so the next Obsidian open lands on
  // the same view the user closed on. Read back in the constructor's
  // ViewState init (priority: lastTab → defaultView → "week").
  // see USER_STORIES.md
  setTab(tab: TabKey) {
    const builtIn = this.plugin.settings.queryPresets.find((view) => view.id === this.builtinSavedViewIdForTab(tab));
    if (builtIn) {
      this.activateSavedView(builtIn);
      return;
    }
    this.state.tab = tab;
    if (tab !== "list") this.plugin.settings.lastTab = tab;
    this.plugin.saveSettings().catch(() => undefined);
    this.render();
  }

  render() {
    const el = this.contentEl;
    const oldBody = el.querySelector<HTMLElement>(".bt-body");
    const previous = oldBody?.dataset.scrollOwner;
    const current = this.workflow ? "flow:" + this.workflow : this.state.savedViewId ?? "";
    if (previous && oldBody) this.scrollByView.set(previous, oldBody.scrollTop);
    const savedScrollTop = this.scrollByView.get(current) ?? 0;
    const resumeEntry = this.capture?.contains(activeDocument.activeElement) ?? false;
    if (this.editingId !== current) this.editingId = undefined;
    const previousBand = oldBody?.dataset.paneLayout;
    const retained = new Map<number, HTMLElement>();
    if (this.renderedTasks === this.tasks && previousBand === el.dataset.paneLayout && this.editingDraft && previous === current && el.dataset.mobileLayout !== "true") {
      oldBody?.querySelectorAll<HTMLElement>(".bt-area[data-layout-index]").forEach(node => {
        if (!node.closest(".tc-single-list")) retained.set(Number(node.dataset.layoutIndex), node);
      });
    }
    this.renderedTasks = this.tasks;
    const railTop = el.querySelector(".tc-rail")?.scrollTop ?? 0;

    this.titleOverflow.disconnect();
    this.masonry.disconnect();
    el.empty();
    el.addClass("task-center-view");

    // US-414 / US-415: when legacy view data was detected at load, the board
    // must NOT render — instead the whole view becomes a full-screen upgrade
    // gate. This guarantees the board never has to cope with two data shapes:
    // the migration is confirmed (and persisted) here before any tab/toolbar/
    // body is drawn.
    if (this.plugin.migratedLegacyCount > 0) {
      renderMigrationGate(el, this.plugin);
      return;
    }

    this.applyPresentation();
    el.toggleClass("tc-with-rail", this.usesRail);
    const rail = this.usesRail ? el.createDiv({ cls: "tc-rail" }) : null;
    if (rail) rail.createDiv({ cls: "tc-rail-title", text: tr("design.views") });
    const header = el.createDiv({ cls: "bt-header" });
    renderTabBar(this, rail ?? header);
    if (rail) {
      rail.scrollTop = railTop;
      rail.querySelector(".bt-tab.active")?.scrollIntoView({ block: "nearest" });
    }
    this.renderMobileStatusRow(header);
    renderToolbar(this, header);

    const body = el.createDiv({ cls: "bt-body" });
    body.dataset.scrollOwner = current;
    body.dataset.paneLayout = el.dataset.paneLayout;
    if (previous && previous !== current) body.addClass("tc-arrive");
    if (el.dataset.paneLayout !== "narrow" && el.dataset.mobileLayout !== "true") {
      this.capture ??= createCapture(this);
      const utility = header.querySelector(".bt-toolbar-utility");
      if (utility && el.dataset.paneLayout === "wide") utility.before(this.capture);
      else body.appendChild(this.capture);
      if (resumeEntry) this.capture.querySelector("input")?.focus({ preventScroll: true });
    }
    el.toggleClass("tc-arranging", this.editingLayout);
    if (this.workflow) this.renderWorkflow(body, this.workflow);
    else if (this.tasks.length === 0 && !this.editingLayout) {
      renderOnboarding(body, el.dataset.mobileLayout === "true", this.app, () => openQuickAdd(this));
    } else {
      this.retainedAreas = retained;
      try { this.renderViewLayout(body); } finally { this.retainedAreas = undefined; }
    }

    if (el.dataset.paneLayout !== "narrow" && el.dataset.mobileLayout !== "true") {
      this.renderFooter(el);
    }
    this.detail.alignDock();

    this.titleOverflow.attach(body);
    this.masonry.attach(body, current);

    // Restore scroll after layout settles
    if (savedScrollTop > 0) {
      const newBody = el.querySelector(".bt-body");
      if (newBody) {
        // rAF ensures contents are laid out so scrollTop clamps correctly
        window.requestAnimationFrame(() => {
          newBody.scrollTop = savedScrollTop;
        });
      }
    }
  }

  /**
   * US-507 (mobile portion): on narrow viewports there's no Obsidian status
   * bar slot, so we mirror `📋 N today · ⚠ M overdue` inside the board
   * header. Always rendered; styles.css hides it on ≥600px (where the real
   * status bar widget is visible).
   */
  private renderMobileStatusRow(header: HTMLElement) {
    const today = todayISO();
    const effectiveTasks = this.getEffectiveTasks();
    const todo = effectiveTasks.filter((t) => t.effectiveStatus === "todo");
    const todayCount = todo.filter((t) => t.effectiveScheduled === today && t.isTopLevelInQuery).length;
    const overdue = todo.filter((t) => t.effectiveDeadline && t.effectiveDeadline < today && t.isTopLevelInQuery).length;
    // US-512: this row is a GLOBAL today/overdue mirror, not the selected view's
    // count. Sitting right under the tab strip, an empty "今日 0" reads as "this
    // tab has 0 items" and collides with the tab's own count badge — so render
    // nothing when there is no signal (today 0 + overdue 0).
    if (todayCount === 0 && overdue === 0) return;
    const row = header.createDiv({ cls: "bt-mobile-status" });
    // task #43: same i18n keys as the desktop status bar so the two
    // surfaces stay in lock-step under any locale.
    const parts = [tr("status.today", { n: todayCount })];
    if (overdue > 0) parts.push(tr("status.overdue", { n: overdue }));
    row.setText(parts.join(" · "));
  }

  // ---------- Header ----------

  // @concord-code
  // @concord-implements docs/feature/task-board/README.md
  renderRangeNav(parent: HTMLElement, unit: "week" | "month", weekStartsOn: 0 | 1) {
    const nav = parent.createDiv({ cls: "bt-nav" });
    const prev = nav.createEl("button");
    setIcon(prev, "chevron-left");
    prev.setAttr("aria-label", unit === "week" ? tr("toolbar.prevWeek") : tr("toolbar.prevMonth"));
    prev.dataset.action = "nav-prev";
    const todayLabel =
      unit === "week"
        ? tr("toolbar.weekNo", { n: isoWeekNumber(this.state.anchorISO) })
        : tr("toolbar.monthNo", { n: Number(this.state.anchorISO.slice(5, 7)) });
    const today = nav.createEl("button", { text: todayLabel });
    today.setAttr("aria-label", tr("toolbar.today"));
    today.dataset.action = "nav-today";
    const next = nav.createEl("button");
    setIcon(next, "chevron-right");
    next.setAttr("aria-label", unit === "week" ? tr("toolbar.nextWeek") : tr("toolbar.nextMonth"));
    next.dataset.action = "nav-next";
    const label = nav.createSpan({ cls: "bt-nav-label" });
    label.setText(this.navLabel(unit, weekStartsOn));
    // US-109p9: week / month no longer carry a bespoke filter chip here. Their
    // filter / summary / title edit entry is the shared area head 编辑 button
    // (renderAreaHead), same as list / grid.

    prev.addEventListener("click", () => {
      this.state.anchorISO =
        unit === "week"
          ? addDays(this.state.anchorISO, -7)
          : shiftMonth(this.state.anchorISO, -1);
      this.render();
    });
    next.addEventListener("click", () => {
      this.state.anchorISO =
        unit === "week"
          ? addDays(this.state.anchorISO, 7)
          : shiftMonth(this.state.anchorISO, 1);
      this.render();
    });
    today.addEventListener("click", () => {
      this.state.anchorISO = todayISO();
      this.render();
    });
  }

  renderSavedViewsActionControls(
    parent: HTMLElement,
    rerenderControls?: FilterControlsRerender,
    options: { includeSaveAs?: boolean; includeDsl?: boolean; includeManage?: boolean; contextualSaveAs?: boolean } = {},
  ): void {
    const selectedView = this.activeSavedView();
    const dirty = this.isSelectedSavedViewDirty(selectedView);

    const makeSaveAs = () => {
      const save = parent.createEl("button", { text: tr("savedViews.save"), cls: "bt-saved-view-save" });
      save.dataset.action = "save-current-view";
      save.addEventListener("click", () => {
        void (async () => {
          const name = await askSavedViewName(this, `${selectedView.name} Copy`);
          if (!name || !name.trim()) return;
          await saveCurrentView(this, name.trim());
          this.refreshFilterControls(rerenderControls);
        })();
      });
    };

    if (dirty) {
      const update = parent.createEl("button", {
        text: tr("savedViews.update"),
        cls: "bt-saved-view-save bt-saved-view-save--primary",
      });
      update.dataset.action = "update-current-view";
      update.addEventListener("click", () => {
        void (async () => {
          await this.updateCurrentSavedView(selectedView);
          this.refreshFilterControls(rerenderControls);
        })();
      });

      // DESIGN §5.0: "另存为新 tab" is a current-query action — surface it only
      // when there is a draft to save (Office-style contextual command).
      if (options.includeSaveAs && options.contextualSaveAs) makeSaveAs();

      const discard = parent.createEl("button", {
        text: tr("savedViews.discard"),
        cls: "bt-saved-view-save",
      });
      discard.dataset.action = "discard-current-view";
      discard.addEventListener("click", () => {
        this.discardCurrentDraft();
        this.refreshFilterControls(rerenderControls);
      });
    }

    // Non-contextual save-as (the full Query Editor panel) stays always visible.
    if (options.includeSaveAs && !options.contextualSaveAs) makeSaveAs();

    if (options.includeDsl) {
      // US-109p10: single editor entry. Opens the unified 编辑视图 (Tab) panel,
      // where DSL is a section alongside layout / save-as / manage — no separate
      // DSL modal anymore.
      const dsl = parent.createEl("button", {
        text: tr("savedViews.editQuery"),
        cls: "bt-saved-view-save",
      });
      dsl.dataset.action = "edit-current-view-dsl";
      dsl.addEventListener("click", () => this.openQueryControlsSheet({ scope: "tab" }));
    }

    if (options.includeManage) {
      const manage = parent.createEl("button", {
        text: tr("savedViews.manage"),
        cls: "bt-saved-view-save",
      });
      manage.dataset.action = "manage-query-tabs";
      manage.addEventListener("click", () => openManageTabsSheet(this));
    }
  }

  openPluginSettings(): void {
    const setting = (this.app as unknown as {
      setting: { open: () => void; openTabById: (id: string) => void };
    }).setting;
    setting.open();
    setting.openTabById("task-center");
  }

  visibleQueryTabs(): QueryPreset[] {
    return visibleQueryPresets(this.plugin.settings.queryPresets);
  }

  savedViewLabels(): Record<"today" | "week" | "month" | "completed" | "unscheduled", string> {
    return {
      today: tr("tab.today"),
      week: tr("tab.week"),
      month: tr("tab.month"),
      completed: tr("tab.completed"),
      unscheduled: tr("tab.unscheduled"),
    };
  }

  isViewCurrentlyActive(view: QueryPreset): boolean {
    return view.id === this.state.savedViewId;
  }

  private builtinSavedViewIdForTab(tab: TabKey): string | null {
    switch (tab) {
      case "today":
        return builtinSavedViewId("today");
      case "week":
        return builtinSavedViewId("week");
      case "month":
        return builtinSavedViewId("month");
      case "completed":
        return builtinSavedViewId("completed");
      case "unscheduled":
        return builtinSavedViewId("unscheduled");
      case "list":
      default:
        return null;
    }
  }

  legacyTabForSavedView(view: QueryPreset): TabKey | null {
    const normalized = normalizeQueryPreset(view);
    if (normalized.id === builtinSavedViewId("today")) return "today";
    if (normalized.id === builtinSavedViewId("week")) return "week";
    if (normalized.id === builtinSavedViewId("month")) return "month";
    if (normalized.id === builtinSavedViewId("completed")) return "completed";
    if (normalized.id === builtinSavedViewId("unscheduled")) return "unscheduled";
    return this.tabForSavedView(normalized, "list");
  }

  private activateSavedViewById(id: string): void {
    const view = this.plugin.settings.queryPresets.find((item) => item.id === id);
    if (!view) return;
    this.activateSavedView(view);
  }

  activateSavedView(view: QueryPreset): void {
    this.workflow = undefined;
    const current = this.activeSavedView();
    // US-513: mobile is a lightweight browsing context — a draft only lives on
    // the current tab while you are on it. Switching tabs drops both tabs'
    // drafts and enters the target's saved view, no save/discard prompt.
    if (this.contentEl.dataset.mobileLayout === "true" && current.id !== view.id) {
      this.tabDrafts.delete(current.id);
      this.tabDrafts.delete(view.id);
      this.applySavedView(view);
      this.render();
      return;
    }
    if (current.id !== view.id && this.isSelectedSavedViewDirty(current)) {
      new SwitchTabConfirmModal(
        this.app,
        () => {
          void (async () => {
            await this.updateCurrentSavedView(current);
            this.persistCurrentDraft();
            this.applySavedView(view);
            this.render();
          })();
        },
        () => {
          this.persistCurrentDraft();
          this.applySavedView(view);
          this.render();
        },
      ).open();
      return;
    }
    this.persistCurrentDraft();
    this.applySavedView(view);
    this.render();
  }

  public openManageTabs(): void {
    openManageTabsSheet(this);
  }

  // US-109n1: inline rename from the Tab panel's name input — renames the active
  // tab directly (no modal), keeping any draft's name in sync so the snapshot
  // doesn't revert it.
  setActiveTabName(name: string): void {
    const trimmed = name.trim();
    const active = this.activeSavedView();
    if (!trimmed || trimmed === active.name) return;
    this.plugin.settings.queryPresets = renameQueryPresetById(this.plugin.settings.queryPresets, active.id, trimmed);
    const draft = this.tabDrafts.get(active.id);
    if (draft) this.tabDrafts.set(active.id, normalizeQueryPreset({ ...draft, name: trimmed }));
    void this.plugin.saveSettings();
    this.render();
  }

  // US-109z2: there is no tab-level filter anymore (per-area `when` does the
  // narrowing inside projection / the area renderers), so the old
  // hasActiveFilters/renderFilterEmptyState/resetActiveFilters trio was
  // unreachable and has been removed.

  // US-109p10: the Query editor panel lives in view/query-editor.ts now. Entry
  // points (toolbar / tab menu / area head) call this thin delegator.
  openQueryControlsSheet(
    opts: { dsl?: boolean; scope?: QueryEditorScope; areaIndex?: number | null; areaTab?: QueryEditorAreaTab } = {},
  ): void {
    this.queryEditor.open(opts);
  }

  // US-109p9 / US-109z2: resolve an area's `when` by DFS index from the live tab
  // draft, so the Area panel filter tab edits the same object the DSL and area
  // head edit. Every task-rendering area is filterable (list / grid / week /
  // month) — only `drop` / `unknown` return null. Capability decided by the
  // single `areaSupportsWhen` guard, not ad-hoc type checks here.
  // Public: read by QueryEditorView (view/query-editor.ts) and renderAreaHead.
  areaWhenByIndex(areaIndex: number): QueryPresetFilters | null {
    const snapshot = this.currentQuerySnapshot(this.activeSavedView());
    const target = collectAreas(snapshot.view.layout)[areaIndex];
    if (target && areaSupportsWhen(target)) {
      return target.when ?? {};
    }
    return null;
  }

  private navLabel(unit: "week" | "month", weekStartsOn: 0 | 1): string {
    if (unit === "month") return this.state.anchorISO.slice(0, 7);
    const start = startOfWeek(this.state.anchorISO, weekStartsOn);
    return `${start.slice(5)} → ${addDays(start, 6).slice(5)}`;
  }

  // ---------- Week ----------

  // US-101: 7-day Mon–Sun (or Sun–Sat per settings) week view, today
  // highlighted, prev/next-week navigation. Desktop day columns are
  // makeDropZone targets so cards dragged across columns rewrite ⏳
  // (US-121). Mobile renders the same columns as vertical rows, but there
  // is no touch drop target (US-503 / US-507).
  // see USER_STORIES.md
  // US-109z2 / US-109x: filter a task set by an area's own `when` (the single
  // source of per-area filtering). Week / month areas must scope by this — they
  // previously used the removed global getTextFilter and so ignored area `when`.
  // `today` = the active anchor; justCompletedIds keeps US-153 linger semantics.
  scopeTasksToArea(tasks: EffectiveTask[], when: QueryPresetFilters | undefined, weekStartsOn: 0 | 1 = this.plugin.settings.weekStartsOn): EffectiveTask[] {
    return when && queryFilterHasActiveConditions(when)
      ? applyQueryFilters(tasks, when, weekStartsOn, this.state.anchorISO, this.justCompletedIds)
      : tasks;
  }

  /**
   * US-128 / US-508 (mobile reachability): record a completed line-level
   * write on the undo stack and surface a toast whose embedded "Undo" span
   * is tappable — on mobile there is no Ctrl/Cmd+Z, so the toast IS the undo
   * entry point. Accepts either a single-line result or a cascade result
   * carrying per-line `results` (done / drop cascades).
   */
  recordUndoableWrite(
    label: string,
    fallback: { path: string; line: number },
    r: {
      before: string;
      after: string;
      unchanged: boolean;
      results?: Array<{ path: string; line: number; before: string; after: string; unchanged?: boolean }>;
    },
    message?: string,
  ): void {
    const ops = buildLineUndoOps(fallback, r);
    if (ops.length === 0) return;
    this.undoStack.push({ label, ops });
    if (message) this.showUndoableNotice(message);
  }

  showUndoableNotice(message: string, duration = 5000): void {
    this.dismissUndo?.();
    const entry = this.undoStack.latest();
    const notice = new Notice(message, duration);
    const undo = notice.messageEl.createSpan({
      text: `  ${tr("notice.undoAction")}`,
      cls: "bt-notice-undo",
    });
    this.dismissUndo = () => {
      this.dismissUndo = undefined;
      undo.remove();
      notice.hide();
    };
    let used = false;
    undo.addEventListener("click", () => {
      if (used) return;
      used = true;
      if (entry && this.undoStack.latest() === entry) void this.undoStack.pop();
    });
  }

  // US-123: bottom abandon target — dragging a card here marks it
  // `[-] ❌ today` (abandoned), and by US-124 cascades to its `todo`
  // descendants while preserving already-done children as history.
  // `data-drop-zone="abandon"` is the desktop selector contract; the visible
  // UI intentionally avoids trash/delete wording. Mobile does not render an
  // abandon drop zone.
  // see USER_STORIES.md
  renderTrashZone(parent: HTMLElement, area: AreaConfig) {
    // US-109p9: abandon areas have a title-only head, without an edit button.
    parent.addClass("bt-has-head");
    parent.createDiv({ cls: "bt-area-head" }).createSpan({
      cls: "bt-area-head-title", text: area.title?.trim() || tr("trash.title"),
    });
    const trash = parent.createDiv({ cls: "bt-trash" });
    // e2e drop-zone selector: `[data-drop-zone="abandon"]`. Stable across the
    // visible icon / label / theme. Desktop-only; mobile abandon is handled
    // by swipe / action sheet.
    trash.dataset.dropZone = "abandon";
    // D1: linear lucide icon (inherits currentColor → follows the danger
    // state) instead of the platform-inconsistent `⏹` emoji.
    const icon = trash.createDiv({ cls: "bt-trash-icon" });
    setIcon(icon, "circle-slash");
    const label = trash.createDiv({ cls: "bt-trash-label" });
    label.createSpan({ text: tr("trash.title"), cls: "bt-trash-title" });
    label.createSpan({
      text: tr("trash.hint"),
      cls: "bt-trash-hint",
    });
    this.wireTrashDropTarget(trash, area.onDrop?.setStatus);
  }

  /**
   * Wires desktop status drop targets (abandon zones or list/grid actions).
   * Calls `api.drop(id)` or `api.done(id)`. Mobile does not call this helper;
   * its abandon paths are explicit swipe / action sheet operations.
   */
  private wireTrashDropTarget(el: HTMLElement, status: "dropped" | "done" = "dropped") {
    el.addEventListener("dragover", (e) => {
      const dt = e.dataTransfer;
      if (!dt || !dt.types.includes("text/task-id")) return;
      e.preventDefault();
      dt.dropEffect = "move";
      el.addClass("drop-hover");
    });
    el.addEventListener("dragleave", () => el.removeClass("drop-hover"));
    el.addEventListener("drop", (e) => {
      void (async () => {
        const dt = e.dataTransfer;
        if (!dt) return;
        const id = dt.getData("text/task-id");
        if (!id) return;
        e.preventDefault();
        el.removeClass("drop-hover");
        // US-128: push abandon mutations to the undo stack so the user
        // can recover via Ctrl/Cmd+Z. Same pattern as makeDropZone and
        // swipeAction — capture the before/after byte diff.
        const task = this.tasks.find((t) => t.id === id);
        const work = async () => {
          const r = status === "done" ? await this.api.done(id) : await this.api.drop(id);
          if (!r.unchanged && task) {
            // fix-m4-abandon-undo-cascade: record one UndoOp per affected
            // line (parent + cascaded children) so Ctrl/Cmd+Z restores
            // the entire cascade atomically.
            const ops = (r.results ?? []).map((d) => ({
              path: d.path,
              line: d.line,
              before: [d.before],
              after: [d.after],
            }));
            this.undoStack.push({
              label: status === "done" ? tr("savedViews.statusDone") : tr("dnd.droppedUndo"),
              ops,
            });
          }
          new Notice(status === "done" ? tr("savedViews.statusDone") : tr("trash.dropped"));
        };
        try {
          await this.runWithRemoveAnim(id, work);
        } catch (err) {
          new Notice(tr("notice.error", { msg: (err as Error).message }), 4000);
          this.scheduleRefresh();
        }
      })();
    });
  }

  /**
   * Unknown area rendering: graceful degradation for an unsupported area
   * `type` (e.g. a typo, or a config written against a removed view type like
   * the old `matrix`). Shows a "未知类型" notice plus the raw node JSON so the
   * user can see and fix what they wrote, instead of silently dropping it.
   */
  renderUnknownArea(parent: HTMLElement, area: UnknownAreaConfig): void {
    const wrapper = parent.createDiv({ cls: "bt-unknown-area" });
    wrapper.dataset.view = "unknown";
    wrapper.createDiv({
      cls: "bt-unknown-area-title",
      text: tr("area.unknownType", { type: area.rawType }),
    });
    wrapper.createDiv({ cls: "bt-unknown-area-hint", text: tr("area.unknownHint") });
    const pre = wrapper.createEl("pre", { cls: "bt-unknown-area-json" });
    pre.setText(JSON.stringify(area.raw, null, 2));
  }

  // ── View = area 布局树（ARCHITECTURE.md §1.3 / §4.3）──
  // 遍历 active view 的 layout：row / col 容器递归排列，叶子 area 派发到
  // 对应组件。没有 today / completed / unscheduled 专属渲染分支。
  private renderViewLayout(parent: HTMLElement): void {
    // Render from the draft-merged preset so per-area `when` edits take effect.
    const active = this.effectiveSavedView();
    const layout: LayoutNode = active.view?.layout ?? { type: "list" };
    const root = parent.createDiv({ cls: "bt-view-root" });
    // Tag the view root with the legacy tab name (today/week/month/…) so stable
    // e2e selectors like `[data-view="today"]` keep resolving after the layout
    // refactor moved per-tab rendering into the generic area tree.
    const legacyTab = this.legacyTabForSavedView(active);
    if (legacyTab) root.dataset.view = legacyTab;
    // Reset the DFS area counter so each rendered area's index lines up with
    // collectAreas(layout) order — setAreaWhen uses it to address the draft.
    this.renderAreaCounter = 0;
    // Reset the per-pass "first content area" guard before walking the layout.
    this.firstContentPlaced = false;
    this.renderLayoutNode(root, layout);
    if (!isStackNode(layout) && layout.type === "list" && !this.editingLayout) {
      root.addClass("tc-single-list");
      if (layout.groupBy) root.addClass("tc-grouped-list");
      const name = this.contentEl.querySelector(".bt-toolbar-main .tc-view-name");
      const head = root.querySelector(".bt-area-head");
      if (!layout.title && name && head) {
        const title = name.ownerDocument.createElement("div");
        title.className = "tc-list-heading";
        name.before(title);
        title.append(name, head);
      }
    }
    const areas = root.querySelectorAll(".bt-area");
    if (!this.editingLayout && areas.length && !root.querySelector(".bt-area:not(.tc-empty-list)")) {
      root.createDiv({ cls: "bt-empty tc-empty-layout", text: tr("area.noMatches") });
    }
    if (this.editingLayout) decorateLayout(this, root, layout);
    else if (this.contentEl.dataset.mobileLayout !== "true") attachScheduleStrip(this, root);
  }

  private renderLayoutNode(parent: HTMLElement, node: LayoutNode): void {
    if (isStackNode(node)) {
      const box = parent.createDiv({ cls: `bt-stack bt-stack-${node.dir}` });
      if (node.weight) box.style.flexGrow = String(node.weight);
      // If any area in a row has a (localized) header, mark the row so its
      // header-less siblings (e.g. the drop zone) get a matching top offset
      // and align with the titled area's content.
      if (node.dir === "row") {
        const hasTitledChild = node.children.some(
          (c) => !isStackNode(c)
            && areaHandler(c.type).rendersTasks()
            && this.localizeBuiltinTitle(c.id, c.title) !== "",
        );
        if (hasTitledChild) box.addClass("bt-row-has-head");
      }
      for (const child of node.children) this.renderLayoutNode(box, child);
      if (node.dir === "row" && node.children.length === 2 &&
          node.children.some(c => !isStackNode(c) && c.type === "grid" && c.onDrop?.clearScheduled) &&
          node.children.some(c => !isStackNode(c) && c.type === "drop" && c.onDrop.setStatus === "dropped")) {
        box.addClass("tc-planning-row");
      }
      return;
    }

    // DFS index aligned with collectAreas order; increment for every area node.
    const areaIndex = this.renderAreaCounter++;
    const prior = this.retainedAreas?.get(areaIndex);
    const signature = JSON.stringify([{ ...node, weight: undefined }, this.firstContentPlaced]);
    if (prior && this.areaKeys.get(prior) === signature) {
      prior.querySelectorAll(":scope > .tc-layout-tools, :scope > .tc-divider").forEach(el => el.remove());
      prior.style.flexGrow = node.weight ? String(node.weight) : "";
      parent.appendChild(prior);
      if (areaHandler(node.type).rendersTasks()) this.resolveAreaHeadTitle(node);
      return;
    }
    const areaEl = parent.createDiv({ cls: `bt-area bt-area-${node.type}` });
    areaEl.dataset.layoutIndex = String(areaIndex);
    this.areaKeys.set(areaEl, signature);
    if (node.weight) areaEl.style.flexGrow = String(node.weight);
    // Render dispatch via the AREA_RENDERERS total registry (mirrors
    // query/projection.ts AREA_PROJECTORS and areas.ts HANDLERS) instead of a
    // switch(node.type): adding an AreaType without a renderer now fails to
    // compile, where the former switch silently skipped it. (REFACTOR.md §4.7 —
    // only this render-registry core was adopted; the AreaKind / AreaView /
    // AreaSettingsSpec framework was reviewed and rejected as over-engineering
    // for a single-host plugin, see ARCHITECTURE §7.13/§7.14.)
    AREA_RENDERERS[node.type](this, areaEl, node, areaIndex);
  }

  // list area：today / TODO / completed / unscheduled / 周月 tray 都走这里。
  // area.when 在已应用的 preset filters 之上再收窄，投影成可分组的任务列表。
  // area.onDrop 把列表区变成放置目标（tray = 拖入清空 ⏳）。
  // Builtin section / area ids → i18n keys. Localized at render so the title
  // follows the UI locale even for presets persisted with English defaults.
  // Unknown ids (user-created) fall back to the verbatim stored title.
  private static readonly BUILTIN_TITLE_KEYS: Record<string, string> = {
    "overdue": "today.groupOverdue",
    "today": "today.groupToday",
    "unscheduled-rec": "today.groupRec",
    "unscheduled-tray": "pool.unscheduled",
  };

  localizeBuiltinTitle(id: string | undefined, fallback: string | undefined): string {
    if (id) {
      const key = TaskCenterView.BUILTIN_TITLE_KEYS[id];
      const defaults: Record<string, string> = {
        overdue: "Overdue", today: "Today", "unscheduled-rec": "Unscheduled", "unscheduled-tray": "Unscheduled",
      };
      if (typeof key === "string" && (!fallback || fallback === defaults[id])) return tr(key as Parameters<typeof tr>[0]);
    }
    return fallback ?? "";
  }

  // US-511: one shared rule for the area head title, used by every area type
  // (list / grid / week / month) so the head — which doubles as the mobile
  // accordion toggle — always has a non-empty, collapsible label. No per-type
  // special case: week/month flow through the exact same path as a list.
  //   1. explicit (localized) title wins;
  //   2. otherwise the FIRST content area borrows the saved view's name (this is
  //      how a week/month that is the view's first area shows "Week"/"Month");
  //   3. otherwise fall back to the localized area-type label (never empty).
  resolveAreaHeadTitle(area: AreaConfig): string {
    const explicit = this.localizeBuiltinTitle(area.id, area.title);
    if (explicit) return explicit;
    if (!area.onDrop && !this.firstContentPlaced) {
      this.firstContentPlaced = true;
      return this.effectiveSavedView().name;
    }
    return tr(areaHandler(area.type).labelKey as Parameters<typeof tr>[0]);
  }

  renderListArea(
    parent: HTMLElement,
    area: ListAreaConfig | GridAreaConfig,
    grid: boolean,
    areaIndex: number,
  ): void {
    const key = JSON.stringify([area.when, area.orderBy, area.type === "list" && area.groupBy, this.plugin.settings.weekStartsOn, todayISO(),
      this.state.filter, this.state.savedViewTag, this.state.savedViewTime, this.state.savedViewStatus, [...this.justCompletedIds]]);
    const expansionKey = JSON.stringify([this.state.savedViewId, areaIndex, area.id, key, area.limit]);
    let all = this.listResults.get(key);
    if (!all) {
      all = projectListArea(this.getEffectiveTasks().filter(this.getTextFilter()), { ...area, limit: undefined },
        this.plugin.settings.weekStartsOn, this.justCompletedIds);
      if (this.listResults.size >= 16) this.listResults.delete(this.listResults.keys().next().value!);
      this.listResults.set(key, all);
    }
    const limit = this.expandedListAreas.has(expansionKey) ? undefined : area.limit;
    const cardsCls = grid ? "bt-list-grid" : "";

    if (area.onDrop?.clearScheduled) {
      parent.dataset.dropZone = "unscheduled-tray";
      this.makeDropZone(parent, null);
    } else if (area.onDrop?.setScheduled) {
      this.makeDropZone(parent, area.onDrop.setScheduled);
    } else if (area.onDrop?.setStatus) {
      this.wireTrashDropTarget(parent, area.onDrop.setStatus);
    }

    // US-109p9: every list/grid area (including the unscheduled tray) gets the
    // one shared area head — title + a single 编辑 entry → unified Query editor.
    // US-511: title resolution is the shared resolveAreaHeadTitle rule.
    const totals = summarizeAreaTasks(all.tasks);
    const summary = [tr("area.taskCount", { n: totals.count })];
    if (totals.estimate) summary.push(tr("area.estimateTotal", { duration: formatMinutes(totals.estimate) }));
    if (totals.hasDone && totals.actual) {
      summary.push(tr("area.actualTotal", { duration: formatMinutes(totals.actual) })
        + (totals.percent === null ? "" : tr("area.percent", { n: totals.percent })));
    }
    this.renderAreaHead(parent, areaIndex, area, { title: this.resolveAreaHeadTitle(area), summary });

    const list = all.tasks.filter(t => t.isTopLevelInQuery).slice(0, limit);
    const wrap = parent.createDiv({ cls: `bt-list-view ${cardsCls}`.trim() });
    wrap.dataset.view = grid ? "grid" : "list";
    if (list.length === 0) {
      if (area.type === "list" && area.hideEmpty) {
        parent.addClass("tc-empty-list");
        if (area.onDrop) parent.addClass("tc-empty-target");
        return;
      }
      if (area.emptyText) {
        this.renderAreaEmptyState(wrap, area, areaIndex);
        return;
      }
      // 未排期 tray 为空时显示「没有未排期任务」，让空托盘仍是可见的可投放区，
      // 而不是整块消失（US-122a）。
      if (area.onDrop?.clearScheduled) {
        wrap.createDiv({ text: tr("area.emptyTray"), cls: "bt-empty bt-tray-empty" });
        return;
      }
      // 其它 drop-only 区为空时不抢占空状态。
      if (area.onDrop) return;
      if (this.tasks.length > 0) this.renderAreaEmptyState(wrap, area, areaIndex);
      else wrap.createDiv({ text: tr("filters.empty"), cls: "bt-empty" });
      return;
    }
    if (area.type === "grid") configureGrid(wrap, area);
    if (all.groups) {
      const children = new Map<string, EffectiveTask[]>();
      for (const task of all.tasks) {
        if (task.isTopLevelInQuery || !task.renderParentId) continue;
        const siblings = children.get(task.renderParentId) ?? [];
        siblings.push(task);
        children.set(task.renderParentId, siblings);
      }
      const roots = new Map(list.map(task => [task.id, task]));
      for (const group of all.groups) {
        const ids = group.rootIds.filter(id => roots.has(id));
        if (!ids.length) break;
        const labels = {
          past: "period.past", today: "today.groupToday", tomorrow: "sheet.tomorrow",
          week: "period.week", later: "period.later", unscheduled: "pool.unscheduled",
        } as const;
        const label = group.period ? tr(labels[group.period]) : group.date ?? tr("area.noDate");
        const groupKey = JSON.stringify([this.state.savedViewId, areaIndex, area.type === "list" && area.groupBy, group.period ?? group.date]);
        const heading = wrap.createEl("button", { cls: "bt-list-date" });
        heading.type = "button";
        heading.dataset.listGroup = group.period ?? group.date ?? "missing";
        setIcon(heading.createSpan({ cls: "tc-fold" }), "chevron-down");
        heading.createSpan({ cls: "tc-group-name", text: label });
        heading.createSpan({ cls: "tc-group-count", text: tr("area.taskCount", { n: countGroupTasks(ids, children) }) });
        const rows = wrap.createDiv({ cls: "tc-group-rows" });
        if (this.contentEl.dataset.mobileLayout !== "true") {
          rows.dataset.gridLayout = "masonry";
          rows.dataset.outlineGroup = heading.dataset.listGroup;
        }
        const show = (expanded: boolean) => {
          rows.hidden = !expanded;
          heading.setAttr("aria-expanded", String(expanded));
        };
        show(!this.collapsedGroups.has(groupKey));
        heading.onclick = () => {
          if (rows.hidden) this.collapsedGroups.delete(groupKey);
          else this.collapsedGroups.add(groupKey);
          show(Boolean(rows.hidden));
        };
        const parentOf = group.period
          ? (id: string) => this.tree.ancestors(roots.get(id)!).at(-1)
          : undefined;
        for (const block of groupPeriodRoots(ids, parentOf)) {
          let container = rows;
          if (block.parent) {
            const contextKey = JSON.stringify([groupKey, block.parent.id]);
            const context = rows.createEl("details", { cls: "tc-period-context" });
            context.dataset.contextId = block.parent.id;
            context.open = !this.collapsedGroups.has(contextKey);
            context.ontoggle = () => {
              if (!context.isConnected) return;
              if (context.open) this.collapsedGroups.delete(contextKey);
              else this.collapsedGroups.add(contextKey);
            };
            renderTitle(context.createEl("summary"), block.parent, this.app);
            container = context.createDiv({ cls: "tc-period-children" });
          }
          for (const id of block.ids) renderCard(this, container, roots.get(id)!, null, false, { key, children });
        }
      }
    } else {
      for (const task of list) renderCard(this, wrap, task);
    }
    const remaining = all.total - list.length;
    if (remaining > 0) {
      const more = parent.createEl("button", { cls: "bt-area-more", text: tr("area.more", { n: remaining }) });
      more.dataset.areaMore = String(areaIndex);
      more.addEventListener("click", () => {
        this.expandedListAreas.add(expansionKey);
        this.render();
      });
    }
  }

  // US-109w: per-area empty state. An area empty because of *its own* `when`
  // is a neutral "no tasks here", not a misleading global "clear filters".
  // User feedback: don't offer "clear this area's filter" — in a four-quadrant
  // an empty quadrant is a normal partition, not a filter mistake. Instead the
  // action mirrors the area head's 编辑区域 entry: open this area's settings
  // (Area panel), where the user can decide whether the `when` is wrong.
  private renderAreaEmptyState(
    parent: HTMLElement,
    area: ListAreaConfig | GridAreaConfig,
    areaIndex: number,
  ): void {
    void areaIndex;
    const empty = parent.createDiv({ cls: "bt-area-empty" });
    empty.dataset.emptyState = "area";
    empty.createDiv({ text: area.emptyText || tr("area.emptyArea"), cls: "bt-area-empty-title" });
  }

  // US-109x: write a list/grid area's `when` into the current tab draft, keyed
  // by its DFS index (collectAreas order). Same data the DSL editor edits.
  // `rerenderControls` lets a host (e.g. the Query editor sheet) rebuild its own
  // body after the edit; the in-place popover passes none and just re-renders
  // the view. (US-109p8)
  setAreaWhen(areaIndex: number, when: QueryPresetFilters, rerenderControls?: FilterControlsRerender): void {
    this.commitLayout(mapAreaAt(this.currentQueryPresetViewConfig().layout, areaIndex,
      area => areaSupportsWhen(area) ? { ...area, when } : area), rerenderControls);
  }

  // @concord-code
  // @concord-implements docs/feature/task-board/use-case/customize.md#direct
  commitLayout(layout: LayoutNode, rerender?: FilterControlsRerender): void {
    const active = this.activeSavedView();
    const next = normalizeQueryPreset({ ...active, view: { layout } });
    this.tabDrafts.set(active.id, next);
    this.state.tab = this.tabForSavedView(next, this.state.tab);
    this.editingDraft = true;
    try { this.refreshFilterControls(rerender); } finally { this.editingDraft = false; }
  }

  // US-109p9: read the raw (non-localized) title of an area by DFS index from the
  // live draft, for the View tab's title input.
  areaTitleByIndex(areaIndex: number): string {
    const snapshot = this.currentQuerySnapshot(this.activeSavedView());
    const target = collectAreas(snapshot.view.layout)[areaIndex];
    return target?.title ?? "";
  }

  // US-109p9: write an area's title into the tab draft (empty clears it, so the
  // builtin localized fallback shows again). Mirrors setAreaWhen.
  setAreaTitle(areaIndex: number, title: string, rerenderControls?: FilterControlsRerender): void {
    this.commitLayout(mapAreaAt(this.currentQueryPresetViewConfig().layout, areaIndex,
      area => ({ ...area, title: title.trim() || undefined })), rerenderControls);
  }

  // US-109p9: one shared head for every queryable area (list / grid / week /
  // month / tray). Renders the area title + a single 编辑 entry that opens the
  // unified Query editor scoped to this area (Filters tab edits its `when`, View
  // tab its title). This replaces the old in-place funnel popover and the
  // week/month nav filter chip.
  renderAreaHead(
    parent: HTMLElement,
    areaIndex: number,
    area: AreaConfig,
    opts: { title: string; summary?: string[]; renderNav?: (host: HTMLElement) => void },
  ): void {
    parent.addClass("bt-has-head");
    const head = parent.createDiv({ cls: "bt-area-head" });
    head.dataset.areaHead = String(areaIndex);
    if (opts.title) head.createSpan({ cls: "bt-area-head-title", text: opts.title });
    if (opts.summary) {
      const summary = head.createSpan({ cls: "bt-area-summary" });
      const [count, ...durations] = opts.summary;
      summary.createSpan({ cls: "bt-area-count", text: count });
      summary.append(" " + durations.join(" · "));
    }
    // week/month 把日期导航（「功能」）放进同一行 head，不再单独占一行。
    if (opts.renderNav) {
      const nav = head.createDiv({ cls: "bt-area-head-nav" });
      opts.renderNav(nav);
    }
    const right = head.createDiv({ cls: "bt-area-head-right" });

    const edit = right.createEl("button", { cls: "bt-area-edit" });
    edit.dataset.areaEdit = String(areaIndex);
    edit.dataset.action = "edit-area";
    edit.setAttr("aria-label", tr("savedViews.editArea"));
    setIcon(edit.createSpan({ cls: "bt-area-edit-icon" }), "sliders-horizontal");
    // User feedback: the area-head edit button must stay quiet — a four-quadrant
    // gives EVERY area a `when` (that IS the quadrant), so an active/highlighted
    // chip on each head was loud noise. Render it like the no-filter state: just
    // the icon, no `active` accent, no `when` summary chip. The full `when`
    // overview lives in the Tab panel's layout tree instead.
    edit.addEventListener("click", () => this.openQueryControlsSheet({ scope: "area", areaIndex, areaTab: "filter" }));

  }

  // US-109d4: the canonical tag filter is one boolean expression string.
  areaTagExpr(when: QueryPresetFilters): string {
    return tagsToExpr(when.tags);
  }

  // Card right-click context menu — a thin view method (delegates to
  // source-actions) so the call target is spy-able from e2e (task #106).
  openContextMenu(e: MouseEvent, task: EffectiveTask): void {
    openTaskContextMenu(this, e, task);
  }

  areaFilterSummary(when: QueryPresetFilters): string {
    const parts: string[] = [];
    if (when.search?.trim()) parts.push(`🔍 ${when.search.trim()}`);
    const tagExpr = this.areaTagExpr(when);
    if (tagExpr) parts.push(tagExpr);
    const status = normalizeQueryStatus(when.status);
    if (status !== "all") parts.push(status.map((s) => statusFilterLabel(s)).join("/"));
    const scheduled = when.time?.scheduled?.trim();
    if (scheduled) parts.push(scheduled === "unscheduled" ? tr("pool.unscheduled") : scheduled);
    return parts.join(" · ");
  }

  private async refreshAfterAction(): Promise<void> {
    await this.plugin.cache.forFlush();
    await this.reloadTasks();
    this.render();
  }

  makeDropZone(el: HTMLElement, targetDate: string | null) {
    el.addEventListener("dragover", (e) => {
      const dt = e.dataTransfer;
      if (!dt || !dt.types.includes("text/task-id")) return;
      e.preventDefault();
      dt.dropEffect = "move";
      el.addClass("drop-hover");
    });
    el.addEventListener("dragleave", () => {
      el.removeClass("drop-hover");
    });
    el.addEventListener("drop", (e) => {
      void (async () => {
        const dt = e.dataTransfer;
        if (!dt) return;
        const id = dt.getData("text/task-id");
        if (!id) return;
        e.preventDefault();
        el.removeClass("drop-hover");
        const resolvedDate = targetDate === null ? null : resolveScheduledDropDate(targetDate, todayISO(), this.plugin.settings.weekStartsOn);
        if (resolvedDate === undefined) {
          new Notice(tr("dsl.date", { path: "onDrop.setScheduled" }), 4000);
          return;
        }
        const task = this.tasks.find((t) => t.id === id);
        // US-122a: when clearing schedule via tray and the task's effective
        // schedule is inherited from a parent (no own ⏳), warn the user
        // instead of silently no-oping. Inherited schedules cannot be
        // cleared by drag — the user must edit source or move the task
        // out of its parent subtree first.
        if (resolvedDate === null && task && !task.scheduled) {
          const effectiveTask = this.getEffectiveTasks().find((t) => t.id === id);
          if (effectiveTask?.effectiveScheduled) {
            new Notice(tr("dnd.inheritedSchedule"), 4000);
            return;
          }
        }
        const willMove = !task || (task.scheduled ?? null) !== resolvedDate;
        const work = async () => {
          const r = await this.api.schedule(id, resolvedDate);
          if (!r.unchanged && task) {
            this.undoStack.push({
              label: resolvedDate ? `⏳ ${resolvedDate}` : "⏳ cleared",
              ops: [{ path: task.path, line: task.line, before: [r.before], after: [r.after] }],
            });
            new Notice(
              resolvedDate ? tr("notice.scheduled", { date: resolvedDate }) : tr("notice.clearedSchedule"),
            );
          }
        };
        try {
          if (willMove) {
            await this.runWithRemoveAnim(id, work);
          } else {
            await work();
            this.scheduleRefresh();
          }
        } catch (err) {
          new Notice(tr("notice.error", { msg: (err as Error).message }), 4000);
          this.scheduleRefresh();
        }
      })();
    });
  }

  /**
   * Build a filter predicate from the text filter controls.
   *
   * Uses effectiveStatus (post terminal-inheritance) and effective dates
   * instead of raw ParsedTask status/time fields, so that children under
   * done/dropped parents are correctly excluded even when their raw
   * checkbox is unchecked.
   */
  getTextFilter(): (t: EffectiveTask) => boolean {
    return compileQueryFilter({
      search: this.state.filter,
      tags: parseFilterTags(this.state.savedViewTag),
      time: this.state.savedViewTime,
      status: this.state.savedViewStatus,
    }, this.plugin.settings.weekStartsOn, todayISO(), this.justCompletedIds);
  }

  getSavedViewFilter(view: QueryPreset): (t: EffectiveTask) => boolean {
    // US-109z2: the tab badge count derives from the primary content area's
    // own `when` (no tab-level filter anymore).
    const normalized = normalizeQueryPreset(view);
    const areas = collectAreas(normalized.view.layout);
    const primary = areas.find((a) => a.type !== "drop") ?? areas[0];
    const when: QueryPresetFilters =
      primary && primary.type !== "unknown" && primary.type !== "drop"
        ? ((primary as { when?: QueryPresetFilters }).when ?? {})
        : {};
    return compileQueryFilter(when, this.plugin.settings.weekStartsOn);
  }

  collectTagOptions(selectedTags?: string[]): Array<{ tag: string; count: number }> {
    const options = new Map<string, { tag: string; count: number }>();
    const selected = new Set(
      (selectedTags ?? parseFilterTags(this.state.savedViewTag)).map((t) => t.toLowerCase()),
    );
    const add = (raw: string, count = 0) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      const tag = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
      const key = tag.toLowerCase();
      const existing = options.get(key);
      if (existing) {
        existing.count += count;
      } else {
        options.set(key, { tag, count });
      }
    };
    const matches = compileQueryFilter({
      search: this.state.filter,
      time: this.state.savedViewTime,
      status: this.state.savedViewStatus,
    }, this.plugin.settings.weekStartsOn);
    for (const task of this.getEffectiveTasks()) {
      if (!matches(task)) continue;
      for (const tag of task.tags) add(tag, 1);
    }
    for (const view of this.plugin.settings.queryPresets.map((item) => normalizeQueryPreset(item))) {
      for (const tag of parseFilterTags(queryPresetTagString(view))) add(tag);
    }
    for (const tag of selected) add(tag);
    return Array.from(options.values()).sort((a, b) => {
      const aSelected = selected.has(a.tag.toLowerCase());
      const bSelected = selected.has(b.tag.toLowerCase());
      if (aSelected !== bSelected) return aSelected ? -1 : 1;
      if (a.count !== b.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag);
    });
  }

  collectKnownTags(): string[] {
    return this.collectTagOptions().map((option) => option.tag);
  }

  private discardCurrentDraft(): void {
    const active = this.activeSavedView();
    this.tabDrafts.delete(active.id);
    this.applySavedView(active);
  }

  applySavedView(view: QueryPreset): void {
    this.workflow = undefined;
    // US-153: switching / re-activating a saved view is a genuine "re-enter
    // view" — drop any just-completed exemptions so completed cards from the
    // previous browse settle out by the normal filter.
    this.justCompletedIds.clear();
    const saved = normalizeQueryPreset(view);
    const effective = normalizeQueryPreset(this.tabDrafts.get(saved.id) ?? saved);
    const filters = applyQueryPresetFilters(effective);
    this.state.savedViewId = filters.savedViewId;
    this.state.filter = filters.search;
    this.state.savedViewTag = filters.tag;
    this.state.savedViewTime = filters.time;
    this.state.savedViewStatus = filters.status;
    this.state.tab = this.tabForSavedView(effective, this.state.tab);
    const legacyTab = this.legacyTabForSavedView(saved);
    this.plugin.settings.lastTab = legacyTab && legacyTab !== "list" ? legacyTab : null;
    this.plugin.settings.lastSavedViewId = saved.id;
    this.plugin.saveSettings().catch(() => undefined);
    this.filterPopoverOpen = null;
  }

  private async updateCurrentSavedView(existing: QueryPreset): Promise<void> {
    const view = this.currentQuerySnapshot(existing);
    this.plugin.settings.queryPresets = updateQueryPresetById(this.plugin.settings.queryPresets, view);
    this.tabDrafts.delete(existing.id);
    this.applySavedView(view);
    await this.plugin.saveSettings();
  }

  private selectedSavedView(): QueryPreset | null {
    const view = this.plugin.settings.queryPresets.find((item) => item.id === this.state.savedViewId) ?? null;
    return view ? normalizeQueryPreset(view) : null;
  }

  // US-109x: the active preset MERGED with its unsaved draft (tabDrafts), so the
  // rendered layout/summary reflect in-progress edits — notably per-area `when`
  // set via the area filter popover. `activeSavedView()` returns only the saved
  // preset; the board must render from this instead or filter edits do nothing.
  effectiveSavedView(): QueryPreset {
    const active = this.activeSavedView();
    const draft = this.tabDrafts.get(active.id);
    return draft ? normalizeQueryPreset(draft) : active;
  }

  private persistCurrentDraft(): void {
    const selected = this.selectedSavedView();
    if (!selected) return;
    if (this.isSelectedSavedViewDirty(selected)) {
      this.tabDrafts.set(selected.id, this.currentQuerySnapshot(selected));
    } else {
      this.tabDrafts.delete(selected.id);
    }
  }

  activeSavedView(): QueryPreset {
    const selected = this.selectedSavedView();
    if (selected) return selected;
    const fallback = this.visibleQueryTabs()[0];
    if (fallback) return fallback;
    return normalizeQueryPreset({
      id: builtinSavedViewId("today"),
      name: tr("tab.today"),
      builtin: true,
      hidden: false,
      view: { layout: { type: "list", when: { status: ["todo"] } } },
    });
  }

  currentQuerySnapshot(existing?: QueryPreset | null, name?: string): QueryPreset {
    return computeQueryPresetSnapshot({
      existing,
      tabDrafts: this.tabDrafts,
      filterSearch: this.state.filter,
      filterTags: this.state.savedViewTag,
      filterTime: this.state.savedViewTime,
      filterStatus: this.state.savedViewStatus,
      fallbackView: () => this.currentQueryPresetViewConfig(),
      name: name ?? (existing ? undefined : suggestSavedViewName(this)),
    });
  }

  isSelectedSavedViewDirty(view: QueryPreset): boolean {
    return !sameQueryPresetContent(this.currentQuerySnapshot(view), view);
  }

  currentQueryPresetViewConfig(): QueryPresetViewConfig {
    // Read from the active saved QueryPreset's view config (draft or saved),
    // falling back to legacy tab-based defaults only when no saved view exists.
    const saved = this.selectedSavedView();
    if (saved) {
      const draft = this.tabDrafts.get(saved.id);
      const effective = draft ?? saved;
      if (effective.view) return effective.view;
    }
    return this.defaultViewConfigForLegacyTab();
  }

  private defaultViewConfigForLegacyTab(): QueryPresetViewConfig {
    switch (this.state.tab) {
      case "week":
        return { layout: { type: "week" } };
      case "month":
        return { layout: { type: "month" } };
      default:
        return { layout: { type: "list" } };
    }
  }

  // state.tab 现在只是「主内容 area 类型」的粗标签，用于日期导航与
  // lastTab 记忆。list 家族（today/todo/completed/unscheduled/dropped）
  // 统一映射成 "list"。
  tabForSavedView(view: QueryPreset, fallback: TabKey): TabKey {
    const config = normalizeQueryPreset(view).view;
    const type = this.primaryAreaType(config);
    if (type === "week") return "week";
    if (type === "month") return "month";
    if (type === "list") return "list";
    return fallback;
  }

  // 布局里第一个非 drop area 的类型（找不到则第一个 area，再退化 list）。
  // unknown area 也归到 list，避免泄漏到 AreaType。
  private primaryAreaType(view: QueryPresetViewConfig): AreaType {
    const areas = collectAreas(view.layout);
    const content = areas.find((a) => a.type !== "drop");
    const type = (content ?? areas[0])?.type ?? "list";
    return type === "unknown" ? "list" : type;
  }

  refreshFilterControls(rerenderControls?: FilterControlsRerender): void {
    if (rerenderControls) rerenderControls();
    else this.render();
  }

  private handleFilterOutsidePointerDown(event: PointerEvent): void {
    // US-109q: close the desktop overflow tabs dropdown on an outside click.
    // Clicks on the menu itself or the "更多" anchor toggle keep / toggle it,
    // so only count clicks landing outside both as "outside".
    if (this.overflowTabsMenuOpen) {
      const insideOverflow = event.composedPath().some(
        (target) =>
          target instanceof HTMLElement &&
          !!target.closest(".bt-overflow-tabs-menu, .bt-tab-more"),
      );
      if (!insideOverflow) {
        this.overflowTabsMenuOpen = false;
        this.render();
      }
    }
    const insideControls = isClickInsideFilterControls(event);
    if (shouldCloseFilterPopoverOnPointerDown({
      isOpen: this.filterPopoverOpen !== null,
      isInsideFilterControls: insideControls,
    })) {
      this.filterPopoverOpen = null;
      this.pendingDateRangeStart = null;
      this.render();
      return;
    }
  }

  // ---------- Footer / Add ----------

  private renderFooter(parent: HTMLElement) {
    const foot = parent.createDiv({ cls: "bt-footer" });
    const info = foot.createDiv({ cls: "bt-footer-info" });
    const effectiveTasks = this.getEffectiveTasks();
    const total = effectiveTasks.filter((t) => t.effectiveStatus === "todo" && t.isTopLevelInQuery).length;
    const done = effectiveTasks.filter((t) => t.effectiveStatus === "done" && t.isTopLevelInQuery).length;
    const overdue = effectiveTasks.filter(
      (t) => t.effectiveStatus === "todo" && t.isTopLevelInQuery && t.effectiveDeadline && t.effectiveDeadline < todayISO(),
    ).length;
    info.setText(tr("footer.status", { todo: total, done, overdue }));

    const selected = this.getSelectedTask();
    if (selected) {
      const bar = foot.createDiv({ cls: "bt-footer-selected" });
      bar.createSpan({
        text: `${tr("footer.selected")}: ${selected.title}`,
        cls: "bt-footer-selected-title",
      });
      bar.createSpan({
        text: ` · ${selected.path}:L${selected.line + 1}`,
        cls: "bt-footer-selected-path",
      });
      // UX-mobile §10: keyboard shortcut hints don't apply on touch — the
      // gestures replace them — so suppress the hint string entirely on
      // mobile. The selected-task line itself remains useful.
      if (!Platform.isMobile) {
        bar.createSpan({
          text: " · " + tr("footer.hint"),
          cls: "bt-footer-selected-hint",
        });
      } else {
        bar.createSpan({
          text: " · " + tr("footer.mobileHint"),
          cls: "bt-footer-selected-hint",
        });
      }
    }
  }

  // ---------- Keyboard ----------

  // US-166 / UX.md §6.8: global desktop hotkeys live here — Ctrl+1~5
  // switch tabs, `/` focuses the search input, Ctrl/Cmd+Z pops the undo
  // stack. Card-level shortcuts were removed with the old README residue.
  // US-501: desktop-only features silently no-op on Obsidian Mobile —
  // returning early here means the board never claims to handle a key
  // the user can't produce. CLI / hover popovers do the same at their
  // respective sites. Layout switching is screen-width based (CSS
  // @media); *capability* gating like this is a Platform check, allowed
  // at the UI layer per UX-mobile §13 #7.
  // see USER_STORIES.md
  handleKey(e: KeyboardEvent): void {
    if (Platform.isMobile) return;
    if (e.target instanceof HTMLElement && e.target.closest(".tc-source-editor")) return;
    if (e.key === "Escape" && this.detail.dismissDock()) return;
    const focused = activeDocument.activeElement;
    if (focused instanceof HTMLElement && (focused.isContentEditable || focused.matches("input, textarea, select"))) return;

    // Native buttons dispatch their own click. Do not also act on the selected card.
    if (focused instanceof HTMLElement && focused.matches("button") && (e.key === " " || e.key === "Enter")) return;

    // US-109q: Esc closes the desktop overflow tabs dropdown.
    if (e.key === "Escape" && this.overflowTabsMenuOpen) {
      e.preventDefault();
      e.stopPropagation();
      this.overflowTabsMenuOpen = false;
      this.render();
      return;
    }

    // Global query-tab switching
    if (e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      const tabs = this.visibleQueryTabs().slice(0, 9);
      const target = tabs[Number(e.key) - 1];
      if (target) {
        e.preventDefault();
        this.activateSavedView(target);
        return;
      }
    }

    // Undo (Ctrl/Cmd+Z) — view-scoped undo of the most recent drag/keyboard mutation.
    if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey && !e.altKey) {
      const active = activeDocument.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
      e.preventDefault();
      e.stopPropagation();
      void this.undoStack.pop();
      return;
    }

    // Focus search
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      const active = activeDocument.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
      e.preventDefault();
      const areaIndex = collectAreas(this.currentQueryPresetViewConfig().layout).findIndex(areaSupportsWhen);
      if (areaIndex >= 0) this.queryEditor.open({ scope: "area", areaIndex, areaTab: "filter", focusSearch: true });
      return;
    }

  }

  // Undo stack push / pop now live on `this.undoStack` (UndoStack instance).
  // Kept callsites use `this.undoStack.push(entry)` and
  // `this.undoStack.pop()` — see `./view/undo` for the implementation.

  private getSelectedTask(): ParsedTask | null {
    if (!this.state.selectedTaskId) return null;
    return this.tasks.find((t) => t.id === this.state.selectedTaskId) ?? null;
  }

}
