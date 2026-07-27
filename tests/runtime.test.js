import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  convertRecordsToXlsx,
  generateAutoMapping,
  getProductInfo,
  InputParseError,
  inspectRecords,
  productName,
  productVersion,
  parseAndValidateMapping,
  readRecords,
  readRecordsFromFile,
  readRecordsFromStdin,
  readJsonlRecordsFromStream
} from "../dist/runtime.js";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("runtime metadata", () => {
  it("stays aligned with package metadata", () => {
    expect(productName).toBe("miku-json2xlsx");
    expect(productVersion).toBe(packageJson.version);
    expect(getProductInfo()).toEqual({
      name: "miku-json2xlsx",
      version: packageJson.version,
      runtimeApiVersion: 1
    });
  });
});

describe("record input", () => {
  it("reads a JSON array and a single JSON object as ordered records", () => {
    expect(readRecords('[{"id": 1}, {"id": 2}]', { sourceName: "records.json" })).toEqual([
      { recordNumber: 1, inputLine: 1, value: { id: 1 } },
      { recordNumber: 2, inputLine: 1, value: { id: 2 } }
    ]);
    expect(readRecords('{"id": 3}', { sourceName: "record.json" })).toEqual([
      { recordNumber: 1, inputLine: 1, value: { id: 3 } }
    ]);
  });

  it("reads JSONL, skips blank lines, and retains physical input lines", () => {
    expect(readRecords('\n{"id": 1}\n\n{"id": 2}\n', { sourceName: "records.jsonl" })).toEqual([
      { recordNumber: 1, inputLine: 2, value: { id: 1 } },
      { recordNumber: 2, inputLine: 4, value: { id: 2 } }
    ]);
  });

  it("supports file and stdin input through the same parser", async () => {
    const fixture = new URL("./fixtures/records.jsonl", import.meta.url);
    await expect(readRecordsFromFile(fixture.pathname)).resolves.toEqual([
      { recordNumber: 1, inputLine: 1, value: { source: "file" } }
    ]);
    await expect(readRecordsFromStdin([Buffer.from('{"source":"stdin"}\n{"source":"stdin"}\n')])).resolves.toEqual([
      { recordNumber: 1, inputLine: 1, value: { source: "stdin" } },
      { recordNumber: 2, inputLine: 2, value: { source: "stdin" } }
    ]);
  });

  it("reports the source and line for malformed input", () => {
    expect(() => readRecords('{"id": 1}\n{"id": }', { sourceName: "broken.jsonl", format: "jsonl" })).toThrow(
      "broken.jsonl:2:"
    );
    expect(() => readRecords("[", { sourceName: "broken.json" })).toThrow(InputParseError);
  });

  it("iterates JSONL across chunk boundaries without retaining an input array", async () => {
    const records = [];
    for await (const record of readJsonlRecordsFromStream(
      [Buffer.from('{"id":1}\n{"i'), Buffer.from('d":2}\n\n{"id":3}\n')],
      "chunked.jsonl"
    )) {
      records.push(record);
    }
    expect(records).toEqual([
      { recordNumber: 1, inputLine: 1, value: { id: 1 } },
      { recordNumber: 2, inputLine: 2, value: { id: 2 } },
      { recordNumber: 3, inputLine: 4, value: { id: 3 } }
    ]);
  });
});

