import { browser, expect, $ } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { mkdir } from "node:fs/promises";

const VAULT = "test/e2e/vaults/simple";

async function fixture(areas?: unknown[], body = "- [ ] closure one [estimate:: 1h]\n- [x] closure two [estimate:: 1h] [actual:: 3h]\n- [ ] closure three\n- [ ] closure four\n- [ ] closure five\n") {
  await browser.executeObsidian(async ({ app }, areas, body) => {
    const plugin = (app as any).plugins.plugins["task-center"];
    const path = "Tasks/closure.md";
    const existing = app.vault.getAbstractFileByPath(path);
    if (existing) await app.vault.modify(existing as any, body);
    else await app.vault.create(path, body);
    await plugin.cache.invalidateFile(path);
    await plugin.__forFlush();
    plugin.settings.queryPresets = [
      { id: "closure-a", name: "Closure A", view: { layout: { dir: "col", children: areas ?? [
        { type: "list", title: "Limited", when: { search: "closure" }, limit: 3 },
        { type: "grid", title: "Other", when: { search: "closure" }, limit: 2 },
      ] } } },
      { id: "closure-b", name: "Closure B", view: { layout: { type: "list", when: { search: "closure" } } } },
    ];
    plugin.settings.lastSavedViewId = "closure-a";
    plugin.settings.defaultSavedViewId = "closure-b";
    await plugin.saveSettings();
    for (const leaf of app.workspace.getLeavesOfType("task-center-board")) leaf.detach();
  }, areas, body);
  await browser.executeObsidianCommand("task-center:open");
  await expect($(".task-center-view")).toExist();
}

