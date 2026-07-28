import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { runCliMain } from "../dist/cli.js";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function runCli(args, options = {}) {
  return spawnSync(process.execPath, ["scripts/miku-json2xlsx-cli.mjs", ...args], {
    encoding: "utf8",
    ...options
  });
}

function readZipEntries(path) {
  const data = readFileSync(path);
  const entries = new Map();
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const compression = data.readUInt16LE(offset + 8);
    const compressedSize = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const extraLength = data.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const compressed = data.subarray(dataStart, dataStart + compressedSize);
    const content = compression === 0
      ? compressed
      : compression === 8
        ? inflateRawSync(compressed)
        : undefined;
    if (!content) throw new Error(`Unsupported ZIP compression method: ${compression}`);
    entries.set(data.subarray(nameStart, nameStart + nameLength).toString("utf8"), content);
    offset = dataStart + compressedSize;
  }
  return entries;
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
      "Recommended agent workflow:",
      "Default behavior:",
      "Inputs:",
      "Outputs:",
      "Generated artifacts:",
      "Overwrite behavior:",
      "Machine-readable output contract:",
      "Diagnostics / warnings:",
      "Scope boundaries:",
      "Exit codes:",
      "Minimal mapping v1:",
      "Convert options:",
      "Inspect options:",
      "Validate-mapping options:",
      "Examples:",
      "References:"
    ]) {
      expect(result.stdout).toContain(section);
    }
    expect(result.stdout).toContain("self-describing README cover");
    expect(result.stdout).toContain("--input <path|->");
    expect(result.stdout).toContain("status=success and exit code 0");
    expect(result.stdout).toContain("https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/agent-json-contract.md");
    expect(result.stdout).toContain('"schemaVersion": 1');
    expect(result.stdout).not.toContain("--auto-mapping");
    expect(result.stdout).toContain("--mapping-output <path>");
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

  it("converts flat records into a typed XLSX workbook", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "records.xlsx");
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/flat-records.json",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      status: "success",
      command: "convert",
      diagnostics: [],
      artifacts: [{ kind: "xlsx", path: output }],
      mappingMode: "explicit"
    });
    const entries = readZipEntries(output);
    expect([...entries.keys()]).toEqual([...entries.keys()].sort());
    expect(entries.has("[Content_Types].xml")).toBe(true);
    const workbook = entries.get("xl/workbook.xml").toString("utf8");
    expect(workbook).toContain('<sheet name="README" sheetId="1" r:id="rId1"/>');
    expect(workbook).toContain('<sheet name="Records" sheetId="2" r:id="rId2"/>');
    const cover = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
    expect(cover).toContain(">Workbook Metadata</t>");
    expect(cover).toContain(">flat-records.json</t>");
    expect(cover).toContain(">mapping-flat.json</t>");
    expect(cover).toContain(`>${packageJson.version}</t>`);
    expect(cover).not.toContain(process.cwd());
    const sheet = entries.get("xl/worksheets/sheet2.xml").toString("utf8");
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="2">');
    expect(sheet).toContain('<c r="A2"><v>1</v></c>');
    expect(sheet).toContain('<c r="B2" t="inlineStr">');
    expect(sheet).toContain('<c r="C2" t="b"><v>1</v></c>');
    expect(sheet).toContain('<c r="D2" s="1"><v>');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('<autoFilter ref="A1:F3"/>');
  });

  it("automatically maps a complete JSONL scan before streaming conversion", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-auto-"));
    const output = join(directory, "auto.xlsx");
    const mappingOutput = join(directory, "generated-mapping.json");
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/auto-records.jsonl",
      "--output",
      output,
      "--mapping-output",
      mappingOutput,
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      command: "convert",
      mappingMode: "auto",
      inputMode: "streaming-jsonl",
      recordsProcessed: 2,
      rowsWritten: { Records: 2 },
      diagnostics: [],
      artifacts: [
        { kind: "xlsx", path: output },
        { kind: "mapping", path: mappingOutput }
      ]
    });
    const mappingText = readFileSync(mappingOutput, "utf8");
    expect(mappingText.endsWith("\n")).toBe(true);
    expect(mappingText).toContain('\n  "schemaVersion": 1,\n');
    expect(JSON.parse(mappingText).sheets[0].columns).toEqual([
      { name: "id", sourcePath: "$.id", type: "number" },
      { name: "payload", sourcePath: "$.payload", type: "json" },
      { name: "payload.amount", sourcePath: "$.payload.amount", type: "number" },
      { name: "payload.customer", sourcePath: "$.payload.customer", type: "string" }
    ]);
    const entries = readZipEntries(output);
    const cover = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
    expect(cover).toContain(">generated-mapping.json</t>");
    expect(cover).toContain(">$.payload.amount</t>");
    const records = entries.get("xl/worksheets/sheet2.xml").toString("utf8");
    expect(records).toContain(">payload</t>");
    expect(records).toContain(">payload.amount</t>");
    expect(records).toContain(">payload.customer</t>");
    expect(records).toContain('>{&quot;customer&quot;:&quot;Alice&quot;}</t>');
    expect(records).toContain('<c r="C3"><v>1200</v></c>');
  });

  it("automatically maps a buffered JSON file", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-auto-"));
    const output = join(directory, "auto-json.xlsx");
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/flat-records.json",
      "--output",
      output,
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      mappingMode: "auto",
      diagnostics: []
    });
    expect(readZipEntries(output).get("xl/worksheets/sheet2.xml").toString("utf8"))
      .toContain(">createdAt</t>");
  });

  it("streams large JSONL with bounded progress output and reports row counts", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-stream-"));
    const output = join(directory, "large.xlsx");
    const input = Array.from({ length: 5_000 }, (_, index) => JSON.stringify({
      id: index + 1,
      name: `record-${index + 1}`,
      active: index % 2 === 0,
      createdAt: "2026-07-25T12:00:00.000Z"
    })).join("\n");
    const result = runCli([
      "convert",
      "--input",
      "-",
      "--input-format",
      "jsonl",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--progress-interval",
      "2000",
      "--result-format",
      "json"
    ], { input });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe(
      "progress: 2000 records processed\nprogress: 4000 records processed\n"
    );
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      inputMode: "streaming-jsonl",
      recordsProcessed: 5_000,
      rowsWritten: { Records: 5_000 },
      diagnostics: []
    });
    const entries = readZipEntries(output);
    const cover = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
    expect(cover).toContain(">stdin</t>");
    expect(cover).toContain(">JSONL</t>");
    const sheet = entries.get("xl/worksheets/sheet2.xml").toString("utf8");
    expect(sheet).toContain('<dimension ref="A1:F5001"/>');
    expect(sheet).toContain('<c r="A5001"><v>5000</v></c>');
  });

  it("produces equivalent data sheets for buffered JSON and streamed JSONL", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-stream-"));
    const bufferedOutput = join(directory, "buffered.xlsx");
    const streamedOutput = join(directory, "streamed.xlsx");
    const buffered = runCli([
      "convert",
      "--input",
      "tests/fixtures/flat-records.json",
      "--output",
      bufferedOutput,
      "--mapping",
      "tests/fixtures/mapping-flat.json"
    ]);
    const jsonl = JSON.parse(readFileSync("tests/fixtures/flat-records.json", "utf8"))
      .map(JSON.stringify)
      .join("\n");
    const streamed = runCli([
      "convert",
      "--input",
      "-",
      "--input-format",
      "jsonl",
      "--output",
      streamedOutput,
      "--mapping",
      "tests/fixtures/mapping-flat.json"
    ], { input: jsonl });

    expect(buffered.status).toBe(0);
    expect(streamed.status).toBe(0);
    const bufferedEntries = readZipEntries(bufferedOutput);
    const streamedEntries = readZipEntries(streamedOutput);
    expect(streamedEntries.get("xl/worksheets/sheet2.xml")).toEqual(
      bufferedEntries.get("xl/worksheets/sheet2.xml")
    );
    expect(streamedEntries.get("xl/worksheets/sheet1.xml").toString("utf8")).toContain(">JSONL</t>");
    expect(bufferedEntries.get("xl/worksheets/sheet1.xml").toString("utf8")).toContain(">JSON</t>");
  });

  it("warns for an unknown streamed path instead of silently dropping it", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-stream-"));
    const output = join(directory, "unknown.xlsx");
    const input = [
      { id: 1, name: "one", active: true, createdAt: "2026-07-25T12:00:00.000Z" },
      { id: 2, name: "two", active: false, createdAt: "2026-07-25T12:00:00.000Z", surprise: "new" }
    ].map(JSON.stringify).join("\n");
    const result = runCli([
      "convert",
      "--input",
      "-",
      "--input-format",
      "jsonl",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--result-format",
      "json"
    ], { input });

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      diagnostics: [{
        code: "STREAM_UNKNOWN_PATH",
        severity: "warning",
        source: { recordNumber: 2, line: 2, jsonPath: "$.surprise" }
      }]
    });
  });

  it("stops a streamed conversion when a later record violates the mapped type", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-stream-"));
    const output = join(directory, "type-error.xlsx");
    const input = [
      { id: 1, name: "one", active: true, createdAt: "2026-07-25T12:00:00.000Z" },
      { id: "wrong", name: "two", active: false, createdAt: "2026-07-25T12:00:00.000Z" },
      { id: 3, name: "three", active: true, createdAt: "2026-07-25T12:00:00.000Z" }
    ].map(JSON.stringify).join("\n");
    const result = runCli([
      "convert",
      "--input",
      "-",
      "--input-format",
      "jsonl",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--result-format",
      "json"
    ], { input });

    expect(result.status).toBe(1);
    expect(existsSync(output)).toBe(false);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "failure",
      inputMode: "streaming-jsonl",
      recordsProcessed: 2,
      diagnostics: [{
        code: "CONVERSION_TYPE_MISMATCH",
        source: { recordNumber: 2, line: 2, jsonPath: "$.id" }
      }]
    });
  });

  it("flattens nested objects and expands child arrays into linked sheets", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "nested.xlsx");
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/nested-records.json",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-nested.json",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    const entries = readZipEntries(output);
    const workbook = entries.get("xl/workbook.xml").toString("utf8");
    expect(workbook).toContain('<sheet name="README" sheetId="1" r:id="rId1"/>');
    expect(workbook).toContain('<sheet name="Records" sheetId="2" r:id="rId2"/>');
    expect(workbook).toContain('<sheet name="Tags" sheetId="3" r:id="rId3"/>');
    expect(workbook).toContain('<sheet name="Orders" sheetId="4" r:id="rId4"/>');

    const cover = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
    expect(cover).toContain(">parent-key</t>");
    expect(cover).toContain(">array-order</t>");
    const root = entries.get("xl/worksheets/sheet2.xml").toString("utf8");
    expect(root).toContain('<c r="C2"><v>30</v></c>');
    expect(root).toContain('<c r="C3"><v>41</v></c>');

    const tags = entries.get("xl/worksheets/sheet3.xml").toString("utf8");
    expect(tags).toContain('<dimension ref="A1:D4"/>');
    expect(tags).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">alpha</t>');
    expect(tags).toContain('<c r="B2"><v>1</v></c>');
    expect(tags).toContain('<c r="C3"><v>2</v></c>');
    expect(tags).toContain('<c r="B4"><v>2</v></c>');

    const orders = entries.get("xl/worksheets/sheet4.xml").toString("utf8");
    expect(orders).toContain('<dimension ref="A1:E3"/>');
    expect(orders).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">A-1</t>');
    expect(orders).toContain('<c r="B2"><v>2</v></c>');
    expect(orders).toContain('<c r="C3"><v>1</v></c>');
    expect(orders).toContain('<c r="D3"><v>2</v></c>');
  });

  it("reports a mapped child path that is not an array", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "invalid-child.xlsx");
    const result = runCli(
      [
        "convert",
        "--input",
        "-",
        "--output",
        output,
        "--mapping",
        "tests/fixtures/mapping-nested.json",
        "--result-format",
        "json"
      ],
      {
        input: JSON.stringify({
          id: 1,
          name: "Alice",
          profile: { age: 30 },
          tags: "not-an-array",
          orders: []
        })
      }
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "failure",
      diagnostics: [
        {
          code: "CONVERSION_CHILD_ARRAY_REQUIRED",
          source: { recordNumber: 1, jsonPath: "$.tags[]" }
        }
      ]
    });
  });

  it("reports precision, type coercion, and formula-injection warnings without losing the artifact", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "warnings.xlsx");
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/warning-records.json",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.status).toBe("success");
    expect(payload.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      "EXCEL_NUMBER_PRECISION_RISK",
      "EXCEL_FORMULA_INJECTION_PREVENTED",
      "CONVERSION_TYPE_COERCED"
    ]);
    expect(payload.diagnostics[0].source).toMatchObject({
      recordNumber: 1,
      jsonPath: "$.id",
      sheet: "Records",
      column: "id"
    });
    const sheet = readZipEntries(output).get("xl/worksheets/sheet2.xml").toString("utf8");
    expect(sheet).toContain('<c r="A2" t="inlineStr">');
    expect(sheet).toContain('>9007199254740992</t>');
    expect(sheet).toContain('<c r="B2" t="inlineStr">');
    expect(sheet).toContain('>=SUM(A1:A2)</t>');
    expect(sheet).not.toContain("<f>");

    const textResult = runCli([
      "convert",
      "--input",
      "tests/fixtures/warning-records.json",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--overwrite"
    ]);
    expect(textResult.status).toBe(0);
    expect(textResult.stderr).toContain("warning: [EXCEL_FORMULA_INJECTION_PREVENTED]");
    expect(textResult.stdout).toContain("Wrote XLSX:");
  });

  it("stops before writing text beyond Excel's cell limit", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "too-long.xlsx");
    const result = runCli(
      [
        "convert",
        "--input",
        "-",
        "--output",
        output,
        "--mapping",
        "tests/fixtures/mapping-flat.json",
        "--result-format",
        "json"
      ],
      {
        input: JSON.stringify({
          id: 1,
          name: "x".repeat(32_768),
          active: true,
          createdAt: "2026-07-25T12:00:00.000Z"
        })
      }
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "failure",
      diagnostics: [{ code: "EXCEL_CELL_TEXT_LIMIT", source: { sheet: "Records", column: "name" } }]
    });
    expect(existsSync(output)).toBe(false);
  });

  it("protects an existing output unless --overwrite is specified", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-"));
    const output = join(directory, "records.xlsx");
    const first = runCli(["convert", "--input", "tests/fixtures/flat-records.json", "--output", output, "--mapping", "tests/fixtures/mapping-flat.json"]);
    expect(first.status).toBe(0);
    const result = runCli([
      "convert",
      "--input",
      "tests/fixtures/flat-records.json",
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({ status: "failure", diagnostics: [{ code: "OUTPUT_EXISTS" }] });
  });

  it("protects and overwrites an optional generated mapping artifact with the XLSX", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-auto-output-"));
    const output = join(directory, "records.xlsx");
    const secondOutput = join(directory, "records-second.xlsx");
    const mappingOutput = join(directory, "generated-mapping.json");
    const first = runCli([
      "convert",
      "--input",
      "tests/fixtures/auto-records.jsonl",
      "--output",
      output,
      "--mapping-output",
      mappingOutput
    ]);
    expect(first.status).toBe(0);

    const protectedResult = runCli([
      "convert",
      "--input",
      "tests/fixtures/auto-records.jsonl",
      "--output",
      secondOutput,
      "--mapping-output",
      mappingOutput,
      "--result-format",
      "json"
    ]);
    expect(protectedResult.status).toBe(1);
    expect(existsSync(secondOutput)).toBe(false);
    expect(JSON.parse(protectedResult.stdout)).toMatchObject({
      diagnostics: [{ code: "OUTPUT_EXISTS", source: { input: mappingOutput } }]
    });

    const overwritten = runCli([
      "convert",
      "--input",
      "tests/fixtures/auto-records.jsonl",
      "--output",
      output,
      "--mapping-output",
      mappingOutput,
      "--overwrite",
      "--result-format",
      "json"
    ]);
    expect(overwritten.status).toBe(0);
    expect(JSON.parse(overwritten.stdout).artifacts).toEqual([
      { kind: "xlsx", path: output },
      { kind: "mapping", path: mappingOutput }
    ]);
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

  it("inspects a JSON file in stable machine-readable form", () => {
    const result = runCli([
      "inspect",
      "--input",
      "tests/fixtures/inspect-records.json",
      "--result-format",
      "json"
    ]);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: 1,
      status: "success",
      command: "inspect",
      source: "tests/fixtures/inspect-records.json",
      diagnostics: [],
      inspection: {
        schemaVersion: 1,
        recordCount: 2,
        inspectedRecordCount: 2,
        scope: { mode: "full", maxRecords: 1000 }
      }
    });
    const name = payload.inspection.paths.find((path) => path.path === "$.name");
    expect(name.types).toEqual([
      { type: "number", count: 1 },
      { type: "string", count: 1 }
    ]);
  });

  it("supports stdin, text output, and an explicit sampling limit", () => {
    const result = runCli(
      ["inspect", "--input", "-", "--input-format", "jsonl", "--max-records", "1"],
      { input: '{"id":1}\n{"id":2}\n' }
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Records: 2 total, 1 inspected (sampled)");
    expect(result.stdout).toContain("- $.id:");
    expect(result.stderr).toBe("");
  });

  it("returns a structured malformed-input diagnostic", () => {
    const result = runCli(
      ["inspect", "--input", "-", "--input-format", "jsonl", "--result-format", "json"],
      { input: '{"id":1}\n{"id":}\n' }
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: "failure",
      command: "inspect",
      diagnostics: [
        {
          code: "INPUT_PARSE_ERROR",
          severity: "error",
          source: { input: "stdin", line: 2 }
        }
      ]
    });
  });

  it("rejects invalid inspect limits as usage errors", () => {
    const result = runCli(["inspect", "--input", "records.json", "--max-records", "0"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--max-records must be a positive safe integer");

    const tooManySamples = runCli([
      "inspect",
      "--input",
      "records.json",
      "--sample-values",
      "21"
    ]);
    expect(tooManySamples.status).toBe(2);
    expect(tooManySamples.stderr).toContain("no greater than 20");
  });

  it("validates mapping files without starting conversion", () => {
    const valid = runCli(["validate-mapping", "--mapping", "tests/fixtures/mapping-valid.json", "--result-format", "json"]);
    expect(valid.status).toBe(0);
    expect(valid.stderr).toBe("");
    expect(JSON.parse(valid.stdout)).toMatchObject({
      schemaVersion: 1,
      status: "success",
      command: "validate-mapping",
      mapping: { sheets: [{ name: "Records" }, { name: "Tags" }] }
    });

    const missing = runCli(["validate-mapping", "--mapping", "tests/fixtures/not-found.json", "--result-format", "json"]);
    expect(missing.status).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      status: "failure",
      command: "validate-mapping",
      diagnostics: [{ code: "MAPPING_READ_ERROR", source: { input: "tests/fixtures/not-found.json" } }]
    });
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
