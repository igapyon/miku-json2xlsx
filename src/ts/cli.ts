import packageJson from "../../package.json" with { type: "json" };
import { access, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { Diagnostic, OperationResult } from "./diagnostics.ts";
import { inspectRecords } from "./inspector.ts";
import type { InspectionReport } from "./inspector.ts";
import {
  readJsonlRecordsFromFile,
  readJsonlRecordsFromStream,
  readRecordsFromFile,
  readRecordsFromStdin
} from "./node-input.ts";
import { InputParseError } from "./record-reader.ts";
import type { InputFormat } from "./record-reader.ts";
import { parseAndValidateMapping } from "./mapping.ts";
import { convertRecordsToXlsx } from "./converter.ts";
import { convertJsonlStreamToXlsxFile } from "./streaming-converter.ts";

export interface CliIo {
  stdout: Pick<NodeJS.WriteStream, "write">;
  stderr: Pick<NodeJS.WriteStream, "write">;
}

export interface ConvertCommandOptions {
  input: string;
  output: string;
  mapping: string;
  inputFormat?: InputFormat;
  progressInterval: number;
  overwrite: boolean;
  resultFormat: "text" | "json";
}

export interface InspectCommandOptions {
  input: string;
  inputFormat?: InputFormat;
  resultFormat: "text" | "json";
  maxRecords: number;
  sampleValues: number;
}

export interface ValidateMappingCommandOptions {
  mapping: string;
  resultFormat: "text" | "json";
}

export const DEFAULT_IO: CliIo = {
  stdout: process.stdout,
  stderr: process.stderr
};

export const HELP_TEXT = `miku-json2xlsx - local-first JSON / JSONL to XLSX converter

Usage:
  miku-json2xlsx convert --input <path|-> --output <path.xlsx> --mapping <path> [options]
  miku-json2xlsx inspect --input <path|-> [options]
  miku-json2xlsx validate-mapping --mapping <path> [--result-format text|json]
  miku-json2xlsx --help
  miku-json2xlsx --version

Description:
  Inspects JSON / JSONL structure for paths, types, missing and null values,
  nesting, array element types, and bounded representative samples. The convert
  command writes typed root records and mapped child arrays to deterministic
  XLSX sheets while retaining record and parent tracking columns.

Recommended agent workflow:
  1. Run inspect --result-format json and review inspection.scope.
  2. Create an explicit mapping, then run validate-mapping.
  3. Run convert --result-format json with the validated mapping.
  4. Check the exit code, status, diagnostics, artifacts, and stream statistics.
  The CLI does not infer or approve a mapping with AI.

Default behavior:
  Input, output, and mapping must be explicit. Existing output is protected
  unless --overwrite is present. Result format defaults to text. No network
  access is performed.

Inputs:
  --input accepts a UTF-8 JSON / JSONL path or - for stdin.
  inspect and convert can explicitly select json or jsonl with --input-format.
  --mapping accepts an explicit mapping path.
  validate-mapping reads a UTF-8 JSON mapping and reports its schema diagnostics.
  convert reads the input and mapping, then writes the requested XLSX artifact.
  JSONL input is processed incrementally when selected by .jsonl extension or
  --input-format jsonl. Progress is written only to stderr.

Outputs:
  --help writes this runtime contract to stdout.
  --version writes the product name and package version to stdout.
  A machine-readable operation result is written to stdout with
  --result-format json. Text diagnostics are written to stderr.
  XLSX is written only to the explicit --output path; binary XLSX is never mixed
  into normal stdout.

Generated artifacts:
  npm run build writes development modules under dist/.
  npm run build:bundle writes generated release candidates under bundle/.
  Generated artifacts are not hand-maintained and are ignored by Git.

Overwrite behavior:
  --overwrite explicitly permits replacing --output. Conversion completes to a
  temporary file before the output path is replaced.
  Build commands replace generated development and bundle files.

Machine-readable output contract:
  --result-format json writes one stable JSON object to stdout. Inspect results
  use schemaVersion 1. Expected failures use status=failure and structured
  diagnostics. Progress or runtime log text is not mixed into stdout.
  Successful convert results list completed XLSX files in artifacts. Streamed
  JSONL results also report inputMode, recordsProcessed, and rowsWritten.

Diagnostics / warnings:
  Diagnostics contain code, message, severity, and optional source location.
  Safe conversions with warnings return status=success and exit code 0.
  Conversion errors return status=failure and do not publish a partial XLSX.
  Usage errors and unexpected runtime errors are written to stderr.

Scope boundaries:
  This CLI does not convert DOCX/PPTX, reverse XLSX to JSON, design arbitrary
  report layouts, or make AI mapping decisions. JSON arrays and single objects
  are buffered; bounded-memory conversion applies to JSONL. Initial child sheets
  must directly reference the root and use one trailing [] array marker.

Exit codes:
  0  success
  1  expected processing or semantic failure
  2  invalid CLI usage or malformed input without a safe operation result
  3  unexpected runtime error

Options:
  --input <path|->          JSON / JSONL file path, or - for stdin.
  --input-format <format>   json or jsonl; otherwise infer from path/content.
  --output <path.xlsx>      XLSX output path. - is not accepted.
  --mapping <path>          Explicit mapping file path.
  --progress-interval <n>   Report every n streamed records to stderr (default: 0).
  --overwrite               Permit replacement of an existing output.
  --result-format <format>  text (default) or json.
  --max-records <count>     Inspect at most this many records (default: 1000).
  --sample-values <count>   Keep at most this many samples per path (default: 3).
  --help                    Show this help and exit.
  --version                 Show product name and package version and exit.

Examples:
  miku-json2xlsx convert --input records.json --output records.xlsx --mapping mapping.json
  miku-json2xlsx convert --input - --input-format jsonl --output records.xlsx --mapping mapping.json --result-format json
  miku-json2xlsx inspect --input records.jsonl --result-format json
  miku-json2xlsx validate-mapping --mapping mapping.json --result-format json
  miku-json2xlsx inspect --input - --input-format json --max-records 100

References:
  README.md
  docs/cli-contract.md
  docs/agent-json-contract.md
  docs/conversion-diagnostics.md
  docs/mapping-schema.md
  docs/project-goal.md
  docs/reproducibility.md
  docs/streaming-jsonl.md
`;

function writeUsageError(message: string, io: CliIo): number {
  io.stderr.write(`${message}\nRun miku-json2xlsx --help for the current contract.\n`);
  return 2;
}

function parseConvertOptions(args: string[]): ConvertCommandOptions | string {
  const values: Partial<ConvertCommandOptions> = {
    overwrite: false,
    progressInterval: 0,
    resultFormat: "text"
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--overwrite") {
      if (seen.has(option)) return `Option ${option} must not be repeated.`;
      seen.add(option);
      values.overwrite = true;
      continue;
    }

    if (!["--input", "--input-format", "--output", "--mapping", "--progress-interval", "--result-format"].includes(option)) {
      return `Unsupported convert option: ${option}`;
    }
    if (seen.has(option)) return `Option ${option} must not be repeated.`;

    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return `Option ${option} requires a value.`;
    }
    seen.add(option);
    index += 1;

    if (option === "--input") values.input = value;
    if (option === "--input-format") {
      if (value !== "json" && value !== "jsonl") return "--input-format must be json or jsonl.";
      values.inputFormat = value;
    }
    if (option === "--output") values.output = value;
    if (option === "--mapping") values.mapping = value;
    if (option === "--progress-interval") {
      const parsed = parseIntegerOption(value, option, true, 1_000_000_000);
      if (typeof parsed === "string") return parsed;
      values.progressInterval = parsed;
    }
    if (option === "--result-format") {
      if (value !== "text" && value !== "json") {
        return "--result-format must be text or json.";
      }
      values.resultFormat = value;
    }
  }

  for (const required of ["input", "output", "mapping"] as const) {
    if (!values[required]) return `Missing required option: --${required}`;
  }
  if (values.output === "-") {
    return "--output must be a file path because XLSX is a binary artifact.";
  }

  return values as ConvertCommandOptions;
}

