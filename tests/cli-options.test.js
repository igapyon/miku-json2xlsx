import { describe, expect, it } from "vitest";

import {
  parseConvertOptions,
  parseInspectOptions,
  parseValidateMappingOptions
} from "../src/ts/cli-options.ts";

describe("CLI option parsing", () => {
  it("applies convert defaults without changing explicit paths", () => {
    expect(parseConvertOptions([
      "--input",
      "records.json",
      "--output",
      "records.xlsx",
      "--mapping",
      "mapping.json"
    ])).toEqual({
      input: "records.json",
      output: "records.xlsx",
      mapping: "mapping.json",
      progressInterval: 0,
      overwrite: false,
      resultFormat: "text"
    });
  });

  it("rejects duplicate flags and binary stdout", () => {
    expect(parseConvertOptions([
      "--input",
      "records.json",
      "--output",
      "records.xlsx",
      "--mapping",
      "mapping.json",
      "--overwrite",
      "--overwrite"
    ])).toBe("Option --overwrite must not be repeated.");
    expect(parseConvertOptions([
      "--input",
      "records.json",
      "--output",
      "-",
      "--mapping",
      "mapping.json"
    ])).toBe("--output must be a file path because XLSX is a binary artifact.");
  });

  it("validates inspect numeric options and keeps their defaults", () => {
    expect(parseInspectOptions(["--input", "records.jsonl"])).toEqual({
      input: "records.jsonl",
      resultFormat: "text",
      maxRecords: 1000,
      sampleValues: 3
    });
    expect(parseInspectOptions([
      "--input",
      "records.jsonl",
      "--max-records",
      "0"
    ])).toBe("--max-records must be a positive safe integer no greater than 1000000.");
  });

  it("parses validate-mapping options independently", () => {
    expect(parseValidateMappingOptions([
      "--mapping",
      "mapping.json",
      "--result-format",
      "json"
    ])).toEqual({
      mapping: "mapping.json",
      resultFormat: "json"
    });
  });
});
