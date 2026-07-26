# Beta Status and Compatibility

`miku-json2xlsx` 0.xはベータ版である。現在の機能は試用、検証、実データ評価に利用できるが、
安定版と同等の後方互換性や対応範囲を保証する段階ではない。

## 利用上の注意

- 元のJSON / JSONLとmappingを保持し、生成したXLSXの内容を確認して利用する。
- 0.x期間中はmapping、CLI option、runtime API、structured result、diagnostic、
  workbook構造が変更される可能性がある。
- 破壊的または移行を要する変更は、Release notesと関連文書で変更点を明示する。
- 不具合や変換差異は、機密情報を除いた再現可能な入力、mapping、実行条件とともに
  GitHub Issueへ報告する。

## 安定版への移行条件

- CLI、mapping v1、runtime API、structured result、diagnosticの主要契約と互換性方針が安定している。
- JSON配列、JSONL、単一object、ネストobject、子配列、型揺れを含む自動テストが継続して通る。
- Releaseの単一CLI bundleとruntime bundleで主要ワークフローを再現できる。
- 実データで判明した重大な変換不具合とデータ損失リスクへ対処している。
- 対応範囲、非対応範囲、既知の制約、安全な利用方法を公開文書から確認できる。
- 安定版移行を妨げる既知の重大Issueがない。

## Release表示

安定版移行までは、GitHub Releaseのtitleまたは本文で`Beta`と明示し、GitHubの
pre-release設定を使用する。Release公開とpre-release設定はGitHub UIで人が確認して行う。
