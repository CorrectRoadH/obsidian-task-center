import { App, MarkdownView, Notice, TFile, WorkspaceLeaf, WorkspaceSplit } from "obsidian";
import type { ParsedTask } from "../types";
import { t as tr } from "../i18n";
import { markdownSourceOpenState, sourcePosition } from "./source-open-state";

type SourceEditOptions = {
  wide?: boolean;
  onSave?: () => void | Promise<void>;
};

type SourceEditorLeaf = WorkspaceLeaf & {
  containerEl?: HTMLElement;
  parentSplit?: {
    removeChild?: (leaf: WorkspaceLeaf, resize?: boolean) => void;
  };
};

type SourceEditorSplit = WorkspaceSplit & {
  containerEl: HTMLElement;
  children?: unknown[];
};

type ConstructableWorkspaceSplit = new (workspace: unknown, direction: string) => SourceEditorSplit;

type SourceEditShellElement = HTMLElement & {
  __sourceEditLeaf?: WorkspaceLeaf;
  __sourceEditView?: MarkdownView;
  __sourceEditClose?: () => Promise<void>;
};

function clearPreviousSourceShells(): void {
  for (const el of Array.from(activeDocument.querySelectorAll<HTMLElement>("[data-source-edit-shell]"))) {
    const close = (el as SourceEditShellElement).__sourceEditClose;
    if (close) void close();
    else el.remove();
  }
}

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

export async function focusTaskLineInMarkdownView(leaf: WorkspaceLeaf, task: ParsedTask, resume?: { line: number; ch: number }) {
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
  view.editor.focus();
  view.editor.setCursor(pos);
  view.editor.scrollIntoView({ from: pos, to: pos }, true);
  return { view, pos };
}

/**
 * US-168 source edit shell.
 *
 * The user journey is an in-place editor dialog over Task Center: clicking a
 * card must not navigate away to another workspace pane. A live Obsidian
 * MarkdownView requires a WorkspaceLeaf, so this shell creates a temporary
 * WorkspaceSplit inside the overlay and opens the file in a real MarkdownView
 * there. That keeps the Task Center visible underneath while preserving
 * Obsidian's own Live Preview/source editor behavior.
 */
