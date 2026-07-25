import { describe, expect, it } from "vitest";

import {
  writeExpectedFailure,
  writeInspectionText,
  writeUsageError
} from "../src/ts/cli-output.ts";

function captureIo() {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: { write: (value) => { stdout += String(value); return true; } },
      stderr: { write: (value) => { stderr += String(value); return true; } }
    },
    output: () => ({ stdout, stderr })
  };
}

describe("CLI output", () => {
  it("writes the stable usage-error handoff", () => {
    const captured = captureIo();

    expect(writeUsageError("No command was provided.", captured.io)).toBe(2);
    expect(captured.output()).toEqual({
      stdout: "",
      stderr:
        "No command was provided.\n" +
        "Run miku-json2xlsx --help for the current contract.\n"
    });
  });

  it("keeps machine-readable failures on stdout", () => {
    const captured = captureIo();
    const result = {
      status: "failure",
      command: "convert",
      diagnostics: [{
        code: "OUTPUT_EXISTS",
        message: "Output already exists.",
        severity: "error"
      }],
      artifacts: []
    };

    expect(writeExpectedFailure(result, "json", captured.io)).toBe(1);
    expect(captured.output()).toEqual({
      stdout: `${JSON.stringify(result)}\n`,
      stderr: ""
    });
  });

  it("renders inspection summaries without changing their text shape", () => {
    const captured = captureIo();
    writeInspectionText({
      recordCount: 1,
      inspectedRecordCount: 1,
      scope: { mode: "full", maxRecords: 1000 },
      paths: [{
        path: "$.id",
        occurrenceCount: 1,
        missingCount: 0,
        nullCount: 0,
        valueCount: 1,
        types: [{ type: "number", count: 1 }],
        arrayElementTypes: [],
        samples: ["1"]
      }]
    }, "records.json", captured.io);

    expect(captured.output()).toEqual({
      stdout:
        "Input: records.json\n" +
        "Records: 1 total, 1 inspected (full)\n" +
        "Paths:\n" +
        "- $.id: occurrence=1, missing=0, null=0, values=1, types=number:1, samples=1\n",
      stderr: ""
    });
  });
});
