import { open, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import type { Mapping } from "./mapping.ts";
import type { InputRecord } from "./record-reader.ts";
import {
  convertRecordToMappedRows,
  prepareMappedSheets,
  type MappedSheetDefinition
} from "./converter.ts";
import { writeOfficeZipFile } from "./office-zip.ts";
import {
  xlsxPackageEntries,
  xlsxRowXml,
  xlsxWorksheetEnd,
  xlsxWorksheetStart,
  type XlsxSheet
} from "./xlsx-writer.ts";
import {
  createWorkbookCoverSheet,
  type WorkbookMetadata
} from "./workbook-cover.ts";

const EXCEL_MAX_ROWS = 1_048_576;
const MAX_DIAGNOSTICS = 1_000;
const MAX_UNKNOWN_PATHS = 1_000;

export interface StreamingConversionResult extends OperationResult {
  recordsProcessed: number;
  rowsWritten: Record<string, number>;
  inputMode: "streaming-jsonl";
}

export interface StreamingConversionOptions {
  progressInterval?: number;
  onProgress?: (recordsProcessed: number) => void;
  workbookMetadata?: WorkbookMetadata;
}

function worksheetXml(sheet: XlsxSheet): string {
  const columnCount = Math.max(1, ...sheet.rows.map((row) => row.length));
  const rowCount = Math.max(sheet.rows.length, 1);
  const headerRows = new Set(sheet.headerRows ?? [0]);
  return `${xlsxWorksheetStart(columnCount, rowCount)}${
    sheet.rows.map((row, index) => xlsxRowXml(row, index, headerRows.has(index))).join("")
  }${xlsxWorksheetEnd(columnCount, rowCount)}`;
}

interface SheetSpool {
  definition: MappedSheetDefinition;
  bodyPath: string;
  worksheetPath: string;
  body: Awaited<ReturnType<typeof open>>;
  rowCount: number;
}

function mappedPaths(mapping: Mapping): Set<string> {
  return new Set(mapping.sheets.flatMap((sheet) => [
    sheet.sourcePath,
    ...sheet.columns.map((column) => column.sourcePath)
  ]));
}

function isCoveredPath(path: string, coveredPaths: Set<string>): boolean {
  if (coveredPaths.has(path)) return true;
  for (const covered of coveredPaths) {
    if (covered.startsWith(`${path}.`) || covered.startsWith(`${path}[]`)) return true;
  }
  return false;
}

function leafPaths(value: unknown, path = "$", output: string[] = []): string[] {
  if (Array.isArray(value)) {
    const arrayPath = `${path}[]`;
    if (value.length === 0) output.push(arrayPath);
    else for (const item of value) leafPaths(item, arrayPath, output);
    return output;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0 && path !== "$") output.push(path);
    else for (const [key, child] of entries) leafPaths(child, `${path}.${key}`, output);
    return output;
  }
  output.push(path);
  return output;
}

function unknownPathDiagnostic(path: string, record: InputRecord): Diagnostic {
  return {
    code: "STREAM_UNKNOWN_PATH",
    message: `Input path ${path} is not covered by the explicit mapping and was ignored.`,
    severity: "warning",
    source: { recordNumber: record.recordNumber, line: record.inputLine, jsonPath: path }
  };
}

async function finalizeWorksheet(spool: SheetSpool): Promise<void> {
  await spool.body.close();
  const output = await open(spool.worksheetPath, "w");
  const input = await open(spool.bodyPath, "r");
  const buffer = new Uint8Array(64 * 1024);
  const columnCount = spool.definition.headers.length;
  try {
    await output.write(xlsxWorksheetStart(columnCount, spool.rowCount));
    while (true) {
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      await output.write(buffer.subarray(0, bytesRead));
    }
    await output.write(xlsxWorksheetEnd(columnCount, spool.rowCount));
  } finally {
    await input.close();
    await output.close();
  }
}

