import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const DIST_DIR = path.join(__dirname, "dist");
const ENTRY_PATH = path.join(__dirname, "entry.ts");
const VANILLA_ENTRY_PATH = path.join(__dirname, "vanilla-entry.ts");
const OBSIDIAN_STUB = path.join(__dirname, "obsidian-shim-stub.mjs");

export const RELEASE_SHIM_VERSIONS = ["1.11.0", "2.0.0", "2.3.0", "2.4.0"];

function createVersionSrcPlugin(tagSrcDir) {
  return {
    name: "redirect-version-src",
    setup(buildCtx) {
      buildCtx.onResolve({ filter: /^\.\.\/\.\.\/src\// }, (args) => {
        const rel = args.path.replace(/^\.\.\/\.\.\/src\//, "");
        const candidates = [
          path.join(tagSrcDir, rel),
          path.join(tagSrcDir, `${rel}.ts`),
          path.join(tagSrcDir, `${rel}.mts`),
          path.join(tagSrcDir, rel, "index.ts"),
        ];
        for (const candidate of candidates) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return { path: candidate };
          }
        }
        return null;
      });
    },
  };
}

async function bundleShim({ entry = ENTRY_PATH, outfile, plugins = [] }) {
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    outfile,
    banner: {
      js: "#!/usr/bin/env node\n",
    },
    alias: {
      obsidian: OBSIDIAN_STUB,
    },
    plugins,
    sourcemap: false,
    logLevel: "info",
  });
  fs.chmodSync(outfile, 0o755);
}

async function buildCurrentShim() {
  const outfile = path.join(DIST_DIR, "obsidian.mjs");
  await bundleShim({ outfile });
  console.log(`Built obsidian CLI shim (workspace): ${outfile}`);
}

async function buildVanillaShim() {
  const outfile = path.join(DIST_DIR, "obsidian-vanilla.mjs");
  await bundleShim({ entry: VANILLA_ENTRY_PATH, outfile });
  console.log(`Built vanilla obsidian CLI shim: ${outfile}`);
}

async function buildVersionArtifacts(tag) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `tc-shim-${tag}-`));
  try {
    const tarBuf = execFileSync(
      "git",
      ["archive", "--format=tar", tag, "src", "skills/obsidian-task-center"],
      { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 },
    );
    execFileSync("tar", ["-xf", "-", "-C", tmpDir], { input: tarBuf });

    const versionDir = path.join(DIST_DIR, "versions", tag);
    const outfile = path.join(versionDir, "obsidian.mjs");
    await bundleShim({
      outfile,
      plugins: [createVersionSrcPlugin(path.join(tmpDir, "src"))],
    });

    const srcSkillDir = path.join(tmpDir, "skills", "obsidian-task-center");
    const destSkillDir = path.join(versionDir, "skills", "obsidian-task-center");
    fs.rmSync(destSkillDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(destSkillDir), { recursive: true });
    fs.cpSync(srcSkillDir, destSkillDir, { recursive: true });

    console.log(`Built obsidian CLI shim + skill (${tag}): ${versionDir}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

await buildCurrentShim();
await buildVanillaShim();
for (const tag of RELEASE_SHIM_VERSIONS) {
  await buildVersionArtifacts(tag);
}
