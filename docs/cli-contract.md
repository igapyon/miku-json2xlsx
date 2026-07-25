# CLI Contract

## 現在の実装

現在はmetadata command、入力構造を調査する`inspect`、mapping schemaを検証する
`validate-mapping`、将来の変換処理に先立つ`convert` command契約を実装している。

```bash
npm run cli -- --help
npm run cli -- --version
npm run cli -- inspect --input records.jsonl --result-format json
npm run cli -- validate-mapping --mapping mapping.json --result-format json
npm run cli -- convert \
  --input records.json \
  --output records.xlsx \
  --mapping mapping.json
```

`--help` と `--version` は単独で指定する。引数なし、未知の引数、metadata commandと別引数の混在はusage errorになる。

`validate-mapping` は変換を行わず、UTF-8 JSON mappingのschema、JSON path、sheetとcolumnの
名前衝突、追跡列、親sheet、型を検証する。詳細は[mapping-schema.md](./mapping-schema.md)を参照する。
`convert` は入力、出力、mapping、overwrite、result formatの引数を検証する。
XLSX生成はまだ実装していないため、正しい呼び出しには
`CONVERSION_NOT_IMPLEMENTED` diagnosticを返し、終了コードは `1` になる。
この段階では入力ファイル、mappingファイル、出力ファイルを読み書きしない。

## Convert command

```text
miku-json2xlsx convert \
  --input <path|-> \
  --output <path.xlsx> \
  --mapping <path> \
  [--overwrite] \
  [--result-format text|json]
```

- `--input`: UTF-8 JSON / JSONLファイル、またはstdinを表す `-`
- `--output`: XLSX出力先。binary artifactを通常stdoutへ混在させないため `-` は不可
- `--mapping`: 明示的なmappingファイル
- `--overwrite`: 既存出力の置換を明示的に許可する
- `--result-format`: `text` または `json`。defaultは `text`

実際のJSON / JSONL読込はruntime APIとして実装済みだが、CLI conversionとの接続は後続Issueで扱う。
XLSX生成は後続Issueの責務である。

## Inspect command

```text
miku-json2xlsx inspect \
  --input <path|-> \
  [--input-format json|jsonl] \
  [--result-format text|json] \
  [--max-records <count>] \
  [--sample-values <count>]
```

`inspect`はJSON pathごとに出現、欠損、null、値数、型候補、配列要素型、
上限付き代表sampleを集計する。defaultでは最大1000レコードを調査し、
全件調査の`full`と上限で打ち切った`sampled`をresultへ明記する。

JSON result schemaと各countの意味は[inspect-schema.md](./inspect-schema.md)を参照する。

## Validate mapping command

```text
miku-json2xlsx validate-mapping --mapping <path> [--result-format text|json]
```

mappingが有効なら終了コード`0`、不正または読込不能なら構造化`MAPPING_*` diagnosticと終了コード`1`を返す。
`--result-format json`では検証済みmappingを含む単一JSON objectをstdoutへ返す。

## Stream契約

- stdout: 成功したmetadata commandの結果
- stdout: `--result-format json` の単一machine-readable `OperationResult`
- stdout: 成功した`inspect`のtext report
- stderr: text diagnostic、usage error、予期しないruntime error
- XLSX: 明示した `--output` ファイル。通常stdoutへbinaryを出力しない
- metadata commandはファイルを読み書きせず、networkへ接続しない
- machine-readable stdoutへprogressやruntime logを混在させない

## Exit code

- `0`: 成功
- `1`: 期待される処理失敗またはsemantic failure
- `2`: CLI usage、または通常resultを安全に構築できないmalformed input
- `3`: 予期しないruntime error

入力不正、mapping不正、変換失敗などの詳細は終了コードを増やさず、
構造化diagnosticの `code` で区別する。

## Machine-readable result

`--result-format json` はstdoutへ1つのJSON objectを出力する。
`inspect`は`schemaVersion: 1`のinspection resultを返す。

```json
{
  "status": "failure",
  "command": "convert",
  "diagnostics": [
    {
      "code": "CONVERSION_NOT_IMPLEMENTED",
      "message": "The convert command contract is available, but XLSX generation is not implemented yet.",
      "severity": "error",
      "source": {
        "input": "records.json"
      }
    }
  ],
  "artifacts": []
}
```

`diagnostics[]` は次を持つ。

- `code`: programが分岐に利用できる安定した識別子
- `message`: 人が読める説明
- `severity`: `info`、`warning`、`error`
- `source`: 入力名、行番号、record番号、JSON pathなどの任意のsource location

## Generated artifacts

- `dist/core.js`: development用core module
- `dist/runtime.js`: development用runtime module
- `dist/cli.js`: development用CLI module
- `bundle/miku-json2xlsx.mjs`: executable CLI bundle
- `bundle/miku-json2xlsx-runtime.mjs`: import可能なruntime bundle
- `bundle/miku-json2xlsx-sources.tgz`: source archive

これらは生成物であり、直接編集しない。

## Overwrite契約

現在の `convert` foundationはファイルを生成しない。
XLSX生成後は、既存の `--output` をdefaultで保護し、`--overwrite` 指定時だけ置換する。
出力途中の失敗で不完全なXLSXを完成artifactとして残さない。

## 未実装の将来機能

次は計画中であり、現在のCLIで利用できる機能ではない。

- CLI conversionからのJSON、JSONL、stdin読込（runtime APIは実装済み）
- XLSX artifact生成
- 実変換のtext summaryとwarning
- 実変換でのoverwrite

## Runtime入力API

変換CLIの実装に先立ち、runtime bundleはJSON配列、単一JSONオブジェクト、JSONLを
統一的なレコード列へ読み取るAPIを提供する。

- `readRecords(text, options)`: 文字列を同期的に読む
- `readRecordsFromFile(path, options)`: UTF-8ファイルを読む
- `readRecordsFromStdin(input, options)`: stdinなどの非同期入力を読む
- `inspectRecords(records, options)`: path、型、欠損、sampleを決定的に集計する

`InputRecord` は連番の `recordNumber`、元入力の `inputLine`、JSON値の `value` を持つ。
`options.format` による明示指定を最優先し、拡張子 `.json` / `.jsonl` があればそれに従う。
拡張子のない入力（stdinを含む）は、有効なJSON配列または単一JSONオブジェクトをJSONとして、
それ以外をJSONLとして判定できる。
JSONLの空行は無視する。構文エラーは `InputParseError` として入力元・行番号を含めて返す。

再現性の範囲は [reproducibility.md](./reproducibility.md) を参照する。
inspectのmachine-readable schemaは[inspect-schema.md](./inspect-schema.md)を参照する。
詳細な設計と完了条件は [project-goal.md](./project-goal.md) とGitHub Issuesを参照する。
