import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  getProductInfo,
  InputParseError,
  inspectRecords,
  productName,
  productVersion,
  readRecords,
  readRecordsFromFile,
  readRecordsFromStdin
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
