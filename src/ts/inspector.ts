import type { InputRecord } from "./record-reader.ts";

export type InspectValueType =
  | "array"
  | "boolean"
  | "null"
  | "number"
  | "object"
  | "string"
  | "unknown";

export interface InspectOptions {
  maxRecords?: number;
  maxSamplesPerPath?: number;
  maxSampleLength?: number;
}

export interface InspectTypeCount {
  type: InspectValueType;
  count: number;
}

export interface InspectPathSummary {
  path: string;
  occurrenceCount: number;
  missingCount: number;
  valueCount: number;
  nullCount: number;
  types: InspectTypeCount[];
  arrayElementTypes: InspectTypeCount[];
  samples: string[];
}

export interface InspectionReport {
  schemaVersion: 1;
  recordCount: number;
  inspectedRecordCount: number;
  scope: {
    mode: "full" | "sampled";
    maxRecords: number;
  };
  paths: InspectPathSummary[];
}

interface MutablePathSummary {
  recordIndexes: Set<number>;
  valueCount: number;
  nullCount: number;
  types: Map<InspectValueType, number>;
  arrayElementTypes: Map<InspectValueType, number>;
  samples: string[];
  sampleSet: Set<string>;
}

const TYPE_ORDER: InspectValueType[] = [
  "null",
  "boolean",
  "number",
  "string",
  "object",
  "array",
  "unknown"
];

const DEFAULT_MAX_RECORDS = 1000;
const DEFAULT_MAX_SAMPLES = 3;
const DEFAULT_MAX_SAMPLE_LENGTH = 160;
const MAX_RECORDS_LIMIT = 1_000_000;
const MAX_SAMPLES_LIMIT = 20;
const MAX_SAMPLE_LENGTH_LIMIT = 1000;

function requireNonNegativeInteger(value: number, name: string, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new RangeError(`${name} must be a non-negative safe integer no greater than ${maximum}.`);
  }
  return value;
}

function requirePositiveInteger(value: number, name: string, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new RangeError(`${name} must be a positive safe integer no greater than ${maximum}.`);
  }
  return value;
}

function valueType(value: unknown): InspectValueType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (typeof value === "string") return "string";
  if (typeof value === "object") return "object";
  return "unknown";
}

function childPath(parent: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
    ? `${parent}.${key}`
    : `${parent}[${JSON.stringify(key)}]`;
}

function preview(value: unknown, maxLength: number): string {
  let rendered: string;
  try {
    rendered = JSON.stringify(value) ?? String(value);
  } catch {
    rendered = String(value);
  }

  return rendered.length <= maxLength ? rendered : `${rendered.slice(0, maxLength - 1)}…`;
}

function increment(map: Map<InspectValueType, number>, type: InspectValueType): void {
  map.set(type, (map.get(type) ?? 0) + 1);
}

function typeCounts(map: Map<InspectValueType, number>): InspectTypeCount[] {
  return TYPE_ORDER.flatMap((type) => {
    const count = map.get(type);
    return count === undefined ? [] : [{ type, count }];
  });
}

export function inspectRecords(records: InputRecord[], options: InspectOptions = {}): InspectionReport {
  const maxRecords = requirePositiveInteger(
    options.maxRecords ?? DEFAULT_MAX_RECORDS,
    "maxRecords",
    MAX_RECORDS_LIMIT
  );
  const maxSamples = requireNonNegativeInteger(
    options.maxSamplesPerPath ?? DEFAULT_MAX_SAMPLES,
    "maxSamplesPerPath",
    MAX_SAMPLES_LIMIT
  );
  const maxSampleLength = requirePositiveInteger(
    options.maxSampleLength ?? DEFAULT_MAX_SAMPLE_LENGTH,
    "maxSampleLength",
    MAX_SAMPLE_LENGTH_LIMIT
  );
  const inspectedRecords = records.slice(0, maxRecords);
  const summaries = new Map<string, MutablePathSummary>();

  function summaryFor(path: string): MutablePathSummary {
    const existing = summaries.get(path);
    if (existing) return existing;

    const created: MutablePathSummary = {
      recordIndexes: new Set<number>(),
      valueCount: 0,
      nullCount: 0,
      types: new Map<InspectValueType, number>(),
      arrayElementTypes: new Map<InspectValueType, number>(),
      samples: [],
      sampleSet: new Set<string>()
    };
    summaries.set(path, created);
    return created;
  }

  function visit(value: unknown, path: string, recordIndex: number): void {
    const summary = summaryFor(path);
    const type = valueType(value);
    summary.recordIndexes.add(recordIndex);
    summary.valueCount += 1;
    if (value === null) summary.nullCount += 1;
    increment(summary.types, type);

    if (summary.samples.length < maxSamples) {
      const sample = preview(value, maxSampleLength);
      if (!summary.sampleSet.has(sample)) {
        summary.sampleSet.add(sample);
        summary.samples.push(sample);
      }
    }

    if (Array.isArray(value)) {
      for (const element of value) {
        increment(summary.arrayElementTypes, valueType(element));
        visit(element, `${path}[]`, recordIndex);
      }
      return;
    }

    if (value !== null && typeof value === "object") {
      for (const key of Object.keys(value).sort()) {
        visit((value as Record<string, unknown>)[key], childPath(path, key), recordIndex);
      }
    }
  }

  inspectedRecords.forEach((record, recordIndex) => {
    visit(record.value, "$", recordIndex);
  });

  const inspectedRecordCount = inspectedRecords.length;
  const paths = [...summaries.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([path, summary]): InspectPathSummary => ({
      path,
      occurrenceCount: summary.recordIndexes.size,
      missingCount: inspectedRecordCount - summary.recordIndexes.size,
      valueCount: summary.valueCount,
      nullCount: summary.nullCount,
      types: typeCounts(summary.types),
      arrayElementTypes: typeCounts(summary.arrayElementTypes),
      samples: summary.samples
    }));

  return {
    schemaVersion: 1,
    recordCount: records.length,
    inspectedRecordCount,
    scope: {
      mode: inspectedRecordCount === records.length ? "full" : "sampled",
      maxRecords
    },
    paths
  };
}
