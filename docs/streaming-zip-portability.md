# Streaming ZIP Portability Contract

## Scope and responsibility boundary

The product-local ZIP implementation is split into two layers.

- `src/ts/stored-zip.ts` implements deterministic ZIP32 serialization with a
  stored compatibility API and a DEFLATE output API.
- `src/ts/office-zip.ts` is a thin adapter used by the XLSX writers.
- `src/ts/xlsx-writer.ts` and `src/ts/streaming-converter.ts` decide which OPC/XLSX parts
  exist and how workbook XML is assembled.

The generic layer does not know about worksheets, relationships, content types, cell
styles, or the generated `README` sheet. Those product semantics must not move into
`miku-ms-office-core`.

## Current API candidate

The product-local implementation exercises the following API shape before proposing it
to core.

```ts
interface StoredZipMemoryEntry {
  path: string;
  data: Uint8Array | string;
}

interface StoredZipFileEntry {
  path: string;
  filePath: string;
}

interface StoredZipSink {
  write(data: Uint8Array): Promise<void>;
}

function writeStoredZip(entries: StoredZipMemoryEntry[]): Uint8Array;

function writeStoredZipToSink(
  entries: Array<StoredZipMemoryEntry | StoredZipFileEntry>,
  sink: StoredZipSink
): Promise<void>;

function writeStoredZipFile(
  outputPath: string,
  entries: Array<StoredZipMemoryEntry | StoredZipFileEntry>
): Promise<void>;

function writeDeflatedZip(entries: StoredZipMemoryEntry[]): Uint8Array;

function writeDeflatedZipFile(
  outputPath: string,
  entries: Array<StoredZipMemoryEntry | StoredZipFileEntry>
): Promise<void>;
```

`writeStoredZipToSink` awaits every write before reusing its 64 KiB file buffer. A sink
must consume the complete supplied chunk before its promise resolves. The file adapter
handles partial Node.js `FileHandle.write` results internally.

The XLSX adapter uses the DEFLATE functions. Memory entries are compressed with raw
DEFLATE at level 9. File-backed entries are compressed through a 64 KiB stream into a
temporary raw-DEFLATE file before the ZIP headers are written, so the completed
worksheet and completed XLSX are not buffered in memory.

## Runtime and ZIP constraints

- Node.js 20 or later is required for the current file-backed implementation.
- ZIP `store` is retained for core 0.6.0 compatibility verification. Generated XLSX
  packages use ZIP method 8 (DEFLATE); ZIP64 is not supported.
- Entry paths use UTF-8, stable code-unit ordering, and the OPC normalization semantics
  used by `miku-ms-office-core 0.6.0`.
- Entry timestamps are fixed at the DOS representation of 1980-01-01 00:00:00.
- Entry count is limited to 65,535.
- Entry sizes, local offsets, and central-directory size and offset are limited to
  unsigned 32-bit values.
- A UTF-8 entry path is limited to 65,535 bytes.
- A stored file-backed entry is read twice: once in 64 KiB chunks for incremental CRC32
  and once in 64 KiB chunks for output.
- A deflated file-backed entry is read once for raw-DEFLATE output and once for
  incremental CRC32. The compressed temporary file is then copied in 64 KiB chunks.
  This avoids data descriptors and keeps the source worksheet and completed XLSX out
  of memory.
- The generic writer does not provide transactional output. The conversion layer owns
  temporary-file cleanup and atomic rename to the requested XLSX path.

The number of central-directory records and memory entries remains proportional to the
number and size of in-memory package parts. Large worksheet XML is file-backed, so its
content size does not determine the writer's buffer size.

## Core 0.6.0 compatibility verification

The offline unit test fixture
`tests/fixtures/core-zip-compat-v0.6.0.json` records:

- the exact core Release asset URL and SHA-256
- the options `compression: "store"` and `order: "stable"`
- representative memory entries
- the byte length and SHA-256 produced by core

`npm test` checks the local memory writer against those core-generated golden values.
This keeps the normal test suite independent from the network and from a machine-specific
absolute path.

For a direct byte comparison, download the recorded versioned Release asset, verify that
its SHA-256 is the one in the fixture, and run:

```bash
MIKU_MS_OFFICE_CORE_RUNTIME=/absolute/path/to/miku-ms-office-core-0.6.0.mjs \
  npm run verify:core-zip-compat
```

The environment variable is operational input. Its absolute value must not be committed
to the repository. The verification script refuses a runtime whose SHA-256 differs from
the recorded Release asset.

## Bounded-memory measurement

The reproducible product-level benchmark remains:

```bash
/usr/bin/time -l npm run benchmark:jsonl -- 100000
```

Record the command, Node.js version, operating system, record count, input and output
bytes, elapsed time, and `maximum resident set size`. Repeat with larger record counts.
The row count may increase file size and elapsed time, but worksheet contents must remain
file-backed and processed in 64 KiB chunks. A single JSONL line and in-memory package
metadata remain documented exceptions to a strict constant-memory claim.

Historical stored-ZIP measurement on 2026-07-27, using Node.js 26.5.0 and macOS 26.3.1:

| Records | Input bytes | Output bytes | Conversion time | Maximum resident set size |
| ---: | ---: | ---: | ---: | ---: |
| 10,000 | 862,788 | 2,512,973 | 296 ms | 71,237,632 bytes |
| 100,000 | 8,827,790 | 26,092,993 | 1,821 ms | 94,896,128 bytes |

This table predates DEFLATE XLSX output and is retained only as the bounded-memory
baseline. It is not a current compressed-output size measurement. This is a reproducible
reference observation, not a cross-platform memory limit.

DEFLATE measurement on 2026-07-28, using the same Node.js 26.5.0 and macOS 26.3.1
environment:

| Records | Input bytes | Output bytes | Conversion time | Maximum resident set size |
| ---: | ---: | ---: | ---: | ---: |
| 10,000 | 862,788 | 262,032 | 387 ms | 71,450,624 bytes |
| 100,000 | 8,827,790 | 2,600,552 | 2,455 ms | 122,224,640 bytes |

Compared with the stored baseline, the DEFLATE artifacts were about 90% smaller at
both record counts. From 10,000 to 100,000 records, output size grew by about ten times
while maximum resident memory grew by about 71%. At 100,000 records, maximum resident
memory was about 29% higher than the stored baseline while the output was about 90%
smaller. These are reproducible reference observations, not cross-platform performance
or memory limits.

## Proposed migration to miku-ms-office-core

1. Carry the generic path normalization, ZIP32 guards, incremental CRC32, file-backed
   entry, and async sink contracts into a core proposal.
2. Add core tests that compare its memory path with `writeZipPackage` and exercise
   file-backed entries larger than 64 KiB.
3. Publish a versioned core Release asset with a recorded SHA-256.
4. Vendor or otherwise pin that reviewed asset according to the consuming repository's
   dependency policy.
5. Replace only the implementation behind `office-zip.ts`; keep XLSX part assembly in
   this product.
6. Run unit tests, core compatibility verification, byte reproducibility tests, JSONL
   streaming E2E tests, bundle/runtime smoke tests, and the bounded-memory benchmark.
7. Remove the product-local generic implementation only after output bytes, atomic
   conversion behavior, and memory bounds remain equivalent.

Adoption by core and replacement of the local implementation are follow-up operations,
not prerequisites for validating this product-local contract.
