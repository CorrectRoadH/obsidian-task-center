import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const result = spawnSync("npx", [
  "esbuild", "src/view/presentation.ts", "src/view/task-title.ts", "src/view/card-reuse.ts", "src/view/task-search.ts", "--alias:obsidian=./test/obsidian-stub.mjs", "--bundle=true", "--format=esm",
  "--platform=node", "--outdir=test/.compiled", "--loader:.ts=ts",
], { cwd: process.cwd(), stdio: "pipe", encoding: "utf8" });
if (result.status !== 0) throw new Error(`esbuild compile failed:\n${result.stderr}`);

const anim = spawnSync("npx", ["esbuild", "src/anim.ts", "--format=esm", "--outfile=test/.compiled/anim.js"], { cwd: process.cwd(), stdio: "pipe", encoding: "utf8" });
if (anim.status !== 0) throw new Error(`esbuild compile failed:\n${anim.stderr}`);

const mod = () => import("../test/.compiled/presentation.js");

test("US-514: pane width maps to narrow, compact, and wide without input-modality assumptions", async () => {
  const { classifyPaneLayout } = await mod();
  for (const width of [320, 390, 520, 599]) assert.equal(classifyPaneLayout(width), "narrow");
  assert.equal(classifyPaneLayout(600), "compact");
  assert.equal(classifyPaneLayout(1119), "compact");
  assert.equal(classifyPaneLayout(1120), "wide");
  assert.equal(classifyPaneLayout(760), "compact");
  assert.equal(classifyPaneLayout(1200), "wide");
});

test("US-303: area totals exclude missing values and ratio uses paired durations", async () => {
  const { summarizeAreaTasks } = await mod();
  assert.deepEqual(summarizeAreaTasks([
    { estimate: 60, actual: 90, effectiveStatus: "done" },
    { estimate: 30, actual: null, effectiveStatus: "todo" },
    { estimate: null, actual: 45, effectiveStatus: "done" },
    { estimate: 20, actual: null, effectiveStatus: "done" },
  ]), { count: 4, estimate: 110, actual: 135, hasDone: true, percent: 150 });
  assert.deepEqual(summarizeAreaTasks([{ estimate: 60, actual: 30, effectiveStatus: "todo" }]), { count: 1, estimate: 60, actual: 30, hasDone: false, percent: 50 });
  assert.equal(summarizeAreaTasks([{ estimate: 0, actual: 5, effectiveStatus: "done" }]).percent, null);
});

// @feature docs/feature/task-board/README.md
test("US-416: only open tasks carry deadline warnings through day three", async () => {
  const { deadlineRisk } = await mod();
  assert.deepEqual([-1, 0, 3, 4].map(days => deadlineRisk("todo", days)), ["overdue", "soon", "soon", null]);
  for (const status of ["done", "dropped", "in_progress"]) {
    assert.equal(deadlineRisk(status, -1), null);
    assert.equal(deadlineRisk(status, 0), null);
  }
});

// @use-case docs/feature/task-board/use-case/read-title.md#read
test("US-805: inline formatting, labels and literal code survive compact display", async () => {
  const { titleText, titleParts } = await import("./.compiled/task-title.js");
  const title = "**核对。** *说明* ~~旧~~ ==新== `[[代码]]` [文档](https://example.org/a(b)) [[项目#章节|计划]]";
  assert.equal(titleText(title), "核对。 说明 旧 新 [[代码]] 文档 计划");
  assert.deepEqual(titleParts(title).filter(p => p.tag).map(p => p.tag), ["strong", "em", "del", "mark", "code", "a", "a"]);
  assert.equal(titleText("![示例](https://example.org/img) ![[图片.png]]"), "示例 图片.png");
  assert.equal(titleText("**未结束 [文档]("), "**未结束 [文档](");
});

// @use-case docs/feature/task-board/use-case/read-title.md#open
test("US-805: only web and note references become links, never executable markup", async () => {
  const { titleParts } = await import("./.compiled/task-title.js");
  const parts = titleParts("<img src=x> [a](javascript:alert(1)) [b](data:text/html,x) [[项目|笔记]] [c](https://example.org)");
  assert.deepEqual(parts.filter(p => p.tag === "a"), [
    { tag: "a", target: "项目", external: false, children: ["笔记"] },
    { tag: "a", target: "https://example.org", external: true, children: ["c"] },
  ]);
  assert.equal(parts[0], "<img src=x>");
});

