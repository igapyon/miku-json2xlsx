# Conversion Diagnostics

`convert`はデータ損失、型変換、Excel安全対策、XLSX制約を構造化diagnosticとして返す。
JSON resultでは`diagnostics[]`へ格納し、text modeではstderrへ出力する。

## Warning

| code | behavior |
| --- | --- |
| `CONVERSION_TYPE_COERCED` | `string`列へ来たnumberまたはbooleanを文字列化して保存する |
| `EXCEL_FORMULA_INJECTION_PREVENTED` | `=`, `+`, `-`, `@`で始まる文字列をformulaではなくinline stringとして保存する |
| `EXCEL_NUMBER_PRECISION_RISK` | JavaScriptのsafe integer範囲外の整数をExcel数値ではなく文字列として保存する |
| `STREAM_UNKNOWN_PATH` | JSONLの後続recordでmappingにないleaf pathを検出し、値を出力せず明示する |
| `AUTO_MAPPING_RECORD_OBJECT_REQUIRED` | 自動mapping対象にJSON objectではないrecordがある |
| `AUTO_MAPPING_UNSUPPORTED_PROPERTY_NAME` | mapping v1のJSON pathで表現できないproperty名がある |
| `AUTO_MAPPING_NO_COLUMNS` | 自動mapping対象から列を1つも生成できない |
| `STREAM_DIAGNOSTICS_TRUNCATED` | 大規模入力でdiagnostic保持上限を超えた件数を明示する |
| `STREAM_UNKNOWN_PATHS_TRUNCATED` | 未知path追跡上限を超えた出現数を明示する |

各warningの`source`は可能な範囲で`recordNumber`、`line`、`jsonPath`、`sheet`、
`column`を持つ。warningがあっても安全なartifactを生成できる場合、operationは
`status: "success"`と終了コード`0`を返す。

JSON numberは入力解析時点でJavaScript numberになる。`Number.MAX_SAFE_INTEGER`を超える
整数を元の10進表現どおり保持する必要がある場合、入力JSONではquoted stringとし、
mappingも`string`にする。

## Error

| code | behavior |
| --- | --- |
| `CONVERSION_TYPE_MISMATCH` | 安全に変換できないmapping型との不一致で停止する |
| `CONVERSION_INVALID_DATETIME` | datetimeとして解釈できない値で停止する |
| `CONVERSION_CHILD_ARRAY_REQUIRED` | child sourcePathの実値が配列でない場合に停止する |
| `EXCEL_CELL_TEXT_LIMIT` | 32,767 UTF-16 code unitを超えるcell textで停止する |
| `EXCEL_ROW_LIMIT` | 1,048,576行を超えるsheetで停止する |
| `EXCEL_COLUMN_LIMIT` | 16,384列を超えるsheetで停止する |

初期方針では、上限超過時に黙って切り捨てたり、自動的にsheet分割したりしない。
errorが1件でもあればXLSX artifactを完成出力へ反映しない。

## Missing and null

mapping pathが存在しない値と明示的な`null`は空cellとして扱う。両者の区別をXLSXへ
保持するpolicyが必要な場合は、mappingまたは将来optionで明示する。
