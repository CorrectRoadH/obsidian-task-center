import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

test("installing dependencies leaves developer Git hooks alone", async () => {
  const { scripts } = JSON.parse(await readFile("package.json", "utf8"));
  for (const phase of ["preinstall", "install", "postinstall", "prepare"]) {
    assert.doesNotMatch(scripts[phase] ?? "", /core\.hooksPath|pre-push/i);
  }
  await assert.rejects(access(".githooks/pre-push"), { code: "ENOENT" });
});

async function readWorkflow(name) {
  return readFile(`.github/workflows/${name}`, "utf8");
}

test("CI and tag preflight both run typecheck, lint, unit tests, and build", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.ok(pkg.scripts["test:unit"].split(/\s+/).includes("test/main-lifecycle.test.mjs"));
  const release = await readWorkflow("release.yml");
  const [preflight, publish] = release.split("\n  release:");
  assert.match(publish, /^    needs: preflight$/m);
  for (const caller of [await readWorkflow("ci.yml"), preflight]) {
    assert.ok(caller.includes("uses: ./.github/workflows/preflight.yml"));
  }
  const gate = await readWorkflow("preflight.yml");
  assert.doesNotMatch(gate, /continue-on-error/);
  assert.ok(gate.includes('script: [typecheck, lint, "test:unit", build]'));
  assert.ok(gate.includes("pnpm run ${{ matrix.script }}"));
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

test("the store sees a version only after all public assets match", async () => {
  const workflow = await readWorkflow("release.yml");
  const prepare = workflow.indexOf('node .github/scripts/version-bump.mjs "$GITHUB_REF_NAME"');
  const publish = workflow.indexOf("gh release create");
  const verify = workflow.indexOf("for asset in manifest.json main.js styles.css");
  const compare = workflow.indexOf('cmp "$asset" "$RUNNER_TEMP/$asset"');
  const update = workflow.indexOf("git push origin HEAD:main");
  assert.ok(prepare >= 0 && prepare < publish && publish < verify && verify < compare && compare < update);
  assert.ok(workflow.slice(verify, compare).includes("https://github.com/$repo/releases/download/$GITHUB_REF_NAME/$asset"));
  assert.doesNotMatch(workflow.slice(0, compare), /^\s+git push /m);
});
