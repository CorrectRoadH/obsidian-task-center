import { App, Modal, TextComponent } from "obsidian";
import { TaskCenterApi } from "./api";
import { t as tr } from "./i18n";
import { parseDurationToMinutes } from "./parser";
import { todayISO, addDays, isValidISO, fromISO } from "./dates";
import { weekdayLabel } from "./weekday";
import { isMobileMode } from "./platform";
import { extractMarkdownTags, stripMarkdownTags } from "./tags";
import type { TaskCenterSettings } from "./types";
import { collectAreas } from "./saved-views";
import { installKeyboardAvoidance } from "./view/bottom-sheet";

// US-167-3: prefill chips. Token strings must match parseQuickAdd's
// existing recognizers (resolveRelativeDate / markdown tag parser). Tag chips come from
// saved views / currently visible markdown tags, not a dedicated grouping
// setting (US-108 / US-301).
const BASE_QUICK_CHIPS: ReadonlyArray<{ label: string; token: string }> = [
  { label: "Today", token: "⏳ today" },
  { label: "Tomorrow", token: "⏳ tomorrow" },
  { label: "周六", token: "⏳ 周六" },
];

export function quickChips(tags: ReadonlyArray<string> = []): ReadonlyArray<{ label: string; token: string }> {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const tag = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
    if (seen.has(tag)) continue;
    seen.add(tag);
    normalized.push(tag);
    if (normalized.length >= 4) break;
  }
  return [
    ...BASE_QUICK_CHIPS,
    ...normalized.map((tag) => ({
      label: tag.replace(/^#/, ""),
      token: tag,
    })),
  ];
}

export class QuickAddModal extends Modal {
  private input = "";
  private api: TaskCenterApi;
  private onDone?: () => void;
  private settings?: TaskCenterSettings;
  private tagChips: ReadonlyArray<string>;
  // Detach hook for the shared soft-keyboard avoidance (US-509). Stored so
  // we can detach in onClose; visualViewport is a singleton so leaks would
  // accumulate across modal reopens.
  private detachKeyboardAvoidance: (() => void) | null = null;
  private pending = false;
  private mobileDate?: string;
  private mobileForm?: { input: HTMLInputElement; refresh: () => void; status: HTMLElement };
  private errorEl: HTMLElement | null = null;

  constructor(
    app: App,
    api: TaskCenterApi,
    onDone?: () => void,
    settings?: TaskCenterSettings,
    tagChips: ReadonlyArray<string> = [],
  ) {
    super(app);
    this.api = api;
    this.onDone = onDone;
    this.settings = settings;
    this.tagChips = tagChips;
  }

