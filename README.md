# miku-json2xlsx

`miku-json2xlsx` は、JSONまたはJSONLを、人がMicrosoft Excelで閲覧、フィルター、整理、集計できる `.xlsx` ワークブックへ変換するローカル実行CLIを目指すプロジェクトです。

入力構造を調査し、明示されたmappingに従って再現可能な変換を行います。AIによる構造判断はCLIへ埋め込まず、別リポジトリのAgent Skillなどの呼び出し側へ分離します。

## 現在の状態

新規プロジェクトの初期CLI基盤です。現時点で実装されているのは `--help`、`--version`、
JSON / JSONLのruntime入力API、入力構造を調べる`inspect`、mapping設定を検証する
`validate-mapping`、およびmappingに従う型付きXLSX変換です。ネストしたobjectはroot列へ
フラット化し、子配列は親ID・子順序・入力record番号を持つ別sheetへ展開します。
型変換、unsafe integer、数式注入対策、Excel上限は構造化diagnosticとして報告します。

実装予定と完了条件は [GitHub Issues](https://github.com/igapyon/miku-json2xlsx/issues) と [docs/project-goal.md](./docs/project-goal.md) を参照してください。

## 開発環境

- Node.js 20以上
- npm

依存関係をインストールします。

```bash
npm install
```

helpとversionを確認します。

```bash
npm run cli -- --help
npm run cli -- --version
```

JSON / JSONLのpath、型、欠損、null、配列要素型を調査します。

```bash
npm run cli -- inspect --input tests/fixtures/inspect-records.json
npm run cli -- inspect --input tests/fixtures/inspect-records.json --result-format json
npm run cli -- validate-mapping --mapping tests/fixtures/mapping-valid.json --result-format json
npm run cli -- convert --input tests/fixtures/flat-records.json --output records.xlsx --mapping tests/fixtures/mapping-flat.json
npm run cli -- convert --input tests/fixtures/nested-records.json --output nested.xlsx --mapping tests/fixtures/mapping-nested.json
```

buildとtestを実行します。

```bash
npm run typecheck
npm test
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

## 設計境界

- product coreとCLIはこのリポジトリで管理します。
- Office packageの低レベル方針は`miku-ms-office-core`、XLSX組立の責務分離は
  `miku-md2xlsx`を参照し、JSON mapping固有の変換意味はこのリポジトリで管理します。
- CLIはローカルファイルと標準入力を扱うlocal-first設計とします。
- 同じ入力とmappingから、同じシート、列、行、セル値を再現できることを重視します。
- warning、unsupported、lossyな変換を構造化して報告します。
- Agent Skill本体は姉妹の別リポジトリで管理します。
- Web App、Java版、MCPは初期スコープに含めません。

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
- [再現性契約](./docs/reproducibility.md)
- [miku-soft共有reference](./docs/miku-soft-reference.md)
- [初期構築記録](./docs/development-log.md)

## License

Apache License 2.0。詳細は [LICENSE](./LICENSE) を参照してください。