test("US-811 only unchanged files may reuse cards, including duplicate appearances", async () => {
  const {unchangedFiles, CardReuse, trackCard} = await import("./.compiled/card-reuse.js");
  const a = {path:"a"}, b = {path:"b"}, c = {path:"b"};
  const stable = unchangedFiles([a,b,c], [a,b,{...c}]);
  assert.deepEqual([...stable], ["a"]);
  const nodes = [a,a,b].map(task => {
    const node = {matches:()=>false};
    trackCard(node, task.path, task.path);
    return node;
  });
  const pool = new CardReuse({querySelectorAll:()=>nodes}, stable);
  assert.equal(pool.take("b"), undefined);
  assert.notEqual(pool.take("a"), pool.take("a"));
  assert.equal(pool.take("a"), undefined);
});
test("US-810 search spans title, source and tags and bounds the preview", async () => {
  const {matchTasks} = await import("./.compiled/task-search.js");
  const tasks = Array.from({length:9},(_,i)=>({title:"Review " + i,path:"项目.md",tags:["#dev"]}));
  assert.deepEqual(matchTasks(tasks,"review 3 项目 #DEV"), [tasks[3]]);
  assert.equal(matchTasks(tasks,"Review").length, 5);
  assert.deepEqual(matchTasks(tasks,"  "), []);
});

test("US-819: grouped counts include descendants without counting another root's branch", async () => {
  const { countGroupTasks } = await mod();
  const children = new Map([["a", [{ id: "b" }]], ["b", [{ id: "c" }]], ["d", [{ id: "e" }]]]);
  assert.equal(countGroupTasks(["a"], children), 3);
  assert.equal(countGroupTasks(["a", "d"], children), 5);
});

// @concord-test
// @concord-verifies docs/feature/task-board/use-case/customize.md#periods
test("period headings keep independently scheduled siblings together without counting their parent", async () => {
  const { groupPeriodRoots } = await mod();
  const parent = { id: "subscriptions" };
  const other = { id: "other" };
  const roots = ["a", "single", "b", "root", "c", "d"];
  const lookup = id => id === "root" ? undefined : id === "single" ? other : parent;
  assert.deepEqual(groupPeriodRoots(roots, lookup), [
    { parent, ids: ["a", "b", "c", "d"] },
    { ids: ["single"] }, { ids: ["root"] },
  ]);
  assert.deepEqual(groupPeriodRoots(["b"], lookup), [{ ids: ["b"] }]);
  assert.deepEqual(groupPeriodRoots(roots), roots.map(id => ({ ids: [id] })));
});

function animatedCard({ siblings = 2, fail = false } = {}) {
  const classes = new Set();
  const card = {
    isConnected: true, classes, cancelled: false,
    parentElement: { childElementCount: siblings, display: "flex", flexDirection: "column", rowGap: "7px" },
    marginTop: "0px", marginBottom: "0px", paddingTop: "9px", paddingBottom: "9px", borderTopWidth: "1px", borderBottomWidth: "1px",
    getBoundingClientRect: () => ({ height: 77 }),
    addClass: name => classes.add(name), removeClass: name => classes.delete(name),
    animate(frames) {
      card.frames = frames;
      const animation = { finished: fail ? new Promise((_, reject) => { card.reject = reject; }) : Promise.resolve(),
        cancel() { card.cancelled = true; card.reject?.(new Error("cancelled")); } };
      card.animation = animation;
      return animation;
    },
    getAnimations: () => [card.animation],
  };
  globalThis.window = { ...globalThis.window, matchMedia: () => ({ matches: false }) };
  globalThis.getComputedStyle = el => el;
  return card;
}

test("US-127: a removed card collapses its padding, border and list gap", async () => {
  const { removeWhile } = await import("../test/.compiled/anim.js");
  const card = animatedCard();
  assert.equal(await removeWhile(card, async () => "saved"), "saved");
  const end = card.frames.at(-1);
  for (const key of ["maxHeight", "minHeight", "paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth", "marginTop"]) assert.equal(end[key], "0px", key);
  assert.equal(end.marginBottom, "-7px");
  const only = animatedCard({ siblings: 1 });
  await removeWhile(only, async () => {});
  assert.equal(only.frames.at(-1).marginBottom, "0px");
});

test("US-127: a failed write restores the card and reports the error", async () => {
  const { removeWhile } = await import("../test/.compiled/anim.js");
  const card = animatedCard({ fail: true });
  await assert.rejects(removeWhile(card, async () => { throw new Error("write_conflict"); }), /write_conflict/);
  assert.equal(card.cancelled, true);
  assert.equal(card.classes.has("tc-animating"), false);
});

test("footer totals count subtasks but overdue counts only top-level cards", async () => {
  const { summarizeFooter } = await mod();
  const task = (effectiveStatus, isTopLevelInQuery, effectiveDeadline = null) => ({ effectiveStatus, isTopLevelInQuery, effectiveDeadline });
  assert.deepEqual(summarizeFooter([
    task("todo", true, "2026-05-10"), task("todo", false, "2026-05-10"), task("done", false), task("dropped", true),
  ], "2026-05-11"), { todo: 2, done: 1, overdue: 1 });
});
