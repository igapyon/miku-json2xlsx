import { readFile } from "node:fs/promises";

import { readRecords } from "./record-reader.ts";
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