  onOpen() {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass("task-center-quick-add");
    const mobile = isMobileMode() || !!this.settings?.mobileForceLayout;
    if (mobile) {
      // US-509: mobile Quick Add is a bottom sheet (not centered modal),
      // and the visualViewport-based keyboard avoidance below shifts the
      // sheet above the soft keyboard when it pops up.
      // see USER_STORIES.md
      // Reuse the BottomSheet visual class so styling stays in one place
      // (styles.css `.task-center-bottom-sheet`).
      modalEl.addClass("task-center-bottom-sheet");
      modalEl.addClass("task-center-quick-add-sheet");
      this.titleEl.setText(tr("qa.title"));
    } else {
      // US-167 v2 (desktop): Spotlight-style compact command palette.
      // Shell only — no h3, no visible X (hidden via CSS), gradient bg,
      // 540×~240, anchored at viewport-top 30%, 14px radius. Input/hint
      // bodies arrive in subsequent chunks (b: inline hint, c: chips,
      // d: footer + e2e). UX.md §6.6.
      modalEl.addClass("task-center-quick-add-v2");
      this.containerEl.addClass("task-center-quick-add-v2-container");
    }
    const inputHost = mobile ? contentEl : contentEl.createDiv({ cls: "tc-qa-input-row" });

    const text = new TextComponent(inputHost);
    text.inputEl.addClass("task-center-quick-add-input");
    text.setPlaceholder(tr("qa.placeholder"));
    text.inputEl.addClass("tc-full-width-input");
    text.inputEl.setAttr("aria-label", tr("qa.title"));
    text.onChange((v) => (this.input = v));

    // Inline parse hint (US-167-2, desktop only). Updates each keystroke;
    // shows the resolved ⏳ / 📅 ISO date in `→ ⏳ MM-DD (Day)` form.
    // Tags and [estimate::] tokens are intentionally NOT echoed — they
    // already appear verbatim in the input, repeating them is noise.
    let inlineHint: HTMLElement | null = null;
    if (!mobile) {
      inlineHint = inputHost.createSpan({ cls: "tc-qa-inline-hint" });
    }

    const refreshHint = () => {
      if (!inlineHint) return;
      const raw = text.inputEl.value;
      if (!raw.trim()) {
        inlineHint.setText("");
        return;
      }
      try {
        const parsed = parseQuickAdd(raw);
        const parts: string[] = [];
        if (parsed.scheduled) parts.push(`⏳ ${formatHintDate(parsed.scheduled)}`);
        if (parsed.deadline) parts.push(`📅 ${formatHintDate(parsed.deadline)}`);
        inlineHint.setText(parts.length ? `→ ${parts.join("  ")}` : "");
      } catch {
        inlineHint.setText("");
      }
    };

    text.inputEl.addEventListener("input", refreshHint);
    text.inputEl.addEventListener("keydown", (e) => {
      // US-413: ignore Enter while IME composition is active (typing
      // pinyin / kana / hangul before candidate selection). Without this
      // guard the user's first Enter to commit the IME candidate would
      // also fire submit() and close the modal mid-word. `isComposing`
      // is the modern flag; `keyCode === 229` is the legacy fallback
      // some Electron / older WebView builds still emit.
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        void this.submit();
      }
      if (e.key === "Escape") this.close();
    });

