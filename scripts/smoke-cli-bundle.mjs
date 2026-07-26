import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const cliBundle = path.resolve("bundle/miku-json2xlsx.mjs");

for (const args of [["--help"], ["--version"]]) {
  const result = spawnSync(process.execPath, [cliBundle, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`CLI bundle smoke failed for ${args.join(" ")}: ${result.stderr}`);
  }
  if (args[0] === "--help" && ![
    "Minimal mapping v1:",
    "Convert options:",
    "Inspect options:",
    "https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/mapping-schema.md"
  ].every((token) => result.stdout.includes(token))) {
    throw new Error("CLI bundle help is missing the standalone agent contract.");
  }
}

const outputPath = path.join(mkdtempSync(path.join(tmpdir(), "miku-json2xlsx-bundle-")), "records.xlsx");
const convertResult = spawnSync(
  process.execPath,
  [
    cliBundle,
    "convert",
    "--input",
    "tests/fixtures/flat-records.json",
    "--output",
    outputPath,
    "--mapping",
    "tests/fixtures/mapping-flat.json",
    "--result-format",
    "json"
  ],
  { encoding: "utf8" }
);
if (convertResult.status !== 0) {
  throw new Error(`CLI bundle convert returned ${convertResult.status}: ${convertResult.stderr}`);
}
const convertPayload = JSON.parse(convertResult.stdout);
if (
  convertPayload.status !== "success" ||
  convertPayload.artifacts?.[0]?.path !== outputPath
) {
  throw new Error("CLI bundle convert returned an unexpected result.");
}
if (!readFileSync(outputPath).includes(Buffer.from("README"))) {
  throw new Error("CLI bundle convert did not generate the README cover sheet.");
}

const inspectResult = spawnSync(
  process.execPath,
  [cliBundle, "inspect", "--input", "-", "--input-format", "json", "--result-format", "json"],
  { encoding: "utf8", input: '{"smoke":true}' }
);
if (inspectResult.status !== 0) {
  throw new Error(`CLI bundle inspect returned ${inspectResult.status}: ${inspectResult.stderr}`);
}
const inspectPayload = JSON.parse(inspectResult.stdout);
if (
  inspectPayload.status !== "success" ||
  inspectPayload.inspection?.paths?.some((path) => path.path === "$.smoke") !== true
) {
  throw new Error("CLI bundle inspect returned an unexpected result.");
}

console.log("[smoke:bundle] --help, --version, convert, and inspect passed");
