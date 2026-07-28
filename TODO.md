# TODO

実装タスクの正式な完了条件はGitHub Issuesを正本とする。このファイルには、リポジトリ内で参照しやすい短い入口だけを置く。

現在の作業ブランチにはIssue #1から#9までの初期スコープに加え、Issue #18、#20、
#21、#22に対応する実装、文書、テストが含まれる。GitHub上の正式な完了状態は、PRのmergeと
各Issueを正本として確認する。

## 現在の作業

- [Issue #27: version 0.5.0 XLSXの決定的なDEFLATE圧縮](https://github.com/igapyon/miku-json2xlsx/issues/27)
  - 実装、unit test、E2E、bundle smoke、semantic roundtrip、core 0.6.0 stored-ZIP互換検証済み
  - [Issue #25](https://github.com/igapyon/miku-json2xlsx/issues/25)はcore版streaming ZIP APIへの
    将来置換を扱うため、このDEFLATE導入とは分離する

## 継続課題

- [Issue #25: miku-ms-office-coreのstreaming ZIP API採用後にproduct-local実装を置換する](https://github.com/igapyon/miku-json2xlsx/issues/25)

## 実装済みスコープ

- [Issue #1: CLI基盤と決定的な変換実行契約](https://github.com/igapyon/miku-json2xlsx/issues/1)
- [Issue #2: JSON・JSONL・標準入力](https://github.com/igapyon/miku-json2xlsx/issues/2)
- [Issue #3: inspect機能](https://github.com/igapyon/miku-json2xlsx/issues/3)
- [Issue #4: mapping設定と検証](https://github.com/igapyon/miku-json2xlsx/issues/4)
- [Issue #5: フラットな型付きXLSX変換](https://github.com/igapyon/miku-json2xlsx/issues/5)
- [Issue #6: ネストと子配列の複数シート変換](https://github.com/igapyon/miku-json2xlsx/issues/6)
- [Issue #7: warningとExcel安全対策](https://github.com/igapyon/miku-json2xlsx/issues/7)
- [Issue #8: 巨大JSONLのストリーミング変換](https://github.com/igapyon/miku-json2xlsx/issues/8)
- [Issue #9: エンドツーエンド検証と利用ドキュメント](https://github.com/igapyon/miku-json2xlsx/issues/9)
- [Issue #18: streaming ZIP writerの移管可能な整理](https://github.com/igapyon/miku-json2xlsx/issues/18)
- [Issue #20: 生成AI向け`--help`の改善](https://github.com/igapyon/miku-json2xlsx/issues/20)
- [Issue #21: ベータ版としての位置づけ](https://github.com/igapyon/miku-json2xlsx/issues/21)
- [Issue #22: 生成AI向けREADMEカバーシート](https://github.com/igapyon/miku-json2xlsx/issues/22)
