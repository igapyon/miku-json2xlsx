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
import { generateAutoMapping } from "./auto-mapping.ts";
import { convertRecordsToXlsx } from "./converter.ts";
import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import { inspectRecords } from "./inspector.ts";
import { parseAndValidateMapping } from "./mapping.ts";
import type { Mapping } from "./mapping.ts";
import {
  readJsonlRecordsFromFile,
  readJsonlRecordsFromStream,
  readRecordsFromFile,
  readRecordsFromFileWithFormat,
  readRecordsFromStdin,
  readRecordsFromStdinWithFormat,
  type ReadRecordsWithFormatResult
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

interface PreparedFile {
  temporaryPath: string;
  targetPath: string;
}

async function publishPreparedFiles(files: PreparedFile[], overwrite: boolean): Promise<void> {
  const backups: Array<{ backupPath: string; targetPath: string }> = [];
  const published: string[] = [];
  const transactionId = `${Date.now()}-${process.pid}`;
  try {
    for (const [index, file] of files.entries()) {
      if (!await outputExists(file.targetPath)) continue;
      if (!overwrite) throw new Error(`Output already exists: ${file.targetPath}`);
      const backupPath = join(
        dirname(file.targetPath),
        `.${basename(file.targetPath)}.${transactionId}-${index}.backup`
      );
      await rename(file.targetPath, backupPath);
      backups.push({ backupPath, targetPath: file.targetPath });
    }
    for (const file of files) {
      await rename(file.temporaryPath, file.targetPath);
      published.push(file.targetPath);
    }
  } catch (error) {
    for (const targetPath of [...published].reverse()) {
      await unlink(targetPath).catch(() => undefined);
    }
    for (const backup of [...backups].reverse()) {
      await rename(backup.backupPath, backup.targetPath).catch(() => undefined);
    }
    throw error;
  }
  for (const backup of backups) {
    await unlink(backup.backupPath).catch(() => undefined);
  }
}

type ConversionMappingMode = "auto" | "explicit";

interface ResolvedConversionMapping {
  status: "success";
  mapping: Mapping;
  mappingMode: ConversionMappingMode;
  mappingFileName: string;
  bufferedInput?: ReadRecordsWithFormatResult;
}

interface FailedConversionMapping {
  status: "failure";
  result: OperationResult;
}

function mappingFailure(diagnostics: Diagnostic[]): FailedConversionMapping {
  return {
    status: "failure",
    result: {
      status: "failure",
      command: "convert",
      diagnostics,
      artifacts: []
    }
  };
}

async function resolveConversionMapping(
  options: ConvertCommandOptions,
  streaming: boolean
): Promise<ResolvedConversionMapping | FailedConversionMapping> {
  if (options.mapping) {
    const mappingPath = options.mapping;
    let mappingText: string;
    try {
      mappingText = await readFile(mappingPath, "utf8");
    } catch (error) {
      return mappingFailure([{
        code: "MAPPING_READ_ERROR",
        message: error instanceof Error ? error.message : "Unable to read mapping file.",
        severity: "error",
        source: { input: mappingPath }
      }]);
    }

    const validation = parseAndValidateMapping(mappingText);
    if (validation.status === "failure" || !validation.mapping) {
      return mappingFailure(validation.diagnostics.map((diagnostic) => ({
        ...diagnostic,
        source: { input: mappingPath, ...diagnostic.source }
      })));
    }
    return {
      status: "success",
      mapping: validation.mapping,
      mappingMode: "explicit",
      mappingFileName: basename(mappingPath)
    };
  }

  if (streaming) {
    const generated = await generateAutoMapping(readJsonlRecordsFromFile(options.input));
    if (generated.status === "failure" || !generated.mapping) {
      return mappingFailure(generated.diagnostics);
    }
    return {
      status: "success",
      mapping: generated.mapping,
      mappingMode: "auto",
      mappingFileName: options.mappingOutput ? basename(options.mappingOutput) : "auto-generated"
    };
  }

  const readOptions = options.inputFormat === undefined ? {} : { format: options.inputFormat };
  const bufferedInput = await readRecordsFromFileWithFormat(options.input, readOptions);
  const generated = await generateAutoMapping(bufferedInput.records);
  if (generated.status === "failure" || !generated.mapping) {
    return mappingFailure(generated.diagnostics);
  }
  return {
    status: "success",
    mapping: generated.mapping,
    mappingMode: "auto",
    mappingFileName: options.mappingOutput ? basename(options.mappingOutput) : "auto-generated",
    bufferedInput
  };
}

export async function runConvert(options: ConvertCommandOptions, io: CliIo): Promise<number> {
  for (const outputPath of [options.output, options.mappingOutput].filter(
    (path): path is string => path !== undefined
  )) {
    if (!options.overwrite && await outputExists(outputPath)) {
      return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: [{ code: "OUTPUT_EXISTS", message: `Output already exists: ${outputPath}. Use --overwrite to replace it.`, severity: "error", source: { input: outputPath } }], artifacts: [] }, options.resultFormat, io);
    }
  }

  const temporaryPath = join(dirname(options.output), `.${Date.now()}-${process.pid}.miku-json2xlsx.tmp`);
  const mappingTemporaryPath = options.mappingOutput
    ? join(dirname(options.mappingOutput), `.${Date.now()}-${process.pid}.miku-json2xlsx-mapping.tmp`)
    : undefined;
  const streaming =
    options.inputFormat === "jsonl" ||
    (options.inputFormat === undefined && options.input !== "-" && options.input.toLowerCase().endsWith(".jsonl"));
  let conversionDetails: Record<string, unknown> = {};
  const sourceFileName = options.input === "-" ? "stdin" : basename(options.input);
  let mappingMode: ConversionMappingMode = options.mapping ? "explicit" : "auto";
  try {
    const resolved = await resolveConversionMapping(options, streaming);
    if (resolved.status === "failure") {
      return writeExpectedFailure(resolved.result, options.resultFormat, io);
    }
    const { mapping, mappingFileName } = resolved;
    mappingMode = resolved.mappingMode;

    if (streaming) {
      const records = options.input === "-"
        ? readJsonlRecordsFromStream(process.stdin)
        : readJsonlRecordsFromFile(options.input);
      const conversion = await convertJsonlStreamToXlsxFile(records, mapping, temporaryPath, {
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
      const input = resolved.bufferedInput ?? (options.input === "-"
        ? await readRecordsFromStdinWithFormat(process.stdin, readOptions)
        : await readRecordsFromFileWithFormat(options.input, readOptions));
      const conversion = convertRecordsToXlsx(input.records, mapping, {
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
    const preparedFiles: PreparedFile[] = [];
    if (options.mappingOutput && mappingTemporaryPath) {
      await writeFile(mappingTemporaryPath, `${JSON.stringify(mapping, null, 2)}\n`, "utf8");
      preparedFiles.push({
        temporaryPath: mappingTemporaryPath,
        targetPath: options.mappingOutput
      });
    }
    preparedFiles.push({ temporaryPath, targetPath: options.output });
    await publishPreparedFiles(preparedFiles, options.overwrite);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    if (mappingTemporaryPath) await unlink(mappingTemporaryPath).catch(() => undefined);
    const diagnostic: Diagnostic = error instanceof InputParseError
      ? { code: "INPUT_PARSE_ERROR", message: error.message, severity: "error", source: { input: error.sourceName, line: error.line } }
      : { code: streaming ? "STREAM_CONVERSION_ERROR" : "INPUT_READ_ERROR", message: error instanceof Error ? error.message : "Unable to complete conversion.", severity: "error", source: { input: options.input } };
    return writeExpectedFailure({ status: "failure", command: "convert", diagnostics: [diagnostic], artifacts: [] }, options.resultFormat, io);
  }
  const result = {
    status: "success",
    command: "convert",
    diagnostics: conversionDetails.diagnostics as Diagnostic[],
    artifacts: [
      { kind: "xlsx", path: options.output },
      ...(options.mappingOutput ? [{ kind: "mapping", path: options.mappingOutput }] : [])
    ],
    mappingMode,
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
