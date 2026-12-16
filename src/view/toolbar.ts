import { workflows, type Workflow } from "../task-tree";
import { setIcon } from "obsidian";
import type { TaskCenterView } from "../view";
import { t as tr } from "../i18n";
import { openQuickAdd } from "./source-actions";

export function renderToolbar(v: TaskCenterView, parent: HTMLElement): void {
  const bar = parent.createDiv({ cls: "bt-toolbar" });
  const mainRow = bar.createDiv({ cls: "bt-toolbar-row bt-toolbar-main" });
  const mobileLayout = v.contentEl.dataset.mobileLayout === "true";
  const narrow = v.contentEl.dataset.paneLayout === "narrow";
  if (mobileLayout || narrow) {
    if (v.usesRail) mainRow.createSpan({ cls: "tc-view-name", text: v.activeSavedView().name });
    const mobileFilters = mainRow.createEl("button", { cls: "bt-mobile-filter-btn" });
    // Distinct icon from the per-area filter button (which keeps `sliders-horizontal`):
    // this view-level entry opens the whole Query editor, so it reads as "edit view",
    // not another identical "filter" — avoids two look-alike sliders on screen.
    setIcon(mobileFilters, "square-pen");
    mobileFilters.setAttr("aria-label", tr("savedViews.editQuery"));
    mobileFilters.dataset.mobileAction = "filters";
    mobileFilters.addEventListener("click", () => v.openQueryControlsSheet());
  } else {
    if (v.contentEl.dataset.paneLayout === "wide") {
      const toggle = mainRow.createEl("button", { cls: "tc-rail-toggle" });
      setIcon(toggle, "panel-left");
      toggle.setAttr("aria-label", tr("design.rail"));
      toggle.setAttr("aria-expanded", String(v.usesRail));
      toggle.addEventListener("click", () => v.toggleRail());
      if (v.usesRail) mainRow.createSpan({ cls: "tc-view-name", text: v.activeSavedView().name });
    }
    renderLayoutControls(v, mainRow);
    renderSavedViewsToolbar(v, mainRow);
  }

  // Keep the draft actions reachable when a split is resized mid-edit.
  if (narrow && (v.editingLayout || v.isSelectedSavedViewDirty(v.activeSavedView()))) {
    const draft = parent.createDiv({ cls: "tc-draft-actions" });
    if (v.editingLayout) renderLayoutControls(v, draft);
    v.renderSavedViewsActionControls(draft, undefined, { includeSaveAs: true, contextualSaveAs: true });
  }

  const utility = mainRow.createDiv({ cls: "bt-toolbar-utility" });

  if (!narrow && !v.editingLayout) {
    const select = utility.createEl("select", { cls: "tc-workflow" });
    select.setAttr("aria-label", tr("flow.title"));
    select.createEl("option", { value: "", text: tr(v.workflow ? "flow.back" : "flow.title") });
    for (const group of workflows) select.createEl("option", { value: group, text: tr(`flow.${group}`) });
    select.value = v.workflow ?? "";
    select.onchange = () => {
      v.workflow = (select.value || undefined) as Workflow | undefined;
      v.render();
      v.contentEl.querySelector<HTMLElement>(".tc-workflow")?.focus({ preventScroll: true });
    };
  }

  // US-163: toolbar `+` opens Quick Add, which writes the new line to
  // today's daily-note tail (the only entry point — see writer.addTask
  // resolution order). Default scheduled = unset; user adds ⏳ inline
  // via Quick Add tokens or schedules later via drag.
  // see USER_STORIES.md
  const add = utility.createEl("button", { text: tr("toolbar.add") });
  add.addClass("bt-add-btn");
  if (narrow) {
    add.setAttr("aria-label", tr("toolbar.add"));
    add.empty();
    setIcon(add, "plus");
  }
  add.addEventListener("click", () => openQuickAdd(v));
  // Settings moved out of the query toolbar to the Tab Strip gear (DESIGN §5.0).
}

function renderSavedViewsToolbar(v: TaskCenterView, parent: HTMLElement, rerenderControls?: () => void): void {
  const wrap = parent.createDiv({ cls: "bt-saved-views" });
  wrap.dataset.savedViews = "true";

  const actions = wrap.createDiv({ cls: "bt-saved-view-actions" });

  // US-109z: no global filter chips in the toolbar anymore — only current-query
  // actions. Filter controls live per-area (renderAreaFilter) and in the Query
  // editor / mobile sheet (which still call renderSavedViewsFilterControls for
  // the shared base `preset.filters`).
  // DESIGN §5.0: query toolbar only carries current-query actions. Tab
  // management lives on the Tab Strip; settings is app chrome (gear there).
  v.renderSavedViewsActionControls(actions, rerenderControls, {
    includeSaveAs: true,
    contextualSaveAs: true,
    includeDsl: true,
    includeManage: false,
  });
}

function renderLayoutControls(v: TaskCenterView, parent: HTMLElement): void {
  const layout = parent.createEl("button", {
    text: tr(v.editingLayout ? "design.finish" : "design.edit"), cls: "tc-arrange-toggle",
  });
  layout.dataset.action = "toggle-layout";
  layout.setAttr("aria-pressed", String(v.editingLayout));
  layout.addEventListener("click", () => v.toggleLayout());
  const code = parent.createEl("button", { cls: "tc-layout-code" });
  code.dataset.action = "open-layout-code";
  setIcon(code, "code-xml");
  code.setAttr("aria-label", tr("design.code"));
  code.addEventListener("click", () => v.openQueryControlsSheet({ dsl: true }));
}
