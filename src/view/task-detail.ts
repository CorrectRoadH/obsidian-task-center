import { stableRef } from "../task-identity";
import { Notice, setIcon } from "obsidian";
import type { TaskCenterView } from "../view";
import type { EffectiveTask } from "../task-tree";
import { t as tr } from "../i18n";
import { todayISO, nextWeekStart, addDays } from "../dates";
import { formatMinutes } from "../parser";
import { taskDisplayTags } from "../tags";
import { BottomSheet } from "./bottom-sheet";
import { openMobileDatePicker, openMobileTagEditor } from "./mobile-task-sheet";
import { openParentPickerForTask } from "./parent-picker";
import { InlineSource, openNativeSourceEditor } from "./source-editor";
import { DetailEditor, type DetailField } from "./detail-editor";
import type { UndoEntry } from "./undo";
import { renderTitle } from "./render/title";
import { titleText } from "./task-title";
import { renderRows } from "./render/task-row";

type Surface = Pick<BottomSheet, "modalEl" | "titleEl" | "contentEl" | "close">;

export class TaskDetail {
  private sheet?: Surface;
  private session?: DetailSession;
  private docked = false;

  private transition = 0;

  private async leave(next?: () => void) {
    const token = ++this.transition;
    const session = this.session;
    if (session?.source) {
      try {
        await session.source.save();
      } catch (error) {
        if (token === this.transition) new Notice(tr("notice.error", { msg: (error as Error).message }));
        return;
      }
      if (token !== this.transition) return;
      session.source.detach();
      session.source = undefined;
    }
    if (this.docked) {
      this.sheet?.modalEl.remove();
      this.markCurrent();
      if (session) this.end(session);
    } else this.sheet?.close();
    next?.();
  }

  alignDock() {
    if (!this.docked || !this.sheet) return;
    if (!this.canDock() && this.session) {
      const session = this.session;
      void this.leave(() => {
        session.closed = false;
        this.session = session;
        if (this.canDock()) this.mountDock(session, false);
        else this.mountSheet(session, false);
      });
      return;
    }
    const body = this.view.contentEl.querySelector(".bt-body");
    if (!body) return;
    this.markCurrent(this.session?.current.id);
    const top = body.getBoundingClientRect().top - this.view.containerEl.getBoundingClientRect().top;
    this.sheet.modalEl.style.top = Math.max(0, top) + "px";
  }

  private markCurrent(id?: string) {
    const root = this.view.contentEl;
    root.toggleClass("tc-inspecting", !!id);
    root.querySelectorAll("[data-inspected]").forEach(el => el.removeAttribute("data-inspected"));
    if (id) root.querySelectorAll('[data-task-id="' + CSS.escape(id) + '"]').forEach(el => el.setAttribute("data-inspected", "true"));
  }

  afterToggle(task: EffectiveTask, after: string) {
    if (this.docked) this.session?.afterToggle(task, after);
  }

  syncSource() { this.session?.syncSource(); }

  afterUndo(entry: UndoEntry) { this.session?.afterUndo(entry); }
  constructor(private readonly view: TaskCenterView) {}
  close() { return this.leave(); }
  dismissDock() {
    if (!this.docked) return false;
    this.close();
    return true;
  }

  open(task: EffectiveTask, focusChild = false, quick = false) {
    if (this.docked && this.session?.current.id === task.id && this.session.current.rawLine === task.rawLine) {
      this.transition++;
      if (focusChild) this.sheet?.contentEl.querySelector<HTMLButtonElement>('[data-mobile-detail-action="add-child"]')?.click();
      return;
    }
    void this.leave(() => {
      const session = new DetailSession(this.view, task, target => this.open(target), quick);
      this.session = session;
      if (this.canDock()) this.mountDock(session, focusChild);
      else this.mountSheet(session, focusChild);
    });
  }

  private mountSheet(session: DetailSession, focusChild: boolean) {
    const sheet = new BottomSheet(this.view.app, {
      title: session.current.title,
      sheetClass: "bt-detail-sheet",
      fixedHandle: true,
      onPull: this.view.contentEl.dataset.mobileLayout === "true" ? direction => session.pull(direction) : undefined,
      onClose: () => {
        if (this.sheet === sheet) this.end(session);
      },
      populate: () => session.render(sheet, focusChild),
    });
    this.sheet = sheet;
    sheet.open();
  }

