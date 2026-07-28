# Reproducibility Contract

`miku-json2xlsx` は、同じ入力、mapping、version、明示されたoptionから、
比較可能で再実行可能なXLSX artifactを生成することを目標とする。

## Semantic reproducibility

少なくとも次を決定的にする。

- workbookのsheet名とsheet順
- 各sheetの列名と列順
- 行順
- セル値、セル型、formula
- 親子recordの識別子と対応関係
- diagnosticのcode、severity、source location、および安定した出力順

入力順とmappingの明示順を優先し、locale依存の並び替えを暗黙に行わない。
追加の決定的な並び替えが必要な場合は、正規化した文字列のUTF-16 code unit順を使用する。

## XLSX byte reproducibility

XLSXはZIP containerとXML partsから構成されるため、内容に関係しない可変値を制御する。

- ZIP entry順を固定する
- ZIP entry timestampを固定値へ正規化する
- XML partとrelationshipの出力順を固定する
- workbookのcreated / modified timestampを省略または固定値へ正規化する
- generatorやlibrary version由来の可変metadataを省略または固定する
- runtime固有の一時path、絶対path、実行時刻をartifactへ含めない

採用するXLSX writerでbyte単位の固定が不可能な項目は、実装時にこの文書へ明記する。
その場合もsemantic reproducibilityの検証から除外せず、可変metadataだけを正規化して比較する。

初期XLSX writerは `miku-ms-office-core 0.6.0` の再現可能なZIP write policyと、
`miku-md2xlsx 0.9.5` の「低レベルOffice package基盤とproduct固有XLSX XMLを分離する」
構成を参照している。ZIP entryはpath順に固定し、timestampは1980-01-01 00:00:00へ固定する。
core propertiesへ実行時刻を含めない。同じfixtureとmappingによるbyte hash一致を検証する。
core 0.6.0との互換検証用store APIは維持し、生成XLSXはNode.jsのraw DEFLATE level 9で
全entryを圧縮する。memory entryのbyte互換fixture、直接core runtimeと比較する再現手順、
file-backed entry、DEFLATE一時file、およびasync sinkの制約は
[streaming-zip-portability.md](./streaming-zip-portability.md)に固定する。
DEFLATE byte列はNode.jsが同梱するzlib実装にも依存するため、byte単位の再現性は同じ
Node.js / zlib環境で検証する。異なるruntime間ではsemantic一致を必須とし、byte一致は
対象runtimeの組合せごとに検証する。

左端の`README`カバーには入力basename、入力形式、mapping basename、generator versionを含める。
絶対path、親directory、username、生成日時は含めない。したがって、異なる入力basenameまたは
`JSON` / `JSONL`形式は異なるmetadataを持つ。同一version、入力、mapping、明示metadata、
optionの組ではbyte一致を検証する。形式が異なるJSON配列とJSONLの比較では、README metadataの
差を認めたうえでrootおよびchild sheetのsemantic一致を検証する。

## Failure atomicity

既存出力はdefaultで保護し、`--overwrite` 指定時だけ置換する。
生成は一時artifactへ完了させてから出力先へ反映し、失敗時に部分的なXLSXを完成artifactとして残さない。

## Verification

自動テストでは、同じfixtureとmappingから複数回生成し、次を検証する。

- Open XML workbookを再読込したsheet、列、行、セル型、親子関係が一致する
- diagnosticが安定している
- JSON配列経路とJSONLストリーミング経路のrootおよびchild sheet semanticsが一致する
- 同一入力、mapping、metadata、optionによるartifactがbyte単位で一致する
- 対象外とした可変metadataが文書化された範囲を超えていない

通常のunit testは、このproductが生成する限定されたDEFLATE-ZIP/OOXMLを小さなtest helperで
再読込する。加えて`npm run test:semantic-roundtrip`は、独立した`miku-xlsx2md`の
DOM parser経路で生成XLSXをMarkdownへ戻し、sheet順、table範囲、代表値を検証する。
この追加検証は`MIKU_XLSX2MD_CLI`、または`workplace/miku-xlsx2md`のupstream CLIを使い、
production dependencyへXML parserを追加しない。Codex Agent SkillからCLI artifactを
解決する場合を含む再現手順は[semantic-roundtrip.md](./semantic-roundtrip.md)を参照する。