function parseIntegerOption(
  value: string,
  option: string,
  allowZero: boolean,
  maximum: number
): number | string {
  if (!/^\d+$/.test(value)) return `${option} must be an integer.`;
  const parsed = Number(value);
  const minimum = allowZero ? 0 : 1;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    return (
      `${option} must be ${allowZero ? "a non-negative" : "a positive"} safe integer ` +
      `no greater than ${maximum}.`
    );
  }
  return parsed;
}

function parseInspectOptions(args: string[]): InspectCommandOptions | string {
  const values: Partial<InspectCommandOptions> = {
    resultFormat: "text",
    maxRecords: 1000,
    sampleValues: 3
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (!["--input", "--input-format", "--result-format", "--max-records", "--sample-values"].includes(option)) {
      return `Unsupported inspect option: ${option}`;
    }
    if (seen.has(option)) return `Option ${option} must not be repeated.`;

    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return `Option ${option} requires a value.`;
    }
    seen.add(option);
    index += 1;

    if (option === "--input") values.input = value;
    if (option === "--input-format") {
      if (value !== "json" && value !== "jsonl") return "--input-format must be json or jsonl.";
      values.inputFormat = value;
    }
    if (option === "--result-format") {
      if (value !== "text" && value !== "json") return "--result-format must be text or json.";
      values.resultFormat = value;
    }
    if (option === "--max-records") {
      const parsed = parseIntegerOption(value, option, false, 1_000_000);
      if (typeof parsed === "string") return parsed;
      values.maxRecords = parsed;
    }
    if (option === "--sample-values") {
      const parsed = parseIntegerOption(value, option, true, 20);
      if (typeof parsed === "string") return parsed;
      values.sampleValues = parsed;
    }
  }

  if (!values.input) return "Missing required option: --input";
  return values as InspectCommandOptions;
}

