import { Notice, setIcon } from "obsidian";
import type { TaskCenterView } from "../view";
import type { EffectiveTask } from "../task-tree";
import { t as tr } from "../i18n";
import { todayISO, startOfWeek, addDays } from "../dates";
import { formatMinutes } from "../parser";
import { taskDisplayTags } from "../tags";
import { BottomSheet } from "./bottom-sheet";
import { openMobileDatePicker, openMobileTagEditor } from "./mobile-task-sheet";
import { openParentPickerForTask } from "./parent-picker";
import { openSourceEditShell } from "./source-actions";

export class TaskDetail {
  private sheet: BottomSheet | null = null;
  constructor(private readonly view: TaskCenterView) {}
  close() { this.sheet?.close(); this.sheet = null; }

  open(t: EffectiveTask, focusChild = false): void {
    this.close();
    const v = this.view;
    const tree = v.tree;
    const api = v.api;
    const assertCurrent = () => {
      if (tree !== v.tree) throw new Error(tr("tree.changed"));
    };
    let busy = false;
    let sheet: BottomSheet | null = null;
    const run = async (op: () => Promise<unknown>) => {
      if (busy) return;
      busy = true;
      sheet?.close();
      try {
        assertCurrent();
        await op();
      } catch (err) {
        new Notice(tr("notice.error", { msg: (err as Error).message }), 4000);
      }
      v.scheduleRefresh();
    };

    const scheduleTo = async (date: string | null) => {
      const r = await api.schedule(t.id, date);
      v.recordUndoableWrite(
        date === null ? "clear schedule" : `schedule ${date}`,
        t,
        r,
        date === null ? tr("notice.clearedSchedule") : tr("notice.scheduled", { date }),
      );
    };

    const scheduleWithPicker = async () => {
      const date = await openMobileDatePicker(v.app, {
        initialISO: t.effectiveScheduled ?? todayISO(),
        weekStartsOn: v.plugin.settings.weekStartsOn,
      });
      assertCurrent();
      if (date !== null) await scheduleTo(date);
    };

    this.sheet = sheet = new BottomSheet(v.app, {
      title: t.title,
      sheetClass: "bt-detail-sheet",
      fixedHandle: true,
      onClose: () => { if (this.sheet === sheet) this.sheet = null; },
      populate: (el, heading) => {
        const detail = el.createDiv({ cls: "bt-mobile-task-detail" });

        const path = tree.ancestors(t);
        const parent = path[path.length - 1];
        const jump = (target: EffectiveTask, container: HTMLElement) => {
          const button = container.createEl("button", { text: target.title, cls: "bt-tree-link" });
          button.dataset.relatedTask = target.id;
          button.addEventListener("click", () => {
            if (v.tree !== tree) { new Notice(tr("tree.changed")); this.close(); return; }
            this.open(target);
          });
        };
        if (parent) {
          const trail = detail.createDiv({ cls: "bt-tree-path" });
          for (const ancestor of path) jump(ancestor, trail);
        }

        const meta = detail.createDiv({ cls: "bt-detail-meta" });
        if (t.effectiveScheduled) meta.createSpan({ text: t.effectiveScheduled });
        if (t.effectiveDeadline) meta.createSpan({ text: tr("meta.due") + " " + t.effectiveDeadline });
        if (t.estimate) meta.createSpan({ text: tr("meta.est", { dur: formatMinutes(t.estimate) }) });
        if (t.actual) meta.createSpan({ text: tr("meta.act", { dur: formatMinutes(t.actual) }) });
        for (const tag of taskDisplayTags(t.tags)) meta.createSpan({ text: tag });

        heading.empty();
        const isDone = t.effectiveStatus === "done";
        const doneBtn = heading.createEl("button", { cls: "bt-detail-check" });
        doneBtn.dataset.mobileDetailAction = "done";
        doneBtn.setAttr("aria-label", isDone ? tr("ctx.markTodo") : tr("ctx.markDone"));
        doneBtn.setAttr("aria-pressed", String(isDone));
        setIcon(doneBtn, isDone ? "circle-check" : "circle");
        heading.createSpan({ text: t.title });
        doneBtn.addEventListener("click", () => {
          sheet?.close();
          if (tree !== v.tree) { new Notice(tr("tree.changed")); return; }
          void v.toggleDone(t);
        });

        // ── Quick reschedule ───────────────────────────────
        const quickRow = detail.createDiv({ cls: "bt-detail-dates" });

        const today = todayISO();
        const tomorrow = addDays(today, 1);
        const nextWeekStart = startOfWeek(addDays(today, 7), v.plugin.settings.weekStartsOn);

        const quickBtn = (id: string, label: string, date: string) => {
          const btn = quickRow.createEl("button", {
            cls: "bt-sheet-quick-btn" + (t.effectiveScheduled === date ? " active" : ""),
            text: label,
          });
          btn.dataset.mobileDetailAction = id;
          btn.addEventListener("click", () => { void run(() => scheduleTo(date)); });
        };
        // UX-mobile §8.1/§8.2 quick items: today / tomorrow / next week.
        quickBtn("quick-today", tr("toolbar.today"), today);
        quickBtn("quick-tomorrow", tr("sheet.tomorrow"), tomorrow);
        quickBtn("quick-next-week", tr("sheet.nextWeek"), nextWeekStart);
        const pickerBtn = quickRow.createEl("button", {
          cls: "bt-sheet-quick-btn",
          text: tr("sheet.scheduleCustom"),
        });
        pickerBtn.dataset.mobileDetailAction = "schedule";
        pickerBtn.addEventListener("click", () => { void run(scheduleWithPicker); });

        if (t.scheduled) {
          const clearBtn = meta.createEl("button", {
            cls: "bt-sheet-clear-btn",
            text: tr("sheet.clearSchedule"),
          });
          clearBtn.dataset.mobileDetailAction = "clear-schedule";
          clearBtn.addEventListener("click", () => { void run(() => scheduleTo(null)); });
        }

        const tools = detail.createDiv({ cls: "bt-detail-tools" });
        const secondary = detail.createDiv({ cls: "bt-detail-more" });
        secondary.hidden = true;
        const action = (container: HTMLElement, id: string, label: string, icon: string) => {
          const button = container.createEl("button");
          button.dataset.mobileDetailAction = id;
          setIcon(button.createSpan(), icon);
          button.createSpan({ text: label });
          return button;
        };
        const formSlot = detail.createDiv({ cls: "bt-detail-editor" });
        const editField = (id: string, label: string, icon: string, initial: string, type: string,
          save: (value: string) => Promise<void>) => {
          const button = action(id === "add-child" ? tools : secondary, id, label, icon);
          button.onclick = () => {
            formSlot.empty();
            if (id === "add-child") tools.after(formSlot);
            else button.after(formSlot);
            const form = formSlot.createEl("form", { cls: "bt-tree-form" });
            const input = form.createEl("input");
            input.type = type;
            input.value = initial;
            input.required = type === "text";
            input.min = type === "number" ? "1" : "";
            input.setAttr("aria-label", label);
            form.createEl("button", { text: tr("sheet.save"), cls: "mod-cta" }).type = "submit";
            const cancel = form.createEl("button", { text: tr("sheet.cancel") });
            cancel.type = "button";
            cancel.onclick = () => form.remove();
            form.onsubmit = event => {
              event.preventDefault();
              if (input.required && !input.value.trim()) return;
              void run(() => save(input.value.trim()));
            };
            input.focus();
          };
          return button;
        };
        const add = editField("add-child", tr("tree.add"), "plus", "", "text", text => v.actions.addChild(t, text));
        editField("rename", tr("tree.rename"), "pencil", t.title, "text", async text => {
          v.recordUndoableWrite("rename", t, await api.rename(t.id, text), tr("tree.saved"));
        });
        editField("deadline", tr("tree.deadline"), "calendar-clock", t.deadline ?? "", "date", async date => {
          v.recordUndoableWrite("deadline", t, await api.deadline(t.id, date || null), tr("tree.saved"));
        });
        editField("estimate", tr("tree.estimate"), "timer", t.estimate?.toString() ?? "", "number", async minutes => {
          v.recordUndoableWrite("estimate", t, await api.estimate(t.id, minutes ? Number(minutes) : null), tr("tree.saved"));
        });
        if (focusChild) add.click();
        if (parent) {
          const promote = action(secondary, "promote", tr("tree.promote"), "outdent");
          promote.onclick = () => {
            promote.setText(tr("tree.confirm", { title: parent.title }));
            promote.onclick = () => { void run(() => v.actions.promote(t, parent)); };
          };
        }
        action(tools, "tag", tr("savedViews.tag"), "tag").onclick = () => void run(async () => {
          const initialTags = taskDisplayTags(t.tags);
          const initialSet = new Set(initialTags);
          const suggestions = taskDisplayTags(
            v.getEffectiveTasks().flatMap((task) => taskDisplayTags(task.tags)),
          ).filter((tag) => !initialSet.has(tag)).slice(0, 16);
          const edit = await openMobileTagEditor(v.app, { initialTags, suggestions });
          assertCurrent();
          if (edit !== null) await v.actions.editTags(t, edit);
        });
        const more = action(tools, "more", tr("savedViews.more"), "ellipsis");
        more.setAttr("aria-expanded", "false");
        more.onclick = () => {
          secondary.hidden = !secondary.hidden;
          more.setAttr("aria-expanded", String(!secondary.hidden));
        };
        action(secondary, "nest", tr("sheet.nest"), "indent").onclick = () => void run(async () => {
          const parentId = await openParentPickerForTask(v, t);
          assertCurrent();
          if (parentId !== null) await v.actions.move(t, parentId);
        });
        action(secondary, "drop", tr("sheet.drop"), "circle-slash").onclick = () => void run(async () => {
          const r = await api.drop(t.id);
          v.recordUndoableWrite("drop", t, r, tr("trash.dropped"));
        });

        const children = tree.direct(t.id);
        if (children.length) {
          const group = detail.createDiv({ cls: "bt-tree-list" });
          for (const child of children) jump(child, group);
        }
        const source = action(detail, "source", tr("sheet.editSource"), "file-pen-line");
        source.title = t.path + ":L" + (t.line + 1);
        source.createSpan({ cls: "bt-detail-path", text: source.title });
        source.onclick = () => void run(() => openSourceEditShell(v, t));
      },
    });
    sheet.open();
  }
}