  private canDock() {
    const { dataset } = this.view.contentEl;
    return dataset.mobileLayout !== "true" && dataset.paneLayout === "wide";
  }

  private end(session: DetailSession) {
    session.closed = true;
    this.sheet = undefined;
    this.session = undefined;
    this.docked = false;
  }

  private mountDock(session: DetailSession, focusChild: boolean) {
    const modalEl = this.view.containerEl.createEl("aside", { cls: "bt-detail-sheet task-center-modal tc-inspector" });
    const header = modalEl.createDiv({ cls: "modal-header" });
    const titleEl = header.createDiv({ cls: "modal-title" });
    const contentEl = modalEl.createDiv({ cls: "bt-sheet-content modal-content" });
    const close = () => { if (this.session === session) void this.close(); };
    const button = header.createEl("button", { cls: "tc-dock-close" });
    button.setAttr("aria-label", tr("detail.close"));
    setIcon(button, "x");
    button.onclick = close;
    modalEl.onkeydown = event => {
      if ((event.target as HTMLElement).closest(".tc-source-editor")) return;
      if (event.key === "Escape" && !event.isComposing) {
        event.stopPropagation();
        close();
        this.view.contentEl.focus();
      }
    };
    this.docked = true;
    this.sheet = { modalEl, titleEl, contentEl, close };
    session.source = new InlineSource(this.view.app, this.view.leaf, modalEl, session.current);
    this.alignDock();
    session.render(this.sheet, focusChild);
    if (!focusChild) button.focus();
  }
}

type LineResult = { after: string; unchanged: boolean };

// US-804: a session ends on navigation or dismissal. Only line-preserving
// edits and appending a child can safely stay on the same task after a write.
class DetailSession {
  source?: InlineSource;
  closed = false;
  private busy = false;
  private expanded = false;
  private tagDraft?: string[];
  private readonly collapsed = new Set<string>();
  private readonly editor = new DetailEditor();
  private sheet!: Surface;

  constructor(private readonly view: TaskCenterView, private task: EffectiveTask,
    private readonly navigate: (task: EffectiveTask) => void, private quick = false) {}

  private showProperties?: () => void;

  // @concord-code
  // @concord-implements docs/feature/task-board/use-case/mobile-plan.md#detail
  pull(direction: "up" | "down") {
    if (direction === "down" && !this.expanded) return this.sheet.close();
    this.expanded = direction === "up";
    if (this.quick) {
      this.quick = false;
      this.render(this.sheet);
    } else {
      this.showProperties?.();
    }
  }

  get current() { return this.task; }

  private assertCurrent(task = this.task) {
    if (this.closed || this.view.tree.byId.get(task.id)?.rawLine !== task.rawLine) {
      throw new Error(tr("tree.changed"));
    }
  }

  private async run(operation: () => void | Promise<void>, checkCurrent = true) {
    if (this.busy || this.closed) return;
    this.busy = true;
    const modal = this.sheet.modalEl;
    modal.inert = true;
    modal.setAttr("aria-busy", "true");
    try {
      if (this.source) await this.source.save();
      if (checkCurrent) this.assertCurrent();
      await operation();
    } catch (error) {
      if (!this.closed) new Notice(tr("notice.error", { msg: (error as Error).message }), 4000);
    } finally {
      this.busy = false;
      modal.inert = false;
      modal.removeAttribute("aria-busy");
    }
  }

  private async write(commit: () => Promise<LineResult | void>, field?: DetailField) {
    this.assertCurrent();
    const ready = this.view.waitForCacheUpdate([this.task.path]);
    const result = await commit();
    if (field) this.editor.clear(field);
    if (!result?.unchanged) await ready;
    await this.view.reloadTasks();
    if (!this.closed) this.refresh(result?.after ?? this.task.rawLine);
  }

  afterToggle(task: EffectiveTask, after: string) {
    if (this.busy || this.closed || task.path !== this.task.path) return;
    if (task.id === this.task.id && task.rawLine === this.task.rawLine) this.refresh(after);
    else if (this.view.tree.ancestors(task).some(parent => parent.id === this.task.id)) this.refresh(this.task.rawLine);
  }