function parseValidateMappingOptions(args: string[]): ValidateMappingCommandOptions | string {
  const values: Partial<ValidateMappingCommandOptions> = { resultFormat: "text" };
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (!["--mapping", "--result-format"].includes(option)) {
      return `Unsupported validate-mapping option: ${option}`;
    }
    if (seen.has(option)) return `Option ${option} must not be repeated.`;
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) return `Option ${option} requires a value.`;
    seen.add(option);
    index += 1;
    if (option === "--mapping") values.mapping = value;
    if (option === "--result-format") {
      if (value !== "text" && value !== "json") return "--result-format must be text or json.";
      values.resultFormat = value;
    }
  }
  if (!values.mapping) return "Missing required option: --mapping";
  return values as ValidateMappingCommandOptions;
}

function writeExpectedFailure(result: OperationResult, format: "text" | "json", io: CliIo): number {
  if (format === "json") {
    io.stdout.write(`${JSON.stringify(result)}\n`);
  } else {
    for (const diagnostic of result.diagnostics) {
      io.stderr.write(`${diagnostic.severity}: [${diagnostic.code}] ${diagnostic.message}\n`);
    }
  }
  return 1;
}

function renderTypes(types: Array<{ type: string; count: number }>): string {
  return types.length === 0 ? "-" : types.map(({ type, count }) => `${type}:${count}`).join(",");
}

function writeInspectionText(report: InspectionReport, source: string, io: CliIo): void {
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

async function runInspect(options: InspectCommandOptions, io: CliIo): Promise<number> {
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

async function runValidateMapping(options: ValidateMappingCommandOptions, io: CliIo): Promise<number> {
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

async function runConvert(options: ConvertCommandOptions, io: CliIo): Promise<number> {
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
  try {
    if (streaming) {
      const records = options.input === "-"
        ? readJsonlRecordsFromStream(process.stdin)
        : readJsonlRecordsFromFile(options.input);
      const conversion = await convertJsonlStreamToXlsxFile(records, validation.mapping, temporaryPath, {
        progressInterval: options.progressInterval,
        onProgress: (count) => io.stderr.write(`progress: ${count} records processed\n`)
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
      const records = options.input === "-"
        ? await readRecordsFromStdin(process.stdin, readOptions)
        : await readRecordsFromFile(options.input, readOptions);
      const conversion = convertRecordsToXlsx(records, validation.mapping);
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
    for (const diagnostic of result.diagnostics) {
      io.stderr.write(`${diagnostic.severity}: [${diagnostic.code}] ${diagnostic.message}\n`);
    }
    io.stdout.write(`Wrote XLSX: ${options.output}\n`);
  }
  return 0;
}

export async function runCli(args: string[], io: CliIo = DEFAULT_IO): Promise<number> {
  if (args.length === 1 && args[0] === "--help") {
    io.stdout.write(HELP_TEXT);
    return 0;
  }

  if (args.length === 1 && args[0] === "--version") {
    io.stdout.write(`miku-json2xlsx ${packageJson.version}\n`);
    return 0;
  }

  if (args.includes("--help") || args.includes("--version")) {
    return writeUsageError("Use --help or --version without other arguments.", io);
  }

  if (args.length === 0) {
    return writeUsageError("No command was provided.", io);
  }

  if (args[0] === "convert") {
    const options = parseConvertOptions(args.slice(1));
    if (typeof options === "string") {
      return writeUsageError(options, io);
    }
    return runConvert(options, io);
  }

  if (args[0] === "inspect") {
    const options = parseInspectOptions(args.slice(1));
    if (typeof options === "string") {
      return writeUsageError(options, io);
    }
    return runInspect(options, io);
  }

  if (args[0] === "validate-mapping") {
    const options = parseValidateMappingOptions(args.slice(1));
    if (typeof options === "string") return writeUsageError(options, io);
    return runValidateMapping(options, io);
  }

  return writeUsageError(`Unsupported command or argument: ${args[0]}`, io);
}

export async function runCliMain(args: string[], io: CliIo = DEFAULT_IO): Promise<number> {
  try {
    return await runCli(args, io);
  } catch (error) {
    io.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 3;
  }
}
