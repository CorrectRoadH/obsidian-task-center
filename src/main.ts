import { showRecovery } from "./view/recovery";
import { PracticeModal } from "./view/practice";
import { TaskCli } from "./cli-handlers";
import { Plugin, WorkspaceLeaf, Notice } from "obsidian";
import { TaskCenterSettings, DEFAULT_SETTINGS, VIEW_TYPE_TASK_CENTER } from "./types";
import { TaskCenterSettingTab } from "./settings";
import { TaskCenterView } from "./view";
import { TaskCenterApi } from "./api";
import { TaskCache } from "./cache";
import { StatusBar } from "./status-bar";
import { DepHealthBanner } from "./dep-health";
import { QuickAddModal } from "./quickadd";
import { t as tr } from "./i18n";
import { __setTestForceMobile } from "./platform";
import {
  builtinSavedViewIdForLegacyTab,
  ensureBuiltinQueryPresets,
  isLegacyQueryPresetShape,
} from "./saved-views";

function isExistingViewTypeError(error: unknown, type: string): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes(`register an existing view type "${type}"`);
}

function isExistingCliHandlerError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("already registered as a handler");
}

function isDevReloadToleranceEnabled(): boolean {
  return false;
}

export default class TaskCenterPlugin extends Plugin {
  settings!: TaskCenterSettings;
  api!: TaskCenterApi;
  cache!: TaskCache;
  private statusBar: StatusBar | null = null;
  private depHealth: DepHealthBanner | null = null;
  // US-414 / US-415: number of legacy SavedTaskView entries detected and
  // migrated in-memory during the last `loadSettings`. While > 0 the migration
  // has NOT been persisted yet — the board must not render; TaskCenterView
  // shows the full-view upgrade gate instead, and only `completeMigration`
  // (the gate's confirm action) writes the migrated data back to disk.
  migratedLegacyCount = 0;
  // US-415: the resolved name + kind (builtin vs custom) of each legacy view
  // detected in the last `loadSettings`, so the upgrade gate can LIST exactly
  // which views are about to migrate instead of only showing a count. Kept in
  // lockstep with `migratedLegacyCount`; cleared together on confirm.
  migratedLegacyViews: { name: string; builtin: boolean }[] = [];

  async onload() {
    await this.loadSettings();
    this.cache = new TaskCache(this.app);
    for (const ref of this.cache.bind()) this.registerEvent(ref);
    this.api = new TaskCenterApi(this.app, this.cache, () => ({
      taskFormatFlavor: this.settings.taskFormatFlavor,
      weekStartsOn: this.settings.weekStartsOn,
    }));

    this.addCommand({ id: "recover-move", name: tr("recover.title"), callback: () => { void showRecovery(this.app); } });
    this.app.workspace.onLayoutReady(() => { void showRecovery(this.app, true); });

    // View
    this.registerTaskCenterView();
    this.addRibbonIcon("kanban-square", tr("ribbon.open"), () => this.activateView());

    // Commands (Obsidian command palette). Default hotkey Cmd/Ctrl+Shift+T is
    // a suggestion — users can rebind in Settings → Hotkeys if it collides.
    this.addCommand({
      id: "open",
      name: tr("cmd.open"),
      callback: () => { void this.activateView(); },
    });
    const quickAdd = () => new QuickAddModal(this.app, this.api, () => { void this.refreshOpenViews(); }, this.settings, [], task => {
      void this.activateView().then(view => { if (view instanceof TaskCenterView) void view.openSearchResult(task); });
    }).open();
    this.addCommand({
      id: "practice",
      name: tr("practice.title"),
      callback: () => new PracticeModal(this.app, quickAdd).open(),
    });
    this.addCommand({
      id: "quick-add",
      name: tr("cmd.quickAdd"),
      callback: quickAdd,
    });
    this.addCommand({
      id: "reload-tasks",
      name: tr("cmd.reloadTasks"),
      callback: async () => {
        // Awaited so e2e specs that issue this command (and anyone using it
        // as a "settle now" handle) see updated state when the Promise
        // resolves. After Phase 1 e2e migration, prefer `plugin.__forFlush()`.
        try {
          await this.__forFlush();
          await this.refreshOpenViews();
        } catch (e) {
          console.warn("[task-center] reload-tasks:", e);
        }
        new Notice(tr("notice.reloaded"));
      },
    });

    // Settings tab
    this.addSettingTab(new TaskCenterSettingTab(this.app, this));

    // CLI — native Obsidian CLI handlers registered via the 1.12.2+ API.
    // All verbs are colon-grouped under `task-center:…`, matching the Obsidian
    // convention (compare `daily:read`, `base:query`).
    if (typeof (this as Plugin).registerCliHandler === "function") {
      try {
        this.cli.registerAllCliHandlers();
      } catch (e) {
        if (!isDevReloadToleranceEnabled() || !isExistingCliHandlerError(e)) {
          throw e;
        }
      }
    } else {
      console.warn(
        "[task-center] app.cli.registerHandler not available — upgrade Obsidian to ≥ 1.12.2 for the CLI.",
      );
    }

    // Status bar — implementation in `./status-bar`. The class owns its own
    // cache subscription, debounce, and click handler.
    this.statusBar = new StatusBar(this.addStatusBarItem(), this.cache, {
      onClick: () => { void this.activateView(); },
    });
    this.app.workspace.onLayoutReady(() => this.statusBar?.refresh());

    // US-701: surface dep-health for Daily Notes and task-format companions.
    // The banner owns its own status-bar item and `data-dep-warning`
    // attribute. We refresh on layout-ready (initial paint) and on
    // every `layout-change` (covers the user toggling the plugin in
    // settings → next workspace event clears the warning, US-701c).
    this.depHealth = new DepHealthBanner(this.addStatusBarItem(), this.app, {
      onClick: () => {
        // Best-effort jump to Obsidian's plugin settings; if the API
        // shape isn't there (older builds), fall back to no-op so the
        // banner is still informative.
        const setting = (this.app as unknown as { setting?: { open?: () => void } }).setting;
        try { setting?.open?.(); } catch { /* ignore */ }
      },
    });
    this.app.workspace.onLayoutReady(() => this.depHealth?.refresh());
    this.registerEvent(
      this.app.workspace.on("layout-change", () => this.depHealth?.refresh()),
    );

    // US-110: "open board on startup" — opt-in toggle in settings.
    // Defers to `onLayoutReady` so we don't fight Obsidian's own
    // workspace restore for the focused leaf.
    // see USER_STORIES.md
    if (this.settings.openOnStartup) {
      this.app.workspace.onLayoutReady(() => this.activateView());
    }
  }

