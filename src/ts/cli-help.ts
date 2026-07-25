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
