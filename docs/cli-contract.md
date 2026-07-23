# CLI Contract

## 現在の実装

初期scaffoldでは、次のmetadata commandだけを実装している。

```bash
npm run cli -- --help
npm run cli -- --version
```

`--help` と `--version` は単独で指定する。引数なし、未知の引数、metadata commandと別引数の混在はusage errorになる。

## Stream契約

- stdout: 成功したmetadata commandの結果
- stderr: usage errorまたは予期しないruntime error
- metadata commandはファイルを読み書きせず、networkへ接続しない

## Exit code

- `0`: metadata command成功
- `1`: 期待される処理失敗。将来の変換command用に予約
- `2`: CLI usageまたは未対応command
- `3`: 予期しないruntime error

## Generated artifacts

- `dist/core.js`: development用core module
- `dist/runtime.js`: development用runtime module
- `dist/cli.js`: development用CLI module
- `bundle/miku-json2xlsx.mjs`: executable CLI bundle
- `bundle/miku-json2xlsx-runtime.mjs`: import可能なruntime bundle
- `bundle/miku-json2xlsx-sources.tgz`: source archive

これらは生成物であり、直接編集しない。

## 未実装の将来契約

次は計画中であり、現在のCLIで利用できる機能ではない。

- JSON、JSONL、stdin入力
- `inspect`による構造調査
- mappingの検証と変換
- XLSX artifact生成
- text resultとAgent向けJSON result
- warningとdiagnosticの構造化出力
- 明示的なoverwrite制御

詳細な設計と完了条件は [project-goal.md](./project-goal.md) とGitHub Issuesを参照する。
