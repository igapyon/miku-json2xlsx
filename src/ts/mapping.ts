import type { Diagnostic } from "./diagnostics.ts";

export const MAPPING_SCHEMA_VERSION = 1;

export type MappingColumnType = "string" | "number" | "boolean" | "datetime" | "json";
export type MappingSheetKind = "root" | "child";

export interface MappingColumn {
  name: string;
  sourcePath: string;
  type: MappingColumnType;
}

export interface MappingSheet {
  name: string;
  kind: MappingSheetKind;
  sourcePath: string;
  columns: MappingColumn[];
  recordIdColumn?: string;
  sourceRecordColumn?: string;
  parentSheet?: string;
  parentIdColumn?: string;
  childOrderColumn?: string;
}

export interface Mapping {
  schemaVersion: 1;
  sheets: MappingSheet[];
}

export interface MappingValidationResult {
  status: "success" | "failure";
  mapping?: Mapping;
  diagnostics: Diagnostic[];
}

const COLUMN_TYPES = new Set<MappingColumnType>(["string", "number", "boolean", "datetime", "json"]);
const ROOT_KEYS = new Set(["schemaVersion", "sheets"]);
const SHEET_KEYS = new Set([
  "name",
  "kind",
  "sourcePath",
  "columns",
  "recordIdColumn",
  "sourceRecordColumn",
  "parentSheet",
  "parentIdColumn",
  "childOrderColumn"
]);
const COLUMN_KEYS = new Set(["name", "sourcePath", "type"]);
const JSON_PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\])*$/;
const INVALID_SHEET_NAME = /[\\/?*[\]:]/;
const RESERVED_SHEET_NAMES = new Set(["readme"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function diagnostic(code: string, message: string, jsonPath: string): Diagnostic {
  return { code, message, severity: "error", source: { jsonPath } };
}

function validateKeys(
  value: Record<string, unknown>,
  allowed: Set<string>,
  jsonPath: string,
  diagnostics: Diagnostic[]
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      diagnostics.push(diagnostic("MAPPING_UNKNOWN_PROPERTY", `Unknown mapping property: ${key}`, `${jsonPath}.${key}`));
    }
  }
}

function requiredString(
  value: Record<string, unknown>,
  key: string,
  jsonPath: string,
  diagnostics: Diagnostic[]
): string | undefined {
  const candidate = value[key];
  if (typeof candidate !== "string" || candidate.length === 0) {
    diagnostics.push(diagnostic("MAPPING_REQUIRED_STRING", `${key} must be a non-empty string.`, `${jsonPath}.${key}`));
    return undefined;
  }
  return candidate;
}

function optionalString(
  value: Record<string, unknown>,
  key: string,
  jsonPath: string,
  diagnostics: Diagnostic[]
): string | undefined {
  if (value[key] === undefined) return undefined;
  return requiredString(value, key, jsonPath, diagnostics);
}

function validPath(path: string, jsonPath: string, diagnostics: Diagnostic[]): boolean {
  if (JSON_PATH.test(path)) return true;
  diagnostics.push(
    diagnostic(
      "MAPPING_INVALID_JSON_PATH",
      "JSON path must start with $ and use .property or [] segments.",
      jsonPath
    )
  );
  return false;
}

function isPathWithinSheet(columnPath: string, sheetPath: string): boolean {
  return sheetPath === "$" || columnPath === sheetPath || columnPath.startsWith(`${sheetPath}.`);
}

