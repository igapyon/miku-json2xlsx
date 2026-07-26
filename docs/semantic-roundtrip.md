# Semantic Roundtrip Verification

`npm run test:semantic-roundtrip`は、`miku-json2xlsx`が生成したXLSXを独立した
`miku-xlsx2md`でMarkdownへ再読込し、sheet順、table範囲、代表値を検証する任意の強化testである。
production dependencyとして`miku-xlsx2md`を追加せず、CLI pathを環境変数で受け取る。

## 通常の実行

利用するCLI artifactのpathを明示する。

```bash
MIKU_XLSX2MD_CLI=/path/to/miku-xlsx2md-<version>.mjs \
  npm run test:semantic-roundtrip
```

`MIKU_XLSX2MD_CLI`にはNode.jsのCLI artifactを指定する。import専用の
`miku-xlsx2md-runtime-*.mjs`はCLIとして使用しない。

## Codex Agent Skillからの解決

`igapyon-miku-ms-office`または`miku-xlsx2md`のAgent Skillが配備済みの場合、Agentは次の順序で解決する。

1. `igapyon-miku-ms-office`の`SKILL.md`を読み、必須の`index.json`、
   `references/tool-map.md`、`references/runtime-policy.md`を確認する。
2. `.xlsx`からMarkdownへのNode.js converterとして`miku-xlsx2md`を選択する。
3. skill配備先の`runtime/`から、runtime policyにCLI artifactとして記載され、
   実際に存在する`miku-xlsx2md-<version>.mjs`を解決する。
4. 解決したpathをその実行だけ`MIKU_XLSX2MD_CLI`へ設定し、
   `npm run test:semantic-roundtrip`を実行する。
5. 使用したartifact version、終了コード、test結果を作業報告へ記録する。

実行形は次のとおりである。

```bash
MIKU_XLSX2MD_CLI="<resolved-skill-runtime>/miku-xlsx2md-<version>.mjs" \
  npm run test:semantic-roundtrip
```

## 依存境界

- repositoryへCodex skillの絶対path、home directory、配備versionをハードコードしない。
- skillの配備先や同梱versionが変わっても、runtime policyと実在artifactから毎回解決する。
- skillが未配備、CLI artifactが未掲載、またはartifactが存在しない場合は推測したpathを使わない。
- skill runtimeは検証時だけ利用し、product runtimeやRelease bundleへ取り込まない。
- bundled artifactによる通常実行ではnetworkやAIサービスを必要としない。

skillを利用できない環境では、明示した`MIKU_XLSX2MD_CLI`、または
`workplace/miku-xlsx2md`に配置したupstream CLIを使用する。どちらも存在しない場合、
scriptは終了コード`2`で未実施理由を報告する。
