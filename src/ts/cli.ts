import packageJson from "../../package.json" with { type: "json" };

import { runConvert, runInspect, runValidateMapping } from "./cli-commands.ts";
import { HELP_TEXT } from "./cli-help.ts";
import {
  parseConvertOptions,
  parseInspectOptions,
  parseValidateMappingOptions
} from "./cli-options.ts";
import { DEFAULT_IO, writeUsageError } from "./cli-output.ts";
import type { CliIo } from "./cli-output.ts";

export type {
  ConvertCommandOptions,
  InspectCommandOptions,
  ValidateMappingCommandOptions
} from "./cli-options.ts";
export { DEFAULT_IO } from "./cli-output.ts";
export type { CliIo } from "./cli-output.ts";
export { HELP_TEXT } from "./cli-help.ts";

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
