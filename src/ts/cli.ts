import packageJson from "../../package.json" with { type: "json" };

export interface CliIo {
  stdout: Pick<NodeJS.WriteStream, "write">;
  stderr: Pick<NodeJS.WriteStream, "write">;
}

const DEFAULT_IO: CliIo = {
  stdout: process.stdout,
  stderr: process.stderr
};

export const HELP_TEXT = `miku-json2xlsx - local-first JSON / JSONL to XLSX converter

Usage:
  miku-json2xlsx --help
  miku-json2xlsx --version

Description:
  This initial scaffold exposes metadata commands for the future deterministic
  JSON / JSONL to XLSX converter. Conversion and inspection commands are not
  implemented yet.

Default behavior:
  No implicit input, output, network access, or file overwrite is performed.

Inputs:
  No data input is accepted by the current scaffold.

Outputs:
  --help writes this runtime contract to stdout.
  --version writes the product name and package version to stdout.

Generated artifacts:
  npm run build writes development modules under dist/.
  npm run build:bundle writes generated release candidates under bundle/.
  Generated artifacts are not hand-maintained and are ignored by Git.

Overwrite behavior:
  Metadata commands do not write files. Build commands replace generated files.

Machine-readable output contract:
  No conversion-result JSON contract is implemented yet. Planned contracts are
  tracked in docs/project-goal.md and GitHub Issues.

Diagnostics / warnings:
  CLI usage errors are written to stderr.

Exit codes:
  0  metadata command completed successfully
  1  expected processing failure (reserved for conversion commands)
  2  invalid CLI usage or unsupported command
  3  unexpected runtime error

Options:
  --help       Show this help and exit.
  --version    Show product name and package version and exit.

References:
  README.md
  docs/cli-contract.md
  docs/project-goal.md
`;

function writeUsageError(message: string, io: CliIo): number {
  io.stderr.write(`${message}\nRun miku-json2xlsx --help for the current contract.\n`);
  return 2;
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
    return writeUsageError("No command was provided. Conversion is not implemented in the initial scaffold.", io);
  }

  return writeUsageError(`Unsupported command or argument: ${args[0]}`, io);
}