  onunload() {
    this.statusBar?.dispose();
    this.statusBar = null;
    this.depHealth?.dispose();
    this.depHealth = null;
    this.cache?.dispose();
  }

  private registerTaskCenterView(): void {
    const creator = (leaf: WorkspaceLeaf) => new TaskCenterView(leaf, this);
    try {
      this.registerView(VIEW_TYPE_TASK_CENTER, creator);
      return;
    } catch (e) {
      if (!isExistingViewTypeError(e, VIEW_TYPE_TASK_CENTER)) throw e;
      if (!isDevReloadToleranceEnabled()) throw e;

      const workspace = this.app.workspace as unknown as {
        unregisterView?: (type: string) => void;
      };
      if (typeof workspace.unregisterView === "function") {
        try {
          workspace.unregisterView(VIEW_TYPE_TASK_CENTER);
          this.registerView(VIEW_TYPE_TASK_CENTER, creator);
          return;
        } catch (retryError) {
          if (!isExistingViewTypeError(retryError, VIEW_TYPE_TASK_CENTER)) {
            throw retryError;
          }
        }
      }

      return;
    }
  }

  /**
   * Test hook (task #44). Forces `isMobileMode()` to return true so the
   * WDIO desktop Chromium runner can exercise mobile-only behavior
   * (`Platform.isMobile`-gated long-press / swipe /
   * Quick Add bottom-sheet styling). Default value is false; production
   * never calls this.
   *
   * After-each in every mobile spec resets to false to keep neighbor
   * tests isolated. See test/e2e/specs/mobile-coverage.e2e.ts.
   */
  __setTestForceMobile(v: boolean): void {
    __setTestForceMobile(v);
  }

