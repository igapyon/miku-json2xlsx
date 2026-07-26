# Mapping Schema v1

Issue #4 の初期mapping形式は UTF-8 JSON とする。YAMLは依存関係や曖昧な型解釈を
持ち込むため v1 では扱わない。mappingはAIが作成しても、CLIが同じschemaで事前検証する。

```json
{
  "schemaVersion": 1,
  "sheets": [
    {
      "name": "Records",
      "kind": "root",
      "sourcePath": "$",
      "recordIdColumn": "record_id",
      "sourceRecordColumn": "source_record",
      "columns": [
        { "name": "id", "sourcePath": "$.id", "type": "number" }
      ]
    },
    {
      "name": "Tags",
      "kind": "child",
      "sourcePath": "$.tags[]",
      "parentSheet": "Records",
      "parentIdColumn": "record_id",
      "childOrderColumn": "tag_order",
      "sourceRecordColumn": "source_record",
      "columns": [
        { "name": "tag", "sourcePath": "$.tags[]", "type": "string" }
      ]
    }
  ]
}
```

`schemaVersion` は必ず `1`。sheetはちょうど1つの `root` と、必要に応じた `child` を持つ。
sheetの`sourcePath`とcolumnの`sourcePath`は `$` から始まり、`.property` と `[]` だけで構成する。
column pathはそのsheet path自身か子孫である必要がある。`root` は `recordIdColumn` と
`sourceRecordColumn` を、`child` は `parentSheet`、`parentIdColumn`、`childOrderColumn`、
`sourceRecordColumn` を明示する。これらはXLSX実装時に生成される追跡列であり、通常列と同名にできない。

column `type` は `string`、`number`、`boolean`、`datetime`、`json` のいずれかである。入力順、sheet配列順、
column配列順は変換時のsheet順とcolumn順になる。sheet名はExcelの31文字制限と
禁止文字を満たし、大文字小文字だけが異なる名前を重複させない。`README`は生成XLSXの
左端に置くカバーsheetの予約名であり、大文字小文字を問わずmappingでは使用できない。

v1のchild変換はroot sheetを直接parentに持ち、`sourcePath`末尾に1つの`[]`を置く。
多段のchild-of-childおよび1つのsheet pathに複数の`[]`を持つ変換は明示的な
`CONVERSION_*_NOT_SUPPORTED` diagnosticで停止する。

## Validation

変換せずに検証する。

```bash
npm run cli -- validate-mapping --mapping mapping.json --result-format json
```

成功時はmappingを含むJSON resultを標準出力へ出し、失敗時は `status: "failure"` と
`MAPPING_*` diagnosticを返す。未知プロパティ、schema version、重複sheet/column、tracking列との衝突、
未解決の親sheet、不正なsheet名、type、pathを事前に検出する。変換時にはchild pathが
実際に配列であることも検証し、配列以外なら`CONVERSION_CHILD_ARRAY_REQUIRED`を返す。
予約名`README`は`MAPPING_RESERVED_SHEET_NAME`で拒否する。
