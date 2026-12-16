import { type App, setIcon } from "obsidian";
import { t as tr } from "../i18n";
import { TcBaseModal } from "./tc-modal";

// @concord-code
// @concord-implements docs/feature/task-board/use-case/practice.md#try
export class PracticeModal extends TcBaseModal {
  protected readonly modalContentClass = "tc-practice";

  constructor(app: App, private readonly add: () => void) {
    super(app);
  }

  // @concord-code
  // @concord-implements docs/feature/task-board/use-case/mobile-plan.md#start
  protected populate(): void {
    this.titleEl.setText(tr("practice.title"));
    const root = this.contentEl;
    root.createEl("p", { text: tr("practice.local") });
    const meter = root.createEl("progress", { cls: "tc-practice-meter" });
    meter.max = 3;
    meter.setAttr("aria-label", tr("practice.steps"));
    const hint = root.createDiv({ cls: "tc-practice-hint" });
    hint.setAttr("role", "status");
    const card = root.createDiv({ cls: "tc-practice-card" });
    const toggle = card.createEl("button", { cls: "tc-practice-toggle" });
    toggle.createSpan({ text: tr("practice.trip") });
    toggle.createSpan({ cls: "tc-practice-subtasks", text: tr("practice.children") });
    const progress = toggle.createSpan({ cls: "tc-practice-count" });
    const arrow = toggle.createSpan();
    const list = card.createDiv({ cls: "tc-practice-list" });
    list.hidden = true;
    const checks = (["practice.route", "practice.pack"] as const).map(key => {
      const label = list.createEl("label");
      const check = label.createEl("input", { type: "checkbox" });
      label.createSpan({ text: tr(key) });
      check.addEventListener("change", update);
      return check;
    });
    const dates = card.createDiv({ cls: "tc-practice-dates" });
    setIcon(dates.createSpan(), "calendar-days");
    const today = dates.createEl("button", { text: tr("toolbar.today") });
    const tomorrow = dates.createEl("button", { text: tr("sheet.tomorrow") });
    const create = root.createEl("button", { cls: "mod-cta", text: tr("qa.title") });
    create.dataset.action = "practice-add";
    create.onclick = () => { this.close(); this.add(); };
    const close = root.createEl("button", { text: tr("sourceEdit.close") });
    close.onclick = () => this.close();

    let expandedOnce = false;
    let checkedOnce = false;
    let movedOnce = false;
    let moved = false;
    toggle.onclick = () => {
      list.hidden = !list.hidden;
      expandedOnce = true;
      update();
    };
    today.onclick = () => { moved = false; update(); };
    tomorrow.onclick = () => { moved = movedOnce = true; update(); };

    function update() {
      const done = checks.filter(check => check.checked).length;
      checkedOnce ||= done > 0;
      toggle.setAttr("aria-expanded", String(!list.hidden));
      setIcon(arrow, list.hidden ? "chevron-right" : "chevron-down");
      progress.setText((done === checks.length ? "✓ " : "") + done + "/" + checks.length);
      today.setAttr("aria-pressed", String(!moved));
      tomorrow.setAttr("aria-pressed", String(moved));
      const count = Number(expandedOnce) + Number(checkedOnce) + Number(movedOnce);
      const next = !checkedOnce && list.hidden ? "practice.expand"
        : !checkedOnce ? "practice.check" : !movedOnce ? "practice.move" : "practice.finish";
      meter.value = count;
      hint.setText(tr("practice.steps") + " " + count + "/3 · " + tr(next));
      create.hidden = count !== 3;
    }
    update();
  }
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/practice.md#open
export function renderOnboarding(parent: HTMLElement, mobile: boolean, app: App, add: () => void) {
  const wrap = parent.createDiv({ cls: "bt-onboarding" });
  wrap.dataset.emptyState = "first-use";
  if (mobile) {
    wrap.dataset.mobileEmptyState = "true";
  }
  wrap.createEl("h2", { text: tr("onboarding.title") });
  wrap.createEl("p", { text: tr("onboarding.body") });
  wrap.createEl("code", { text: "- [ ] " + tr("practice.trip") });
  const actions = wrap.createDiv({ cls: "tc-welcome-actions" });
  const btn = actions.createEl("button", { text: tr("onboarding.cta"), cls: "bt-onboarding-cta mod-cta" });
  const practice = actions.createEl("button", { text: tr("practice.title") });
  practice.dataset.action = "practice";
  practice.onclick = () => new PracticeModal(app, add).open();
  btn.dataset.mobileAction = "empty-quick-add";
  btn.addEventListener("click", add);
}
