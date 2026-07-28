# miku-json2xlsx

`miku-json2xlsx` は、JSONまたはJSONLを、人がMicrosoft Excelで閲覧、フィルター、整理、集計できる `.xlsx` ワークブックへ変換するベータ版のローカル実行CLIです。

入力構造を事前走査してmappingを自動生成するか、明示されたmappingに従って再現可能な変換を行います。自動mappingは決定的な規則で生成し、AIによる構造判断は使用しません。

## 現在の状態

ベータ版として初期スコープの変換機能を実装しています。利用できるのは `--help`、`--version`、
JSON / JSONLのruntime入力API、入力構造を調べる`inspect`、mapping設定を検証する
`validate-mapping`、およびmappingに従う型付きXLSX変換です。ネストしたobjectはroot列へ
フラット化し、子配列は親ID・子順序・入力record番号を持つ別sheetへ展開します。
型変換、unsafe integer、数式注入対策、Excel上限は構造化diagnosticとして報告します。
JSONLはmappingを列契約として逐次読み取りし、入力全件や完成XLSXをメモリへ保持せず変換します。
`--mapping`を省略したJSONLファイルは一度事前走査して列を確定し、二度目の逐次読込で変換します。
生成XLSXのZIP entryはDEFLATE圧縮します。大きなworksheetは一時file経由で
ストリーミング圧縮し、完成worksheetや完成XLSX全体をメモリへ保持しません。

0.x期間中はmapping、CLI/runtime API、diagnostic、workbook構造が変更される可能性があります。
元データとmappingを保持し、生成XLSXを確認して利用してください。詳細と安定版への移行条件は
[Beta Status and Compatibility](./docs/beta-status.md)を参照してください。

