import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  getProductInfo,
  InputParseError,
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