describe("record inspection", () => {
  const records = readRecords(
    JSON.stringify([
      {
        id: 1,
        name: "Alice",
        active: true,
        profile: { age: 30 },
        tags: ["alpha", "beta"],
        note: null,
        payload: "x".repeat(300)
      },
      {
        id: 2,
        name: 42,
        profile: {},
        tags: [null, { code: "x" }],
        extra: "present"
      }
    ]),
    { sourceName: "inspect.json" }
  );

  it("summarizes missing, null, mixed types, nesting, and array elements deterministically", () => {
    const report = inspectRecords(records);
    const paths = Object.fromEntries(report.paths.map((path) => [path.path, path]));

    expect(report).toMatchObject({
      schemaVersion: 1,
      recordCount: 2,
      inspectedRecordCount: 2,
      scope: { mode: "full", maxRecords: 1000 }
    });
    expect(paths["$.active"]).toMatchObject({
      occurrenceCount: 1,
      missingCount: 1,
      valueCount: 1,
      nullCount: 0,
      types: [{ type: "boolean", count: 1 }]
    });
    expect(paths["$.note"]).toMatchObject({
      occurrenceCount: 1,
      missingCount: 1,
      nullCount: 1,
      types: [{ type: "null", count: 1 }]
    });
    expect(paths["$.name"].types).toEqual([
      { type: "number", count: 1 },
      { type: "string", count: 1 }
    ]);
    expect(paths["$.profile.age"].missingCount).toBe(1);
    expect(paths["$.tags"].arrayElementTypes).toEqual([
      { type: "null", count: 1 },
      { type: "string", count: 2 },
      { type: "object", count: 1 }
    ]);
    expect(paths["$.tags[]"]).toMatchObject({
      occurrenceCount: 2,
      missingCount: 0,
      valueCount: 4
    });
    expect(paths["$.tags[].code"].missingCount).toBe(1);
    expect(paths["$.payload"].samples[0].length).toBeLessThanOrEqual(160);
    expect(paths["$.payload"].samples[0].endsWith("…")).toBe(true);
    expect(report.paths.map((path) => path.path)).toEqual(
      [...report.paths.map((path) => path.path)].sort()
    );
  });

  it("reports sampled scope and bounds representative values", () => {
    const report = inspectRecords(records, {
      maxRecords: 1,
      maxSamplesPerPath: 1,
      maxSampleLength: 24
    });

    expect(report).toMatchObject({
      recordCount: 2,
      inspectedRecordCount: 1,
      scope: { mode: "sampled", maxRecords: 1 }
    });
    expect(report.paths.every((path) => path.samples.length <= 1)).toBe(true);
    expect(report.paths.flatMap((path) => path.samples).every((sample) => sample.length <= 24)).toBe(true);
  });
});

