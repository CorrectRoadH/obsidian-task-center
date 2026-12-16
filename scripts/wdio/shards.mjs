import { readdirSync } from "node:fs";

// Approximate seconds including worker startup in Actions run 48927774483.
// Discovery is independent of these hints, so new specs participate immediately.
const seconds = new Map([
  ["board-closure.e2e.ts", 17],
  ["cli.e2e.ts", 9],
  ["mobile-coverage.e2e.ts", 8],
  ["source-edit-dialog.e2e.ts", 8],
  ["saved-views.e2e.ts", 8],
  ["dataview-format.e2e.ts", 6],
]);

export function selectSpecs(shard, root = "./test/e2e/specs") {
  if (shard === undefined) return [root + "/**/*.e2e.ts"];
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard);
  if (!match) throw new Error("Expected WDIO_SHARD=index/count");
  const index = Number(match[1]);
  const count = Number(match[2]);
  const files = readdirSync(root, { recursive: true })
    .filter(file => file.endsWith(".e2e.ts"))
    .sort();
  if (index > count || count > files.length) throw new Error("Invalid WDIO_SHARD range");

  const weight = file => seconds.get(file) ?? 4;
  const groups = Array.from({ length: count }, () => ({ files: [], load: 0 }));
  for (const file of files.sort((a, b) => weight(b) - weight(a))) {
    const group = groups.reduce((best, next) => next.load < best.load ? next : best);
    group.files.push(root + "/" + file);
    group.load += weight(file);
  }
  return groups[index - 1].files;
}