  afterUndo(entry: UndoEntry) {
    const task = this.task;
    const changes = entry.ops.filter(op => op.path === task.path);
    if (!changes.length) return;
    const own = changes.find(op => op.line === task.line && op.after[0] === task.rawLine);
    const expected = own?.before[0] ?? task.rawLine;
    void this.run(async () => {
      await this.view.waitForCacheUpdate([task.path]);
      await this.view.reloadTasks();
      if (!this.closed) this.refresh(expected);
    }, false);
  }

  syncSource() {
    if (!this.source || this.busy || this.closed || this.editor.active) return;
    const latest = this.view.tree.byId.get(this.task.id);
    if (!latest || latest.mtime === this.task.mtime) return;
    if (latest.rawLine !== this.task.rawLine && !this.source.matchesEdit(latest)) return;
    this.task = latest;
    this.render(this.sheet);
  }

  private refresh(expected: string) {
    const latest = this.view.tree.byId.get(this.task.id);
    if (!latest || latest.rawLine !== expected) {
      this.sheet.close();
      new Notice(tr("tree.changed"));
      return;
    }
    this.task = latest;
    this.render(this.sheet);
  }

  private async schedule(date: string | null) {
    await this.write(async () => {
      const result = await this.view.api.schedule(this.task.id, date);
      this.view.recordUndoableWrite(date === null ? "clear schedule" : "schedule " + date,
        this.task, result, date === null ? tr("notice.clearedSchedule") : tr("notice.scheduled", { date }));
      return result;
    });
  }

  private async tags() {
    const initialTags = taskDisplayTags(this.task.tags);
    const initialSet = new Set(initialTags);
    const suggestions = taskDisplayTags(this.view.getEffectiveTasks().flatMap(task => taskDisplayTags(task.tags)))
      .filter(tag => !initialSet.has(tag)).slice(0, 16);
    const edit = await openMobileTagEditor(this.view.app, { initialTags, suggestions, draft: this.tagDraft });
    if (!edit) {
      this.tagDraft = undefined;
      return;
    }
    this.tagDraft = [...initialTags.filter(tag => !edit.remove.includes(tag)), ...edit.add];
    await this.write(() => this.view.actions.editTags(this.task, edit));
    this.tagDraft = undefined;
  }

  private async save(field: DetailField, value: string) {
    const v = this.view;
    const t = this.task;
    await this.write(async () => {
      if (field === "add-child") return v.actions.addChild(t, value);
      const result = field === "rename" ? await v.api.rename(t.id, value)
        : field === "deadline" ? await v.api.deadline(t.id, value || null)
        : await v.api.estimate(t.id, value ? Number(value) : null);
      v.recordUndoableWrite(field, t, result, tr("tree.saved"));
      return result;
    }, field);
  }

