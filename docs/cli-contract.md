# CLI Contract

## 現在の実装

metadata command、入力構造を調査する`inspect`、mapping schemaを検証する
`validate-mapping`、自動mapping生成、およびroot/child mappingに従う型付きXLSX変換を実装している。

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
`convert` は入力とmappingを読み、root recordのネストしたobjectを列へフラット化し、
子配列を親ID付きの別sheetへ展開する。既存出力は`--overwrite`なしでは保護し、
一時ファイルへの生成が成功してから出力先へ反映する。
生成XLSXのsheet順は、英語の`README`カバー、root、mapping順のchildである。
カバーの詳細は[workbook-cover.md](./workbook-cover.md)を参照する。

## Convert command

```text
miku-json2xlsx convert \
  --input <path|-> \
  --output <path.xlsx> \
  [--mapping <path>] \
  [--mapping-output <path>] \
  [--input-format json|jsonl] \
  [--progress-interval <count>] \
  [--overwrite] \
  [--result-format text|json]
```

- `--input`: UTF-8 JSON / JSONLファイル、またはstdinを表す `-`
- `--output`: XLSX出力先。binary artifactを通常stdoutへ混在させないため `-` は不可
- `--mapping`: 明示的なmappingファイルだけを変換契約として使用する。省略時は入力ファイルからmapping v1を自動生成する
- `--mapping-output`: 自動生成したmappingをJSONファイルへ保存する。既定は保存しない。`--mapping`との併用は不可
- `--input-format`: 入力形式を明示する。`.jsonl` pathは省略時もJSONLとして扱う
- `--progress-interval`: JSONL逐次変換で指定件数ごとにstderrへ進捗を出す。defaultは`0`（無効）
- `--overwrite`: 既存出力の置換を明示的に許可する
- `--result-format`: `text` または `json`。defaultは `text`

JSON / JSONL読込はruntime APIと同じ経路で行う。sheetとcolumnはmapping順、rowは
入力順・子配列順を維持する。v1のchild sheetはroot sheetを直接parentに持ち、
sourcePath末尾に1つの`[]`を置く形式を扱う。

入力ファイルで`--mapping`を省略すると自動mappingを使用する。stdin `-`は二度読み
できないため`--mapping`を必須とする。自動mappingの列生成規則とJSONL二段階走査は
[automatic-mapping.md](./automatic-mapping.md)を参照する。

`.jsonl`ファイル、または`--input-format jsonl`を指定した入力は逐次変換する。
stdinを確実に逐次変換するには`--input-format jsonl`を明示する。JSON配列と単一objectは
従来どおり入力全体を読み込む。詳細は[streaming-jsonl.md](./streaming-jsonl.md)を参照する。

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
- JSONL変換のprogressはstderrだけへ書く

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
  "status": "success",
  "command": "convert",
  "mappingMode": "explicit",
  "diagnostics": [],
  "artifacts": [
    {
      "kind": "xlsx",
      "path": "records.xlsx"
    }
  ]
}
```

`mappingMode`は`explicit`または`auto`であり、成功した変換に使用したmapping modeを示す。
`--mapping-output`を指定した成功結果では、`artifacts`に
`{ "kind": "mapping", "path": "<mapping-output>" }`も含める。

`diagnostics[]` は次を持つ。

- `code`: programが分岐に利用できる安定した識別子
- `message`: 人が読める説明
- `severity`: `info`、`warning`、`error`
- `source`: 入力名、行番号、record番号、JSON pathなどの任意のsource location

変換warningとExcel制約のcode、保存または停止policyは
[conversion-diagnostics.md](./conversion-diagnostics.md)を参照する。

## Generated artifacts

- `dist/core.js`: development用core module
- `dist/runtime.js`: development用runtime module
- `dist/cli.js`: development用CLI module
- `bundle/miku-json2xlsx.mjs`: executable CLI bundle
- `bundle/miku-json2xlsx-runtime.mjs`: import可能なruntime bundle
- `bundle/miku-json2xlsx-sources.tgz`: source archive

これらは生成物であり、直接編集しない。

## Overwrite契約

既存の `--output` をdefaultで保護し、`--overwrite` 指定時だけ置換する。
出力途中の失敗で不完全なXLSXを完成artifactとして残さない。

## Runtime入力API

runtime bundleと変換CLIはJSON配列、単一JSONオブジェクト、JSONLを
統一的なレコード列へ読み取るAPIを提供する。

- `readRecords(text, options)`: 文字列を同期的に読む
- `readRecordsFromFile(path, options)`: UTF-8ファイルを読む
- `readRecordsFromStdin(input, options)`: stdinなどの非同期入力を読む
- `readJsonlRecordsFromFile(path)`: JSONLファイルを1 recordずつ返す
- `readJsonlRecordsFromStream(input, sourceName)`: 非同期streamを行単位で読む
- `convertJsonlStreamToXlsxFile(records, mapping, outputPath, options)`: XLSXを逐次生成する
- `inspectRecords(records, options)`: path、型、欠損、sampleを決定的に集計する

`InputRecord` は連番の `recordNumber`、元入力の `inputLine`、JSON値の `value` を持つ。
`convertRecordsToXlsx`の`options.workbookMetadata`とstreaming変換の同optionには、
`sourceFileName`、`sourceFormat`、`mappingFileName`を指定できる。省略時は決定的な
runtime defaultを使用し、絶対pathや実行時刻は生成しない。
`options.format` による明示指定を最優先し、拡張子 `.json` / `.jsonl` があればそれに従う。
拡張子のない入力（stdinを含む）は、有効なJSON配列または単一JSONオブジェクトをJSONとして、
それ以外をJSONLとして判定できる。
JSONLの空行は無視する。構文エラーは `InputParseError` として入力元・行番号を含めて返す。

再現性の範囲は [reproducibility.md](./reproducibility.md) を参照する。
inspectのmachine-readable schemaは[inspect-schema.md](./inspect-schema.md)を参照する。
詳細な設計と完了条件は [project-goal.md](./project-goal.md) とGitHub Issuesを参照する。