export async function convertJsonlStreamToXlsxFile(
  records: AsyncIterable<InputRecord>,
  mapping: Mapping,
  outputPath: string,
  options: StreamingConversionOptions = {}
): Promise<StreamingConversionResult> {
  const prepared = prepareMappedSheets(mapping);
  if (prepared.diagnostics.some((item) => item.severity === "error")) {
    return {
      status: "failure",
      command: "convert",
      diagnostics: prepared.diagnostics,
      artifacts: [],
      recordsProcessed: 0,
      rowsWritten: {},
      inputMode: "streaming-jsonl"
    };
  }

  const directory = await mkdtemp(join(tmpdir(), "miku-json2xlsx-stream-"));
  const spools: SheetSpool[] = [];
  const diagnostics: Diagnostic[] = [];
  const diagnosticCounts = new Map<string, number>();
  const seenUnknownPaths = new Set<string>();
  const coveredPaths = mappedPaths(mapping);
  let recordsProcessed = 0;
  let handlesClosed = false;
  let hasErrors = false;
  let unknownPathOverflow = 0;

  const collect = (diagnostic: Diagnostic): void => {
    if (diagnostic.severity === "error") hasErrors = true;
    diagnosticCounts.set(diagnostic.code, (diagnosticCounts.get(diagnostic.code) ?? 0) + 1);
    if (diagnostics.length < MAX_DIAGNOSTICS) diagnostics.push(diagnostic);
  };

  try {
    for (const [index, definition] of prepared.sheets.entries()) {
      const bodyPath = join(directory, `sheet-${index + 1}.rows.xml`);
      const worksheetPath = join(directory, `sheet-${index + 1}.xml`);
      const body = await open(bodyPath, "w");
      await body.write(xlsxRowXml(definition.headers, 0));
      spools.push({ definition, bodyPath, worksheetPath, body, rowCount: 1 });
    }
    const spoolByName = new Map(spools.map((spool) => [spool.definition.sheet.name, spool]));

    for await (const record of records) {
      recordsProcessed += 1;
      for (const path of new Set(leafPaths(record.value))) {
        if (isCoveredPath(path, coveredPaths) || seenUnknownPaths.has(path)) continue;
        if (seenUnknownPaths.size < MAX_UNKNOWN_PATHS) {
          seenUnknownPaths.add(path);
          collect(unknownPathDiagnostic(path, record));
        } else {
          unknownPathOverflow += 1;
        }
      }

      const converted = convertRecordToMappedRows(record, prepared.sheets);
      for (const diagnostic of converted.diagnostics) collect(diagnostic);
      if (converted.diagnostics.some((item) => item.severity === "error")) break;

      for (const [sheetName, rows] of converted.rowsBySheet) {
        const spool = spoolByName.get(sheetName)!;
        if (spool.rowCount + rows.length > EXCEL_MAX_ROWS) {
          collect({
            code: "EXCEL_ROW_LIMIT",
            message: `Sheet ${sheetName} exceeds Excel's ${EXCEL_MAX_ROWS}-row limit.`,
            severity: "error",
            source: { sheet: sheetName }
          });
          break;
        }
        for (const row of rows) {
          await spool.body.write(xlsxRowXml(row, spool.rowCount));
          spool.rowCount += 1;
        }
      }
      if (hasErrors) break;
      if (
        options.progressInterval &&
        recordsProcessed % options.progressInterval === 0
      ) {
        options.onProgress?.(recordsProcessed);
      }
    }

    const totalDiagnostics = [...diagnosticCounts.values()].reduce((sum, count) => sum + count, 0);
    if (totalDiagnostics > diagnostics.length) {
      diagnostics.push({
        code: "STREAM_DIAGNOSTICS_TRUNCATED",
        message: `Diagnostics were capped at ${MAX_DIAGNOSTICS}; ${totalDiagnostics - diagnostics.length} additional diagnostics were omitted.`,
        severity: "warning"
      });
    }
    if (unknownPathOverflow > 0) {
      diagnostics.push({
        code: "STREAM_UNKNOWN_PATHS_TRUNCATED",
        message: `Unknown path tracking was capped at ${MAX_UNKNOWN_PATHS}; ${unknownPathOverflow} additional occurrences were ignored.`,
        severity: "warning"
      });
    }
    const rowsWritten = Object.fromEntries(
      spools.map((spool) => [spool.definition.sheet.name, spool.rowCount - 1])
    );
    if (hasErrors) {
      for (const spool of spools) await spool.body.close().catch(() => undefined);
      handlesClosed = true;
      return {
        status: "failure",
        command: "convert",
        diagnostics,
        artifacts: [],
        recordsProcessed,
        rowsWritten,
        inputMode: "streaming-jsonl"
      };
    }

    for (const spool of spools) await finalizeWorksheet(spool);
    handlesClosed = true;
    const cover = createWorkbookCoverSheet(mapping, options.workbookMetadata);
    await writeOfficeZipFile(outputPath, [
      ...xlsxPackageEntries([cover.name, ...prepared.sheets.map(({ sheet }) => sheet.name)]),
      {
        path: "xl/worksheets/sheet1.xml",
        data: worksheetXml(cover)
      },
      ...spools.map((spool, index) => ({
        path: `xl/worksheets/sheet${index + 2}.xml`,
        filePath: spool.worksheetPath
      }))
    ]);
    return {
      status: "success",
      command: "convert",
      diagnostics,
      artifacts: [],
      recordsProcessed,
      rowsWritten,
      inputMode: "streaming-jsonl"
    };
  } finally {
    if (!handlesClosed) {
      for (const spool of spools) await spool.body.close().catch(() => undefined);
    }
    await rm(directory, { recursive: true, force: true });
  }
}
