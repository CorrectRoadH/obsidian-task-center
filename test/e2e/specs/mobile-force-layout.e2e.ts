import { browser, expect, $ } from "@wdio/globals";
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

async function setMobileForceLayout(value: boolean): Promise<void> {
  await browser.executeObsidian(async ({ app }, v: boolean) => {
    // @ts-expect-error — runtime plugin
    const plugin = (app as any).plugins.plugins["task-center"];
    plugin.settings.mobileForceLayout = v;
    await plugin.saveSettings();
  }, value);
}

describe("Task Center — mobileForceLayout (task #42)", function () {
  afterEach(async function () {
    await browser.execute(() => {
      const view = document.querySelector<HTMLElement>(".task-center-view");
      view?.style.removeProperty("width");
      view?.style.removeProperty("flex");
    });
    await setMobileForceLayout(false);
  });

  beforeEach(async function () {
    await obsidianPage.resetVault(VAULT);
  });

  it("task #42: touch Month switches between wide chips and inline day schedule on resize", async function () {
    const today = todayISO();
    await writeAndWait("Tasks/Inbox.md", `- [ ] Smoke task ⏳ ${today}\n`);

    // Force-mobile is the user's intent regardless of viewport width.
    await setMobileForceLayout(true);

    await browser.executeObsidianCommand("task-center:open");
    await forFlush();

    // Switch to the Month tab.
    await browser.execute(() => {
      document
        .querySelector<HTMLElement>(".task-center-view [data-tab='month']")
        ?.click();
    });
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            !!document.querySelector(
              ".task-center-view [data-tab='month'].active, .task-center-view [data-tab='month'][aria-selected='true']",
            ),
        ),
      { timeout: 3000, interval: 100, timeoutMsg: "Month tab did not become active" },
    );

    await browser.execute(() => {
      const view = document.querySelector<HTMLElement>(".task-center-view")!;
      view.style.width = "1200px";
      view.style.flex = "none";
    });
    await $(".bt-month-cell-list .bt-mini-card").waitForExist();
    await expect($(".bt-month-day-panel")).not.toExist();
    await expect($(".bt-mini-card")).not.toHaveAttribute("draggable", "true");
    await browser.execute(() => {
      document.querySelector<HTMLElement>(".task-center-view")!.style.width = "390px";
    });
    await $(".bt-month-day-panel").waitForExist();
    await expect($(".bt-month-cell-list .bt-mini-card")).not.toExist();
    // Tap today's calendar cell. The chip is also inside the cell, so click
    // the cell's HEAD (the day-number row) to avoid the chip-select branch.
    await browser.execute((iso: string) => {
      const cell = document.querySelector<HTMLElement>(
        `.task-center-view .bt-month-cell[data-date="${iso}"]`,
      );
      cell?.click();
    }, today);

    await browser.waitUntil(
      () =>
        browser.execute(
          (iso: string) =>
            !!document.querySelector(
              `.task-center-view .bt-month-day-panel[data-date="${iso}"] [data-task-id="Tasks/Inbox.md:L1"]`,
            ),
          today,
        ),
      {
        timeout: 3000,
        timeoutMsg:
          "task #42 still red — Month cell tap did not update inline schedule despite mobileForceLayout=true",
      },
    );
    const rendered = await browser.execute((iso: string) => {
      const panel = document.querySelector<HTMLElement>(
        `.task-center-view .bt-month-day-panel[data-date="${iso}"]`,
      );
      return {
        hasPanel: !!panel,
        hasTask: !!panel?.querySelector('[data-task-id="Tasks/Inbox.md:L1"]'),
        hasModal: !!document.querySelector(".task-center-bottom-sheet"),
      };
    }, today);
    expect(rendered.hasPanel).toBe(true);
    expect(rendered.hasTask).toBe(true);
    expect(rendered.hasModal).toBe(false);
  });
});
