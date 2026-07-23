import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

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
      "References:"
    ]) {
      expect(result.stdout).toContain(section);
    }
    expect(result.stdout).toContain("Conversion and inspection commands are not");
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
});
