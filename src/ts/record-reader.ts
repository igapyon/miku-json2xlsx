export type InputFormat = "json" | "jsonl";

export interface InputRecord {
  recordNumber: number;
  inputLine: number;
  value: unknown;
}

export interface ReadRecordsOptions {
  format?: InputFormat;
  sourceName?: string;
}

export class InputParseError extends Error {
  readonly sourceName: string;
  readonly line: number;

  constructor(message: string, sourceName: string, line: number) {
    super(`${sourceName}:${line}: ${message}`);
    this.name = "InputParseError";
    this.sourceName = sourceName;
    this.line = line;
  }
}

function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}

function jsonErrorLine(text: string, error: unknown): number {
  const position = error instanceof Error ? /position (\d+)/.exec(error.message) : undefined;
  return position ? lineAt(text, Number(position[1])) : 1;
}

function formatFromSourceName(sourceName: string): InputFormat | undefined {
  if (/\.jsonl?$/i.test(sourceName)) {
    return sourceName.toLowerCase().endsWith(".jsonl") ? "jsonl" : "json";
  }

  return undefined;
}

export function detectInputFormat(
  text: string,
  options: ReadRecordsOptions = {}
): InputFormat {
  const sourceName = options.sourceName ?? "stdin";
  const configured = options.format ?? formatFromSourceName(sourceName);
  if (configured) return configured;

  const firstCharacter = text.trimStart()[0];
  if (firstCharacter === "[") return "json";
  if (firstCharacter === "{") {
    try {
      JSON.parse(text);
      return "json";
    } catch {
      return "jsonl";
    }
  }
  return "jsonl";
}

function parseJson(text: string, sourceName: string): InputRecord[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new InputParseError(
      error instanceof Error ? error.message : "Invalid JSON input.",
      sourceName,
      jsonErrorLine(text, error)
    );
  }

  if (Array.isArray(value)) {
    return value.map((record, index) => ({
      recordNumber: index + 1,
      inputLine: 1,
      value: record
    }));
  }

  if (value === null || typeof value !== "object") {
    throw new InputParseError("A JSON input must be an array or a single object.", sourceName, 1);
  }

  return [{ recordNumber: 1, inputLine: 1, value }];
}

function parseJsonl(text: string, sourceName: string): InputRecord[] {
  const records: InputRecord[] = [];

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (line.trim() === "") {
      continue;
    }

    try {
      records.push({ recordNumber: records.length + 1, inputLine: index + 1, value: JSON.parse(line) });
    } catch (error) {
      throw new InputParseError(
        error instanceof Error ? error.message : "Invalid JSONL record.",
        sourceName,
        index + 1
      );
    }
  }

  return records;
}

export function readRecords(text: string, options: ReadRecordsOptions = {}): InputRecord[] {
  const sourceName = options.sourceName ?? "stdin";
  return detectInputFormat(text, options) === "json"
    ? parseJson(text, sourceName)
    : parseJsonl(text, sourceName);
}
