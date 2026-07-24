import packageJson from "../../package.json" with { type: "json" };

import type { Diagnostic, OperationResult } from "./diagnostics.ts";

export interface CliIo {
  stdout: Pick<NodeJS.WriteStream, "write">;
  stderr: Pick<NodeJS.WriteStream, "write">;
}

export interface ConvertCommandOptions {
  input: string;
  output: string;
  mapping: string;
  overwrite: boolean;
  resultFormat: "text" | "json";
}

export const DEFAULT_IO: CliIo = {
  stdout: process.stdout,
  stderr: process.stderr
};

export const HELP_TEXT = `miku-json2xlsx - local-first JSON / JSONL to XLSX converter

Usage:
  miku-json2xlsx convert --input <path|-> --output <path.xlsx> --mapping <path> [options]
  miku-json2xlsx --help
  miku-json2xlsx --version

Description:
  Defines the deterministic conversion command contract. The current foundation
  validates convert options but does not generate XLSX yet; a valid conversion
  request returns CONVERSION_NOT_IMPLEMENTED with exit code 1.

Default behavior:
  Input, output, and mapping must be explicit. Existing output is protected
  unless --overwrite is present. Result format defaults to text. No network
  access is performed.

Inputs:
  --input accepts a UTF-8 JSON / JSONL path or - for stdin.
  --mapping accepts an explicit mapping path.
  The current CLI foundation validates paths as arguments but does not read them.

Outputs:
  --help writes this runtime contract to stdout.
  --version writes the product name and package version to stdout.
  A machine-readable operation result is written to stdout with
  --result-format json. Text diagnostics are written to stderr.
  XLSX will be written only to the explicit --output path when conversion is
  implemented; binary XLSX is never mixed into normal stdout.

Generated artifacts:
  npm run build writes development modules under dist/.
  npm run build:bundle writes generated release candidates under bundle/.
  Generated artifacts are not hand-maintained and are ignored by Git.

Overwrite behavior:
  --overwrite explicitly permits replacing --output once conversion is
  implemented. The current convert foundation does not create or replace files.
  Build commands replace generated development and bundle files.

Machine-readable output contract:
  --result-format json writes one OperationResult JSON object to stdout.
  Expected failures use status=failure and structured diagnostics. Progress or
  runtime log text must not be mixed into that stdout payload.

Diagnostics / warnings:
  Diagnostics contain code, message, severity, and optional source location.
  Usage errors and unexpected runtime errors are written to stderr.

Exit codes:
  0  success
  1  expected processing or semantic failure
  2  invalid CLI usage or malformed input without a safe operation result
  3  unexpected runtime error

Options:
  --input <path|->          JSON / JSONL file path, or - for stdin.
  --output <path.xlsx>      XLSX output path. - is not accepted.
  --mapping <path>          Explicit mapping file path.
  --overwrite               Permit replacement of an existing output.
  --result-format <format>  text (default) or json.
  --help                    Show this help and exit.
  --version                 Show product name and package version and exit.

Examples:
  miku-json2xlsx convert --input records.json --output records.xlsx --mapping mapping.json
  miku-json2xlsx convert --input - --output records.xlsx --mapping mapping.json --result-format json

References:
  README.md
  docs/cli-contract.md
  docs/project-goal.md
  docs/reproducibility.md
`;

function writeUsageError(message: string, io: CliIo): number {
  io.stderr.write(`${message}\nRun miku-json2xlsx --help for the current contract.\n`);
  return 2;
}

function parseConvertOptions(args: string[]): ConvertCommandOptions | string {
  const values: Partial<ConvertCommandOptions> = {
    overwrite: false,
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

    if (!["--input", "--output", "--mapping", "--result-format"].includes(option)) {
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
    if (option === "--output") values.output = value;
    if (option === "--mapping") values.mapping = value;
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

function createNotImplementedResult(options: ConvertCommandOptions): OperationResult {
  const diagnostic: Diagnostic = {
    code: "CONVERSION_NOT_IMPLEMENTED",
    message: "The convert command contract is available, but XLSX generation is not implemented yet.",
    severity: "error",
    source: {
      input: options.input
    }
  };

  return {
    status: "failure",
    command: "convert",
    diagnostics: [diagnostic],
    artifacts: []
  };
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
    return writeExpectedFailure(createNotImplementedResult(options), options.resultFormat, io);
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