describe("Board closure regressions", () => {
  beforeEach(async () => {
    await browser.keys("Escape");
    await obsidianPage.resetVault(VAULT);
  });

  it("US-109p13: board drag, title, width and DSL round-trip through one draft", async () => {
    await fixture([{ dir: "row", children: [
      { type: "list", id: "today", title: "Today", when: { search: "closure" } },
      { type: "grid", title: "Other", when: { search: "closure" } },
    ] }]);
    await browser.executeObsidian(({ app }) => {
      const v = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      v.contentEl.style.width = "1200px";
      v.render();
    });
    try {
      await $('[data-action="toggle-layout"]').click();
      await $(".tc-divider").waitForExist();
      const reused = await browser.execute(() => {
        const card = document.querySelector(".bt-area-grid .bt-card");
        const field = document.querySelector<HTMLInputElement>(".tc-layout-tools input")!;
        field.value = "My focus";
        field.dispatchEvent(new Event("change"));
        const divider = document.querySelector(".tc-divider")!;
        divider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        return !!card && card === document.querySelector(".bt-area-grid .bt-card");
      });
      expect(reused).toBe(true);
      await expect($(".bt-area-list .bt-area-head-title")).toHaveText("My focus");
      await browser.execute(() => {
        const dataTransfer = new DataTransfer();
        const event = (name: string) => new DragEvent(name, { dataTransfer, bubbles: true, cancelable: true });
        const grip = document.querySelector(".tc-grip")!;
        const target = document.querySelectorAll(".tc-layout-tools")[1];
        grip.dispatchEvent(event("dragstart"));
        target.dispatchEvent(event("dragover"));
        target.dispatchEvent(event("drop"));
        grip.dispatchEvent(event("dragend"));
      });
      await expect($('[data-layout-index="1"] .bt-area-head-title')).toHaveText("My focus");
      await browser.executeObsidian(({ app }) => {
        const v = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
        v.contentEl.style.width = "560px";
        v.render();
      });
      await browser.waitUntil(() => browser.execute(() => {
        const [first, second] = document.querySelectorAll(".tc-arranging .bt-stack-row > .bt-area");
        const cards = first.querySelectorAll(".bt-card");
        const bottom = cards[cards.length - 1].getBoundingClientRect().bottom;
        return bottom <= second.getBoundingClientRect().top &&
          second.getBoundingClientRect().bottom <= document.querySelector(".tc-add-area")!.getBoundingClientRect().top;
      }), { timeoutMsg: "Stacked areas and Add area must not overlap" });
      await mkdir("test/e2e/screenshots", { recursive: true });
      await browser.saveScreenshot("test/e2e/screenshots/layout-direct.png");
      await $('[data-action="open-layout-code"]').click();
      const draft = JSON.parse(await $("[data-query-dsl-input]").getValue());
      const row = draft.view.layout.children[0].children;
      expect(row.map((a: any) => [a.title, a.weight])).toEqual([["Other", .9], ["My focus", 1.1]]);
      await browser.execute(() => {
        const input = document.querySelector<HTMLTextAreaElement>("[data-query-dsl-input]")!;
        const data = JSON.parse(input.value);
        data.view.layout.children[0].children[1].limit = 2;
        input.value = JSON.stringify(data);
        input.dispatchEvent(new Event("input"));
      });
      await $(".bt-query-editor-dsl-apply").click();
      await browser.keys("Escape");
      await expect($('[data-area-more="1"]')).toExist();
      await $('[data-action="toggle-layout"]').click();
      await $('[data-action="update-current-view"]').click();
      await expect($('[data-action="update-current-view"]')).not.toExist();
      const saved = await browser.executeObsidian(({ app }) => {
        const v = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
        const area = v.activeSavedView().view.layout.children[0].children[1];
        return [area.title, area.limit, area.weight, v.undoStack.size()];
      });
      expect(saved).toEqual(["My focus", 2, 1.1, 0]);
    } finally {
      await browser.execute(() => document.querySelector<HTMLElement>(".task-center-view")?.style.removeProperty("width"));
    }
  });

  // @use-case docs/feature/task-board/use-case/customize.md#masonry
  it("US-419: fill the shortest column, freeze during drag, and share regular layout with DSL", async () => {
    await fixture([{ type: "grid", id: "unscheduled-tray", when: { search: "closure" } }],
      "- [ ] closure " + "long title ".repeat(18) + "\n- [ ] closure two\n- [ ] closure three\n- [ ] closure four");
    const grid = ".bt-list-grid.tc-packed";
    await $(grid).waitForExist();
    // US-806: integer scrollWidth can conceal a half-pixel overflow on Retina.
    await browser.execute(selector => { document.querySelector<HTMLElement>(selector)!.style.width = "500.5625px"; }, grid);
    await browser.waitUntil(() => browser.execute(selector => {
      const wrap = document.querySelector<HTMLElement>(selector)!;
      const edge = wrap.getBoundingClientRect().right;
      const second = wrap.children[1].getBoundingClientRect();
      return Math.abs(second.right - edge) < 0.05;
    }, grid), { timeoutMsg: "The second masonry column must end at the fractional grid edge" });
    await browser.execute(selector => { document.querySelector<HTMLElement>(selector)!.style.width = "500px"; }, grid);
    await browser.waitUntil(() => browser.execute(selector => {
      const [a,b,c] = Array.from(document.querySelectorAll<HTMLElement>(selector + " > .bt-card"));
      return b.offsetLeft > a.offsetLeft && c.offsetLeft === b.offsetLeft &&
        Math.abs(c.offsetTop - b.offsetHeight - 8) <= 1 && c.offsetTop < a.offsetHeight;
    }, grid));
    await mkdir("test/e2e/screenshots", { recursive: true });
    await browser.saveScreenshot("test/e2e/screenshots/masonry.png");
    const frozen = await browser.execute(async selector => {
      const wrap = document.querySelector<HTMLElement>(selector)!;
      const [first,second] = Array.from(wrap.children) as HTMLElement[];
      const dt = new DataTransfer();
      first.dispatchEvent(new DragEvent("dragstart", { dataTransfer: dt, bubbles: true }));
      wrap.style.width = "320px";
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const stable = second.offsetLeft > 0;
      first.dispatchEvent(new DragEvent("dragend", { dataTransfer: dt, bubbles: true }));
      return stable && second.offsetLeft === 0 && second.offsetTop >= first.offsetHeight;
    }, grid);
    expect(frozen).toBe(true);
    await $('[data-action="edit-current-view-dsl"]').click();
    await $('button[data-preview-area="0"]').click();
    await expect($('[data-query-tab-panel="appearance"]')).toBeDisplayed();
    await $('[data-design-field="design.gridLayout"]').selectByAttribute("value", "regular");
    await $('[data-action="back-to-tab"]').click();
    await $('[data-action="show-dsl"]').click();
    expect(JSON.parse(await $("[data-query-dsl-input]").getValue()).view.layout.children[0].layout).toBe("regular");
    await browser.keys("Escape");
    await $('.bt-list-grid[data-grid-layout="regular"]').waitForExist();
    await expect($(grid)).not.toExist();
  });

  it("US-418: planning targets surface during task drag and release the grid afterwards", async () => {
    await fixture([{ type: "week" }, { dir: "row", children: [
      { type: "grid", when: { search: "closure" }, onDrop: { clearScheduled: true } },
      { type: "drop", onDrop: { setStatus: "dropped" } },
    ] }], Array.from({ length: 60 }, (_, i) => "- [ ] closure " + i).join("\n"));
    await expect($(".tc-planning-row .bt-area-drop")).not.toBeDisplayed();
    const state = await browser.execute(() => {
      const body = document.querySelector<HTMLElement>(".task-center-view .bt-body")!;
      body.scrollTop = body.scrollHeight;
      body.dispatchEvent(new Event("scroll"));
      const card = body.querySelector(".bt-list-grid .bt-card")!;
      const dt = new DataTransfer();
      card.dispatchEvent(new DragEvent("dragstart", { dataTransfer: dt, bubbles: true }));
      const trash = document.querySelector<HTMLElement>(".tc-planning-row .bt-area-drop")!;
      const days = document.querySelectorAll<HTMLElement>(".tc-schedule-strip.is-needed [data-schedule-date]");
      const visible = [trash.offsetWidth > 0, days.length, days[0]?.offsetWidth > 0];
      card.dispatchEvent(new DragEvent("dragend", { dataTransfer: dt, bubbles: true }));
      return visible;
    });
    expect(state).toEqual([true, 7, true]);
    await expect($(".tc-planning-row .bt-area-drop")).not.toBeDisplayed();
  });

  // @use-case docs/feature/task-board/use-case/customize.md#periods
  it("US-820: wide groups keep branches intact and place their controls beside the title", async () => {
    await fixture([{ type: "list", groupBy: "scheduledPeriod", when: { search: "closure" } }],
      "- [ ] closure parent\n    - [ ] closure child\n- [ ] closure two\n- [ ] closure three\n");
    const group = ".tc-group-rows.tc-packed";
    await $(group).waitForExist();
    for (const [width, count] of [[1250, 3], [860, 2], [360, 1]]) {
      await browser.execute((sel, w) => { document.querySelector<HTMLElement>(sel)!.style.width = w + "px"; }, group, width);
      await browser.waitUntil(() => browser.execute((sel, n) => {
        const rows = document.querySelector<HTMLElement>(sel)!;
        const cards = Array.from(rows.children, e => e.getBoundingClientRect());
        return new Set(cards.map(c => c.left)).size === n && cards.every(c => c.right <= rows.getBoundingClientRect().right + 0.1);
      }, group, count));
    }
    const row = group + " .bt-card-title-row";
    expect(await browser.execute(sel => {
      const el = document.querySelector(sel)!;
      const rect = (q: string) => el.querySelector(q)!.getBoundingClientRect();
      return rect(".bt-tree-toggle").right <= rect(".bt-check").left &&
        rect(".bt-tree-progress").left - rect(".bt-title-wrap").right < 12;
    }, row)).toBe(true);
    await $(row + " .bt-tree-toggle").click();
    await expect($(group + " .bt-subcard")).not.toExist();
    await expect($(".bt-detail-sheet")).not.toExist();
    await $(row + " .bt-tree-toggle").click();
    await expect($(group + " .bt-subcard")).toBeDisplayed();
  });

  // @use-case docs/feature/task-board/use-case/customize.md#periods
  it("US-817/818: collapse a period and inspect grouping from the same property sheet", async () => {
    await fixture([{ type: "list", groupBy: "scheduledPeriod", when: { search: "closure" } }]);
    const toggle = $('[data-list-group="unscheduled"]');
    const offset = await browser.execute(() => {
      const label = document.querySelector('[data-list-group="unscheduled"] .tc-group-name')!;
      const task = document.querySelector(".tc-group-rows .bt-title-wrap")!;
      return Math.abs(label.getBoundingClientRect().left - task.getBoundingClientRect().left);
    });
    expect(offset).toBeLessThanOrEqual(4);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect($(".tc-group-rows")).not.toBeDisplayed();
    await toggle.click();
    await expect($(".tc-group-rows")).toBeDisplayed();
    await $('[data-action="edit-area"]').click();
    await expect($('[data-design-field="design.groupBy"]')).toHaveValue("scheduledPeriod");
    await $('[data-design-field="hideEmpty"]').click();
    await $(".tc-open-code").click();
    const area = JSON.parse(await $("[data-query-dsl-input]").getValue()).view.layout.children[0];
    expect(area.groupBy).toBe("scheduledPeriod");
    expect(area.hideEmpty).toBe(true);
    await browser.keys("Escape");
  });

  // @use-case docs/feature/task-board/use-case/customize.md#layout
  it("US-109p12: visual and DSL edits share a draft, invalid code cannot replace it", async () => {
    await fixture();
    await $('[data-action="edit-current-view-dsl"]').click();
    await $('button[data-preview-area="0"]').click();
    await $('[data-property="advanced"] summary').click();
    await browser.execute(() => {
      const select = document.querySelector<HTMLSelectElement>('[data-design-field="design.drop"]')!;
      select.value = "tomorrow";
      select.dispatchEvent(new Event("change"));
      const limit = document.querySelector<HTMLInputElement>('[data-design-field="limit"]')!;
      limit.value = "4";
      limit.dispatchEvent(new Event("change"));
    });
    await $('[data-action="back-to-tab"]').click();
    await $('[data-action="show-dsl"]').click();
    const input = $("[data-query-dsl-input]");
    const first = JSON.parse(await input.getValue()).view.layout.children[0];
    expect(first.limit).toBe(4);
    expect(first.onDrop).toEqual({ setScheduled: "tomorrow" });
    await browser.execute(() => {
      const el = document.querySelector<HTMLTextAreaElement>("[data-query-dsl-input]")!;
      el.value = "{";
      el.dispatchEvent(new Event("input"));
    });
    await expect($(".bt-query-editor-dsl-apply")).not.toBeEnabled();
    await $(".tc-template-list:last-child button:first-child").click();
    await $('[data-template="design.plan"]').click();
    await expect($(".tc-map-col [data-preview-area='1']")).toExist();
    await $('[data-template="design.split"]').click();
    await expect($(".tc-map-row [data-preview-area='1']")).toExist();
    await mkdir("test/e2e/screenshots", { recursive: true });
    await browser.saveScreenshot("test/e2e/screenshots/design-split.png");
    await $(".bt-query-editor-dsl-apply").click();
    await expect($("button[data-preview-area='1']")).toExist();
    const result = await browser.executeObsidian(({ app }) => {
      const v = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      return [v.state.savedViewId, v.effectiveSavedView().view.layout.dir, v.activeSavedView().view.layout.dir];
    });
    expect(result).toEqual(["closure-a", "row", "col"]);
    await browser.keys("Escape");
  });

  // @use-case docs/feature/task-board/use-case/workflow.md#browse
  it("US-810: search opens an existing task and the dock retains drafts across workflows", async () => {
    await fixture();
    await browser.executeObsidian(({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      view.contentEl.style.width = "1200px";
      view.render();
    });
    try {
      await $('.task-center-view[data-pane-layout="wide"]').waitForDisplayed();
      await $(".tc-capture input").setValue("closure one");
      await $(".tc-task-matches button").waitForDisplayed();
      await $(".tc-task-matches button").click();
      await $(".bt-detail-sheet .bt-detail-title").waitForDisplayed();
      await expect($(".bt-detail-sheet .bt-detail-title")).toHaveText("closure one");
      await $(".tc-inspector").waitForDisplayed();
      await expect($(".task-center-view.tc-inspecting")).toExist();
      await expect($(".modal.bt-detail-sheet")).not.toExist();
      await $(".tc-inspector [data-mobile-detail-action='more']").click();
      await $(".tc-inspector [data-mobile-detail-action='estimate']").click();
      await $(".tc-inspector input").setValue("41");
      await $(".tc-workflow").selectByAttribute("value", "done");
      await $(".tc-flow-list .bt-card.done").waitForDisplayed();
      await expect($(".tc-inspector input")).toHaveValue("41");
      await $(".tc-inspector .tc-dock-close").click();
      await expect($(".tc-inspector")).not.toExist();
      await expect($(".tc-capture input")).toHaveValue("");
    } finally {
      await browser.execute(() => document.querySelector<HTMLElement>(".task-center-view")?.style.removeProperty("width"));
    }
  });

  // @use-case docs/feature/task-board/use-case/customize.md#browse
  it("US-417: unchanged snapshots reuse the tree, wide navigation preserves quick entry", async () => {
    await fixture();
    await $(".tc-capture input").setValue("unfinished");
    const reused = await browser.executeObsidian(async ({ app }) => {
      const v = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      await v.reloadTasks();
      const tree = v.getEffectiveTasks();
      await v.reloadTasks();
      v.contentEl.style.width = "1200px";
      v.render();
      return tree === v.getEffectiveTasks();
    });
    expect(reused).toBe(true);
    try {
      await $('.tc-rail [data-tab-id="closure-b"]').click();
      await expect($(".tc-capture input")).toHaveValue("unfinished");
      await expect($(".tc-rail .bt-tab.active")).toHaveAttribute("data-tab-id", "closure-b");
      await mkdir("test/e2e/screenshots", { recursive: true });
      await browser.saveScreenshot("test/e2e/screenshots/design-rail.png");
      await $(".tc-rail-toggle").click();
      await expect($(".tc-rail")).not.toExist();
    } finally {
      await browser.execute(() => document.querySelector<HTMLElement>(".task-center-view")?.style.removeProperty("width"));
    }
  });

  it("US-720b / US-303: expands only this area and shows totals before limiting", async () => {
    await fixture();
    await expect($('[data-area-more="0"]')).toHaveText(/2/);
    await expect($('[data-area-more="1"]')).toHaveText(/3/);
    await expect($('[data-area-head="0"] .bt-area-summary')).toHaveText(/5.*2h.*3h.*300%/);
    await $('[data-area-more="0"]').click();
    await expect($('[data-area-more="0"]')).not.toExist();
    await expect($('[data-area-more="1"]')).toExist();
    await mkdir("test/e2e/screenshots", { recursive: true });
    await browser.saveScreenshot("test/e2e/screenshots/board-closure-expanded.png");
  });

  it("US-166: slash opens first filterable area and focuses its search; Ctrl+2 switches tabs", async () => {
    await fixture([{ type: "drop" }, { type: "grid", when: { search: "closure" } }]);
    await browser.execute(() => { (document.querySelector(".task-center-view") as HTMLElement).focus(); });
    await browser.keys("/");
    await expect($("[data-query-editor-scope='area'] .bt-area-search")).toBeFocused();
    await browser.keys("Escape");
    await expect($("[data-query-editor-scope='area']")).not.toExist();
    await browser.execute(() => { (document.querySelector(".task-center-view") as HTMLElement).focus(); });
    await browser.keys(["Control", "2"]);
    const id = await browser.executeObsidian(({ app }) => (app.workspace.getLeavesOfType("task-center-board")[0].view as any).state.savedViewId);
    expect(id).toBe("closure-b");
  });

  it("US-405 / US-120: missing remembered tab falls back to default, then first visible", async () => {
    await fixture();
    const ids = await browser.executeObsidian(({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      view.plugin.settings.lastSavedViewId = "deleted";
      const fallback = view.initialSavedViewFromSettings().id;
      view.plugin.settings.queryPresets[1].hidden = true;
      return [fallback, view.initialSavedViewFromSettings().id];
    });
    expect(ids).toEqual(["closure-b", "closure-a"]);
  });

  it("US-109s: desktop tab draft survives switching but not board close or plugin reload", async () => {
    // resetVault removes installed assets; reinstall before exercising plugin reload.
    await browser.reloadObsidian({ vault: VAULT });
    await fixture();
    await browser.executeObsidian(({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      view.setAreaWhen(0, { search: "closure one" });
    });
    await $('[data-query-tab-id="closure-b"]').click();
    await $(".bt-confirm-row button:nth-child(2)").click();
    expect(await browser.executeObsidian(({ app }) => (app.workspace.getLeavesOfType("task-center-board")[0].view as any).state.savedViewId)).toBe("closure-b");
    await $('[data-query-tab-id="closure-a"]').click();
    const draft = await browser.executeObsidian(({ app }) => (app.workspace.getLeavesOfType("task-center-board")[0].view as any).currentQueryPresetViewConfig().layout.children[0].when.search);
    expect(draft).toBe("closure one");
    await browser.executeObsidian(({ app }) => { app.workspace.getLeavesOfType("task-center-board")[0].detach(); });
    await browser.executeObsidianCommand("task-center:open");
    expect(await browser.executeObsidian(({ app }) => (app.workspace.getLeavesOfType("task-center-board")[0].view as any).tabDrafts.size)).toBe(0);
    await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      view.setAreaWhen(0, { search: "temporary" });
      await (app as any).plugins.disablePlugin("task-center");
      await (app as any).plugins.enablePlugin("task-center");
    });
    await browser.executeObsidianCommand("task-center:open");
    expect(await browser.executeObsidian(({ app }) => (app.workspace.getLeavesOfType("task-center-board")[0].view as any).tabDrafts.size)).toBe(0);
  });

  it("US-109b: emptyText overrides built-in empty list, grid and tray messages", async () => {
    await fixture([
      { type: "list", when: { search: "no-match" }, emptyText: "Custom list" },
      { type: "grid", when: { search: "no-match" }, emptyText: "Custom grid" },
      { type: "list", when: { search: "no-match" }, onDrop: { clearScheduled: true }, emptyText: "Custom tray" },
    ]);
    const text = await $(".task-center-view").getText();
    expect(text).toContain("Custom list");
    expect(text).toContain("Custom grid");
    expect(text).toContain("Custom tray");
  });

  it("US-128: checkbox completion and cancellation each undo through the board stack", async () => {
    await fixture();
    const result = await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      const task = view.getEffectiveTasks().find((t: any) => t.path === "Tasks/closure.md" && t.line === 0);
      await view.toggleDone(task);
      const size = view.undoStack.size();
      await view.undoStack.pop();
      const file = app.vault.getAbstractFileByPath(task.path) as any;
      const text = await app.vault.read(file);
      const done = view.getEffectiveTasks().find((t: any) => t.path === task.path && t.line === 1);
      await view.toggleDone(done);
      const cancellationSize = view.undoStack.size();
      const cancelled = await app.vault.read(file);
      await view.undoStack.pop();
      return { size, text, cancellationSize, cancelled, restored: await app.vault.read(file) };
    });
    expect(result.size).toBe(1);
    expect(result.text.startsWith("- [ ] closure one")).toBe(true);
    expect(result.cancellationSize).toBe(1);
    expect(result.cancelled).toContain("- [ ] closure two");
    expect(result.restored).toBe(result.text);
  });
  it("US-128: tag edits and nesting restore their original Markdown", async () => {
    await fixture(undefined, "- [ ] closure parent #old\n- [ ] closure child\n");
    const result = await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      const path = "Tasks/closure.md";
      const file = app.vault.getAbstractFileByPath(path) as any;
      const before = await app.vault.read(file);
      const parent = view.getEffectiveTasks().find((t: any) => t.path === path && t.line === 0);
      await view.actions.editTags(parent, { remove: ["#old"], add: ["#new"] });
      const tagged = await app.vault.read(file);
      await view.undoStack.pop();
      const restoredTags = await app.vault.read(file);
      await view.plugin.cache.invalidateFile(path);
      await view.reloadTasks();
      const child = view.getEffectiveTasks().find((t: any) => t.path === path && t.line === 1);
      await view.actions.move(child, parent.id);
      const nested = await app.vault.read(file);
      await view.undoStack.pop();
      return { before, tagged, restoredTags, nested, restoredNest: await app.vault.read(file) };
    });
    expect(result.tagged).toContain("#new");
    expect(result.restoredTags).toBe(result.before);
    expect(result.nested).not.toBe(result.before);
    expect(result.restoredNest).toBe(result.before);
  });

  it("US-128: real drop listeners record schedule and abandon writes for undo", async () => {
    await fixture([{ type: "list", when: { search: "closure" } }, { type: "drop" }]);
    const result = await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      const path = "Tasks/closure.md";
      const file = app.vault.getAbstractFileByPath(path) as any;
      const before = await app.vault.read(file);
      const task = view.getEffectiveTasks().find((t: any) => t.path === path && t.line === 0);
      const target = view.contentEl.createDiv();
      view.makeDropZone(target, "2099-01-01");
      const data = new DataTransfer(); data.setData("text/task-id", task.id);
      target.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true }));
      for (let i = 0; i < 100 && !view.undoStack.size(); i++) await new Promise(r => setTimeout(r, 25));
      const scheduled = await app.vault.read(file);
      await view.undoStack.pop();
      const restoredSchedule = await app.vault.read(file);
      await view.plugin.cache.invalidateFile(path);
      await view.reloadTasks();
      const trash = view.contentEl.querySelector('[data-drop-zone="abandon"]');
      trash.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true }));
      for (let i = 0; i < 100 && !view.undoStack.size(); i++) await new Promise(r => setTimeout(r, 25));
      const dropped = await app.vault.read(file);
      await view.undoStack.pop();
      return { before, scheduled, restoredSchedule, dropped, restoredDrop: await app.vault.read(file) };
    });
    expect(result.scheduled).toContain("2099-01-01");
    expect(result.restoredSchedule).toBe(result.before);
    expect(result.dropped).toContain("[-]");
    expect(result.restoredDrop).toBe(result.before);
  });

  it("US-417: composing skips submission and repeated Enter creates one undoable daily line", async () => {
    await fixture();
    await browser.executeObsidian(async ({ app }) => {
      const dn = (app as any).internalPlugins.plugins["daily-notes"];
      if (!dn.enabled) await dn.enable();
      dn.instance.options.folder = "Daily";
      dn.instance.options.format = "YYYY-MM-DD";
      if (!app.vault.getAbstractFileByPath("Daily")) await app.vault.createFolder("Daily");
    });
    await $(".tc-capture input").setValue("closure inline entry");
    const composing = await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(".tc-capture input")!;
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
      const untouched = !input.readOnly && input.value === "closure inline entry";
      for (let i = 0; i < 2; i++) input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      return untouched;
    });
    expect(composing).toBe(true);
    await expect($(".tc-capture input")).toHaveValue("");
    const written = await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      const files = app.vault.getMarkdownFiles().filter(f => f.path.startsWith("Daily/"));
      const text = (await Promise.all(files.map(f => app.vault.read(f)))).join("\n");
      return [view.undoStack.size(), text.split("closure inline entry").length - 1];
    });
    expect(written).toEqual([1, 1]);
  });

  it("US-128: Quick Add records only its board-created line for undo", async () => {
    await fixture();
    await browser.executeObsidian(async ({ app }) => {
      const dn = (app as any).internalPlugins.plugins["daily-notes"];
      if (!dn.enabled) await dn.enable();
      dn.instance.options.folder = "Daily";
      dn.instance.options.format = "YYYY-MM-DD";
      if (!app.vault.getAbstractFileByPath("Daily")) await app.vault.createFolder("Daily");
    });
    await browser.waitUntil(async () => !(await $(".notice-container .notice").isExisting()), { timeout: 15000 });
    await $(".bt-add-btn").click();
    await $(".task-center-quick-add-input").setValue("closure quick add undo");
    await browser.keys("Enter");
    await expect($(".task-center-quick-add-input")).not.toExist();
    const result = await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.getLeavesOfType("task-center-board")[0].view as any;
      const size = view.undoStack.size();
      const files = app.vault.getMarkdownFiles().filter(f => f.path.startsWith("Daily/"));
      const before = await Promise.all(files.map(f => app.vault.read(f)));
      await view.undoStack.pop();
      const after = await Promise.all(files.map(f => app.vault.read(f)));
      return { size, before: before.join("\n"), after: after.join("\n") };
    });
    expect(result.size).toBe(1);
    expect(result.before).toContain("closure quick add undo");
    expect(result.after).not.toContain("closure quick add undo");
  });

  it("US-701d/e/f: warning links to community settings and clears without a layout event", async () => {
    await fixture();
    const result = await browser.executeObsidian(async ({ app }) => {
      const plugins = (app as any).plugins;
      const ids = ["dataview", "obsidian-tasks-plugin"];
      const original = ids.map(id => ({ id, manifest: plugins.manifests[id], plugin: plugins.plugins[id] }));
      const delay = () => new Promise(r => setTimeout(r, 1100));
      try {
        for (const id of ids) { delete plugins.manifests[id]; delete plugins.plugins[id]; }
        await delay();
        const missing = document.querySelector<HTMLElement>('[data-dep-warning="task-format-companion-missing"]');
        missing?.click();
        const settingsTab = (app as any).setting.activeTab?.id;
        (app as any).setting.close();
        plugins.manifests.dataview = { id: "dataview" };
        await delay();
        const disabled = !!document.querySelector('[data-dep-warning="task-format-companion-disabled"]');
        plugins.plugins.dataview = {};
        await delay();
        const cleared = !document.querySelector('[data-dep-warning^="task-format-"]');
        return { missing: !!missing, settingsTab, disabled, cleared };
      } finally {
        for (const { id, manifest, plugin } of original) {
          if (manifest) plugins.manifests[id] = manifest; else delete plugins.manifests[id];
          if (plugin) plugins.plugins[id] = plugin; else delete plugins.plugins[id];
        }
      }
    });
    expect(result).toEqual({ missing: true, settingsTab: "community-plugins", disabled: true, cleared: true });
  });

});
