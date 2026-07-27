import type { Diagnostic } from "./diagnostics.ts";
import type { Mapping, MappingColumnType } from "./mapping.ts";
import type { InputRecord } from "./record-reader.ts";

export interface AutoMappingResult {
  status: "success" | "failure";
  mapping?: Mapping;
  diagnostics: Diagnostic[];
  recordsScanned: number;
}

interface PathObservation {
  candidate: boolean;
  types: Set<string>;
}

const PROPERTY_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const EXCEL_MAX_COLUMNS = 16_384;

function observedType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function inferredType(types: Set<string>): MappingColumnType {
  const nonNull = [...types].filter((type) => type !== "null");
  if (nonNull.length === 1) {
    if (nonNull[0] === "boolean") return "boolean";
    if (nonNull[0] === "number") return "number";
    if (nonNull[0] === "string") return "string";
  }
  return "json";
}

function uniqueTrackingName(base: string, columnNames: Set<string>): string {
  let candidate = base;
  while (columnNames.has(candidate)) candidate = `_${candidate}`;
  return candidate;
}

export async function generateAutoMapping(
  records: Iterable<InputRecord> | AsyncIterable<InputRecord>
): Promise<AutoMappingResult> {
  const observations = new Map<string, PathObservation>();
  const invalidPaths = new Set<string>();
  let recordsScanned = 0;

  const observe = (path: string, value: unknown, candidate: boolean): void => {
    const current = observations.get(path) ?? { candidate: false, types: new Set<string>() };
    current.candidate ||= candidate;
    current.types.add(observedType(value));
    observations.set(path, current);
  };

  const visit = (value: unknown, path: string, depth: number): void => {
    const type = observedType(value);
    observe(path, value, depth === 1 || (type !== "object" && depth > 1));
    if (type !== "object") return;

    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const childPath = `${path}.${key}`;
      if (!PROPERTY_NAME.test(key)) {
        invalidPaths.add(childPath);
        continue;
      }
      visit((value as Record<string, unknown>)[key], childPath, depth + 1);
    }
  };

  for await (const record of records) {
    recordsScanned += 1;
    if (record.value === null || typeof record.value !== "object" || Array.isArray(record.value)) {
      return {
        status: "failure",
        diagnostics: [{
          code: "AUTO_MAPPING_RECORD_OBJECT_REQUIRED",
          message: "Automatic mapping requires every input record to be a JSON object.",
          severity: "error",
          source: { recordNumber: record.recordNumber, line: record.inputLine }
        }],
        recordsScanned
      };
    }
    for (const key of Object.keys(record.value as Record<string, unknown>).sort()) {
      const path = `$.${key}`;
      if (!PROPERTY_NAME.test(key)) {
        invalidPaths.add(path);
        continue;
      }
      visit((record.value as Record<string, unknown>)[key], path, 1);
    }
  }

  if (invalidPaths.size > 0) {
    return {
      status: "failure",
      diagnostics: [...invalidPaths].sort().map((path) => ({
        code: "AUTO_MAPPING_UNSUPPORTED_PROPERTY_NAME",
        message: `Automatic mapping cannot represent this property name in mapping v1: ${path}`,
        severity: "error" as const,
        source: { jsonPath: path }
      })),
      recordsScanned
    };
  }

  const columns = [...observations.entries()]
    .filter(([, observation]) => observation.candidate)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([sourcePath, observation]) => ({
      name: sourcePath.slice(2),
      sourcePath,
      type: inferredType(observation.types)
    }));

  if (columns.length === 0) {
    return {
      status: "failure",
      diagnostics: [{
        code: "AUTO_MAPPING_NO_COLUMNS",
        message: "Automatic mapping did not find any JSON properties to convert.",
        severity: "error"
      }],
      recordsScanned
    };
  }
  if (columns.length + 2 > EXCEL_MAX_COLUMNS) {
    return {
      status: "failure",
      diagnostics: [{
        code: "EXCEL_COLUMN_LIMIT",
        message: `Automatic mapping found ${columns.length} data columns, exceeding Excel's ${EXCEL_MAX_COLUMNS}-column limit with tracking columns.`,
        severity: "error",
        source: { sheet: "Records" }
      }],
      recordsScanned
    };
  }

  const columnNames = new Set(columns.map((column) => column.name));
  const recordIdColumn = uniqueTrackingName("record_id", columnNames);
  columnNames.add(recordIdColumn);
  const sourceRecordColumn = uniqueTrackingName("source_record", columnNames);

  return {
    status: "success",
    mapping: {
      schemaVersion: 1,
      sheets: [{
        name: "Records",
        kind: "root",
        sourcePath: "$",
        columns,
        recordIdColumn,
        sourceRecordColumn
      }]
    },
    diagnostics: [],
    recordsScanned
  };
}
