import { Notice } from "obsidian";
import type { TaskCenterView } from "../view";
import type { EffectiveTask } from "../task-tree";
import { t as tr } from "../i18n";
import { todayISO, startOfWeek, addDays } from "../dates";
import { formatMinutes } from "../parser";
import { taskDisplayTags } from "../tags";
import { BottomSheet } from "./bottom-sheet";
import { openMobileDatePicker, openMobileTagEditor, type TagEditResult } from "./mobile-task-sheet";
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
      onClose: () => { if (this.sheet === sheet) this.sheet = null; },
      populate: (el) => {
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

        // Source + meta chips
        detail.createDiv({ cls: "bt-sheet-source", text: `${t.path}:L${t.line + 1}` });
        const meta = detail.createDiv({ cls: "bt-mobile-task-detail-meta" });
        if (t.effectiveScheduled) meta.createSpan({ text: `⏳ ${t.effectiveScheduled}` });
        else meta.createSpan({ text: tr("sheet.unscheduled") });
        if (t.effectiveDeadline) meta.createSpan({ text: `📅 ${t.effectiveDeadline}` });
        if (t.estimate) meta.createSpan({ text: tr("meta.est", { dur: formatMinutes(t.estimate) }) });
        if (t.actual) meta.createSpan({ text: tr("meta.act", { dur: formatMinutes(t.actual) }) });
        for (const tag of taskDisplayTags(t.tags)) meta.createSpan({ text: tag });

        // ── Primary: Done ──────────────────────────────────
        const primaryZone = detail.createDiv({ cls: "bt-mobile-task-detail-primary" });
        const isDone = t.effectiveStatus === "done";
        const doneBtn = primaryZone.createEl("button", {
          cls: "bt-sheet-action bt-sheet-action-done" + (isDone ? " bt-sheet-action-done-active" : ""),
          text: isDone ? tr("sheet.markUndone") : tr("sheet.done"),
        });
        doneBtn.dataset.mobileDetailAction = "done";
        doneBtn.addEventListener("click", () => {
          sheet?.close();
          if (tree !== v.tree) { new Notice(tr("tree.changed")); return; }
          void v.toggleDone(t);
        });

        // ── Quick reschedule ───────────────────────────────
        const rescheduleZone = detail.createDiv({ cls: "bt-mobile-task-detail-reschedule" });
        const quickRow = rescheduleZone.createDiv({ cls: "bt-mobile-task-detail-quick-row" });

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

        if (t.effectiveScheduled) {
          const clearBtn = rescheduleZone.createEl("button", {
            cls: "bt-sheet-clear-btn",
            text: tr("sheet.clearSchedule"),
          });
          clearBtn.dataset.mobileDetailAction = "clear-schedule";
          clearBtn.addEventListener("click", () => { void run(() => scheduleTo(null)); });
        }

        const children = tree.direct(t.id);
        if (children.length) {
          const group = detail.createDiv({ cls: "bt-tree-list" });
          for (const child of children) jump(child, group);
        }

        // ── Secondary actions ──────────────────────────────
        const secondary = detail.createDiv({ cls: "bt-mobile-task-detail-secondary" });
        const secondaryAction = (id: string, text: string, fn: () => Promise<unknown>) => {
          const btn = secondary.createEl("button", { cls: "bt-sheet-action bt-sheet-action-secondary", text });
          btn.dataset.mobileDetailAction = id;
          btn.addEventListener("click", () => { void run(fn); });
        };
        const editField = (id: string, label: string, initial: string, type: string,
          save: (value: string) => Promise<void>) => {
          const button = secondary.createEl("button", { cls: "bt-sheet-action bt-sheet-action-secondary", text: label });
          button.dataset.mobileDetailAction = id;
          button.onclick = () => {
            secondary.querySelector(".bt-tree-form")?.remove();
            const form = secondary.createEl("form", { cls: "bt-tree-form" });
            button.after(form);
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
        const add = editField("add-child", tr("tree.add"), "", "text", async text => {
          const r = await api.add({ text, parent: t.id });
          v.collapsedBranches.delete(t.id + ":" + t.hash);
          v.undoStack.push({ label: tr("tree.add"), ops: [{ path: r.path, line: r.line, before: [], after: [r.created] }] });
          v.showUndoableNotice(tr("tree.added"));
        });
        editField("rename", tr("tree.rename"), t.title, "text", async text => {
          v.recordUndoableWrite("rename", t, await api.rename(t.id, text), tr("tree.saved"));
        });
        editField("deadline", tr("tree.deadline"), t.deadline ?? "", "date", async date => {
          v.recordUndoableWrite("deadline", t, await api.deadline(t.id, date || null), tr("tree.saved"));
        });
        editField("estimate", tr("tree.estimate"), t.estimate?.toString() ?? "", "number", async minutes => {
          v.recordUndoableWrite("estimate", t, await api.estimate(t.id, minutes ? Number(minutes) : null), tr("tree.saved"));
        });
        if (focusChild) add.click();
        if (parent) {
          const promote = secondary.createEl("button", { cls: "bt-sheet-action bt-sheet-action-secondary", text: tr("tree.promote") });
          promote.dataset.mobileDetailAction = "promote";
          promote.onclick = () => {
            promote.setText(tr("tree.confirm", { title: parent.title }));
            promote.onclick = () => { void run(async () => {
              const op = await api.promote(t.id, parent.id);
              v.undoStack.push({ label: tr("tree.promote"), ops: [op] });
              v.showUndoableNotice(tr("tree.saved"));
            }); };
          };
        }
        secondaryAction("tag", tr("sheet.editTag"), async () => {
          const initialTags = taskDisplayTags(t.tags);
          const initialSet = new Set(initialTags);
          const suggestions = taskDisplayTags(
            v.getEffectiveTasks().flatMap((task) => taskDisplayTags(task.tags)),
          ).filter((tag) => !initialSet.has(tag)).slice(0, 16);
          const edit = await openMobileTagEditor(v.app, { initialTags, suggestions });
          assertCurrent();
          if (edit !== null) await this.applyTagEditResult(t, edit);
        });
        secondaryAction("nest", tr("sheet.nest"), async () => {
          const parentId = await openParentPickerForTask(v, t);
          assertCurrent();
          if (parentId !== null) await this.move(t, parentId);
        });
        secondaryAction("source", tr("sheet.editSource"), () => openSourceEditShell(v, t));

        // ── Danger zone ────────────────────────────────────
        const dangerZone = detail.createDiv({ cls: "bt-mobile-task-detail-danger" });
        const dropBtn = dangerZone.createEl("button", {
          cls: "bt-sheet-action bt-sheet-action-danger",
          text: tr("sheet.drop"),
        });
        dropBtn.dataset.mobileDetailAction = "drop";
        dropBtn.addEventListener("click", () => {
          void run(async () => {
            const r = await api.drop(t.id);
            v.recordUndoableWrite("drop", t, r, tr("trash.dropped"));
          });
        });
      },
    });
    sheet.open();
  }

  private async move(t: EffectiveTask, parentId: string): Promise<void> {
    const v = this.view;
    const parent = v.tree.byId.get(parentId);
    const awaitCachePaths = parent ? [t.path, ...(parent.path !== t.path ? [parent.path] : [])] : [t.path];
    const result = await v.api.nest(t.id, parentId);
    if (!result.unchanged) {
      const message = tr("notice.nested", {
        title: parent?.title ?? parentId,
        where: result.crossFile ? tr("notice.crossFile") : "",
      });
      if (result.undoOps && result.undoOps.length > 0) {
        v.undoStack.push({
          label: `nest under "${(parent?.title ?? parentId).slice(0, 20)}"`,
          ops: result.undoOps,
        });
        v.showUndoableNotice(message);
      } else {
        new Notice(message);
      }
    }
    await v.waitForCacheUpdate(awaitCachePaths);
  }

  private async applyTagEditResult(t: EffectiveTask, edit: TagEditResult): Promise<void> {
    const v = this.view;
    const api = v.api;
    // Collect every changed line into ONE undo entry (ops in forward order;
    // the stack replays them in reverse), so a mobile tag edit is atomically
    // undoable from the toast.
    const ops: Array<{ path: string; line: number; before: string[]; after: string[] }> = [];
    const record = (r: { before: string; after: string; unchanged: boolean }) => {
      if (!r.unchanged) ops.push({ path: t.path, line: t.line, before: [r.before], after: [r.after] });
    };
    for (const tag of edit.remove) record(await api.tag(t.id, tag, true));
    for (const tag of edit.add) record(await api.tag(t.id, tag));
    if (ops.length > 0) {
      v.undoStack.push({ label: "edit tags", ops });
      v.showUndoableNotice(tr("notice.tagsUpdated"));
    }
  }

}
