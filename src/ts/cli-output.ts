import type { ResultFormat } from "./cli-options.ts";
import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import type { InspectionReport } from "./inspector.ts";

export interface CliIo {
  stdout: Pick<NodeJS.WriteStream, "write">;
  stderr: Pick<NodeJS.WriteStream, "write">;
}

export const DEFAULT_IO: CliIo = {
  stdout: process.stdout,
  stderr: process.stderr
};

export function writeUsageError(message: string, io: CliIo): number {
  io.stderr.write(`${message}\nRun miku-json2xlsx --help for the current contract.\n`);
  return 2;
}

export function writeDiagnosticsText(diagnostics: Diagnostic[], io: CliIo): void {
  for (const diagnostic of diagnostics) {
    io.stderr.write(`${diagnostic.severity}: [${diagnostic.code}] ${diagnostic.message}\n`);
  }
}

export function writeExpectedFailure(
  result: OperationResult,
  format: ResultFormat,
  io: CliIo
): number {
  if (format === "json") {
    io.stdout.write(`${JSON.stringify(result)}\n`);
  } else {
    writeDiagnosticsText(result.diagnostics, io);
  }
  return 1;
}

function renderTypes(types: Array<{ type: string; count: number }>): string {
  return types.length === 0 ? "-" : types.map(({ type, count }) => `${type}:${count}`).join(",");
}

export function writeInspectionText(report: InspectionReport, source: string, io: CliIo): void {
  io.stdout.write(`Input: ${source}\n`);
  io.stdout.write(
    `Records: ${report.recordCount} total, ${report.inspectedRecordCount} inspected (${report.scope.mode})\n`
  );
  io.stdout.write("Paths:\n");
  for (const path of report.paths) {
    io.stdout.write(
      `- ${path.path}: occurrence=${path.occurrenceCount}, missing=${path.missingCount}, ` +
        `null=${path.nullCount}, values=${path.valueCount}, types=${renderTypes(path.types)}`
    );
    if (path.arrayElementTypes.length > 0) {
      io.stdout.write(`, elementTypes=${renderTypes(path.arrayElementTypes)}`);
    }
    if (path.samples.length > 0) {
      io.stdout.write(`, samples=${path.samples.join(" | ")}`);
    }
    io.stdout.write("\n");
  }
}
