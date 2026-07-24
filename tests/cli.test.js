import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { runCliMain } from "../dist/cli.js";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function runCli(args) {
  return spawnSync(process.execPath, ["scripts/miku-json2xlsx-cli.mjs", ...args], {
    encoding: "utf8"
  });
}

describe("miku-json2xlsx CLI scaffold", () => {
  it("prints the package version without an input file", () => {
    const result = runCli(["--version"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`miku-json2xlsx ${packageJson.version}\n`);
    expect(result.stderr).toBe("");
  });

  it("prints an agent-readable current runtime contract", () => {
    const result = runCli(["--help"]);

    expect(result.status).toBe(0);
    for (const section of [
      "Usage:",
      "Description:",
      "Default behavior:",
      "Inputs:",
      "Outputs:",
      "Generated artifacts:",
      "Overwrite behavior:",
      "Machine-readable output contract:",
      "Diagnostics / warnings:",
      "Exit codes:",
      "Options:",
      "Examples:",
      "References:"
    ]) {
      expect(result.stdout).toContain(section);
    }
    expect(result.stdout).toContain("CONVERSION_NOT_IMPLEMENTED");
    expect(result.stdout).toContain("--input <path|->");
  });

  it("rejects an empty invocation as invalid usage", () => {
    const result = runCli([]);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("No command was provided.");
  });

  it("rejects metadata options mixed with other arguments", () => {
    const result = runCli(["sample.json", "--version"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Use --help or --version without other arguments.");
  });

  it("accepts the minimum convert contract and reports the expected unimplemented failure", () => {
    const result = runCli([
      "convert",
      "--input",
      "records.json",
      "--output",
      "records.xlsx",
      "--mapping",
      "mapping.json"
    ]);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("error: [CONVERSION_NOT_IMPLEMENTED]");
  });

  it("writes one structured result to stdout in JSON mode", () => {
    const result = runCli([
      "convert",
      "--input",
      "-",
      "--output",
      "records.xlsx",
      "--mapping",
      "mapping.json",
      "--overwrite",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      status: "failure",
      command: "convert",
      diagnostics: [
        {
          code: "CONVERSION_NOT_IMPLEMENTED",
          message: "The convert command contract is available, but XLSX generation is not implemented yet.",
          severity: "error",
          source: {
            input: "-"
          }
        }
      ],
      artifacts: []
    });
  });

  it("rejects missing options and binary stdout as invalid usage", () => {
    const missing = runCli(["convert", "--input", "records.json"]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain("Missing required option: --output");

    const binaryStdout = runCli([
      "convert",
      "--input",
      "records.json",
      "--output",
      "-",
      "--mapping",
      "mapping.json"
    ]);
    expect(binaryStdout.status).toBe(2);
    expect(binaryStdout.stderr).toContain("--output must be a file path");
  });

  it("maps an unexpected runtime error to exit code 3", async () => {
    const stderr = [];
    const status = await runCliMain(["--version"], {
      stdout: {
        write() {
          throw new Error("simulated output failure");
        }
      },
      stderr: {
        write(value) {
          stderr.push(String(value));
          return true;
        }
      }
    });

    expect(status).toBe(3);
    expect(stderr.join("")).toContain("simulated output failure");
  });
});