export function validateMapping(value: unknown): MappingValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!isObject(value)) {
    return { status: "failure", diagnostics: [diagnostic("MAPPING_ROOT_OBJECT_REQUIRED", "Mapping must be a JSON object.", "$")] };
  }

  validateKeys(value, ROOT_KEYS, "$", diagnostics);
  if (value.schemaVersion !== MAPPING_SCHEMA_VERSION) {
    diagnostics.push(
      diagnostic(
        "MAPPING_UNSUPPORTED_SCHEMA_VERSION",
        `schemaVersion must be ${MAPPING_SCHEMA_VERSION}.`,
        "$.schemaVersion"
      )
    );
  }
  if (!Array.isArray(value.sheets) || value.sheets.length === 0) {
    diagnostics.push(diagnostic("MAPPING_SHEETS_REQUIRED", "sheets must be a non-empty array.", "$.sheets"));
    return { status: "failure", diagnostics };
  }

  const sheets: MappingSheet[] = [];
  const sheetNames = new Set<string>();
  const normalizedSheetNames = new Set<string>();
  let rootCount = 0;

  for (const [sheetIndex, rawSheet] of value.sheets.entries()) {
    const sheetPath = `$.sheets[${sheetIndex}]`;
    if (!isObject(rawSheet)) {
      diagnostics.push(diagnostic("MAPPING_SHEET_OBJECT_REQUIRED", "Each sheet must be an object.", sheetPath));
      continue;
    }
    validateKeys(rawSheet, SHEET_KEYS, sheetPath, diagnostics);
    const name = requiredString(rawSheet, "name", sheetPath, diagnostics);
    const kind = requiredString(rawSheet, "kind", sheetPath, diagnostics);
    const sourcePath = requiredString(rawSheet, "sourcePath", sheetPath, diagnostics);
    if (name) {
      const normalizedName = name.toLowerCase();
      if (RESERVED_SHEET_NAMES.has(normalizedName)) {
        diagnostics.push(
          diagnostic(
            "MAPPING_RESERVED_SHEET_NAME",
            `Sheet name is reserved by the generated workbook cover: ${name}`,
            `${sheetPath}.name`
          )
        );
      }
      if (normalizedSheetNames.has(normalizedName)) {
        diagnostics.push(diagnostic("MAPPING_DUPLICATE_SHEET", `Sheet name is duplicated for Excel: ${name}`, `${sheetPath}.name`));
      }
      if (name.length > 31 || INVALID_SHEET_NAME.test(name) || name.startsWith("'") || name.endsWith("'")) {
        diagnostics.push(
          diagnostic(
            "MAPPING_INVALID_SHEET_NAME",
            "Sheet name must be at most 31 characters and must satisfy Excel sheet-name restrictions.",
            `${sheetPath}.name`
          )
        );
      }
      sheetNames.add(name);
      normalizedSheetNames.add(normalizedName);
    }
    if (kind !== "root" && kind !== "child") {
      diagnostics.push(diagnostic("MAPPING_INVALID_SHEET_KIND", "kind must be root or child.", `${sheetPath}.kind`));
    }
    if (sourcePath) validPath(sourcePath, `${sheetPath}.sourcePath`, diagnostics);
    if (kind === "root") rootCount += 1;
    if (kind === "child" && sourcePath && !sourcePath.includes("[]")) {
      diagnostics.push(
        diagnostic("MAPPING_CHILD_ARRAY_PATH_REQUIRED", "A child sheet sourcePath must include an [] array segment.", `${sheetPath}.sourcePath`)
      );
    }

    if (!Array.isArray(rawSheet.columns) || rawSheet.columns.length === 0) {
      diagnostics.push(diagnostic("MAPPING_COLUMNS_REQUIRED", "columns must be a non-empty array.", `${sheetPath}.columns`));
      continue;
    }
    const columns: MappingColumn[] = [];
    const columnNames = new Set<string>();
    for (const [columnIndex, rawColumn] of rawSheet.columns.entries()) {
      const columnPath = `${sheetPath}.columns[${columnIndex}]`;
      if (!isObject(rawColumn)) {
        diagnostics.push(diagnostic("MAPPING_COLUMN_OBJECT_REQUIRED", "Each column must be an object.", columnPath));
        continue;
      }
      validateKeys(rawColumn, COLUMN_KEYS, columnPath, diagnostics);
      const columnName = requiredString(rawColumn, "name", columnPath, diagnostics);
      const columnSourcePath = requiredString(rawColumn, "sourcePath", columnPath, diagnostics);
      const columnType = requiredString(rawColumn, "type", columnPath, diagnostics);
      if (columnName && columnNames.has(columnName)) {
        diagnostics.push(diagnostic("MAPPING_DUPLICATE_COLUMN", `Column name is duplicated: ${columnName}`, `${columnPath}.name`));
      }
      if (columnName) columnNames.add(columnName);
      if (columnSourcePath) {
        validPath(columnSourcePath, `${columnPath}.sourcePath`, diagnostics);
        if (sourcePath && !isPathWithinSheet(columnSourcePath, sourcePath)) {
          diagnostics.push(
            diagnostic(
              "MAPPING_COLUMN_OUTSIDE_SHEET",
              "Column sourcePath must be the sheet sourcePath or a descendant of it.",
              `${columnPath}.sourcePath`
            )
          );
        }
      }
      if (!columnType || !COLUMN_TYPES.has(columnType as MappingColumnType)) {
        diagnostics.push(
          diagnostic("MAPPING_INVALID_COLUMN_TYPE", "type must be string, number, boolean, datetime, or json.", `${columnPath}.type`)
        );
      }
      if (columnName && columnSourcePath && COLUMN_TYPES.has(columnType as MappingColumnType)) {
        columns.push({ name: columnName, sourcePath: columnSourcePath, type: columnType as MappingColumnType });
      }
    }

    const recordIdColumn = optionalString(rawSheet, "recordIdColumn", sheetPath, diagnostics);
    const sourceRecordColumn = optionalString(rawSheet, "sourceRecordColumn", sheetPath, diagnostics);
    const parentSheet = optionalString(rawSheet, "parentSheet", sheetPath, diagnostics);
    const parentIdColumn = optionalString(rawSheet, "parentIdColumn", sheetPath, diagnostics);
    const childOrderColumn = optionalString(rawSheet, "childOrderColumn", sheetPath, diagnostics);
    const generatedNames = [recordIdColumn, sourceRecordColumn, parentIdColumn, childOrderColumn].filter(
      (candidate): candidate is string => candidate !== undefined
    );
    for (const generatedName of generatedNames) {
      if (columnNames.has(generatedName) || generatedNames.filter((candidate) => candidate === generatedName).length > 1) {
        diagnostics.push(
          diagnostic("MAPPING_COLUMN_NAME_COLLISION", `Generated column name collides: ${generatedName}`, sheetPath)
        );
      }
    }
    if (kind === "root" && (!recordIdColumn || !sourceRecordColumn)) {
      diagnostics.push(
        diagnostic("MAPPING_ROOT_TRACKING_REQUIRED", "A root sheet requires recordIdColumn and sourceRecordColumn.", sheetPath)
      );
    }
    if (kind === "child" && (!parentSheet || !parentIdColumn || !childOrderColumn || !sourceRecordColumn)) {
      diagnostics.push(
        diagnostic(
          "MAPPING_CHILD_TRACKING_REQUIRED",
          "A child sheet requires parentSheet, parentIdColumn, childOrderColumn, and sourceRecordColumn.",
          sheetPath
        )
      );
    }
    if (name && (kind === "root" || kind === "child") && sourcePath && columns.length > 0) {
      sheets.push({ name, kind, sourcePath, columns, recordIdColumn, sourceRecordColumn, parentSheet, parentIdColumn, childOrderColumn });
    }
  }

  if (rootCount !== 1) {
    diagnostics.push(diagnostic("MAPPING_ROOT_SHEET_COUNT", "Mapping must contain exactly one root sheet.", "$.sheets"));
  }
  for (const [index, sheet] of sheets.entries()) {
    if (sheet.kind === "child" && (!sheet.parentSheet || !sheetNames.has(sheet.parentSheet))) {
      diagnostics.push(
        diagnostic("MAPPING_UNKNOWN_PARENT_SHEET", `Child sheet parentSheet does not exist: ${sheet.parentSheet ?? ""}`, `$.sheets[${index}].parentSheet`)
      );
    }
  }
  if (diagnostics.length > 0) return { status: "failure", diagnostics };
  return { status: "success", mapping: { schemaVersion: 1, sheets }, diagnostics: [] };
}

export function parseAndValidateMapping(text: string): MappingValidationResult {
  try {
    return validateMapping(JSON.parse(text));
  } catch (error) {
    return {
      status: "failure",
      diagnostics: [
        diagnostic("MAPPING_PARSE_ERROR", error instanceof Error ? error.message : "Mapping is not valid JSON.", "$")
      ]
    };
  }
}