    if (!mobile) {
      // US-167-3: quick chips row replaces the v1 prose hint. Click =
      // append token at cursor (idempotent — already-present tokens are
      // not duplicated). Date chips are fixed; tag chips come from saved
      // views / current markdown tags, not app-level grouping config.
      const chipsRow = contentEl.createDiv({ cls: "tc-qa-chips" });
      for (const c of quickChips(this.tagChips.length > 0 ? this.tagChips : savedViewTags(this.settings))) {
        const chip = chipsRow.createSpan({ cls: "tc-qa-chip", text: c.label });
        chip.setAttr("role", "button");
        chip.setAttr("tabindex", "0");
        chip.setAttr("data-chip", c.label);
        const fire = () => {
          this.insertChipToken(text.inputEl, c.token);
          refreshHint();
        };
        chip.addEventListener("click", fire);
        chip.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fire();
          }
        });
      }

      // US-167-4 error slot — pre-rendered empty so submit() can fill in
      // place rather than appending fresh nodes on each failure (which
      // would stack ⚠ lines if the user retried).
      this.errorEl = contentEl.createDiv({ cls: "tc-qa-error" });
      this.errorEl.setAttr("role", "alert");
      this.errorEl.hide();

      // US-167-4 footer: `↵ <write target path>` left, `Esc` right.
      // Static — write target is computed at modal open via
      // `computeWriteTarget()` below: it reads Obsidian's built-in
      // Daily Notes core plugin's "New file location" config. If Daily
      // Notes is unavailable or unconfigured, the footer shows an error
      // and submit fails without writing an inbox fallback.
      const footer = contentEl.createDiv({ cls: "tc-qa-footer" });
      const target = computeWriteTarget(this.app);
      footer.createSpan({
        cls: "tc-qa-footer-left",
        text: target ? `↵ ${target}` : tr("qa.noDailyTarget"),
      });
      footer.createSpan({ cls: "tc-qa-footer-right", text: "Esc" });
    } else {
      this.renderMobileForm(text.inputEl);
      this.detachKeyboardAvoidance = installKeyboardAvoidance(modalEl);
    }

    window.setTimeout(() => { if (text.inputEl.isConnected) text.inputEl.focus(); }, 10);
  }

  // @concord-code
  // @concord-implements docs/feature/task-board/use-case/mobile-plan.md#add
  private renderMobileForm(input: HTMLInputElement) {
    const root = this.contentEl;
    const preview = root.createDiv({ cls: "tc-mobile-preview" });
    preview.setAttr("aria-live", "polite");
    const choices = root.createDiv({ cls: "tc-mobile-choices" });
    const dates = [
      [tr("toolbar.today"), "today"], [tr("sheet.tomorrow"), "tomorrow"],
      [weekdayLabel(6), "周六"], [tr("sheet.nextWeek"), "next-week"],
    ].map(([label, word]) => {
      const button = choices.createEl("button", { text: label });
      button.dataset.schedule = word;
      button.onclick = () => {
        this.mobileDate = this.mobileDate === word ? undefined : word;
        refresh();
        input.focus();
      };
      return { button, word };
    });
    const tagRow = root.createDiv({ cls: "tc-mobile-choices tc-mobile-tags" });
    const tags = quickChips(this.tagChips.length ? this.tagChips : savedViewTags(this.settings))
      .filter(c => c.token.startsWith("#")).map(({ token }) => {
        const button = tagRow.createEl("button", { text: token });
        button.title = token;
        button.onclick = () => { this.insertChipToken(input, token); refresh(); };
        return button;
      });
    for (const row of [choices, tagRow]) {
      row.addEventListener("mousedown", event => event.preventDefault());
    }
    const target = root.createDiv({ cls: "tc-mobile-target" });
    const error = root.createDiv({ cls: "tc-qa-error" });
    this.errorEl = error;
    error.setAttr("role", "alert");
    error.hide();
    const footer = root.createDiv({ cls: "tc-mobile-submit" });
    const status = footer.createSpan();
    status.setAttr("role", "status");
    const submit = footer.createEl("button", { cls: "mod-cta", text: tr("qa.title") });
    submit.onmousedown = event => event.preventDefault();
    submit.onclick = () => { void this.submit(); };
    const refresh = () => {
      const typed = parseQuickAdd(input.value);
      if (typed.scheduled) this.mobileDate = undefined;
      const scheduled = typed.scheduled ?? resolveRelativeDate(this.mobileDate ?? "", todayISO());
      preview.setText([scheduled ? tr("meta.scheduled") + " " + scheduled : tr("qa.noSchedule"),
        typed.deadline ? tr("meta.due") + " " + typed.deadline : ""].filter(Boolean).join(" · "));
      for (const { button, word } of dates) {
        button.disabled = this.pending || !!typed.scheduled;
        button.setAttr("aria-pressed", String(this.mobileDate === word));
      }
      for (const tag of tags) tag.disabled = this.pending;
      input.readOnly = this.pending;
      target.setText(computeWriteTarget(this.app) ?? tr("qa.noDailyTarget"));
      submit.disabled = this.pending || !typed.text;
      status.setText(this.pending ? tr("qa.saving") : "");
      error.hide();
    };
    this.mobileForm = { input, refresh, status };
    input.addEventListener("input", refresh);
    refresh();
  }

  /**
   * US-167-3 chip click: append `token` at cursor (or end). Idempotent —
   * if `token` already appears in the input, do nothing. Adds a leading
   * space when the prior char isn't whitespace so the parser can split
   * tokens cleanly.
   */
  private insertChipToken(inputEl: HTMLInputElement, token: string): void {
    const current = inputEl.value;
    if (token.startsWith("#") ? extractMarkdownTags(current).includes(token) : current.includes(token)) {
      inputEl.focus();
      return;
    }
    const pos = inputEl.selectionStart ?? current.length;
    const before = current.slice(0, pos);
    const after = current.slice(pos);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const insert = (needsLeadingSpace ? " " : "") + token;
    const next = before + insert + (after && !/^\s/.test(after) ? " " : "") + after;
    inputEl.value = next;
    this.input = next;
    const newPos = (before + insert).length;
    inputEl.setSelectionRange(newPos, newPos);
    inputEl.focus();
  }

  onClose() {
    // Detach visualViewport listeners — failing to do so leaks one closure
    // per modal reopen since visualViewport is a global singleton.
    this.detachKeyboardAvoidance?.();
    this.detachKeyboardAvoidance = null;
    this.mobileForm = undefined;
    this.mobileDate = undefined;
    super.onClose();
  }

  async submit() {
    const raw = this.input.trim();
    if (this.pending || !raw) return;
    const form = this.mobileForm;
    let parsed: QuickAddParsed;
    try {
      parsed = parseQuickAdd(raw);
    } catch (error) {
      this.errorEl?.setText(contentErr(error));
      this.errorEl?.show();
      return;
    }
    if (form && !parsed.text) return;
    if (form && this.mobileDate && !parsed.scheduled) {
      parsed.scheduled = resolveRelativeDate(this.mobileDate, todayISO()) ?? undefined;
    }
    this.pending = true;
    form?.refresh();
    try {
      await this.api.add({ ...parsed, stampCreated: this.settings?.stampCreated ?? true });
    } catch (e) {
      this.pending = false;
      form?.refresh();
      this.errorEl?.setText("⚠ " + contentErr(e));
      this.errorEl?.show();
      return;
    }
    this.pending = false;
    if (!form) this.close();
    else if (this.mobileForm === form) {
      this.input = form.input.value = "";
      this.mobileDate = undefined;
      form.refresh();
      form.status.setText(tr("design.saved"));
      form.input.focus();
    }
    this.onDone?.();
  }
}

