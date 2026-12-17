import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(__dirname, "dist", "obsidian.mjs");

await build({
  entryPoints: [path.join(__dirname, "entry.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  outfile,
  banner: {
    js: "#!/usr/bin/env node\n",
  },
  alias: {
    obsidian: path.join(__dirname, "obsidian-shim-stub.mjs"),
  },
  sourcemap: false,
  logLevel: "info",
});

fs.chmodSync(outfile, 0o755);
console.log(`Built obsidian CLI shim: ${outfile}`);
