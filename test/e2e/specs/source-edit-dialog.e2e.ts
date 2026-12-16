/**
 * US-168: source edit panel replaces hover / double-click / open-source paths.
 *
 * Contract for implementation:
 *   data-source-edit-shell            — dialog-like source editor shell
 *   data-source-edit-task-id          — task id currently being edited
 *   data-source-edit-editor="obsidian-markdown-view" — shell hosts a real Obsidian MarkdownView
 *
 * These tests are intentionally red on the pre-US-168 implementation:
 * - clicking a card only selects it instead of opening source edit shell
 * - hover still opens `.bt-ctx-popover`
 * - context menu / Today actions still expose "open source"
 */
import { browser, expect, $, $$ } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

const VAULT = "test/e2e/vaults/simple";

function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function forFlush() {
  await browser.executeObsidian(async ({ app }) => {
    // @ts-expect-error — runtime plugin
    await (app as any).plugins.plugins["task-center"].__forFlush();
  });
}

async function writeAndWait(path: string, body: string) {
  await browser.executeObsidian(
    async ({ app }, p: string, content: string) => {
      let f = app.vault.getAbstractFileByPath(p);
      if (!f) {
        const folder = p.split("/").slice(0, -1).join("/");
        if (folder) await app.vault.createFolder(folder).catch(() => undefined);
        f = await app.vault.create(p, content);
      } else {
        // @ts-expect-error — runtime TFile
        await app.vault.modify(f, content);
      }
      await new Promise<void>((resolve) => {
        // @ts-expect-error — runtime TFile
        const ref = app.metadataCache.on("changed", (file) => {
          if (file.path === p) {
            app.metadataCache.offref(ref);
            resolve();
          }
        });
        setTimeout(() => {
          app.metadataCache.offref(ref);
          resolve();
        }, 2000);
      });
    },
    path,
    body,
  );
}

async function openBoardWithTask(path = "Tasks/Inbox.md", line = "- [ ] Source edit target") {
  const today = todayISO();
  await writeAndWait(
    path,
    [
      `- [ ] Parent context`,
      `    ${line} ⏳ ${today}`,
      `        - [ ] Existing child`,
      "",
    ].join("\n"),
  );
  await browser.executeObsidianCommand("task-center:open");
  await forFlush();
  // Switch to week tab so cards render with .bt-card-meta (today view
  // uses different selectors). Week tab is always present as a builtin.
  await browser.execute(() => {
    document.querySelector<HTMLElement>(".task-center-view [data-tab='week']")?.click();
  });
  await browser.waitUntil(
    () => browser.execute(() =>
      !!document.querySelector(
        ".task-center-view [data-tab='week'].active, .task-center-view [data-tab='week'][aria-selected='true']",
      ),
    ),
    { timeout: 3000, interval: 100, timeoutMsg: "Week tab did not become active" },
  );
  // The day column may start outside the visible week. Scroll before
  // testing visibility. Electron does not support WebDriver window/rect.
  const selector = `.task-center-view [data-task-id="${path}:L2"] .bt-card-meta`;
  const card = $(selector);
  await card.waitForExist({ timeout: 5000 });
  await browser.execute((target: string) => {
    document.querySelector(target)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  }, selector);
  await card.waitForClickable({ timeout: 5000 });
  return { card, taskId: `${path}:L2` };
}

async function openDailyLeaf(path: string) {
  await writeAndWait(path, `# Daily\n\nOpen Task Center from this note.\n`);
  await browser.executeObsidian(async ({ app }, p: string) => {
    const file = app.vault.getAbstractFileByPath(p);
    if (!file) throw new Error(`Missing daily file: ${p}`);
    const leaf = app.workspace.getLeaf(true);
    // @ts-expect-error — runtime TFile
    await leaf.openFile(file, { active: true });
    app.workspace.setActiveLeaf(leaf, { focus: true });
  }, path);
  await browser.waitUntil(
    async () => {
      const active = (await browser.executeObsidian(async ({ app }) => {
        const view = app.workspace.activeLeaf?.view as unknown as {
          getViewType?: () => string;
          file?: { path?: string };
        };
        return {
          type: view?.getViewType?.() ?? null,
          path: view?.file?.path ?? null,
        };
      })) as { type: string | null; path: string | null };
      return active.type === "markdown" && active.path === path;
    },
    { timeout: 5000, timeoutMsg: "daily markdown leaf did not become active" },
  );
}