function contentErr(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

function savedViewTags(settings?: TaskCenterSettings): string[] {
  if (!settings) return [];
  const out: string[] = [];
  // US-109z2: tags live on each area's `when` now (no tab-level filter).
  for (const view of settings.queryPresets) {
    for (const area of collectAreas(view.view.layout)) {
      const tags = (area as { when?: { tags?: string[] | string } }).when?.tags;
      if (Array.isArray(tags)) {
        for (const t of tags) out.push(t);
      } else if (typeof tags === "string" && tags) {
        out.push(tags);
      }
    }
  }
  return out;
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// US-167-2: format an ISO date as `MM-DD (Day)` for the inline parse hint.
// Year is omitted because the user typed a relative-near phrase
// (today/tomorrow/周六) — month-day is enough disambiguation, year would
// be visual noise.
function formatHintDate(iso: string): string {
  const d = fromISO(iso);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}-${dd} (${WEEKDAY_SHORT[d.getDay()]})`;
}

// US-167-4 + US-31a: compute the footer's `↵ <path>` preview to MIRROR
// writer.ts:addTask's actual write target so the preview never lies.
// Resolution order (must match src/writer.ts:addTask exactly):
//   1. Obsidian's built-in daily-notes plugin enabled and folder set →
//      `<dnOpts.folder>/<today filename per dnOpts.format>`
//   2. Otherwise → null (creation is blocked; no inbox fallback)
//
// task #32 (0.3.0 breaking): the previous `settings.dailyFolder` legacy
// setting has been removed. Daily-note path now reads exclusively from
// the Daily Notes core plugin.
// Exported for unit testing.
export function computeWriteTarget(
  app: App | null | undefined,
  settings?: TaskCenterSettings,
): string | null {
  const daily = (app as unknown as {
    internalPlugins?: {
      plugins?: Record<
        string,
        { enabled?: boolean; instance?: { options?: { folder?: string; format?: string } } }
      >;
    };
  })?.internalPlugins?.plugins?.["daily-notes"];
  const dnOpts = daily?.enabled === false ? undefined : daily?.instance?.options;
  void settings;
  if (!dnOpts || !dnOpts.folder) return null;
  return formatDailyFilename(dnOpts.folder, dnOpts.format);
}

// Mirror of src/writer.ts:todayFilename — same moment-token subset.
// Kept inline (5 lines of duplication) rather than extracting a shared
// module: per AGENTS.md "no abstractions beyond what the task requires"
// + the test asserts both functions produce the same shape.
function formatDailyFilename(folder: string, format?: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  let name: string;
  if (format) {
    name = format
      .replace(/YYYY/g, d.getFullYear().toString())
      .replace(/YY/g, String(d.getFullYear()).slice(-2))
      .replace(/MM/g, pad(d.getMonth() + 1))
      .replace(/DD/g, pad(d.getDate()))
      .replace(/D/g, String(d.getDate()))
      .replace(/ddd/g, ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()])
      + ".md";
  } else {
    name = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.md`;
  }
  return folder ? `${folder}/${name}` : name;
}

