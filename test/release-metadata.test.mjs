import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

test("release metadata is ready for Obsidian community plugin submission", async () => {
  const [manifest, pkg, versions] = await Promise.all([
    readJson("manifest.json"),
    readJson("package.json"),
    readJson("versions.json"),
  ]);

  assert.equal(manifest.id, "task-center");
  assert.doesNotMatch(manifest.id, /obsidian/i);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.equal(versions[manifest.version], manifest.minAppVersion);
  assert.equal(manifest.minAppVersion, "1.12.2");
  assert.ok(
    Object.values(versions).every((minAppVersion) => minAppVersion === "1.12.2"),
    "all published versions use native CLI APIs and must require Obsidian 1.12.2+",
  );
  assert.equal(manifest.name, "Task Center");
  assert.doesNotMatch(
    manifest.description,
    /\bobsidian\b/i,
    "community plugin descriptions must omit the platform name",
  );
  assert.equal(manifest.author, "CorrectRoadH");
  assert.equal(manifest.isDesktopOnly, false);
});

test("local plugin settings are not published as release defaults", async () => {
  const gitignore = await readFile(".gitignore", "utf8");
  assert.match(gitignore, /^data\.json$/m);

  // Actions checks out the repository, so a missing Git work tree must fail.
  assert.throws(
    () => execFileSync("git", ["ls-files", "--error-unmatch", "data.json"], { stdio: "pipe" }),
    /did not match any file\(s\) known to git/,
    "data.json is per-vault plugin state and must never be tracked in git",
  );
});

test("local lint gate mirrors Obsidian review bot required rules", async () => {
  const { default: eslintConfig } = await import("../eslint.config.mjs");
  const srcOverride = eslintConfig.find((entry) =>
    Array.isArray(entry.files) && entry.files.includes("src/**/*.ts")
  );

  assert.equal(srcOverride?.rules?.["@typescript-eslint/require-await"], "error");
  assert.equal(srcOverride?.rules?.["obsidianmd/ui/sentence-case"], undefined);
});

test("US-605a: prepare only a newer tag and keep the version map in sync", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "task-center-version-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const file of ["package.json", "manifest.json", "versions.json"]) {
    await copyFile(file, join(dir, file));
  }
  const prepare = version => execFileSync(process.execPath, [resolve("version-bump.mjs"), version], {
    cwd: dir, stdio: "pipe",
  });
  const pkg = await readJson("package.json");
  const next = pkg.version.replace(/\d+$/, n => String(Number(n) + 1));
  for (const invalid of ["0.0.0", pkg.version, "v" + next, next + "-beta"]) {
    assert.throws(() => prepare(invalid));
  }
  assert.deepEqual(await readJson(join(dir, "package.json")), pkg);
  prepare(next);
  const manifest = await readJson(join(dir, "manifest.json"));
  assert.equal(manifest.version, next);
  assert.equal((await readJson(join(dir, "package.json"))).version, next);
  assert.deepEqual(await readJson(join(dir, "versions.json")), {
    ...await readJson("versions.json"), [next]: manifest.minAppVersion,
  });
});
