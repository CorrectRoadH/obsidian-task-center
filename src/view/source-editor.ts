import { App, type EventRef, MarkdownView, Notice, TFile, WorkspaceLeaf, WorkspaceSplit } from "obsidian";
import type { ParsedTask } from "../types";
import { t as tr } from "../i18n";
import { markdownSourceOpenState, sourcePosition } from "./source-open-state";

type SourceEditorSplit = WorkspaceSplit & {
  containerEl: HTMLElement;
};

type ConstructableWorkspaceSplit = new (workspace: unknown, direction: string) => SourceEditorSplit;

function createSourceEditorSplit(app: App): SourceEditorSplit {
  const Split = WorkspaceSplit as unknown as ConstructableWorkspaceSplit;
  const split = new Split(app.workspace, "vertical");
  const workspace = app.workspace as unknown as { rootSplit?: unknown };
  const internalSplit = split as unknown as {
    getRoot: () => unknown;
    getContainer: () => unknown;
  };
  internalSplit.getRoot = () => workspace.rootSplit ?? split;
  internalSplit.getContainer = () => workspace.rootSplit ?? split;
  return split;
}

async function locate(leaf: WorkspaceLeaf, task: ParsedTask, focus: boolean, resume?: { line: number; ch: number }) {
  if (typeof leaf.loadIfDeferred === "function") await leaf.loadIfDeferred();
  const view = leaf.view;
  if (!(view instanceof MarkdownView) || !view.editor) {
    throw new Error("Source editor did not create a MarkdownView");
  }
  const win = view.containerEl.ownerDocument.defaultView ?? window;
  await new Promise<void>(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())));
  if (leaf.view !== view || view.file?.path !== task.path || !view.containerEl.isConnected) return null;
  const pos = resume ?? sourcePosition(view.editor.getValue(), task);
  if (!pos) {
    new Notice(tr("tree.changed"));
    return null;
  }
  if (focus) view.editor.focus();
  view.editor.setCursor(pos);
  view.editor.scrollIntoView({ from: pos, to: pos }, true);
  return { view, pos };
}

export async function openNativeSourceEditor(app: App, task: ParsedTask, resume?: { line: number; ch: number }) {
  const file = app.vault.getAbstractFileByPath(task.path);
  if (!(file instanceof TFile)) throw new Error(tr("notice.fileNotFound", { path: task.path }));
  const leaf = app.workspace.getLeaf("tab");
  await leaf.openFile(file, markdownSourceOpenState(resume?.line ?? task.line, true));
  await locate(leaf, task, true, resume);
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/capture-and-edit.md#open-source-editor
export class InlineSource {
  private leaf?: WorkspaceLeaf;
  private view?: MarkdownView;
  private readonly host: HTMLElement;
  private change?: EventRef;
  private editedLine?: string;
  private saving?: Promise<void>;

  constructor(private readonly app: App, private readonly board: WorkspaceLeaf, parent: HTMLElement, task: ParsedTask) {
    const section = parent.createDiv({ cls: "tc-source" });
    const header = section.createDiv({ cls: "tc-source-header" });
    header.createSpan({ text: tr("sourceEdit.title") });
    const link = header.createEl("button", { text: task.path.split("/").pop() });
    link.title = tr("sourceEdit.openInNewTab") + " · " + task.path;
    link.onclick = async () => {
      try {
        await this.save();
        if (!section.isConnected) return;
        this.restoreBoard();
        await openNativeSourceEditor(app, task, this.view?.editor.getCursor());
      } catch (error) {
        new Notice(tr("notice.error", { msg: (error as Error).message }));
      }
    };
    this.host = section.createDiv({ cls: "tc-source-editor" });
    this.host.inert = true;
    void this.mount(task).catch(error => {
      console.error(error);
      this.detach();
      this.host.setText(tr("sourceEdit.nativeFailed"));
    });
  }

  private async mount(task: ParsedTask) {
    const file = this.app.vault.getAbstractFileByPath(task.path);
    if (!(file instanceof TFile)) throw new Error(tr("notice.fileNotFound", { path: task.path }));
    const split = createSourceEditorSplit(this.app);
    this.host.appendChild(split.containerEl);
    const leaf = this.leaf = this.app.workspace.createLeafInParent(split, 0);
    const state = markdownSourceOpenState(task.line, false);
    await leaf.openFile(file, { ...state, state: { ...state.state, mode: "source", source: false } });
    if (this.leaf !== leaf) return;
    this.restoreBoard();
    const target = await locate(leaf, task, false);
    if (this.leaf !== leaf) return;
    if (!target) {
      this.detach();
      this.host.setText(tr("tree.changed"));
      return;
    }
    this.view = target.view;
    const count = target.view.editor.lineCount();
    this.change = this.app.workspace.on("editor-change", editor => {
      if (editor !== this.view?.editor) return;
      this.editedLine = editor.lineCount() === count && editor.getCursor().line === target.pos.line
        ? editor.getLine(target.pos.line) : undefined;
    });
    this.host.inert = false;
  }

  private restoreBoard() {
    if (this.leaf && this.app.workspace.activeLeaf === this.leaf && this.board.view.containerEl.isConnected) {
      this.app.workspace.setActiveLeaf(this.board, { focus: false });
    }
  }

  matchesEdit(task: ParsedTask) {
    return this.view?.file?.path === task.path && this.editedLine === task.rawLine
      && this.view.editor.getLine(task.line) === task.rawLine;
  }

  // @concord-code
  // @concord-implements docs/feature/task-board/use-case/capture-and-edit.md#save-and-return
  async save() {
    if (!this.view) return;
    if (!this.saving) {
      this.host.inert = true;
      this.saving = this.view.save().finally(() => {
        this.host.inert = false;
        this.saving = undefined;
      });
    }
    await this.saving;
  }

  detach() {
    if (this.change) this.app.workspace.offref(this.change);
    this.change = undefined;
    this.restoreBoard();
    const leaf = this.leaf;
    this.leaf = undefined;
    this.view = undefined;
    leaf?.detach();
    this.host.empty();
  }
}