export async function openTaskSourceEditShell(
  app: App,
  hostLeaf: WorkspaceLeaf,
  task: ParsedTask,
  opts: SourceEditOptions = {},
): Promise<void> {
  const file = app.vault.getAbstractFileByPath(task.path);
  if (!(file instanceof TFile)) {
    new Notice(tr("notice.fileNotFound", { path: task.path }));
    return;
  }

  clearPreviousSourceShells();

  const overlay = activeDocument.body.createDiv({ cls: "task-center-source-edit-overlay" }) as SourceEditShellElement;
  overlay.dataset.sourceEditShell = "true";
  overlay.dataset.wide = String(!!opts.wide);
  overlay.dataset.sourceEditTaskId = task.id;
  overlay.dataset.sourceEditEditor = "obsidian-markdown-view";

  const dialog = overlay.createDiv({ cls: "task-center-source-edit-dialog" });
  dialog.addEventListener("click", (e) => e.stopPropagation());

  const header = dialog.createDiv({ cls: "task-center-source-edit-header" });
  header.createDiv({
    cls: "task-center-source-edit-title",
    text: task.title || tr("sourceEdit.title"),
  });
  const pathLabel = header.createDiv({
    cls: "task-center-source-edit-path",
    text: `${task.path}:L${task.line + 1}`,
  });
  const actions = header.createDiv({ cls: "task-center-source-edit-actions" });
  const openInNewTab = actions.createEl("button", { text: tr("sourceEdit.openInNewTab") });
  openInNewTab.dataset.sourceEditAction = "open-new-tab";
  const close = actions.createEl("button", { text: tr("sourceEdit.close") });
  close.dataset.sourceEditAction = "close";

  const editorHost = dialog.createDiv({ cls: "task-center-source-edit-editor-host" });
  editorHost.dataset.sourceEditMarkdownView = "true";

  let leaf: SourceEditorLeaf | null = null;
  let view: MarkdownView | null = null;
  let closing = false;
  const split = createSourceEditorSplit(app);
  editorHost.appendChild(split.containerEl);

  const restoreHostLeaf = (focus = true) => {
    try {
      if (hostLeaf) app.workspace.setActiveLeaf(hostLeaf, { focus });
    } catch {
      // The source shell is already closing; losing focus restoration should not
      // keep the editor shell open or prevent saving.
    }
  };

  const consumeEscape = (e: KeyboardEvent): boolean => {
    if (e.key !== "Escape") return false;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    return true;
  };

  const suppressNextEscapeKeyup = () => {
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      activeDocument.removeEventListener("keyup", suppress, true);
      window.removeEventListener("keyup", suppress, true);
    };
    const suppress = (e: KeyboardEvent) => {
      if (!consumeEscape(e)) return;
      cleanup();
    };
    activeDocument.addEventListener("keyup", suppress, true);
    window.addEventListener("keyup", suppress, true);
    window.setTimeout(cleanup, 1000);
  };

  const destroy = async () => {
    closing = true;
    activeDocument.removeEventListener("keydown", onKeydown, true);
    activeDocument.removeEventListener("keyup", onKeyup, true);
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("keyup", onKeyup, true);
    restoreHostLeaf(false);
    try {
      await (view as unknown as { save?: () => Promise<void> })?.save?.();
    } catch {
      // Obsidian's editor save is best-effort here; the editor also has its own
      // requestSave pipeline. Closing the shell must not strand the user.
    }
    try {
      leaf?.detach();
    } catch {
      leaf?.parentSplit?.removeChild?.(leaf);
    }
    overlay.remove();
    await opts.onSave?.();
    restoreHostLeaf();
    window.requestAnimationFrame(() => restoreHostLeaf());
    window.setTimeout(restoreHostLeaf, 0);
  };
  overlay.__sourceEditClose = destroy;

  const openNativeSourceTab = async () => {
    const resume = view?.editor.getCursor();
    activeDocument.removeEventListener("keydown", onKeydown, true);
    activeDocument.removeEventListener("keyup", onKeyup, true);
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("keyup", onKeyup, true);
    try {
      await (view as unknown as { save?: () => Promise<void> })?.save?.();
    } catch {
      // Opening the native tab should still proceed if the embedded editor is
      // already clean or Obsidian's requestSave pipeline handled persistence.
    }
    try {
      leaf?.detach();
    } catch {
      leaf?.parentSplit?.removeChild?.(leaf);
    }
    overlay.remove();
    await opts.onSave?.();

    const nativeLeaf = app.workspace.getLeaf("tab");
    await nativeLeaf.openFile(file, markdownSourceOpenState(resume?.line ?? task.line, true));
    app.workspace.setActiveLeaf(nativeLeaf, { focus: true });
    await focusTaskLineInMarkdownView(nativeLeaf, task, resume);
  };

  const onKeydown = (e: KeyboardEvent) => {
    if (!consumeEscape(e)) return;
    if (closing) return;
    closing = true;
    suppressNextEscapeKeyup();
    restoreHostLeaf(false);
    void destroy();
  };

  const onKeyup = (e: KeyboardEvent) => {
    consumeEscape(e);
  };

  activeDocument.addEventListener("keydown", onKeydown, true);
  activeDocument.addEventListener("keyup", onKeyup, true);
  window.addEventListener("keydown", onKeydown, true);
  window.addEventListener("keyup", onKeyup, true);
  openInNewTab.addEventListener("click", () => {
    if (closing) return;
    closing = true;
    void openNativeSourceTab().catch((err) => {
      new Notice(tr("sourceEdit.nativeFailed"));
      console.error(err);
    });
  });
  close.addEventListener("click", () => void destroy());
  overlay.addEventListener("click", () => void destroy());

  try {
    restoreHostLeaf(false);
    leaf = app.workspace.createLeafInParent(split, 0);
    await leaf.openFile(file, markdownSourceOpenState(task.line, false));
    if (closing) return;
    restoreHostLeaf(false);
    const target = await focusTaskLineInMarkdownView(leaf, task);
    if (closing) return;
    if (!target) return destroy();
    view = target.view;
    overlay.addClass("tc-located");
    window.setTimeout(() => overlay.removeClass("tc-located"), 950);
    pathLabel.setText(task.path + ":L" + (target.pos.line + 1));
    overlay.__sourceEditLeaf = leaf;
    overlay.__sourceEditView = view;
  } catch (err) {
    await destroy();
    new Notice(tr("sourceEdit.nativeFailed"));
    console.error(err);
  }
}
