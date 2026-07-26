export const HELP_TEXT = `miku-json2xlsx - beta local-first JSON / JSONL to XLSX converter

Usage:
  miku-json2xlsx inspect --input <path|-> [options]
  miku-json2xlsx validate-mapping --mapping <path> [options]
  miku-json2xlsx convert --input <path|-> --output <path.xlsx> --mapping <path> [options]
  miku-json2xlsx --help
  miku-json2xlsx --version

Description:
  Inspects JSON / JSONL structure for paths, types, missing and null values,
  nesting, array element types, and bounded representative samples. The convert
  command writes a self-describing README cover, typed root records, and mapped
  child arrays to deterministic XLSX sheets while retaining tracking columns.
  This is beta software: preserve the source data and review generated workbooks.

Recommended agent workflow:
  1. Run inspect --result-format json and review inspection.scope.
  2. Create an explicit mapping, then run validate-mapping --result-format json.
  3. Run convert --result-format json with the validated mapping.
  4. Check the exit code, status, diagnostics, artifacts, and stream statistics.
  The CLI does not infer or approve a mapping with AI.

Minimal mapping v1:
  {
    "schemaVersion": 1,
    "sheets": [{
      "name": "Records",
      "kind": "root",
      "sourcePath": "$",
      "recordIdColumn": "record_id",
      "sourceRecordColumn": "source_record",
      "columns": [
        { "name": "id", "sourcePath": "$.id", "type": "number" }
      ]
    }]
  }
  A child sheet additionally requires parentSheet, parentIdColumn,
  childOrderColumn, sourceRecordColumn, and a sourcePath ending in [].

Default behavior:
  Input, output, and mapping must be explicit. Existing output is protected
  unless --overwrite is present. Result format defaults to text. No network
  access is performed.

Inputs:
  --input accepts a UTF-8 JSON / JSONL path or - for stdin.
  inspect and convert can explicitly select json or jsonl with --input-format.
  --mapping accepts a UTF-8 JSON mapping v1 file.
  JSONL input is processed incrementally when selected by .jsonl extension or
  --input-format jsonl. Progress is written only to stderr.

Outputs:
  --help writes this runtime contract to stdout.
  --version writes the product name and package version to stdout.
  --result-format json writes one machine-readable operation result to stdout.
  Text diagnostics and JSONL progress are written to stderr.
  convert writes one XLSX only to --output; binary XLSX is never mixed into
  normal stdout and no sidecar files are generated.

Generated artifacts:
  Normal convert usage generates the XLSX named by --output. Its first sheet is
  an English README data dictionary, followed by the root and mapped child
  sheets. Development builds also create ignored dist/ and bundle/ files.

Overwrite behavior:
  --overwrite explicitly permits replacing --output. Conversion completes to a
  temporary file before the output path is replaced.

Machine-readable output contract:
  --result-format json writes one stable JSON object to stdout. Inspect results
  use schemaVersion 1. Expected failures use status=failure and structured
  diagnostics. Successful convert results list completed XLSX files in
  artifacts. Streamed JSONL results also report inputMode, recordsProcessed,
  and rowsWritten.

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

Convert options:
  --input <path|->          JSON / JSONL file path, or - for stdin.
  --input-format <format>   json or jsonl; otherwise infer from path/content.
  --output <path.xlsx>      XLSX output path. - is not accepted.
  --mapping <path>          Explicit mapping v1 file path.
  --progress-interval <n>   Report every n streamed records to stderr (default: 0).
  --overwrite               Permit replacement of an existing output.
  --result-format <format>  text (default) or json.

Inspect options:
  --input <path|->          JSON / JSONL file path, or - for stdin.
  --input-format <format>   json or jsonl; otherwise infer from path/content.
  --max-records <count>     Inspect at most this many records (default: 1000).
  --sample-values <count>   Keep at most this many samples per path (default: 3).
  --result-format <format>  text (default) or json.

Validate-mapping options:
  --mapping <path>          Explicit mapping v1 file path.
  --result-format <format>  text (default) or json.

Global metadata options:
  --help                    Show this help and exit.
  --version                 Show product name and package version and exit.

Examples:
  miku-json2xlsx inspect --input records.jsonl --result-format json
  miku-json2xlsx validate-mapping --mapping mapping.json --result-format json
  miku-json2xlsx convert --input records.json --output records.xlsx --mapping mapping.json --result-format json
  miku-json2xlsx convert --input - --input-format jsonl --output records.xlsx --mapping mapping.json --result-format json

References:
  https://github.com/igapyon/miku-json2xlsx
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/cli-contract.md
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/agent-json-contract.md
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/conversion-diagnostics.md
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/mapping-schema.md
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/reproducibility.md
  https://github.com/igapyon/miku-json2xlsx/blob/devel/docs/streaming-jsonl.md
`;