async function activeLeafSnapshot() {
  return (await browser.executeObsidian(async ({ app }) => {
    const view = app.workspace.activeLeaf?.view as unknown as {
      getViewType?: () => string;
      file?: { path?: string };
    };
    return {
      type: view?.getViewType?.() ?? null,
      path: view?.file?.path ?? null,
    };
  })) as { type: string | null; path: string | null };
}

describe("US-168 source edit panel replaces old source-preview paths", function () {
  beforeEach(async function () {
    await obsidianPage.resetVault(VAULT);
  });

  afterEach(async function () {
    await browser.execute(() => {
      document.querySelector<HTMLElement>("[data-source-edit-action='close']")?.click();
      document.querySelector<HTMLElement>("[data-source-edit-shell]")?.remove();
    });
  });

  it("US-168a/b: choosing Edit source in task details opens a Markdown-backed source edit shell at that task", async function () {
    const { card, taskId } = await openBoardWithTask();
    const beforeViewType = (await browser.executeObsidian(async ({ app }) => {
      return app.workspace.activeLeaf?.view.getViewType() ?? null;
    })) as string | null;

    await card.click();
    await $("[data-mobile-detail-action='source']").click();

    const shell = $("[data-source-edit-shell]");
    await shell.waitForExist({ timeout: 5000 });
    await browser.waitUntil(() => browser.execute(() => {
      const element = document.querySelector("[data-source-edit-shell]") as HTMLElement & {
        __sourceEditView?: { editor: { getCursor(): { line: number; ch: number } } };
      };
      const cursor = element?.__sourceEditView?.editor.getCursor();
      return cursor?.line === 1 && cursor.ch === "    - [ ] ".length;
    }), { timeout: 5000, timeoutMsg: "US-812: cursor should start at the task title" });
    await expect(shell).toHaveAttribute("data-source-edit-task-id", taskId);
    await expect(shell).toHaveAttribute("data-source-edit-editor", "obsidian-markdown-view");
    await expect($("[data-source-edit-markdown-view]")).toExist();
    await expect($("[data-source-edit-shell] .markdown-source-view, [data-source-edit-shell] .cm-editor")).toExist();
    await expect($(".task-center-view")).toExist();

    const afterViewType = (await browser.executeObsidian(async ({ app }) => {
      return app.workspace.activeLeaf?.view.getViewType() ?? null;
    })) as string | null;
    expect(beforeViewType).toBe("task-center-board");
    expect(afterViewType).toBe(beforeViewType);
    await expect($(".workspace-leaf.mod-active .task-center-view")).toExist();

    await browser.executeObsidian(async () => {
      const shell = document.querySelector("[data-source-edit-shell]");
      const editorEl = shell?.querySelector(".cm-editor");
      if (!editorEl) throw new Error("native CodeMirror editor is not rendered inside source shell");
      const view = (shell as unknown as {
        __sourceEditView?: {
          editor?: {
            replaceRange: (
              replacement: string,
              from: { line: number; ch: number },
              to?: { line: number; ch: number },
            ) => void;
          };
          save?: () => Promise<void>;
        };
      }).__sourceEditView;
      if (!view?.editor) throw new Error("native MarkdownView editor missing");
      view.editor.replaceRange(
        " edited in native editor",
        { line: 1, ch: "    - [ ] Source edit target".length },
      );
      await view.save?.();
    });
    await browser.waitUntil(
      async () => {
        const content = await browser.executeObsidian(async ({ app }, p: string) => {
          const f = app.vault.getAbstractFileByPath(p);
          if (!f) return "";
          // @ts-expect-error — runtime TFile
          return await app.vault.read(f);
        }, "Tasks/Inbox.md");
        return String(content).includes("Source edit target edited in native editor");
      },
      { timeout: 5000, timeoutMsg: "source edit dialog did not save markdown back to vault" },
    );

    await shell.waitForExist({ timeout: 5000 });
    await browser.keys("Escape");
    await shell.waitForExist({ timeout: 5000, reverse: true });
    await expect($(".task-center-view")).toExist();
    await expect($(".workspace-leaf.mod-active .task-center-view")).toExist();
    const afterEscViewType = (await browser.executeObsidian(async ({ app }) => {
      return app.workspace.activeLeaf?.view.getViewType() ?? null;
    })) as string | null;
    expect(afterEscViewType).toBe("task-center-board");
  });

  it("US-168e: Esc from a shell opened after Daily -> Task Center closes only the shell", async function () {
    const dailyPath = `Daily/${todayISO()}.md`;
    await openDailyLeaf(dailyPath);

    const { card } = await openBoardWithTask();
    await expect($(".task-center-view")).toExist();

    await card.click();
    await $("[data-mobile-detail-action='source']").click();
    const shell = $("[data-source-edit-shell]");
    await shell.waitForExist({ timeout: 5000 });
    const beforeEsc = await activeLeafSnapshot();
    expect(beforeEsc.type).toBe("task-center-board");
    expect(beforeEsc.path).not.toBe(dailyPath);

    await browser.performActions([
      {
        type: "key",
        id: "instant-esc",
        actions: [{ type: "keyDown", value: "\uE00C" }],
      },
    ]);
    await browser.executeAsync((done) => requestAnimationFrame(() => done(undefined)));
    const duringEsc = await activeLeafSnapshot();
    expect(duringEsc.type).toBe("task-center-board");
    expect(duringEsc.path).not.toBe(dailyPath);

    await browser.performActions([
      {
        type: "key",
        id: "instant-esc",
        actions: [{ type: "keyUp", value: "\uE00C" }],
      },
    ]);
    await browser.releaseActions();
    await shell.waitForExist({ timeout: 5000, reverse: true });

    await browser.waitUntil(
      async () => {
        const active = await activeLeafSnapshot();
        return active.type === "task-center-board" && active.path !== dailyPath;
      },
      {
        timeout: 3000,
        timeoutMsg: "Esc closed source shell but workspace returned to the previous Daily markdown leaf",
      },
    );
    await expect($("[data-source-edit-shell]")).not.toExist();
    await expect($(".workspace-leaf.mod-active .task-center-view")).toExist();
  });

  it("US-168h: source shell can open the task in a new Obsidian Markdown tab", async function () {
    const { card } = await openBoardWithTask();

    await card.click();
    await $("[data-mobile-detail-action='source']").click();
    const shell = $("[data-source-edit-shell]");
    await shell.waitForExist({ timeout: 5000 });

    const actionOrder = (await browser.execute(() => {
      return Array.from(document.querySelectorAll<HTMLElement>("[data-source-edit-action]")).map(
        (el) => el.dataset.sourceEditAction,
      );
    })) as Array<string | undefined>;
    expect(actionOrder).toEqual(["open-new-tab", "close"]);

    await $("[data-source-edit-action='open-new-tab']").click();
    await shell.waitForExist({ timeout: 5000, reverse: true });

    await browser.waitUntil(
      async () => {
        const active = await activeLeafSnapshot();
        return active.type === "markdown" && active.path === "Tasks/Inbox.md";
      },
      {
        timeout: 5000,
        timeoutMsg: "Open (new tab) did not activate the source Markdown file",
      },
    );

    const cursor = (await browser.executeObsidian(async ({ app }) => {
      const view = app.workspace.activeLeaf?.view as unknown as {
        editor?: { getCursor?: () => { line: number; ch: number } };
      };
      return view.editor?.getCursor?.() ?? null;
    })) as { line: number; ch: number } | null;
    expect(cursor?.line).toBe(1);
  });

  it("US-168d: hover popover and context-menu open-source entry are removed", async function () {
    const { card } = await openBoardWithTask();

    await card.moveTo();
    await browser.pause(800);
    await expect($(".bt-ctx-popover")).not.toExist();

    await card.click({ button: "right" });
    const menuTitleEls = await $$(".menu-item-title");
    const menuTitles = [];
    for (const el of menuTitleEls) menuTitles.push(await el.getText());
    expect(menuTitles.join("\n")).not.toMatch(/Open source|打开源文件/);
  });

  it("US-168a/d: Today cards use the same source edit shell and no longer expose open-source action buttons", async function () {
    const today = todayISO();
    await writeAndWait(
      "Tasks/Inbox.md",
      `- [ ] Today source edit target ⏳ ${today}\n    - [ ] Today child\n`,
    );

    await browser.executeObsidianCommand("task-center:open");
    await forFlush();
    await $('[data-tab="today"]').click();

    const todayCard = $('[data-view="today"] [data-task-id="Tasks/Inbox.md:L1"]');
    await todayCard.waitForExist({ timeout: 5000 });
    await expect($('[data-view="today"] [data-action="open-source"]')).not.toExist();

    await todayCard.click();
    await $("[data-mobile-detail-action='source']").click();

    const shell = $("[data-source-edit-shell]");
    await shell.waitForExist({ timeout: 5000 });
    await expect(shell).toHaveAttribute("data-source-edit-task-id", "Tasks/Inbox.md:L1");
    await expect(shell).toHaveAttribute("data-source-edit-editor", "obsidian-markdown-view");
    await expect($("[data-source-edit-markdown-view]")).toExist();
    await expect($("[data-source-edit-shell] .markdown-source-view, [data-source-edit-shell] .cm-editor")).toExist();
  });
});
