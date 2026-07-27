# Agent向けJSON契約

## 推奨ワークフロー

Agentは推測だけで変換を開始せず、次の決定的なCLI境界を使う。

1. `inspect --result-format json`で入力構造を調査する。
2. `inspection.scope`を確認し、全件調査か有界sampleかを人へ示す。
3. mapping v1を作成し、`validate-mapping --result-format json`で検証する。
4. 承認済みmappingを`convert --result-format json`へ渡す。
5. 終了コード、`status`、`diagnostics[]`、`artifacts[]`を確認する。

AIによるmapping候補の作成と人の承認は呼び出し側の責務であり、CLIはAI判断を行わない。

## Stream契約

- `--result-format json`のstdoutはUTF-8の単一JSON objectと改行だけを含む。
- JSONLのprogressはstderrだけへ出力し、stdoutへ混在させない。
- XLSX binaryは`--output`で指定したfileへ書き、stdoutへ出さない。
- text modeのwarningとerrorはstderr、成功メッセージはstdoutへ出す。

## 共通result

```json
{
  "status": "success",
  "command": "convert",
  "mappingMode": "explicit",
  "diagnostics": [],
  "artifacts": [
    {
      "kind": "xlsx",
      "path": "records.xlsx"
    }
  ]
}
```

- `status`: `success`または`failure`
- `command`: `inspect`、`validate-mapping`、`convert`
- `mappingMode`: 成功した`convert`で使用した`explicit`または`auto`
- `diagnostics`: 安定した`code`、`message`、`severity`と任意の`source`
- `artifacts`: `convert`と`validate-mapping`で使用する。完成したartifactだけを列挙し、
  失敗時は空配列。`inspect` resultでは省略する

自動mappingで`--mapping-output`を指定した成功結果は、XLSXの
`{ "kind": "xlsx", ... }`に加えて`{ "kind": "mapping", ... }`を列挙する。

`source`は必要に応じて`input`、`line`、`recordNumber`、`jsonPath`、`sheet`、
`column`を持つ。Agentは人向け`message`の文字列比較ではなく`code`で分岐する。

## Inspect result

`inspect`成功結果は`schemaVersion: 1`、`source`、`inspection`を追加する。
`inspection`は`recordCount`、`inspectedRecordCount`、`scope`、`paths`を持つ。
`scope.mode: "sampled"`の場合、sample外にも未知構造や型が存在し得るため、その制約を
人へ明示する。詳細は[inspect-schema.md](./inspect-schema.md)を参照する。

## Mapping validation result

`validate-mapping`成功結果は`schemaVersion: 1`と正規化済み`mapping`を追加する。
失敗時は`MAPPING_*` diagnosticを返し、変換は開始しない。mapping schemaは
[mapping-schema.md](./mapping-schema.md)を参照する。

## Convert result

JSONLストリーミング成功時は次の統計も返す。

```json
{
  "inputMode": "streaming-jsonl",
  "recordsProcessed": 2,
  "rowsWritten": {
    "Records": 2,
    "Tags": 3
  }
}
```

warningを含む安全な変換は`status: "success"`と終了コード`0`になり、XLSXを
`artifacts[]`へ列挙する。変換errorは`status: "failure"`と終了コード`1`になり、
完成XLSXを残さない。

## Exit code

- `0`: 成功。warningを含む安全な変換も含む
- `1`: mapping不正、型不一致、XLSX制約など期待される処理失敗
- `2`: CLI usage error、または安全な通常resultを構築できないmalformed input
- `3`: 予期しないruntime error

終了コードだけで原因を分類せず、JSON resultを構築できた場合は必ず
`status`と`diagnostics[].code`も確認する。

## Atomicityと再試行

既存outputは`--overwrite`なしでは置換しない。変換中の一時artifactは成功後だけ
完成pathへ反映される。`OUTPUT_EXISTS`を受けたAgentは、利用者の意図を確認せず
自動的に`--overwrite`を追加しない。
