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
column配列順は将来の変換でそのままsheet順とcolumn順の決定根拠になる。

## Validation

変換せずに検証する。

```bash
npm run cli -- validate-mapping --mapping mapping.json --result-format json
```

成功時はmappingを含むJSON resultを標準出力へ出し、失敗時は `status: "failure"` と
`MAPPING_*` diagnosticを返す。未知プロパティ、schema version、重複sheet/column、tracking列との衝突、
未解決の親sheet、不正なtypeとpathを事前に検出する。入力データ内にmapping pathが存在するかの検査は、
次の変換実装でJSON/JSONL入力と組み合わせて行う。
