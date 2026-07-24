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

console.log("[smoke:bundle] --help, --version, convert contract, and inspect passed");