完了条件は [GitHub Issues](https://github.com/igapyon/miku-json2xlsx/issues) と [docs/project-goal.md](./docs/project-goal.md) を参照してください。

## インストールと基本変換

- Node.js 20以上
- npm

repositoryを取得したディレクトリで依存関係をインストールします。

```bash
npm ci
```

helpとversionを確認し、入力構造を調査します。

```bash
npm run cli -- --help
npm run cli -- --version
npm run cli -- inspect --input tests/fixtures/inspect-records.json
npm run cli -- inspect --input tests/fixtures/inspect-records.json --result-format json
```

明示的なmappingを検証してからXLSXへ変換します。

```bash
npm run cli -- validate-mapping --mapping tests/fixtures/mapping-valid.json --result-format json
npm run cli -- convert \
  --input tests/fixtures/e2e-comprehensive.json \
  --output records.xlsx \
  --mapping tests/fixtures/mapping-e2e.json \
  --result-format json
```

mappingを作らず、入力項目を自動的に列へ展開することもできます。

```bash
npm run cli -- convert \
  --input tests/fixtures/auto-records.jsonl \
  --output auto-records.xlsx \
  --result-format json
```

`--mapping`を省略すると自動mappingになります。自動mappingはトップレベルobjectを
JSON列として保持し、その末端項目も通常列へ展開します。列や型を制御したい場合だけ
`--mapping mapping.json`を指定します。

自動生成したmappingを再利用可能なJSONファイルとして残す場合だけ、
`--mapping-output`を指定します。既定ではmappingファイルを生成しません。

```bash
npm run cli -- convert \
  --input tests/fixtures/auto-records.jsonl \
  --output auto-records.xlsx \
  --mapping-output generated-mapping.json \
  --result-format json
```

生成されるworkbookは`README`、`Records`、`Tags`、`Orders`の4 sheetです。左端の英語
`README`はsheet、column、親子関係、JSON path、型を説明するデータ辞書です。root行には型付きセルと
入力record追跡列、child行には親ID、子順序、入力record番号が入ります。

JSONLは全件を保持せず逐次変換します。

```bash
npm run cli -- convert \
  --input tests/fixtures/e2e-comprehensive.jsonl \
  --output records-stream.xlsx \
  --mapping tests/fixtures/mapping-e2e.json \
  --progress-interval 10000 \
  --result-format json
```

## Warningと失敗例

巨大整数、数式として解釈され得る文字列、string列へ来たnumberはwarningになりますが、
安全なセル表現で保存できるため終了コードは`0`、resultは`status: "success"`です。

```bash
npm run cli -- convert \
  --input tests/fixtures/e2e-comprehensive.json \
  --output warnings.xlsx \
  --mapping tests/fixtures/mapping-e2e.json \
  --result-format json
```

mappingが`number`と定めた列へstringが来ると終了コード`1`、`status: "failure"`、
`CONVERSION_TYPE_MISMATCH`になります。不完全なXLSXは残しません。

```bash
npm run cli -- convert \
  --input tests/fixtures/e2e-type-error.jsonl \
  --output should-not-exist.xlsx \
  --mapping tests/fixtures/mapping-e2e.json \
  --result-format json
```

終了コードは`0`が成功、`1`が期待される処理失敗、`2`がusageまたはmalformed input、
`3`が予期しないruntime errorです。Agentは`--result-format json`の
`diagnostics[].code`で原因を分岐してください。

## 開発と検証

buildとtestを実行します。

```bash
npm run typecheck
npm test
```

独立した`miku-xlsx2md`で生成XLSXを再読込するsemantic roundtripも実行できます。
production依存は追加せず、テスト時だけCLI pathを指定します。

```bash
MIKU_XLSX2MD_CLI=/path/to/miku-xlsx2md-1.3.0.mjs \
  npm run test:semantic-roundtrip
```

Codex Agentは、配備済み`igapyon-miku-ms-office` skillのruntime policyから
`miku-xlsx2md` CLI artifactを解決し、そのpathを環境変数へ渡せます。絶対pathを
repositoryへ固定しない再現手順は[Semantic Roundtrip Verification](./docs/semantic-roundtrip.md)
を参照してください。

JSONLストリーミングの再現可能な負荷測定も実行できます。

```bash
npm run benchmark:jsonl -- 100000
```

CLI bundle、import可能なruntime bundle、source archiveを生成して確認します。

```bash
npm run build:bundle
npm run smoke:bundle
npm run smoke:runtime
```

生成物は `dist/` と `bundle/` に置かれ、Git管理しません。

## 継続的インテグレーション

GitHub ActionsのCIは、pushとpull requestを対象にNode.js 20・24で動作します。
型検査、unit test、CLI/runtime bundle生成、両bundleのsmoke testを実行します。

## GitHub Release成果物

`v*` tagのGitHub Releaseを公開すると、Release asset workflowがtagの内容を
Node.js 24でbuild、smoke testし、次の3ファイルを同じReleaseへ添付します。

- `miku-json2xlsx-<version>.mjs`
- `miku-json2xlsx-runtime-<version>.mjs`
- `miku-json2xlsx-sources-<version>.tgz`

公開済みReleaseの成果物を再作成する場合は、GitHub Actionsの
`Release CLI/runtime bundles` を手動実行し、対象の `v*` tagを `tag_name`
へ指定します。tagのversionは `package.json` と一致するか、同versionに
`.1` などのdot suffixを付けた値である必要があります。

安定版へ移行するまで、GitHub Releaseはtitleまたは本文で`Beta`と明示し、pre-releaseとして
人がGitHub UIから公開します。

## 設計境界

- product coreとCLIはこのリポジトリで管理します。
- Office packageの低レベル方針は`miku-ms-office-core`、XLSX組立の責務分離は
  `miku-md2xlsx`を参照し、JSON mapping固有の変換意味はこのリポジトリで管理します。
- CLIはローカルファイルと標準入力を扱うlocal-first設計とします。
- 同じ入力とmappingから、同じシート、列、行、セル値を再現できることを重視します。
- warning、unsupported、lossyな変換を構造化して報告します。
- Agent Skill本体は姉妹の別リポジトリで管理します。
- Web App、Java版、MCPは初期スコープに含めません。

## 初期非目標と既知の制約

- DOCX / PPTX変換、XLSXからJSON / JSONLへの逆変換、任意帳票レイアウトは扱いません。
- CLI内でAIによるmapping判断を行いません。
- mapping v1のchild sheetはrootの直接childで、配列markerはpath末尾の1つだけです。
- JSON配列と単一objectは入力全体を読み込みます。逐次変換はJSONLが対象です。
- JavaScript safe integerを超えるJSON numberは、parse前の10進表現を保証できません。
  厳密に保持する値は入力とmappingの両方で`string`にしてください。
- Excelの1 sheetあたり1,048,576行、16,384列、1 cellあたり32,767文字を超えると停止します。
- mappingにないJSONLのleaf pathは`STREAM_UNKNOWN_PATH` warningで明示し、出力しません。
- 自動mapping初期版は入力ファイルだけを対象とし、stdin `-`には使用できません。
- 自動mappingでは配列をJSON列として保持し、自動的なchild sheet化は行いません。
- `README`は生成カバーsheetの予約名であり、mappingのsheet名には使用できません。

## Repository operation

- `src/ts/` がTypeScript sourceの正本です。
- `dist/`、`bundle/`、`coverage/`、`release-assets/` は生成物としてGit管理しません。
- `workplace/` は姉妹リポジトリ、実データ、検証生成物、SCM運用データのlocal scratch areaです。`workplace/.gitkeep` だけをGit管理します。
- `.codex/skills/` と `.vscode/mcp.json` はローカル配備・ローカル設定としてGit管理しません。
- shared miku-soft referenceはリポジトリへ複製せず、[docs/miku-soft-reference.md](./docs/miku-soft-reference.md) から参照します。

## Documents

- [プロジェクト目標](./docs/project-goal.md)
- [現在のCLI契約](./docs/cli-contract.md)
- [inspect result schema](./docs/inspect-schema.md)
- [mapping schema](./docs/mapping-schema.md)
- [変換diagnosticとExcel安全対策](./docs/conversion-diagnostics.md)
- [巨大JSONLストリーミング契約](./docs/streaming-jsonl.md)
- [自動mapping仕様](./docs/automatic-mapping.md)
- [Streaming ZIP移管可能性とcore互換契約](./docs/streaming-zip-portability.md)
- [semantic roundtrip検証手順](./docs/semantic-roundtrip.md)
- [Workbook READMEカバー仕様](./docs/workbook-cover.md)
- [ベータ版と互換性方針](./docs/beta-status.md)
- [Agent向けJSON契約](./docs/agent-json-contract.md)
- [再現性契約](./docs/reproducibility.md)
- [miku-soft共有reference](./docs/miku-soft-reference.md)
- [初期構築記録](./docs/development-log.md)

## License

Apache License 2.0。詳細は [LICENSE](./LICENSE) を参照してください。
