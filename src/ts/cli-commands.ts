import { access, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type {
  ConvertCommandOptions,
  InspectCommandOptions,
  ValidateMappingCommandOptions
} from "./cli-options.ts";
import {
  writeDiagnosticsText,
  writeExpectedFailure,
  writeInspectionText
} from "./cli-output.ts";
import type { CliIo } from "./cli-output.ts";
import { convertRecordsToXlsx } from "./converter.ts";
import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import { inspectRecords } from "./inspector.ts";
import { parseAndValidateMapping } from "./mapping.ts";
import {
  readJsonlRecordsFromFile,
  readJsonlRecordsFromStream,
  readRecordsFromFile,
  readRecordsFromFileWithFormat,
  readRecordsFromStdin,
  readRecordsFromStdinWithFormat
} from "./node-input.ts";
import { InputParseError } from "./record-reader.ts";
import { convertJsonlStreamToXlsxFile } from "./streaming-converter.ts";

export async function runInspect(options: InspectCommandOptions, io: CliIo): Promise<number> {
  try {
    const readOptions = options.inputFormat === undefined ? {} : { format: options.inputFormat };
    const records =
      options.input === "-"
        ? await readRecordsFromStdin(process.stdin, readOptions)
        : await readRecordsFromFile(options.input, readOptions);
    const report = inspectRecords(records, {
      maxRecords: options.maxRecords,
      maxSamplesPerPath: options.sampleValues
    });

    if (options.resultFormat === "json") {
      io.stdout.write(
        `${JSON.stringify({
          schemaVersion: 1,
          status: "success",
          command: "inspect",
          source: options.input,
          inspection: report,
          diagnostics: []
        })}\n`
      );
    } else {
      writeInspectionText(report, options.input, io);
    }
    return 0;
  } catch (error) {
    if (!(error instanceof InputParseError)) throw error;

    const diagnostic: Diagnostic = {
      code: "INPUT_PARSE_ERROR",
      message: error.message,
      severity: "error",
      source: {
        input: error.sourceName,
        line: error.line
      }
    };
    if (options.resultFormat === "json") {
      io.stdout.write(
        `${JSON.stringify({
          schemaVersion: 1,
          status: "failure",
          command: "inspect",
          source: options.input,
          diagnostics: [diagnostic]
        })}\n`
      );
    } else {
      io.stderr.write(`error: [${diagnostic.code}] ${diagnostic.message}\n`);
    }
    return 2;
  }
}

export async function runValidateMapping(
  options: ValidateMappingCommandOptions,
  io: CliIo
): Promise<number> {
  let text: string;
  try {
    text = await readFile(options.mapping, "utf8");
  } catch (error) {
    const result: OperationResult = {
      status: "failure",
      command: "validate-mapping",
      diagnostics: [
        {
          code: "MAPPING_READ_ERROR",
          message: error instanceof Error ? error.message : "Unable to read mapping file.",
          severity: "error",
          source: { input: options.mapping }
        }
      ],
      artifacts: []
    };
    return writeExpectedFailure(result, options.resultFormat, io);
  }
  const validation = parseAndValidateMapping(text);
  const result: OperationResult = {
    status: validation.status,
    command: "validate-mapping",
    diagnostics: validation.diagnostics.map((item) => ({
      ...item,
      source: { input: options.mapping, ...item.source }
    })),
    artifacts: []
  };
  if (validation.status === "success") {
    if (options.resultFormat === "json") {
      io.stdout.write(`${JSON.stringify({ schemaVersion: 1, ...result, mapping: validation.mapping })}\n`);
    } else {
      io.stdout.write(`Mapping is valid: ${options.mapping}\n`);
    }
    return 0;
  }
  return writeExpectedFailure(result, options.resultFormat, io);
}

async function outputExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function runConvert(options: ConvertCommandOptions, io: CliIo): Promise<number> {
  let mappingText: string;
  try {
    mappingText = await readFile(options.mapping, "utf8");
  } catch (error) {
    return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: [{ code: "MAPPING_READ_ERROR", message: error instanceof Error ? error.message : "Unable to read mapping file.", severity: "error", source: { input: options.mapping } }], artifacts: [] }, options.resultFormat, io);
  }
  const validation = parseAndValidateMapping(mappingText);
  if (validation.status === "failure" || !validation.mapping) {
    return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: validation.diagnostics.map((diagnostic) => ({ ...diagnostic, source: { input: options.mapping, ...diagnostic.source } })), artifacts: [] }, options.resultFormat, io);
  }
  if (!options.overwrite && await outputExists(options.output)) {
    return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: [{ code: "OUTPUT_EXISTS", message: `Output already exists: ${options.output}. Use --overwrite to replace it.`, severity: "error", source: { input: options.output } }], artifacts: [] }, options.resultFormat, io);
  }

  const temporaryPath = join(dirname(options.output), `.${Date.now()}-${process.pid}.miku-json2xlsx.tmp`);
  const streaming =
    options.inputFormat === "jsonl" ||
    (options.inputFormat === undefined && options.input !== "-" && options.input.toLowerCase().endsWith(".jsonl"));
  let conversionDetails: Record<string, unknown> = {};
  const sourceFileName = options.input === "-" ? "stdin" : basename(options.input);
  const mappingFileName = basename(options.mapping);
  try {
    if (streaming) {
      const records = options.input === "-"
        ? readJsonlRecordsFromStream(process.stdin)
        : readJsonlRecordsFromFile(options.input);
      const conversion = await convertJsonlStreamToXlsxFile(records, validation.mapping, temporaryPath, {
        progressInterval: options.progressInterval,
        onProgress: (count) => io.stderr.write(`progress: ${count} records processed\n`),
        workbookMetadata: {
          sourceFileName,
          sourceFormat: "JSONL",
          mappingFileName
        }
      });
      if (conversion.status === "failure") {
        await unlink(temporaryPath).catch(() => undefined);
        return writeExpectedFailure(conversion, options.resultFormat, io);
      }
      conversionDetails = {
        inputMode: conversion.inputMode,
        recordsProcessed: conversion.recordsProcessed,
        rowsWritten: conversion.rowsWritten,
        diagnostics: conversion.diagnostics
      };
    } else {
      const readOptions = options.inputFormat === undefined ? {} : { format: options.inputFormat };
      const input = options.input === "-"
        ? await readRecordsFromStdinWithFormat(process.stdin, readOptions)
        : await readRecordsFromFileWithFormat(options.input, readOptions);
      const conversion = convertRecordsToXlsx(input.records, validation.mapping, {
        workbookMetadata: {
          sourceFileName,
          sourceFormat: input.format === "jsonl" ? "JSONL" : "JSON",
          mappingFileName
        }
      });
      if (conversion.status === "failure" || !conversion.xlsx) {
        return writeExpectedFailure(conversion, options.resultFormat, io);
      }
      await writeFile(temporaryPath, conversion.xlsx);
      conversionDetails = { diagnostics: conversion.diagnostics };
    }
    await rename(temporaryPath, options.output);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    const diagnostic: Diagnostic = error instanceof InputParseError
      ? { code: "INPUT_PARSE_ERROR", message: error.message, severity: "error", source: { input: error.sourceName, line: error.line } }
      : { code: streaming ? "STREAM_CONVERSION_ERROR" : "INPUT_READ_ERROR", message: error instanceof Error ? error.message : "Unable to complete conversion.", severity: "error", source: { input: options.input } };
    return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: [diagnostic], artifacts: [] }, options.resultFormat, io);
  }
  const result = {
    status: "success",
    command: "convert",
    diagnostics: conversionDetails.diagnostics as Diagnostic[],
    artifacts: [{ kind: "xlsx", path: options.output }],
    ...(streaming ? {
      inputMode: conversionDetails.inputMode,
      recordsProcessed: conversionDetails.recordsProcessed,
      rowsWritten: conversionDetails.rowsWritten
    } : {})
  };
  if (options.resultFormat === "json") io.stdout.write(`${JSON.stringify(result)}\n`);
  else {
    writeDiagnosticsText(result.diagnostics, io);
    io.stdout.write(`Wrote XLSX: ${options.output}\n`);
  }
  return 0;
}
