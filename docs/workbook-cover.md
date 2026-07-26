# Workbook README Cover

生成XLSXの左端には、英語の自己記述型データ辞書である`README` sheetを置く。
sheet順は`README`、root、mapping順のchildとする。mappingで`README`というsheet名は使用できない。

## Cover schema version 1

`README`は次の固定sectionを持つ。

- `Workbook Metadata`: format、cover schema version、入力basename、入力形式、mapping basename、
  root sheet、generator version
- `Reading Instructions`: rootとchildの読み方
- `Sheet Catalog`: sheet名、kind、source JSON path、parent
- `Column Catalog`: column名、role、JSON path、data type、意味
- `Data Conventions`: blank、順序、parent join、formula安全性、cell semantics

column roleは`data`、`generated`、`parent-key`、`array-order`、`source-record`のいずれかである。
入力またはmappingの絶対path、親directory、username、生成日時は含めない。stdinは`stdin`と記録する。
formulaや外部参照を使用しない。

CLIは入力basename、`JSON` / `JSONL`、mapping basenameを設定する。runtime APIから
`WorkbookMetadata`を省略した場合は、決定的なdefault値`runtime`と`JSON`を使用する。

入力形式やbasenameが異なればREADME metadataも異なる。データsheetのsemanticsは同じmappingと
record列に対して一致する。同一version、入力、mapping、metadata、optionではbyte再現性を維持する。
