import { resolve } from "node:path";

import type { InputFormat } from "./record-reader.ts";

export type ResultFormat = "text" | "json";

export interface ConvertCommandOptions {
  input: string;
  output: string;
  mapping?: string;
  mappingOutput?: string;
  inputFormat?: InputFormat;
  progressInterval: number;
  overwrite: boolean;
  resultFormat: ResultFormat;
}

export interface InspectCommandOptions {
  input: string;
  inputFormat?: InputFormat;
  resultFormat: ResultFormat;
  maxRecords: number;
  sampleValues: number;
}

export interface ValidateMappingCommandOptions {
  mapping: string;
  resultFormat: ResultFormat;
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

export function parseConvertOptions(args: string[]): ConvertCommandOptions | string {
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

    if (!["--input", "--input-format", "--output", "--mapping", "--mapping-output", "--progress-interval", "--result-format"].includes(option)) {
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
    if (option === "--mapping-output") values.mappingOutput = value;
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

  for (const required of ["input", "output"] as const) {
    if (!values[required]) return `Missing required option: --${required}`;
  }
  if (!values.mapping && values.input === "-") {
    return "Automatic mapping requires --input to be a file path; stdin requires --mapping.";
  }
  if (values.mapping && values.mappingOutput) {
    return "--mapping-output is available only when --mapping is omitted.";
  }
  if (values.mappingOutput === "-") {
    return "--mapping-output must be a file path.";
  }
  if (values.mappingOutput && resolve(values.mappingOutput) === resolve(values.output!)) {
    return "--mapping-output must differ from --output.";
  }
  if (values.output === "-") {
    return "--output must be a file path because XLSX is a binary artifact.";
  }

  return values as ConvertCommandOptions;
}

export function parseInspectOptions(args: string[]): InspectCommandOptions | string {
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

export function parseValidateMappingOptions(args: string[]): ValidateMappingCommandOptions | string {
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
