import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

import { InputParseError, readRecords } from "./record-reader.ts";
import type { InputRecord, ReadRecordsOptions } from "./record-reader.ts";

export async function readRecordsFromFile(
  path: string,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<InputRecord[]> {
  const text = await readFile(path, "utf8");
  return readRecords(text, { ...options, sourceName: path });
}

export async function readRecordsFromStdin(
  input: AsyncIterable<string | Buffer> = process.stdin,
  options: Omit<ReadRecordsOptions, "sourceName"> = {}
): Promise<InputRecord[]> {
  let text = "";
  for await (const chunk of input) {
    text += chunk.toString();
  }
  return readRecords(text, { ...options, sourceName: "stdin" });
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
