import assert from "node:assert/strict";
import test from "node:test";
import { buildSync } from "esbuild";

const bundle = buildSync({
  stdin: {
    contents: 'export { markdownSourceOpenState, sourcePosition } from "./src/view/source-open-state"; export { InlineSource } from "./src/view/source-editor"; export { TFile, MarkdownView } from "obsidian";',
    resolveDir: process.cwd(),
  },
  format: "esm", platform: "node", bundle: true, write: false,
  alias: { obsidian: "./test/obsidian-stub.mjs" },
});
const { markdownSourceOpenState, sourcePosition, InlineSource, TFile, MarkdownView } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

test("US-168h: source editor open state carries both persisted and ephemeral line state", () => {
  assert.deepEqual(markdownSourceOpenState(11, true), {
    active: true,
    state: { line: 11 },
    eState: { line: 11 },
  });
});

// @use-case docs/feature/task-board/use-case/workflow.md#browse
test("US-812: locate indented task title after insertions and reject ambiguous moves", () => {
  const rawLine = "  - [ ] 写说明 #工作";
  const task = { line: 0, rawLine, rawTitle: "写说明 #工作" };
  assert.deepEqual(sourcePosition("插行\r\n" + rawLine, task), { line: 1, ch: 8 });
  assert.equal(sourcePosition("插行\n" + rawLine + "\n" + rawLine, task), null);
  assert.equal(sourcePosition("其他", task), null);
});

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
  view.save = () => Promise.reject(new Error("conflict"));
  await assert.rejects(source.save(), /conflict/);
  assert.ok(!events.includes("detach"));
  view.save = () => { events.push("save"); return Promise.resolve(); };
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
