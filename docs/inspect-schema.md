# Inspect Result Schema

`miku-json2xlsx inspect` は、JSON / JSONLをmappingへ接続する前に入力構造を調査する。
machine-readable resultの`schemaVersion`は現在`1`である。

## Command

```text
miku-json2xlsx inspect \
  --input <path|-> \
  [--input-format json|jsonl] \
  [--result-format text|json] \
  [--max-records <count>] \
  [--sample-values <count>]
```

- `--input`はUTF-8 JSON / JSONLファイル、またはstdinを表す`-`
- `--input-format`を省略した場合は拡張子または内容から判定する
- `--result-format`のdefaultは`text`
- `--max-records`のdefaultは`1000`
- `--sample-values`のdefaultはpathごとに`3`

`--max-records`は最大1,000,000、`--sample-values`は最大20に制限する。

入力全体は現在の入力APIで読み取る。`--max-records`は構造調査へ使う先頭レコード数を制限し、
全件保持を避けるstreaming変換の契約ではない。

## JSON Result

```json
{
  "schemaVersion": 1,
  "status": "success",
  "command": "inspect",
  "source": "records.jsonl",
  "inspection": {
    "schemaVersion": 1,
    "recordCount": 2,
    "inspectedRecordCount": 2,
    "scope": {
      "mode": "full",
      "maxRecords": 1000
    },
    "paths": [
      {
        "path": "$.name",
        "occurrenceCount": 2,
        "missingCount": 0,
        "valueCount": 2,
        "nullCount": 0,
        "types": [
          {"type": "number", "count": 1},
          {"type": "string", "count": 1}
        ],
        "arrayElementTypes": [],
        "samples": ["\"Alice\"", "42"]
      }
    ]
  },
  "diagnostics": []
}
```

## Scope

- `recordCount`: 入力から読み取った全レコード数
- `inspectedRecordCount`: 実際に構造調査した先頭レコード数
- `scope.mode`: 全件を調査した`full`、または上限で打ち切った`sampled`
- `scope.maxRecords`: 適用した調査上限

## Path Summary

pathはrootを`$`とし、object propertyを`$.name`、配列要素を`$.items[]`で表す。
識別子として安全でないproperty名は`$["display-name"]`形式にする。

- `occurrenceCount`: 調査対象レコードのうち、そのpathが1回以上出現したレコード数
- `missingCount`: `inspectedRecordCount - occurrenceCount`
- `valueCount`: pathで観測した値の総数。配列内では1レコードから複数値を数えられる
- `nullCount`: `null`を観測した総数
- `types`: pathで観測したJSON型と値数
- `arrayElementTypes`: pathが配列の場合の要素型と要素数
- `samples`: 重複を除いた代表値のJSON preview

型の順序は`null`、`boolean`、`number`、`string`、`object`、`array`、`unknown`で固定する。
pathはUTF-16 code unit順で固定する。sampleはpathごとの件数を制限し、各previewを最大160文字へ
切り詰める。runtime APIで指定できるpreview長も最大1000文字に制限し、
長大な値を無制限にmachine-readable resultへ含めない。

## Failure Result

JSON / JSONL構文エラーは終了コード`2`と`INPUT_PARSE_ERROR` diagnosticを返す。
JSON modeではstdoutへ1つのfailure objectを書き、stderrへ別のlogを混在させない。
