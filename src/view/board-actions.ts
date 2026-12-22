import { showRecovery } from "./recovery";
import type { TaskCenterView } from "../view";
import type { EffectiveTask } from "../task-tree";
import type { TagChanges } from "../writer";
import { t as tr } from "../i18n";

// US-128/802: gestures and sheets share one write and undo policy per pane.
export class BoardActions {
  constructor(private readonly view: TaskCenterView) {}

  async editTags(task: EffectiveTask, edit: TagChanges) {
    const v = this.view;
    const result = await v.api.editTags(task.id, edit);
    v.recordUndoableWrite("edit tags", task, result, tr("notice.tagsUpdated"));
    return result;
  }

  async addChild(parent: EffectiveTask, text: string) {
    const v = this.view;
    const r = await v.api.add({ text, parent: parent.id, stampCreated: v.plugin.settings.stampCreated ?? true });
    v.collapsedBranches.delete(parent.id + ":" + parent.hash);
    v.undoStack.push({
      label: tr("tree.add"),
      ops: [{ path: r.path, line: r.line, before: [], after: [r.created] }],
    });
    v.showUndoableNotice(tr("tree.added"));
  }

  async promote(task: EffectiveTask, parent: EffectiveTask) {
    const v = this.view;
    const op = await v.api.promote(task.id, parent.id);
    v.undoStack.push({ label: tr("tree.promote"), ops: [op] });
    v.showUndoableNotice(tr("tree.saved"));
  }

  async move(task: EffectiveTask, parentId: string, animate = false) {
    const v = this.view;
    const parent = v.tree.byId.get(parentId);
    if (!parent) throw new Error(tr("tree.changed"));
    const paths = [...new Set([task.path, parent.path])];
    const commit = async () => {
      const result = await v.api.nest(task.id, parent.id).catch((error: unknown) => {
        if (error instanceof Error && error.message.startsWith("nest_partial")) void showRecovery(v.app, true);
        throw error;
      });
      if (result.unchanged || !result.undoOps.length) return false;
      v.collapsedBranches.delete(parent.id + ":" + parent.hash);
      v.undoStack.push({ label: tr("sheet.nest"), ops: result.undoOps });
      v.showUndoableNotice(tr("notice.nested", {
        title: parent.title,
        where: result.crossFile ? tr("notice.crossFile") : "",
      }));
      return true;
    };
    if (animate) return v.runWithRemoveAnim(task.id, commit, { awaitCachePaths: paths });
    const ready = v.waitForCacheUpdate(paths);
    if (await commit()) await ready;
  }
}
