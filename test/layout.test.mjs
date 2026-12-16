import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

function compilePure() {
  const result = spawnSync(
    "npx",
    [
      "esbuild",
      "src/view/layout.ts",
      "src/view/masonry.ts",
      "--bundle=false",
      "--format=esm",
      "--platform=node",
      "--outdir=test/.compiled/view",
      "--loader:.ts=ts",
    ],
    { cwd: process.cwd(), stdio: "pipe", encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error("esbuild compile failed:\n" + result.stderr);
  }
}

compilePure();
const { weekMinHeightFromViewHeightPx } = await import("../test/.compiled/view/layout.js");

test("US-101/US-503: week min height is half of the Task Center visible height", () => {
  assert.equal(weekMinHeightFromViewHeightPx(720), 360);
  assert.equal(weekMinHeightFromViewHeightPx(721), 361);
  assert.equal(weekMinHeightFromViewHeightPx(0), 0);
});

// @use-case docs/feature/task-board/use-case/customize.md#masonry
test("US-806: fractional pane width never pushes the last card beyond the grid", async () => {
  const { Masonry } = await import("./.compiled/view/masonry.js");
  const width = 1295.5234375;
  const cards = Array.from({ length: 6 }, (_, id) => ({
    dataset: { taskId: String(id) }, style: {}, getBoundingClientRect: () => ({ height: 60 }),
  }));
  const grid = {
    isConnected: true, clientWidth: Math.round(width), getBoundingClientRect: () => ({ width }),
    children: cards, closest: () => null, addClass() {},
    dataset: { minColumnWidth: "240" },
    style: { gap: "8px", setProperty(key, value) { this[key] = value; } },
  };
  const original = globalThis.ResizeObserver;
  try {
    globalThis.ResizeObserver = class { observe() {} };
    new Masonry().attach({ querySelectorAll: () => [grid] }, "week");
    const right = parseFloat(cards[4].style.left) + parseFloat(grid.style["--tc-card-width"]);
    assert.ok(Math.abs(right - width) < 0.001, `right edge ${right}, grid ${width}`);
    assert.equal(cards[5].style.left, "0px");
  } finally {
    if (original === undefined) delete globalThis.ResizeObserver;
    else globalThis.ResizeObserver = original;
  }
});
