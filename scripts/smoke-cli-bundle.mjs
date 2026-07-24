import { spawnSync } from "node:child_process";
import path from "node:path";

const cliBundle = path.resolve("bundle/miku-json2xlsx.mjs");

for (const args of [["--help"], ["--version"]]) {
  const result = spawnSync(process.execPath, [cliBundle, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`CLI bundle smoke failed for ${args.join(" ")}: ${result.stderr}`);
  }
}

const convertResult = spawnSync(
  process.execPath,
  [
    cliBundle,
    "convert",
    "--input",
    "records.json",
    "--output",
    "records.xlsx",
    "--mapping",
    "mapping.json",
    "--result-format",
    "json"
  ],
  { encoding: "utf8" }
);
if (convertResult.status !== 1) {
  throw new Error(`CLI bundle convert contract returned ${convertResult.status}: ${convertResult.stderr}`);
}
const convertPayload = JSON.parse(convertResult.stdout);
if (
  convertPayload.status !== "failure" ||
  convertPayload.diagnostics?.[0]?.code !== "CONVERSION_NOT_IMPLEMENTED"
) {
  throw new Error("CLI bundle convert contract returned an unexpected result.");
}

console.log("[smoke:bundle] --help, --version, and convert contract passed");
