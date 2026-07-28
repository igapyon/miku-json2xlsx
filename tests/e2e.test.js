import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  readZipCompressionMethods,
  readZipEntries,
  readXlsxSemantics,
  rowValues
} from "./helpers/xlsx-semantic-reader.js";

function runCli(args) {
  return spawnSync(process.execPath, ["scripts/miku-json2xlsx-cli.mjs", ...args], {
    encoding: "utf8"
  });
}

function convert(input, output) {
  return runCli([
    "convert",
    "--input",
    input,
    "--output",
    output,
    "--mapping",
    "tests/fixtures/mapping-e2e.json",
    "--result-format",
    "json"
  ]);
}

describe("end-to-end JSON to XLSX contract", () => {
  it("re-reads sheets, columns, rows, cell types, warnings, and parent-child links", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-e2e-"));
    const output = join(directory, "comprehensive.xlsx");
    const result = convert("tests/fixtures/e2e-comprehensive.json", output);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const payload = JSON.parse(result.stdout);
    expect(payload.diagnostics.map(({ code }) => code)).toEqual([
      "EXCEL_NUMBER_PRECISION_RISK",
      "EXCEL_FORMULA_INJECTION_PREVENTED",
      "CONVERSION_TYPE_COERCED"
    ]);
    expect(readZipCompressionMethods(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "xl/workbook.xml", compression: 8 }),
        expect.objectContaining({ path: "xl/worksheets/sheet1.xml", compression: 8 })
      ])
    );
    expect(readZipCompressionMethods(output).every(({ compression }) => compression === 8)).toBe(true);

    const workbook = readXlsxSemantics(output);
    expect(workbook.sheets.map(({ name }) => name)).toEqual(["README", "Records", "Tags", "Orders"]);
    const [readme, records, tags, orders] = workbook.sheets;
    expect(readme.rows.flatMap(rowValues)).toEqual(expect.arrayContaining([
      "Workbook Metadata",
      "e2e-comprehensive.json",
      "JSON",
      "Sheet Catalog",
      "Column Catalog",
      "Data Conventions",
      "parent-key",
      "array-order"
    ]));
    expect(rowValues(records.rows[0])).toEqual([
      "id",
      "name",
      "active",
      "created_at",
      "profile_age",
      "note",
      "record_id",
      "source_record"
    ]);
    expect(rowValues(records.rows[1])).toEqual([
      "9007199254740992",
      "=SUM(A1:A2)",
      true,
      "2026-07-25T12:00:00.000Z",
      30,
      null,
      1,
      1
    ]);
    expect(records.rows[1].map(({ type }) => type)).toEqual([
      "string",
      "string",
      "boolean",
      "datetime",
      "number",
      "blank",
      "number",
      "number"
    ]);
    expect(rowValues(records.rows[2])).toEqual([
      2,
      "42",
      false,
      "2026-07-26T01:02:03.000Z",
      null,
      "present",
      2,
      2
    ]);

    expect(tags.rows.map(rowValues)).toEqual([
      ["tag", "record_id", "tag_order", "source_record"],
      ["alpha", 1, 1, 1],
      ["beta", 1, 2, 1],
      ["gamma", 2, 1, 2]
    ]);
    expect(orders.rows.map(rowValues)).toEqual([
      ["order_id", "amount", "record_id", "order_order", "source_record"],
      ["A-1", 12.5, 1, 1, 1],
      ["B-1", 7, 2, 1, 2],
      ["B-2", 8.25, 2, 2, 2]
    ]);
    const entries = readZipEntries(output);
    expect(entries.get("xl/worksheets/sheet1.xml")).not.toContain("<f>");
    expect(entries.get("xl/worksheets/sheet2.xml")).not.toContain("<f>");
    expect([...entries.keys()].some((path) => path.includes("externalLink"))).toBe(false);
  });

  it("keeps streamed JSONL data sheets semantically equal to JSON array conversion", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-e2e-"));
    const jsonOutput = join(directory, "records-json.xlsx");
    const jsonlOutput = join(directory, "records-jsonl.xlsx");
    const json = convert("tests/fixtures/e2e-comprehensive.json", jsonOutput);
    const jsonl = convert("tests/fixtures/e2e-comprehensive.jsonl", jsonlOutput);

    expect(json.status).toBe(0);
    expect(jsonl.status).toBe(0);
    expect(JSON.parse(jsonl.stdout)).toMatchObject({
      inputMode: "streaming-jsonl",
      recordsProcessed: 2,
      rowsWritten: { Records: 2, Tags: 3, Orders: 3 }
    });
    const jsonWorkbook = readXlsxSemantics(jsonOutput);
    const jsonlWorkbook = readXlsxSemantics(jsonlOutput);
    expect(jsonlWorkbook.sheets.slice(1)).toEqual(jsonWorkbook.sheets.slice(1));
    expect(jsonlWorkbook.sheets[0].rows.flatMap(rowValues)).toContain("JSONL");
    expect(jsonWorkbook.sheets[0].rows.flatMap(rowValues)).toContain("JSON");
  });

  it("keeps the complete workbook byte-identical for the same source and metadata", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-e2e-"));
    const firstOutput = join(directory, "first.xlsx");
    const secondOutput = join(directory, "second.xlsx");

    expect(convert("tests/fixtures/e2e-comprehensive.json", firstOutput).status).toBe(0);
    expect(convert("tests/fixtures/e2e-comprehensive.json", secondOutput).status).toBe(0);
    expect(readFileSync(secondOutput)).toEqual(readFileSync(firstOutput));
  });

  it("converts a single JSON object into one root row and empty child sheets", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-e2e-"));
    const output = join(directory, "single.xlsx");
    const result = convert("tests/fixtures/e2e-single-object.json", output);

    expect(result.status).toBe(0);
    const workbook = readXlsxSemantics(output);
    expect(workbook.sheets.map(({ rows }) => rows.length)).toEqual([52, 2, 1, 1]);
    expect(rowValues(workbook.sheets[1].rows[1])).toEqual([
      3,
      "single",
      true,
      "2026-07-27T00:00:00.000Z",
      25,
      "one object",
      1,
      1
    ]);
  });

  it("keeps the documented type-error example atomic and machine-readable", () => {
    const directory = mkdtempSync(join(tmpdir(), "miku-json2xlsx-e2e-"));
    const output = join(directory, "should-not-exist.xlsx");
    const result = convert("tests/fixtures/e2e-type-error.jsonl", output);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "failure",
      command: "convert",
      diagnostics: [{
        code: "CONVERSION_TYPE_MISMATCH",
        severity: "error",
        source: { line: 1, recordNumber: 1, jsonPath: "$.id" }
      }],
      artifacts: []
    });
    expect(() => readFileSync(output)).toThrow();
  });
});
