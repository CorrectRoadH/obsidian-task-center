// US-605a: stage the tag version in the release runner only. The workflow
// publishes these files to main after verifying all public downloads.
import { readFileSync, writeFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const targetVersion = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(targetVersion) ||
    targetVersion.localeCompare(pkg.version, "en", { numeric: true }) <= 0) {
  throw new Error("Expected a new semver tag above " + pkg.version);
}
pkg.version = targetVersion;
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
manifest.version = targetVersion;
writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");

const versions = JSON.parse(readFileSync("versions.json", "utf8"));
versions[targetVersion] = manifest.minAppVersion;
writeFileSync("versions.json", JSON.stringify(versions, null, 2) + "\n");

console.log(`Bumped to ${targetVersion} (minAppVersion: ${manifest.minAppVersion})`);
