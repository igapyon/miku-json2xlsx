import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

import { detectInputFormat, InputParseError, readRecords } from "./record-reader.ts";
import type { InputFormat, InputRecord, ReadRecordsOptions } from "./record-reader.ts";

export interface ReadRecordsWithFormatResult {
  records: InputRecord[];
  format: InputFormat;
}

export async function readRecordsFromFileWithFormat(
  path: string,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<ReadRecordsWithFormatResult> {
  const text = await readFile(path, "utf8");
  const readOptions = { ...options, sourceName: path };
  return {
    records: readRecords(text, readOptions),
    format: detectInputFormat(text, readOptions)
  };
}

export async function readRecordsFromFile(
  path: string,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<InputRecord[]> {
  return (await readRecordsFromFileWithFormat(path, options)).records;
}

export async function readRecordsFromStdinWithFormat(
  input: AsyncIterable<string | Buffer> = process.stdin,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<ReadRecordsWithFormatResult> {
  let text = "";
  for await (const chunk of input) {
    text += chunk.toString();
  }
  const readOptions = { ...options, sourceName: "stdin" };
  return {
    records: readRecords(text, readOptions),
    format: detectInputFormat(text, readOptions)
  };
}

export async function readRecordsFromStdin(
  input: AsyncIterable<string | Buffer> = process.stdin,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<InputRecord[]> {
  return (await readRecordsFromStdinWithFormat(input, options)).records;
}

export async function* readJsonlRecordsFromStream(
  input: AsyncIterable<string | Buffer>,
  sourceName = "stdin"
): AsyncGenerator<InputRecord> {
  const lines = createInterface({
    input: Readable.from(input),
    crlfDelay: Infinity,
    terminal: false
  });
  let lineNumber = 0;
  let recordNumber = 0;
  for await (const line of lines) {
    lineNumber += 1;
    if (line.trim() === "") continue;
    try {
      recordNumber += 1;
      yield { recordNumber, inputLine: lineNumber, value: JSON.parse(line) };
    } catch (error) {
      throw new InputParseError(
        error instanceof Error ? error.message : "Invalid JSONL record.",
        sourceName,
        lineNumber
      );
    }
  }
}

export function readJsonlRecordsFromFile(path: string): AsyncGenerator<InputRecord> {
  return readJsonlRecordsFromStream(createReadStream(path), path);
}
