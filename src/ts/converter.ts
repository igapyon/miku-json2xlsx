import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import type { Mapping, MappingColumn, MappingSheet } from "./mapping.ts";
import type { InputRecord } from "./record-reader.ts";
import { writeXlsx, type XlsxCellValue } from "./xlsx-writer.ts";
import {
  createWorkbookCoverSheet,
  type WorkbookMetadata
} from "./workbook-cover.ts";

export interface ConversionResult extends OperationResult {
  xlsx?: Uint8Array;
}

export interface ConversionOptions {
  workbookMetadata?: WorkbookMetadata;
}

const EXCEL_MAX_ROWS = 1_048_576;
const EXCEL_MAX_COLUMNS = 16_384;
const EXCEL_MAX_CELL_TEXT = 32_767;

function valueAtPath(value: unknown, path: string): unknown {
  if (path === "$") return value;
  let current: unknown = value;
  for (const key of path.slice(2).split(".")) {
    if (current === null || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function childValueAtPath(value: unknown, sheetPath: string, columnPath: string): unknown {
  if (columnPath === sheetPath) return value;
  const relative = columnPath.slice(sheetPath.length);
  return valueAtPath(value, `$${relative}`);
}

function arrayMarkerCount(path: string): number {
  return path.match(/\[\]/g)?.length ?? 0;
}

function conversionDiagnostic(
  code: string,
  message: string,
  severity: "warning" | "error",
  record: InputRecord,
  sheet: MappingSheet,
  column?: MappingColumn
): Diagnostic {
  return {
    code,
    message,
    severity,
    source: {
      recordNumber: record.recordNumber,
      line: record.inputLine,
      jsonPath: column?.sourcePath,
      sheet: sheet.name,
      column: column?.name
    }
  };
}

interface CellConversion {
  value?: XlsxCellValue;
  diagnostics: Diagnostic[];
}

function safeStringCell(value: string, column: MappingColumn, record: InputRecord, sheet: MappingSheet): CellConversion {
  const diagnostics: Diagnostic[] = [];
  if (value.length > EXCEL_MAX_CELL_TEXT) {
    diagnostics.push(
      conversionDiagnostic(
        "EXCEL_CELL_TEXT_LIMIT",
        `Text for ${column.name} exceeds Excel's ${EXCEL_MAX_CELL_TEXT}-character cell limit.`,
        "error",
        record,
        sheet,
        column
      )
    );
    return { diagnostics };
  }
  if (/^[=+\-@]/.test(value)) {
    diagnostics.push(
      conversionDiagnostic(
        "EXCEL_FORMULA_INJECTION_PREVENTED",
        `Potential formula text in ${column.name} was stored as an inline string.`,
        "warning",
        record,
        sheet,
        column
      )
    );
  }
  return { value, diagnostics };
}

function cellValue(value: unknown, column: MappingColumn, record: InputRecord, sheet: MappingSheet): CellConversion {
  if (value === undefined || value === null) return { diagnostics: [] };
  if (column.type === "string") {
    if (typeof value === "string") return safeStringCell(value, column, record, sheet);
    if (typeof value === "number" || typeof value === "boolean") {
      const converted = safeStringCell(String(value), column, record, sheet);
      converted.diagnostics.unshift(
        conversionDiagnostic(
          "CONVERSION_TYPE_COERCED",
          `Converted ${typeof value} to string for ${column.name}.`,
          "warning",
          record,
          sheet,
          column
        )
      );
      return converted;
    }
    return {
      diagnostics: [
        conversionDiagnostic("CONVERSION_TYPE_MISMATCH", `Expected string-compatible value for ${column.name}.`, "error", record, sheet, column)
      ]
    };
  }
  if (column.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return {
        diagnostics: [
          conversionDiagnostic("CONVERSION_TYPE_MISMATCH", `Expected finite number for ${column.name}.`, "error", record, sheet, column)
        ]
      };
    }
    if (!Number.isSafeInteger(value) && Number.isInteger(value)) {
      return {
        value: String(value),
        diagnostics: [
          conversionDiagnostic(
            "EXCEL_NUMBER_PRECISION_RISK",
            `Unsafe integer in ${column.name} was stored as text to avoid additional Excel precision loss.`,
            "warning",
            record,
            sheet,
            column
          )
        ]
      };
    }
    return { value, diagnostics: [] };
  }
  if (column.type === "boolean") {
    if (typeof value !== "boolean") {
      return {
        diagnostics: [
          conversionDiagnostic("CONVERSION_TYPE_MISMATCH", `Expected boolean for ${column.name}.`, "error", record, sheet, column)
        ]
      };
    }
    return { value, diagnostics: [] };
  }
  if (column.type === "datetime") {
    if (typeof value !== "string") {
      return {
        diagnostics: [
          conversionDiagnostic("CONVERSION_TYPE_MISMATCH", `Expected ISO datetime string for ${column.name}.`, "error", record, sheet, column)
        ]
      };
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return {
        diagnostics: [
          conversionDiagnostic("CONVERSION_INVALID_DATETIME", `Invalid datetime for ${column.name}.`, "error", record, sheet, column)
        ]
      };
    }
    return { value: date, diagnostics: [] };
  }
  return safeStringCell(JSON.stringify(value), column, record, sheet);
}

function rootSheet(mapping: Mapping): MappingSheet | undefined {
  return mapping.sheets.find((sheet) => sheet.kind === "root");
}

export interface MappedSheetDefinition {
  sheet: MappingSheet;
  headers: string[];
}

export interface MappedRecordRows {
  rowsBySheet: Map<string, XlsxCellValue[][]>;
  diagnostics: Diagnostic[];
}

export function prepareMappedSheets(mapping: Mapping): {
  sheets: MappedSheetDefinition[];
  diagnostics: Diagnostic[];
} {
  const root = rootSheet(mapping);
  if (!root) {
    return {
      sheets: [],
      diagnostics: [{ code: "CONVERSION_ROOT_SHEET_REQUIRED", message: "A root sheet is required.", severity: "error" }]
    };
  }
  if (root.sourcePath !== "$") {
    return {
      sheets: [],
      diagnostics: [{ code: "CONVERSION_ROOT_PATH_NOT_IMPLEMENTED", message: "The initial converter supports a root sheet sourcePath of $ only.", severity: "error" }]
    };
  }
  const diagnostics: Diagnostic[] = [];
  const sheets: MappedSheetDefinition[] = [{
    sheet: root,
    headers: [...root.columns.map((column) => column.name), root.recordIdColumn!, root.sourceRecordColumn!]
  }];
  for (const child of mapping.sheets.filter((sheet) => sheet.kind === "child")) {
    if (child.parentSheet !== root.name) {
      diagnostics.push({
        code: "CONVERSION_NESTED_CHILD_SHEET_NOT_SUPPORTED",
        message: `Child sheet ${child.name} must directly reference root sheet ${root.name}.`,
        severity: "error",
        source: { jsonPath: child.sourcePath }
      });
      continue;
    }
    if (!child.sourcePath.endsWith("[]") || arrayMarkerCount(child.sourcePath) !== 1) {
      diagnostics.push({
        code: "CONVERSION_CHILD_PATH_NOT_SUPPORTED",
        message: `Child sheet ${child.name} must use one array marker at the end of sourcePath.`,
        severity: "error",
        source: { jsonPath: child.sourcePath }
      });
      continue;
    }
    sheets.push({
      sheet: child,
      headers: [
        ...child.columns.map((column) => column.name),
        child.parentIdColumn!,
        child.childOrderColumn!,
        child.sourceRecordColumn!
      ]
    });
  }
  return { sheets, diagnostics };
}

export function convertRecordToMappedRows(
  record: InputRecord,
  definitions: MappedSheetDefinition[]
): MappedRecordRows {
  const rowsBySheet = new Map<string, XlsxCellValue[][]>();
  const diagnostics: Diagnostic[] = [];
  const root = definitions.find(({ sheet }) => sheet.kind === "root")?.sheet;
  if (!root) return { rowsBySheet, diagnostics };

  const rootRow: XlsxCellValue[] = [];
  for (const column of root.columns) {
    const converted = cellValue(valueAtPath(record.value, column.sourcePath), column, record, root);
    diagnostics.push(...converted.diagnostics);
    rootRow.push(converted.value);
  }
  rootRow.push(record.recordNumber, record.recordNumber);
  rowsBySheet.set(root.name, [rootRow]);

  for (const { sheet: child } of definitions.filter(({ sheet }) => sheet.kind === "child")) {
    const childRows: XlsxCellValue[][] = [];
    const children = valueAtPath(record.value, child.sourcePath.slice(0, -2));
    if (children === undefined || children === null) {
      rowsBySheet.set(child.name, childRows);
      continue;
    }
    if (!Array.isArray(children)) {
      diagnostics.push({
        code: "CONVERSION_CHILD_ARRAY_REQUIRED",
        message: `Expected an array for child sheet ${child.name}.`,
        severity: "error",
        source: {
          recordNumber: record.recordNumber,
          line: record.inputLine,
          jsonPath: child.sourcePath
        }
      });
      rowsBySheet.set(child.name, childRows);
      continue;
    }
    for (const [childIndex, childValue] of children.entries()) {
      const childRow: XlsxCellValue[] = [];
      for (const column of child.columns) {
        const converted = cellValue(
          childValueAtPath(childValue, child.sourcePath, column.sourcePath),
          column,
          record,
          child
        );
        diagnostics.push(...converted.diagnostics);
        childRow.push(converted.value);
      }
      childRow.push(record.recordNumber, childIndex + 1, record.recordNumber);
      childRows.push(childRow);
    }
    rowsBySheet.set(child.name, childRows);
  }
  return { rowsBySheet, diagnostics };
}

export function convertRecordsToXlsx(
  records: InputRecord[],
  mapping: Mapping,
  options: ConversionOptions = {}
): ConversionResult {
  const prepared = prepareMappedSheets(mapping);
  const diagnostics = [...prepared.diagnostics];
  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    return { status: "failure", command: "convert", diagnostics, artifacts: [] };
  }
  const sheets: Array<{ name: string; rows: XlsxCellValue[][] }> = prepared.sheets.map(
    ({ sheet, headers }) => ({ name: sheet.name, rows: [headers] })
  );
  const sheetByName = new Map(sheets.map((sheet) => [sheet.name, sheet]));
  for (const record of records) {
    const converted = convertRecordToMappedRows(record, prepared.sheets);
    diagnostics.push(...converted.diagnostics);
    for (const [sheetName, rows] of converted.rowsBySheet) {
      sheetByName.get(sheetName)!.rows.push(...rows);
    }
  }
  for (const sheet of sheets) {
    const columnCount = Math.max(0, ...sheet.rows.map((row) => row.length));
    if (columnCount > EXCEL_MAX_COLUMNS) {
      diagnostics.push({
        code: "EXCEL_COLUMN_LIMIT",
        message: `Sheet ${sheet.name} exceeds Excel's ${EXCEL_MAX_COLUMNS}-column limit.`,
        severity: "error",
        source: { sheet: sheet.name }
      });
    }
    if (sheet.rows.length > EXCEL_MAX_ROWS) {
      diagnostics.push({
        code: "EXCEL_ROW_LIMIT",
        message: `Sheet ${sheet.name} exceeds Excel's ${EXCEL_MAX_ROWS}-row limit.`,
        severity: "error",
        source: { sheet: sheet.name }
      });
    }
  }
  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    return { status: "failure", command: "convert", diagnostics, artifacts: [] };
  }

  return {
    status: "success",
    command: "convert",
    diagnostics,
    artifacts: [],
    xlsx: writeXlsx([
      createWorkbookCoverSheet(mapping, options.workbookMetadata),
      ...sheets
    ])
  };
}