  render(sheet: Surface, focusChild = false) {
    this.sheet = sheet;
    const { contentEl: el, titleEl: heading } = sheet;
    const scroll = el.scrollTop;
    el.empty();
    heading.empty();
    const t = this.task;
    const v = this.view;
    const tree = v.tree;
    const ancestors = tree.ancestors(t);
    const parent = ancestors[ancestors.length - 1];
    const detail = el.createDiv({ cls: "bt-mobile-task-detail" });
    const action = (container: HTMLElement, id: string, label: string, icon?: string) => {
      const button = container.createEl("button");
      button.type = "button";
      button.dataset.mobileDetailAction = id;
      if (icon) setIcon(button.createSpan(), icon);
      button.createSpan({ text: label });
      return button;
    };
    const jump = (target: EffectiveTask) => void this.run(() => {
      this.assertCurrent(target);
      this.navigate(target);
    });
    const done = t.effectiveStatus === "done";
    const check = heading.createEl("button", { cls: "bt-detail-check" });
    check.dataset.mobileDetailAction = "done";
    check.setAttr("aria-label", done ? tr("ctx.markTodo") : tr("ctx.markDone"));
    check.setAttr("aria-pressed", String(done));
    setIcon(check, done ? "circle-check" : "circle");
    check.onclick = () => void this.run(async () => {
      sheet.close();
      await v.toggleDone(t);
    });
    const title = heading.createDiv({ cls: "bt-detail-title" });
    title.dataset.mobileDetailAction = "rename";
    renderTitle(title, t, v.app);
    title.title = tr("tree.rename");

    if (parent && !this.quick) {
      const trail = detail.createDiv({ cls: "bt-tree-path" });
      const up = trail.createEl("button", { text: titleText(parent.title), cls: "bt-tree-link" });
      up.dataset.relatedTask = parent.id;
      up.onclick = () => jump(parent);
    }

    let addHost: HTMLElement | undefined;
    const children = tree.direct(t.id);
    if (children.length && !this.quick) {
      const section = detail.createDiv({ cls: "bt-detail-steps" });
      const done = children.filter(child => child.effectiveStatus === "done").length;
      const label = section.createDiv({ cls: "bt-steps-label", text: tr("practice.children") });
      label.createSpan({ text: done + "/" + children.length });
      const group = section.createDiv({ cls: "bt-tree-list" });
      const redraw = () => {
        group.empty();
        renderRows({
          app: v.app, tree, children: id => tree.direct(id), collapsed: this.collapsed, redraw, open: jump,
          toggle: child => void this.run(async () => {
            this.assertCurrent(child);
            await v.toggleDone(child);
            if (!this.closed) this.refresh(t.rawLine);
          }),
        }, group, children);
      };
      redraw();
      addHost = section;
    }
    const meta = detail.createDiv({ cls: "bt-detail-meta" });
    if (t.start) meta.createSpan({ text: tr("detail.start") + " " + t.start });
    if (t.effectiveScheduled) {
      const date = t.scheduled ? t.scheduled : tr("detail.inherited", { date: t.effectiveScheduled });
      meta.createSpan({ text: tr("meta.scheduled") + " " + date });
    }
    if (t.effectiveDeadline) meta.createSpan({ cls: "bt-detail-summary", text: tr("meta.due") + " " + t.effectiveDeadline });
    if (t.estimate) meta.createSpan({ cls: "bt-detail-summary", text: tr("meta.est", { dur: formatMinutes(t.estimate) }) });
    if (t.actual) meta.createSpan({ text: tr("meta.act", { dur: formatMinutes(t.actual) }) });
    for (const tag of taskDisplayTags(t.tags)) meta.createSpan({ text: tag });
    if (t.scheduled) {
      const clear = action(meta, "clear-schedule", tr("sheet.clearSchedule"));
      clear.addClass("bt-sheet-clear-btn");
      clear.onclick = () => void this.run(() => this.schedule(null));
    }

    const dates = detail.createDiv({ cls: "bt-detail-dates" });
    const today = todayISO();
    const quick = (id: string, label: string, date: string) => {
      const button = action(dates, id, label);
      button.setAttr("aria-pressed", String(t.effectiveScheduled === date));
      if (t.effectiveScheduled === date) button.addClass("active");
      button.onclick = () => void this.run(() => this.schedule(date));
    };
    quick("quick-today", tr("toolbar.today"), today);
    quick("quick-tomorrow", tr("sheet.tomorrow"), addDays(today, 1));
    quick("quick-next-week", tr("sheet.nextWeek"), nextWeekStart(today, v.plugin.settings.weekStartsOn));
    action(dates, "schedule", tr("sheet.scheduleCustom")).onclick = () => void this.run(async () => {
      const date = await openMobileDatePicker(v.app, {
        initialISO: t.effectiveScheduled ?? undefined, weekStartsOn: v.plugin.settings.weekStartsOn,
      });
      if (date !== null) await this.schedule(date);
    });

    const tools = detail.createDiv({ cls: "bt-detail-tools" });
    const slot = detail.createDiv({ cls: "bt-detail-editor" });
    const secondary = detail.createDiv({ cls: "bt-detail-more" });
    const bindField = (button: HTMLElement, field: DetailField, initial: string, label: string) => {
      const mount = (focus: boolean) => {
        if (field === "rename") detail.prepend(slot);
        else if (button.parentElement === tools) tools.after(slot);
        else button.after(slot);
        this.editor.mount(slot, field, initial, label, value => void this.run(() => this.save(field, value)), focus);
      };
      button.onclick = () => mount(true);
      if (this.editor.active === field || (focusChild && field === "add-child")) mount(focusChild);
    };
    bindField(title, "rename", t.title, tr("tree.rename"));
    if (!this.quick) bindField(action(addHost ?? tools, "add-child", tr("tree.add"), "plus"), "add-child", "", tr("tree.add"));
    action(tools, "tag", tr("savedViews.tag"), "tag").onclick = () => void this.run(() => this.tags());
    const more = action(tools, "more", this.quick ? tr("detail.open") : tr("savedViews.more"), "chevron-down");
    const showProperties = () => {
      if (v.contentEl.dataset.mobileLayout === "true") {
        sheet.modalEl.dataset.detailSize = this.quick ? "quick" : this.expanded ? "full" : "half";
      }
      secondary.hidden = !this.expanded;
      more.setAttr("aria-expanded", String(this.expanded));
      meta.querySelectorAll<HTMLElement>(".bt-detail-summary").forEach(item => item.hidden = this.expanded);
      meta.hidden = !meta.querySelector(":scope > :not([hidden])");
    };
    this.showProperties = showProperties;
    showProperties();
    more.onclick = () => {
      if (this.quick) return this.pull("up");
      this.expanded = !this.expanded;
      showProperties();
    };
    const property = (id: string, label: string, icon: string, value: string | undefined, prompt: string) => {
      const button = action(secondary, id, label, icon);
      const display = button.createSpan({ cls: "bt-detail-value", text: value || prompt });
      if (value) display.title = value;
      else display.addClass("is-empty");
      setIcon(button.createSpan(), "chevron-right");
      return button;
    };
    const deadline = t.effectiveDeadline && !t.deadline
      ? tr("detail.inherited", { date: t.effectiveDeadline }) : t.deadline ?? undefined;
    const due = property("deadline", tr("tree.deadline"), "calendar-clock", deadline, tr("detail.setDate"));
    bindField(due, "deadline", t.deadline ?? "", tr("tree.deadline"));
    const estimate = property("estimate", tr("detail.estimate"), "timer", t.estimate ? formatMinutes(t.estimate) : undefined, tr("detail.addTime"));
    bindField(estimate, "estimate", t.estimate?.toString() ?? "", tr("tree.estimate"));
    const nest = property("nest", tr("detail.parent"), "indent", parent && titleText(parent.title), tr("detail.chooseParent"));
    if (parent) {
      const promote = action(secondary, "promote", tr("tree.promote"), "outdent");
      promote.onclick = () => {
        promote.setText(tr("tree.confirm", { title: parent.title }));
        promote.onclick = () => void this.run(async () => {
          this.assertCurrent(parent);
          await v.actions.promote(t, parent);
          sheet.close();
        });
      };
    }
    nest.onclick = () => void this.run(async () => {
      const id = await openParentPickerForTask(v, t);
      if (id === null) return;
      this.assertCurrent();
      if (tree !== v.tree) throw new Error(tr("tree.changed"));
      await v.actions.move(t, id);
      sheet.close();
    });
    const uid = stableRef(t);
    action(secondary, "identity", uid ? tr("detail.copyId") : tr("detail.pinId"), uid ? "copy" : "fingerprint").onclick = () => {
      if (uid) void this.run(async () => {
        await v.api.show(uid);
        await navigator.clipboard.writeText(uid);
        new Notice(uid);
      });
      else void this.run(() => this.write(() => v.api.identify(t.id)));
    };
    action(secondary, "drop", tr("sheet.drop"), "circle-slash").onclick = () => void this.run(async () => {
      v.recordUndoableWrite("drop", t, await v.api.drop(t.id), tr("trash.dropped"));
      sheet.close();
    });

    if (!this.source) {
      const source = action(detail, "source", tr("sheet.editSource"), "file-pen-line");
      source.title = t.path + ":L" + (t.line + 1);
      source.createSpan({ cls: "bt-detail-path", text: t.path.split("/").pop() + ":L" + (t.line + 1) });
      source.onclick = () => void this.run(async () => {
        await openNativeSourceEditor(v.app, t);
        sheet.close();
      }, false);
    }
    el.scrollTop = scroll;
  }
}
