import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const execFileAsync = promisify(execFile);
const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(currentFile), "..");
const bundleDir = path.resolve(rootDir, "bundle");
const productName = "miku-json2xlsx";
const sourceArchiveCandidates = [
  ".gitignore",
  "LICENSE",
  "README.md",
  "TODO.md",
  "docs",
  "package-lock.json",
  "package.json",
  "scripts",
  "src",
  "tests",
  "tsconfig.json",
  "vitest.config.ts"
];

async function pathExists(relativePath) {
  try {
    await fs.access(path.resolve(rootDir, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function createSourceArchive(outputPath) {
  const sources = [];
  for (const relativePath of sourceArchiveCandidates) {
    if (await pathExists(relativePath)) sources.push(relativePath);
  }
  await execFileAsync("tar", ["-czf", outputPath, ...sources], { cwd: rootDir });
}

await fs.mkdir(bundleDir, { recursive: true });

const cliBundle = path.resolve(bundleDir, `${productName}.mjs`);
const runtimeBundle = path.resolve(bundleDir, `${productName}-runtime.mjs`);
const sourceBundle = path.resolve(bundleDir, `${productName}-sources.tgz`);

await build({
  entryPoints: ["src/ts/cli-entry.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  outfile: cliBundle,
  banner: { js: "#!/usr/bin/env node" }
});
await fs.chmod(cliBundle, 0o755);

await build({
  entryPoints: ["src/ts/runtime.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  outfile: runtimeBundle
});

await createSourceArchive(sourceBundle);

console.log(`[build:bundle] generated ${path.relative(rootDir, cliBundle)}`);
console.log(`[build:bundle] generated ${path.relative(rootDir, runtimeBundle)}`);
console.log(`[build:bundle] generated ${path.relative(rootDir, sourceBundle)}`);