  /**
   * Test hook (ARCHITECTURE.md §8.5). Awaits all in-flight cache reparses,
   * the in-flight `ensureAll`, and any pending status-bar / view debounce
   * timers. Lets e2e tests advance deterministically without polling DOM.
   */
  async __forFlush(): Promise<void> {
    this.statusBar?.flush();
    // US-701: refresh the dep-health banner here too so e2e specs that
    // toggle the Daily Notes plugin and then call `__forFlush()` see a
    // deterministic post-event state without waiting for a layout event.
    this.depHealth?.refresh();
    await this.cache.forFlush();
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_CENTER)) {
      const view = leaf.view;
      if (view instanceof TaskCenterView) {
        await view.__forFlush();
      }
    }
  }

  async loadSettings() {
    const loaded = (await this.loadData()) as Partial<typeof DEFAULT_SETTINGS> | undefined;
    const merged = { ...DEFAULT_SETTINGS, ...loaded };

    // US-414: detect any legacy stored view that needs migrating —
    // (a) flat SavedTaskView (top-level search/tag/time/status), or
    // (b) an old-DSL QueryPreset whose `view` still uses {type/preset/sections/
    // tray/matrix} instead of {layout}. Both are migrated into normalized
    // QueryPresets instead of being discarded. Flat shapes need their flat
    // fields collapsed into `filters` first; old-DSL views are migrated by
    // `migrateLegacyQueryPreset`. Only legacy builtin layouts use factory JSON;
    // modern saved layouts and mixed tab order survive initialization.
    const rawViews: unknown[] = merged.queryPresets ?? [];
    const legacyRaw = rawViews.filter((v) => isLegacyQueryPresetShape(v));
    this.migratedLegacyCount = legacyRaw.length;
    // US-109l: permanently-deleted preset ids are skipped when re-seeding
    // builtins, so a deleted preset stays gone across restarts.
    const deletedBuiltinIds = Array.isArray(merged.deletedBuiltinIds) ? merged.deletedBuiltinIds : [];
    const queryPresets = ensureBuiltinQueryPresets(rawViews as Parameters<typeof ensureBuiltinQueryPresets>[0], {
      today: tr("tab.today"),
      week: tr("tab.week"),
      month: tr("tab.month"),
      todo: tr("tab.todo"),
      unscheduled: tr("tab.unscheduled"),
      completed: tr("tab.completed"),
      dropped: tr("tab.dropped"),
    }, deletedBuiltinIds);
    // Resolve a friendly name + kind for every legacy view so the gate can list
    // them. Prefer the post-migration preset (matched by id) so a renamed
    // builtin shows its current label; fall back to the raw name, then a
    // placeholder for flat legacy views that carried none.
    this.migratedLegacyViews = legacyRaw.map((raw) => {
      const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const id = typeof rec.id === "string" ? rec.id : null;
      const matched = id ? queryPresets.find((p) => p.id === id) : undefined;
      const rawName = typeof rec.name === "string" ? rec.name.trim() : "";
      return {
        name: matched?.name || rawName || tr("migration.untitledView"),
        builtin: matched ? matched.builtin : !!rec.builtin,
      };
    });
    const defaultSavedViewId =
      merged.defaultSavedViewId
      ?? builtinSavedViewIdForLegacyTab(merged.defaultView)
      ?? queryPresets.find((view) => !view.hidden)?.id
      ?? null;
    const lastSavedViewId =
      merged.lastSavedViewId
      ?? builtinSavedViewIdForLegacyTab(merged.lastTab)
      ?? defaultSavedViewId;
    // Strip legacy flat savedViews from loaded data (VAL-CROSS-002):
    // old data.json may carry `savedViews` which must not leak into runtime.
    delete (merged as Record<string, unknown>).savedViews;
    const loadedTaskFormatFlavor =
      (merged as TaskCenterSettings & { scheduledWriteFormat?: unknown }).taskFormatFlavor
      ?? (merged as TaskCenterSettings & { scheduledWriteFormat?: unknown }).scheduledWriteFormat;
    delete (merged as Record<string, unknown>).scheduledWriteFormat;
    this.settings = {
      ...merged,
      queryPresets,
      defaultSavedViewId,
      lastSavedViewId,
      taskFormatFlavor: loadedTaskFormatFlavor === "dataview" ? "dataview" : "tasks",
    };
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  // US-415: confirm action of the full-view upgrade gate. Persists the
  // already-in-memory-migrated settings, clears the gate flag, and re-renders
  // every open board so it leaves the gate and shows the new-structure UI.
  // One-shot: once written back, the next load detects no legacy data, so the
  // gate never reappears. If the user never confirms, nothing is persisted and
  // the gate shows again on the next launch.
  async completeMigration() {
    if (this.migratedLegacyCount === 0) return;
    await this.saveSettings();
    this.migratedLegacyCount = 0;
    this.migratedLegacyViews = [];
    await this.refreshOpenViews();
  }

  async activateView() {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_TASK_CENTER);
    let leaf: WorkspaceLeaf;
    if (existing.length > 0) {
      leaf = existing[0];
    } else {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE_TASK_CENTER, active: true });
    }
    await workspace.revealLeaf(leaf);
    return leaf.view;
  }

  async refreshOpenViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_CENTER)) {
      const view = leaf.view;
      if (view instanceof TaskCenterView) {
        await view.reloadTasks();
        view.render();
      }
    }
  }

  async openManageTabs() {
    await this.activateView();
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_CENTER)) {
      const view = leaf.view;
      if (view instanceof TaskCenterView) {
        view.openManageTabs();
        break;
      }
    }
  }

  readonly cli = new TaskCli(this);
}
