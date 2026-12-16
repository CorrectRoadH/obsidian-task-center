/**
 * US-711 / US-512: mobile explicit entry points (task #62)
 *
 * Mobile users should not have to discover desktop-only commands before
 * Task Center feels usable. The mobile layout exposes a Quick Add entry (the
 * toolbar `+`, US-512) and a first-use empty state that does not mention
 * desktop shortcuts. There is no bottom action bar — unscheduled tasks live in
 * the area accordion (US-511), not a sticky bottom button.
 */
import { browser, expect, $ } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

const VAULT = "test/e2e/vaults/simple";

async function forFlush() {
  await browser.executeObsidian(async ({ app }) => {
    // @ts-expect-error — runtime plugin
    await (app as any).plugins.plugins["task-center"].__forFlush();
  });
}

async function setMobileMode(value: boolean): Promise<void> {
  await browser.executeObsidian(async ({ app }, v: boolean) => {
    // @ts-expect-error — runtime plugin
    const plugin = (app as any).plugins.plugins["task-center"];
    if (typeof plugin.__setTestForceMobile === "function") {
      plugin.__setTestForceMobile(v);
    }
    plugin.settings.mobileForceLayout = v;
    plugin.settings.lastTab = "today";
    await plugin.saveSettings();
  }, value);
}

describe("Task Center — mobile explicit entry points (US-711)", function () {
  beforeEach(async function () {
    await obsidianPage.resetVault(VAULT);
    await setMobileMode(true);
  });

  afterEach(async function () {
    await setMobileMode(false);
  });

  // @use-case docs/feature/task-board/use-case/mobile-plan.md#start
  it("US-509c: finishing practice opens a blank real task", async function () {
    await browser.executeObsidianCommand("task-center:practice");
    const add = $('[data-action="practice-add"]');
    await expect(add).not.toBeDisplayed();
    await $(".tc-practice-toggle").click();
    await $(".tc-practice-list input").click();
    await $(".tc-practice-dates button:last-child").click();
    await expect($(".tc-practice-meter")).toHaveAttribute("value", "3");
    await add.click();
    await expect($(".tc-practice")).not.toExist();
    await expect($(".task-center-quick-add-input")).toHaveValue("");
    await browser.keys("Escape");
  });

  // @use-case docs/feature/task-board/use-case/mobile-plan.md#add
  it("US-509a: preview and submit consecutive tasks without duplicating or carrying dates", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const dn = (app as any).internalPlugins.plugins["daily-notes"];
      if (!dn.enabled) await dn.enable();
      dn.instance.options.folder = "Daily";
      dn.instance.options.format = "YYYY-MM-DD";
    });
    await browser.executeObsidianCommand("task-center:quick-add");
    const input = $(".task-center-quick-add-input");
    const tomorrow = $('[data-schedule="tomorrow"]');
    const save = $(".tc-mobile-submit button");
    await expect($(".tc-mobile-target")).toHaveText(expect.stringContaining("Daily/"));
    await input.setValue("Pack bag");
    await tomorrow.click();
    await expect(tomorrow).toHaveAttribute("aria-pressed", "true");
    await tomorrow.click();
    await expect(tomorrow).toHaveAttribute("aria-pressed", "false");
    await tomorrow.click();
    await input.setValue("Pack bag 2030-06-15");
    await expect(tomorrow).not.toBeEnabled();
    await expect($(".tc-mobile-preview")).toHaveText(expect.stringContaining("2030-06-15"));
    await browser.execute(() => {
      const button = document.querySelector<HTMLButtonElement>(".tc-mobile-submit button")!;
      button.click();
      button.click();
    });
    await expect(input).toHaveValue("");
    await expect(tomorrow).toBeEnabled();
    await expect(tomorrow).toHaveAttribute("aria-pressed", "false");
    await input.setValue("Check route");
    await save.click();
    await expect(input).toHaveValue("");
    const contents = await browser.executeObsidian(async ({ app }) =>
      (await Promise.all(app.vault.getMarkdownFiles().filter(file => file.path.startsWith("Daily/"))
        .map(file => app.vault.read(file)))).join("\n"));
    expect(contents.split("Pack bag").length).toBe(2);
    expect(contents.split("Check route").length).toBe(2);
    expect(contents.split("2030-06-15").length).toBe(2);
    await browser.keys("Escape");
  });

  // @use-case docs/feature/task-board/use-case/practice.md
  it("US-113a: practice is reversible, repeatable and leaves notes untouched", async function () {
    const notes = () => browser.executeObsidian(async ({ app }) =>
      Promise.all(app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path))
        .map(async file => [file.path, await app.vault.read(file)])));
    await browser.executeObsidianCommand("task-center:open");
    await forFlush();
    const before = await notes();
    await $('.bt-onboarding [data-action="practice"]').click();
    const toggle = $(".tc-practice-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await $(".tc-practice-dates button:last-child").click();
    await expect($(".tc-practice-dates button:last-child")).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    const check = $(".tc-practice-list input");
    await check.click();
    await expect($(".tc-practice-count")).toHaveText("1/2");
    await expect($(".tc-practice-hint")).toHaveText(expect.stringContaining("3/3"));
    await toggle.click();
    await toggle.click();
    await expect(check).toBeSelected();
    await check.click();
    await expect($(".tc-practice-count")).toHaveText("0/2");
    await $(".tc-practice > button:last-child").click();
    await browser.executeObsidianCommand("task-center:practice");
    await expect($(".tc-practice-hint")).toHaveText(expect.stringContaining("0/3"));
    await expect($(".tc-practice-toggle")).toHaveAttribute("aria-expanded", "false");
    await browser.keys("Escape");
    await $(".tc-practice").waitForExist({ reverse: true });
    expect(await notes()).toEqual(before);
    await $('[data-mobile-action="empty-quick-add"]').click();
    await $(".task-center-bottom-sheet").waitForExist();
    await browser.keys("Escape");
  });

  it("US-711/US-512: mobile exposes Quick Add via the toolbar +, a first-use empty state, and no bottom action bar", async function () {
    await browser.executeObsidianCommand("task-center:open");
    await forFlush();

    await $(".task-center-view[data-mobile-layout='true']").waitForExist({
      timeout: 5000,
    });

    const empty = $(".bt-onboarding[data-mobile-empty-state='true']");
    await expect(empty).toExist();
    expect(await empty.getText()).not.toContain("Cmd/Ctrl");
    await expect($("[data-mobile-action='empty-quick-add']")).toExist();

    // US-512: new-task entry is the toolbar `+` (Quick Add) — the only mobile
    // creation path (US-169). The bottom action bar is gone.
    await expect($(".bt-toolbar .bt-add-btn")).toExist();
    await expect($("[data-mobile-entry='true']")).not.toExist();
    await expect($(".bt-mobile-action-bar")).not.toExist();
    await expect($(".bt-mobile-trash[data-drop-zone='abandon']")).not.toExist();

    await browser.execute(() => {
      document.querySelector<HTMLElement>(".bt-toolbar .bt-add-btn")?.click();
    });
    await $(".task-center-bottom-sheet").waitForExist({
      timeout: 3000,
      timeoutMsg: "US-512: toolbar + did not open the Quick Add bottom sheet",
    });
    await browser.execute(() => {
      document.querySelector<HTMLElement>(".modal-close-button")?.click();
    });
  });
});
