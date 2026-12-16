import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const dts = readFileSync("node_modules/obsidian/obsidian.d.ts", "utf8");

function classBody(name) {
  const start = dts.indexOf(`export class ${name} `);
  assert.notEqual(start, -1, `${name} must exist in obsidian.d.ts`);
  const next = dts.indexOf("\nexport ", start + 1);
  return dts.slice(start, next === -1 ? dts.length : next);
}

test("US-168 spike: MarkdownView is a WorkspaceLeaf-backed view, not a Modal child API", () => {
  const markdownView = classBody("MarkdownView");
  const workspaceLeaf = classBody("WorkspaceLeaf");
  const modal = classBody("Modal");

  assert.match(
    markdownView,
    /constructor\(leaf: WorkspaceLeaf\);/,
    "Obsidian's native Markdown editor is constructed from a WorkspaceLeaf",
  );
  assert.match(
    workspaceLeaf,
    /openFile\(file: TFile, openState\?: OpenViewState\): Promise<void>;/,
    "public file-opening API lives on WorkspaceLeaf",
  );
  assert.doesNotMatch(
    modal,
    /openFile|WorkspaceLeaf|setViewState|MarkdownView/,
    "Modal exposes contentEl/modalEl but no public leaf or MarkdownView mounting API",
  );
});

test("US-168 spike: MarkdownEditView also requires an existing MarkdownView", () => {
  const editView = classBody("MarkdownEditView");
  assert.match(
    editView,
    /constructor\(view: MarkdownView\);/,
    "MarkdownEditView cannot be constructed independently for an arbitrary Modal contentEl",
  );
});

import { buildSync } from "esbuild";

const bundle = buildSync({
  stdin: {
    contents: 'export { InlineSource } from "./src/view/source-editor"; export { TFile, MarkdownView } from "obsidian";',
    resolveDir: process.cwd(),
  },
  format: "esm", platform: "node", bundle: true, write: false,
  alias: { obsidian: "./test/obsidian-stub.mjs" },
});
const { InlineSource, TFile, MarkdownView } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

function fixture(open = async () => {}) {
  const task = { path: "Daily.md", line: 0, rawLine: "- [ ] Plan", rawTitle: "Plan" };
  const file = Object.assign(new TFile(), { path: task.path });
  const events = [];
  const root = {
    createDiv: () => root, createSpan() {}, createEl: () => ({}), appendChild() {},
    empty() {}, setText(text) { events.push(text); }, isConnected: true,
    ownerDocument: { defaultView: { requestAnimationFrame: fn => fn() } },
  };
  const editor = {
    getValue: () => "Context\n- [ ] Plan\nMore", lineCount: () => 3,
    getLine: () => "- [ ] Edited", getCursor: () => ({ line: 1, ch: 8 }),
    setCursor(pos) { events.push(pos); }, scrollIntoView() {},
    focus() { assert.fail("opening details must not steal focus"); },
  };
  const view = Object.assign(new MarkdownView(), { containerEl: root, file, editor });
  const leaf = {
    view, detach() { events.push("detach"); },
    openFile(f, state) { assert.equal(f, file); events.push(state); return open(); },
  };
  const workspace = {
    createLeafInParent: () => leaf,
    on(name, fn) { assert.equal(name, "editor-change"); this.change = fn; return fn; },
    offref(fn) { assert.equal(fn, this.change); events.push("off"); },
  };
  const source = new InlineSource({ vault: { getAbstractFileByPath: () => file }, workspace }, {}, root, task);
  return { source, events, workspace, task, view, editor };
}

// @concord-test
// @concord-verifies docs/feature/task-board/use-case/capture-and-edit.md#open-source-editor
test("inline live preview locates a moved line and tracks edits only in its editor", async () => {
  const { source, events, workspace, task, editor } = fixture();
  await new Promise(setImmediate);
  assert.deepEqual(events[0].state, { line: 0, mode: "source", source: false });
  assert.equal(events[0].active, false);
  assert.deepEqual(events[1], { line: 1, ch: 6 });
  const latest = { ...task, line: 1, rawLine: "- [ ] Edited" };
  workspace.change({});
  assert.equal(source.matchesEdit(latest), false);
  workspace.change(editor);
  assert.equal(source.matchesEdit(latest), true);
  assert.equal(source.matchesEdit({ ...latest, path: "Other.md" }), false);
  source.detach();
  assert.deepEqual(events.slice(-2), ["off", "detach"]);
});

// @concord-test
// @concord-verifies docs/feature/task-board/use-case/capture-and-edit.md#save-and-return
test("failed save keeps the editor available for retry and simultaneous saves share one write", async () => {
  const { source, view, events } = fixture();
  await new Promise(setImmediate);
  view.save = async () => { throw new Error("conflict"); };
  await assert.rejects(source.save(), /conflict/);
  assert.ok(!events.includes("detach"));
  view.save = async () => { events.push("save"); };
  await Promise.all([source.save(), source.save()]);
  source.detach();
  assert.deepEqual(events.slice(2), ["save", "off", "detach"]);
});

test("closing while opening never positions the old editor or retains a listener", async () => {
  let finish;
  const { source, events, workspace } = fixture(() => new Promise(resolve => { finish = resolve; }));
  source.detach();
  finish();
  await new Promise(setImmediate);
  assert.deepEqual(events.slice(1), ["detach"]);
  assert.equal(workspace.change, undefined);
});