describe("mapping validation", () => {
  it("generates a deterministic root mapping with object preservation and leaf columns", async () => {
    const result = await generateAutoMapping(readRecords(JSON.stringify([
      { id: 1, payload: { customer: "Alice" } },
      { id: 2, payload: { amount: 1200, customer: "Bob" } }
    ])));

    expect(result).toEqual({
      status: "success",
      diagnostics: [],
      recordsScanned: 2,
      mapping: {
        schemaVersion: 1,
        sheets: [{
          name: "Records",
          kind: "root",
          sourcePath: "$",
          recordIdColumn: "record_id",
          sourceRecordColumn: "source_record",
          columns: [
            { name: "id", sourcePath: "$.id", type: "number" },
            { name: "payload", sourcePath: "$.payload", type: "json" },
            { name: "payload.amount", sourcePath: "$.payload.amount", type: "number" },
            { name: "payload.customer", sourcePath: "$.payload.customer", type: "string" }
          ]
        }]
      }
    });
  });

  it("rejects records and property names mapping v1 cannot represent automatically", async () => {
    await expect(generateAutoMapping(readRecords("[1]"))).resolves.toMatchObject({
      status: "failure",
      diagnostics: [{ code: "AUTO_MAPPING_RECORD_OBJECT_REQUIRED" }]
    });
    await expect(generateAutoMapping(readRecords('[{"not-supported":1}]'))).resolves.toMatchObject({
      status: "failure",
      diagnostics: [{ code: "AUTO_MAPPING_UNSUPPORTED_PROPERTY_NAME", source: { jsonPath: "$.not-supported" } }]
    });
  });

  it("validates a deterministic root and child sheet mapping", () => {
    const mapping = JSON.parse(readFileSync(new URL("./fixtures/mapping-valid.json", import.meta.url), "utf8"));
    const result = parseAndValidateMapping(JSON.stringify(mapping));
    expect(result).toMatchObject({
      status: "success",
      diagnostics: [],
      mapping: { schemaVersion: 1 }
    });
    expect(result.mapping?.sheets[0]).toMatchObject({
      name: "Records",
      kind: "root",
      columns: expect.arrayContaining([expect.objectContaining({ name: "id", type: "number" })])
    });
    expect(result.mapping?.sheets[1]).toMatchObject({
      name: "Tags",
      kind: "child",
      parentSheet: "Records",
      childOrderColumn: "tag_order"
    });
  });

  it("reports mapping locations for invalid schema details", () => {
    const result = parseAndValidateMapping(
      JSON.stringify({
        schemaVersion: 2,
        extra: true,
        sheets: [
          {
            name: "Records",
            kind: "root",
            sourcePath: "$",
            recordIdColumn: "id",
            sourceRecordColumn: "id",
            columns: [{ name: "id", sourcePath: "id", type: "decimal" }]
          }
        ]
      })
    );
    expect(result.status).toBe("failure");
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "MAPPING_UNSUPPORTED_SCHEMA_VERSION", source: { jsonPath: "$.schemaVersion" } }),
        expect.objectContaining({ code: "MAPPING_UNKNOWN_PROPERTY", source: { jsonPath: "$.extra" } }),
        expect.objectContaining({ code: "MAPPING_INVALID_JSON_PATH", source: { jsonPath: "$.sheets[0].columns[0].sourcePath" } }),
        expect.objectContaining({ code: "MAPPING_INVALID_COLUMN_TYPE", source: { jsonPath: "$.sheets[0].columns[0].type" } }),
        expect.objectContaining({ code: "MAPPING_COLUMN_NAME_COLLISION" })
      ])
    );
  });

  it("reserves README for the generated workbook cover", () => {
    const mapping = JSON.parse(readFileSync(new URL("./fixtures/mapping-flat.json", import.meta.url), "utf8"));
    mapping.sheets[0].name = "readme";
    const result = parseAndValidateMapping(JSON.stringify(mapping));
    expect(result).toMatchObject({
      status: "failure",
      diagnostics: [
        expect.objectContaining({
          code: "MAPPING_RESERVED_SHEET_NAME",
          source: { jsonPath: "$.sheets[0].name" }
        })
      ]
    });
  });

  it("rejects Excel-invalid and case-insensitively duplicated sheet names", () => {
    const result = parseAndValidateMapping(
      JSON.stringify({
        schemaVersion: 1,
        sheets: [
          {
            name: "Records",
            kind: "root",
            sourcePath: "$",
            recordIdColumn: "record_id",
            sourceRecordColumn: "source_record",
            columns: [{ name: "id", sourcePath: "$.id", type: "number" }]
          },
          {
            name: "records",
            kind: "child",
            sourcePath: "$.items[]",
            parentSheet: "Records",
            parentIdColumn: "parent_id",
            childOrderColumn: "child_order",
            sourceRecordColumn: "source_record",
            columns: [{ name: "item", sourcePath: "$.items[]", type: "string" }]
          },
          {
            name: "Invalid/Sheet",
            kind: "child",
            sourcePath: "$.other[]",
            parentSheet: "Records",
            parentIdColumn: "parent_id",
            childOrderColumn: "child_order",
            sourceRecordColumn: "source_record",
            columns: [{ name: "item", sourcePath: "$.other[]", type: "string" }]
          }
        ]
      })
    );

    expect(result.status).toBe("failure");
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "MAPPING_DUPLICATE_SHEET" }),
        expect.objectContaining({ code: "MAPPING_INVALID_SHEET_NAME" })
      ])
    );
  });
});

describe("XLSX conversion runtime", () => {
  it("exposes the same deterministic conversion core used by the CLI", () => {
    const records = readRecords(
      readFileSync(new URL("./fixtures/nested-records.json", import.meta.url), "utf8"),
      { sourceName: "nested-records.json" }
    );
    const validation = parseAndValidateMapping(
      readFileSync(new URL("./fixtures/mapping-nested.json", import.meta.url), "utf8")
    );
    expect(validation.status).toBe("success");

    const first = convertRecordsToXlsx(records, validation.mapping);
    const second = convertRecordsToXlsx(records, validation.mapping);
    expect(first).toMatchObject({ status: "success", command: "convert", diagnostics: [] });
    expect(first.xlsx).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(first.xlsx)).toEqual(Buffer.from(second.xlsx));
  });
});
