import { test } from "node:test";
import assert from "node:assert/strict";
import { selectSpecs } from "../scripts/wdio/shards.mjs";
import { readdir, readFile, access, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("US-602b: installing dependencies leaves developer Git hooks alone", async () => {
  const { scripts } = JSON.parse(await readFile("package.json", "utf8"));
  for (const phase of ["preinstall", "install", "postinstall", "prepare"]) {
    assert.doesNotMatch(scripts[phase] ?? "", /core\.hooksPath|pre-push/i);
  }
  await assert.rejects(access(".githooks/pre-push"), { code: "ENOENT" });
});

async function readWorkflow(name) {
  return readFile(`.github/workflows/${name}`, "utf8");
}

function assertLinuxObsidianE2eGate(workflow, filename) {
  assert.match(
    workflow,
    /Install Xvfb \+ Electron Linux deps/,
    `${filename} must install Xvfb and Electron runtime deps before Obsidian e2e`,
  );
  assert.match(
    workflow,
    /xvfb-run --auto-servernum --server-args="-screen 0 1920x1080x24"/,
    `${filename} must run WebDriverIO through xvfb-run on ubuntu`,
  );
  assert.match(
    workflow,
    /libgtk-3-0t64|libgtk-3-0/,
    `${filename} must provision GTK for the Linux Obsidian runtime`,
  );
  assert.match(
    workflow,
    /kernel\.apparmor_restrict_unprivileged_userns=0/,
    `${filename} must relax the Ubuntu 24.04 AppArmor userns restriction before Electron e2e`,
  );
}

test("US-602a: CI and tag preflight both run saved settings compatibility checks", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.ok(pkg.scripts["test:unit"].split(/\s+/).includes("test/main-lifecycle.test.mjs"));
  const release = await readWorkflow("release.yml");
  const [preflight, publish] = release.split("\n  release:");
  assert.match(publish, /^    needs: preflight$/m);
  for (const caller of [await readWorkflow("ci.yml"), preflight]) {
    assert.ok(caller.includes("uses: ./.github/workflows/preflight.yml"));
  }
  const gate = await readWorkflow("preflight.yml");
  assertLinuxObsidianE2eGate(gate, "preflight.yml");
  assert.doesNotMatch(gate, /libgdk-pixbuf2\.0-0|--spec|continue-on-error/);
  assert.ok(gate.includes('script: [typecheck, lint, "test:unit"]'));
  assert.ok(gate.includes("pnpm run ${{ matrix.script }}"));
  assert.ok(gate.includes("pnpm run test:e2e:ci"));
});

test("US-602b: the parallel gate covers each spec once with isolated workers", async () => {
  const gate = await readWorkflow("preflight.yml");
  assert.ok(gate.includes('WDIO_MAX_INSTANCES: "1"'));
  assert.ok(gate.includes("WDIO_SHARD: ${{ matrix.shard }}/${{ strategy.job-total }}"));
  const ids = JSON.parse(gate.match(/shard: (\[.*\])/)[1]);
  assert.ok(ids.length > 1);
  const groups = ids.map(id => selectSpecs(id + "/" + ids.length));
  assert.ok(groups.every(group => group.length));
  const root = "./test/e2e/specs";
  const expected = (await readdir(root, { recursive: true }))
    .filter(name => name.endsWith(".e2e.ts"))
    .map(name => root + "/" + name);
  assert.deepEqual(groups.flat().sort(), expected.sort());
  assert.deepEqual(selectSpecs(), [root + "/**/*.e2e.ts"]);
  for (const bad of ["", "0/2", "3/2", "1/99999", "1/x"]) {
    assert.throws(() => selectSpecs(bad), /WDIO_SHARD/);
  }
});

test("US-602b: future nested specs join the gate without timing hints", async () => {
  const dir = await mkdtemp(join(tmpdir(), "task-center-shards-"));
  try {
    await mkdir(join(dir, "nested"));
    const names = ["new.e2e.ts", "nested/new.e2e.ts", "nested/extra.e2e.ts"];
    for (const name of [...names, "_helper.ts"]) await writeFile(join(dir, name), "");
    const all = ["1/2", "2/2"].flatMap(id => selectSpecs(id, dir));
    assert.deepEqual(all.sort(), names.map(name => join(dir, name)).sort());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("CI e2e gate runs the FULL spec suite, not a --spec whitelist", async () => {
  // Policy (2026-06-25): the gate runs every spec via the wdio.conf `specs`
  // glob. Flaky specs are FIXED, not quarantined out of the gate with a
  // hand-picked `--spec` subset — a whitelist silently hides regressions in the
  // excluded specs (the original "tests too few" gap). Keeping the gate ≡ full
  // suite forces the long tail to stay green.
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  const script = pkg.scripts["test:e2e:ci"];
  assert.match(script, /wdio run \.\/wdio\.conf\.mts/);
  assert.doesNotMatch(
    script,
    /--spec/,
    "test:e2e:ci must run the full suite; do not narrow it with --spec — fix flaky specs instead",
  );
});

test("US-602 / US-111: the protective e2e specs still exist on disk", async () => {
  // The gate covers these via the glob; assert the specs that motivated US-602
  // (source-edit regressions) and US-111 (Dataview/flavor journeys) are present
  // so a rename/delete can't silently drop their coverage.
  for (const spec of [
    "board-basics",
    "source-edit-dialog",
    "dataview-format",
    "format-matrix",
  ]) {
    await access(`test/e2e/specs/${spec}.e2e.ts`);
  }
});

test("release workflow attests Obsidian release assets", async () => {
  const workflow = await readWorkflow("release.yml");

  assert.match(
    workflow,
    /id-token:\s*write/,
    "release.yml must allow OIDC token minting for Sigstore artifact attestations",
  );
  assert.match(
    workflow,
    /attestations:\s*write/,
    "release.yml must allow persisting GitHub artifact attestations",
  );
  assert.match(
    workflow,
    /uses:\s*actions\/attest@v4/,
    "release.yml must generate artifact attestations before publishing assets",
  );
  assert.match(workflow, /subject-path:\s*\|\s*[\s\S]*main\.js/);
  assert.match(workflow, /subject-path:\s*\|\s*[\s\S]*manifest\.json/);
  assert.match(workflow, /subject-path:\s*\|\s*[\s\S]*styles\.css/);
});

test("release notes diff from the previous strict semver tag only", async () => {
  const workflow = await readWorkflow("release.yml");

  assert.match(
    workflow,
    /git tag --list --sort=-v:refname \| grep -E '\^\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$' \| grep -v "\^\$\{TAG_VERSION\}\$" \| head -1/,
    "release notes must ignore non-release tags such as test-upload-delete-me when choosing the previous tag",
  );
});

test("US-605a: the store sees a version only after all public assets match", async () => {
  const workflow = await readWorkflow("release.yml");
  const prepare = workflow.indexOf('node scripts/version-bump.mjs "$GITHUB_REF_NAME"');
  const publish = workflow.indexOf("gh release create");
  const verify = workflow.indexOf("for asset in manifest.json main.js styles.css");
  const compare = workflow.indexOf('cmp "$asset" "$RUNNER_TEMP/$asset"');
  const update = workflow.indexOf("git push origin HEAD:main");
  assert.ok(prepare >= 0 && prepare < publish && publish < verify && verify < compare && compare < update);
  assert.ok(workflow.slice(verify, compare).includes("https://github.com/$repo/releases/download/$GITHUB_REF_NAME/$asset"));
  assert.doesNotMatch(workflow.slice(0, compare), /^\s+git push /m);
});
