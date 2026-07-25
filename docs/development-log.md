# Development Log

## 2026-07-25 Mapping Validation

### Scope

- GitHub Issue #4
- 再現可能なJSON mapping v1とCLI事前検証

### Adopted decisions

- 初期mapping形式は外部YAML parserを導入しないUTF-8 JSONとする
- mappingは1つのroot sheetと必要に応じたchild sheetを明示し、配列childは`[]` JSON pathで表す
- rootのrecord IDと入力record追跡列、childの親ID・child順・入力record追跡列をmappingへ明示する
- column typeは`string`、`number`、`boolean`、`datetime`、`json`に固定する
- `validate-mapping`は変換を開始せず、未知キー、path、重複、衝突、親sheet、型を`MAPPING_*` diagnosticとして返す

### Deferred

- 入力レコードを読んだmapping pathの存在確認と実変換への接続
- XLSX writerと実際のtracking列の出力

## 2026-07-25 Input Inspection

### Scope

- GitHub Issue #3
- JSON / JSONL入力構造のtextおよびmachine-readable調査

### Adopted decisions

- JSON pathごとに出現レコード数、欠損数、値数、null数、型候補を集計する
- 配列pathでは要素型を集計し、`[]` pathで配列内のnested valueを追跡する
- pathと型の出力順を固定し、JSON result schemaをversion `1`として文書化する
- defaultで先頭1000レコードを調査し、`full`と`sampled`をresultへ明記する
- 代表sampleはpathごとに3件、各160文字をdefault上限とする
- JSON / JSONL構文エラーは`INPUT_PARSE_ERROR` diagnosticと終了コード`2`で返す

### Deferred

- 大規模JSONLを全件保持しないstreaming調査
- mapping schema生成と検証
- XLSX artifact生成

## 2026-07-24 CLI Execution Contract

### Scope

- GitHub Issue #1の更新済み契約
- miku-soft共通CLIの終了コードとstructured diagnostic方針

### Adopted decisions

- `convert` は `--input`、`--output`、`--mapping` を必須とする
- `--overwrite` は既存出力の置換を明示するflagとする
- `--result-format` は `text` をdefaultとし、Agent向けに `json` を選択できる
- XLSX binaryは明示した出力fileへ保存し、通常stdoutへ混在させない
- 終了コードは `0` success、`1` expected failure、`2` usageまたはmalformed input、`3` unexpected errorとする
- expected failureの詳細は構造化diagnosticのcodeで区別する
- XLSX未実装の現在は、正しい `convert` requestへ `CONVERSION_NOT_IMPLEMENTED` を返す
- semantic構造とXLSX byte metadataの再現性方針を `docs/reproducibility.md` に置く

### Deferred

- JSON / JSONL runtime入力とCLIの接続
- mapping schema検証
- XLSX artifact生成とatomic overwrite

## 2026-07-24 JSON / JSONL Input Layer

### Workflow

- `igapyon-miku-soft-developer` maintenance mode
- `references/10-node-app-workflow.md`
- `references/miku-soft-basic/miku-soft-10-mainapp-design.md`
- `references/miku-soft-ai-era-cli-interface.md`
- `igapyon-repo-conventions`

Installed skill copyのGit commitは取得できなかった。参照日は2026-07-24。

### Adopted decisions

- JSON / JSONLの文字列解析とレコード追跡情報はruntime非依存の `record-reader.ts` に置く
- UTF-8ファイルとstdinの読み取りはNode.js adapterである `node-input.ts` に限定する
- `InputRecord` は安定したレコード連番、元入力行番号、JSON値を保持する
- 構文エラーは入力元と行番号を持つ `InputParseError` として返す
- 拡張子のない入力では、有効なJSONオブジェクトを優先し、複数行レコードはJSONLとして判定する

### Deliberately not adopted

- 未実装のCLI conversion / inspect commandを先取りして公開しない
- 入力解析へnetwork依存や外部parser依存を追加しない

## 2026-07-23 Initial Scaffold

### Workflow

- `igapyon-miku-soft-developer` new project mode
- `references/10-node-app-workflow.md`
- `references/miku-soft-basic/miku-soft-10-mainapp-design.md`
- `references/miku-soft-ai-era-cli-interface.md`
- `igapyon-repo-conventions`

Installed skill copyのGit commitは、skill directoryがGit checkoutではないため取得できなかった。参照日は2026-07-23。

### Sister references

- `miku-md2xlsx` at `2b2e79dc1e9e8a283589816ac6894484fbff14c0`
  - XLSX生成プロジェクトの `src/ts`、test、bundle、README分割を確認した
- `miku-docx2md` at `f5bdf216b975d1d500aaad182ce114c1536f64f5`
  - TypeScript / Node.js CLI、contract-first help、runtime bundle、smoke testを確認した

### Adopted decisions

- TypeScript sourceを `src/ts/` に置き、`dist/` を生成物にする
- CLIをcoreから分離した薄いentrypointにする
- executable CLI bundleとimport可能なruntime bundleを分ける
- `--help` を現在の実装だけを説明するruntime contractにする
- Vitestでruntime metadataとCLI subprocess contractを検証する
- `workplace/` をlocal scratch areaとして扱う

### Deliberately not adopted

- Markdown固有のparser、style、XLSX変換規則
- DOCX固有のmodule registryとruntime adapter
- Web UIとAgent Skill実装
- Release workflow。release artifact契約が固まり、明示的に依頼された段階で追加する

## 2026-07-23 GitHub Actions CI Baseline

### Workflow

- `igapyon-miku-soft-developer` maintenance mode
- `references/10-node-app-workflow.md`
- `igapyon-miku-scm`

### Adopted decisions

- CI baselineをrelease asset workflowおよびpublish workflowから分離する
- pushとpull requestでCIを実行する
- product compatibilityの下限であるNode.js 20とrelease baselineのNode.js 24を検証する
- 型検査、unit test、CLI/runtime bundle生成、両bundleのsmoke testをCI gateにする
- GitHub ActionsにはNode.js 24対応majorを使用する

## 2026-07-23 GitHub Release Assets

### Workflow

- `igapyon-miku-soft-developer` maintenance mode
- `references/10-node-app-workflow.md`
- `igapyon-repo-conventions`

### Adopted decisions

- CI baselineとrelease asset workflowを分離する
- GitHub Releaseの公開を標準triggerにする
- Release公開と手動実行のどちらも`v*` tagの場合だけjobを実行する
- 公開済みReleaseの補修用に、`v*` tagを明示する手動実行経路を用意する
- release tagと`package.json`のversionを照合する
- Node.js 24でtagからbuildとsmoke testを行う
- version入りのCLI、runtime、sourcesの3成果物だけをReleaseへ添付する