const ZH_DAYS: Record<string, number> = {
  周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6, 周日: 0, 周天: 0,
  星期一: 1, 星期二: 2, 星期三: 3, 星期四: 4, 星期五: 5, 星期六: 6, 星期日: 0, 星期天: 0,
};

// US-410: bilingual natural-language date resolution. Accepts the EN set
// (`today / tomorrow / yesterday / next-week / Mon~Sun via ISO`) and the
// ZH set (`今天 / 明天 / 昨天 / 后天 / 下周 / 周一~周日 / 星期一~日`).
// Unknown input → `null` and the caller leaves the task unscheduled — we
// never silently guess a date. The mirror set in `src/dateprompt.ts`
// (D-key prompt) recognises the same words.
// see USER_STORIES.md
function resolveRelativeDate(word: string, today: string): string | null {
  const w = word.toLowerCase();
  if (w === "today" || w === "今天" || w === "今日") return today;
  if (w === "tomorrow" || w === "明天" || w === "明日") return addDays(today, 1);
  if (w === "yesterday" || w === "昨天" || w === "昨日") return addDays(today, -1);
  if (w === "next-week" || w === "下周") return addDays(today, 7);
  if (w === "后天") return addDays(today, 2);
  if (word in ZH_DAYS) {
    const target = ZH_DAYS[word];
    const d = new Date(today);
    const cur = d.getDay();
    const diff = (target - cur + 7) % 7 || 7;
    return addDays(today, diff);
  }
  if (isValidISO(word)) return word;
  return null;
}

export interface QuickAddParsed {
  text: string;
  tag?: string[];
  scheduled?: string;
  deadline?: string;
  estimate?: number;
}

export function parseQuickAdd(input: string, today: string = todayISO()): QuickAddParsed {
  let remaining = input;
  const tags: string[] = [];
  let scheduled: string | undefined;
  let deadline: string | undefined;
  let estimate: number | undefined;

  // Extract inline fields [estimate:: Nm]
  remaining = remaining.replace(/\[estimate::\s*([^\]]+)\]/gi, (_: string, v: string) => {
    const m = parseDurationToMinutes(v);
    if (m) estimate = m;
    return "";
  });

  // Extract ⏳ word
  remaining = remaining.replace(/⏳\s*(\S+)/g, (_: string, v: string) => {
    const r = resolveRelativeDate(v, today);
    if (r) scheduled = r;
    return "";
  });

  // Extract 📅 word
  remaining = remaining.replace(/📅\s*(\S+)/g, (_: string, v: string) => {
    const r = resolveRelativeDate(v, today);
    if (r) deadline = r;
    return "";
  });

  // Extract tags
  tags.push(...extractMarkdownTags(remaining));
  remaining = stripMarkdownTags(remaining);

  // Trailing bare relative-date: "... 周六" "tomorrow"
  const words = remaining.trim().split(/\s+/);
  if (words.length > 1) {
    const last = words[words.length - 1];
    if (!scheduled) {
      const r = resolveRelativeDate(last, today);
      if (r) {
        scheduled = r;
        words.pop();
      }
    }
  }
  const text = words.join(" ").trim();
  return { text, tag: tags, scheduled, deadline, estimate };
}
