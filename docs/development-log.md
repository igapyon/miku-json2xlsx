# Development Log

## 2026-07-28 XLSX DEFLATE Compression

### Scope

- version 0.5.0
- GitHub Issue #27
- core版streaming ZIP APIへの将来置換を扱うIssue #25とは分離する

### Adopted decisions and verification

- core 0.6.0互換検証用のstored-ZIP APIを維持したまま、決定的なraw DEFLATE level 9 APIを追加した
- memory変換とJSONL streaming変換のOffice ZIP adapterをDEFLATEへ切り替えた
- file-backed worksheetは64 KiB streamで一時raw-DEFLATE fileへ圧縮し、完成worksheetと
  完成XLSXをメモリへ保持しない
- test用ZIP readerをstoreとDEFLATEの両方式へ対応させ、圧縮方式、展開内容、byte再現性を検証した
- `miku-xlsx2md 1.3.0`によるsemantic roundtripを確認した
- `miku-ms-office-core 0.6.0` Release assetのSHA-256を検証し、stored-ZIP互換caseが
  byte単位で一致することを確認した
- 10,000件と100,000件のJSONL benchmarkを再測定し、stored版よりXLSX出力が
  いずれも約90%小さくなることを確認した

## 2026-07-27 Automatic Mapping

- `--mapping`指定時は手動mapping、省略時は自動mappingとする変換モードを定義した
- 自動mappingはトップレベルobjectをJSON列として保持し、配下の末端項目を通常列へ展開する
- JSONLファイルは事前走査とstreaming変換の二段階で処理する
- mapping解決を変換実行から分離し、通常JSONは自動mapping生成時の読込済みrecordを本変換で再利用する
- 任意の`--mapping-output`で自動生成mappingを決定的な整形JSONとして保存できるようにした
- 二段階の間のfile変更検知は初期版へ入れず、将来考慮点として仕様に記録した
- 明示mappingによる既存の型、列順、child sheet変換契約は変更しない

## 2026-07-27 Streaming ZIP Portability

### Scope

- GitHub Issue #18
- version 0.4.1

### Adopted decisions

- stored-only ZIP32処理をXLSX/OPC組立から独立したgeneric moduleへ分離する
- memory entry、file-backed entry、await可能なsinkを同じ決定的なserializerで処理する
- file-backed entryは64 KiB単位でCRC32計算と出力を行い、完成ZIPをメモリへ保持しない
- path正規化、固定timestamp、安定entry順を`miku-ms-office-core 0.6.0`と揃える
- core Release assetのversion、URL、SHA-256、期待出力hashをfixtureへ固定し、
  通常testをnetworkや環境固有の絶対pathへ依存させない
- 任意の直接比較では`MIKU_MS_OFFICE_CORE_RUNTIME`からruntimeを解決し、
  asset SHA-256を確認してからbyte比較する
- core移管後もXLSX固有のpart assemblyとatomic outputはproduct側に維持する

## 2026-07-27 Beta Contract, Agent Help, and Workbook Cover

### Scope

- GitHub Issue #20
- GitHub Issue #21
- GitHub Issue #22
- version 0.4.0

### Adopted decisions

- 0.xをベータ版とし、互換性上の注意と安定版移行条件を公開する
- 単体CLI bundleの`--help`へmapping v1最小例、command別option、公開URLを含める
- 生成XLSXの左端へ英語の`README`データ辞書を置く
- `README`、root、mapping順のchildというsheet順を採用する
- buffered JSONとstreaming JSONLで同じcover builderを使用する
- 入力とmappingはbasenameだけを記録し、絶対path、生成日時、formula、外部参照を含めない
- 入力形式固有metadataを除き、buffered/streamingのdata sheet semanticsを一致させる
- `README`をmappingの予約sheet名とする
- semantic roundtripでは配備済みmiku Office skillからCLI artifactを実行時解決し、
  repositoryへCodex skillの絶対pathを固定しない

## 2026-07-25 CLI Responsibility Refactoring

### Scope

- CLIの外部契約を維持した内部責務の分離
- version 0.3.0

### Adopted decisions

- `cli.ts`はhelp、version、command routing、unexpected error処理に限定する
- command optionの型と解析を`cli-options.ts`へ分離する
- command実行を`cli-commands.ts`、textおよびJSON出力を`cli-output.ts`へ分離する
- Agent向けruntime contractである`HELP_TEXT`を`cli-help.ts`へ分離し、内容は維持する
- option解析と出力整形をCLI subprocessから独立してunit testする
- 既存exportを`cli.ts`からre-exportし、内部module分割による利用側の破壊を避ける

## 2026-07-25 End-to-End Verification and User Contract

### Scope

- GitHub Issue #9

### Adopted decisions

- JSON配列、JSONL、単一objectの代表fixtureを保持する
- 生成XLSXをOpen XMLから再読込し、sheet、列、行、セル型、親子関係を検証する
- JSON配列とJSONLの同一データがbyte単位で同じworkbookになることを検証する
- 独立した`miku-xlsx2md` DOM経路のsemantic roundtripを任意の強化testとして用意する
- READMEへinstall、inspect、mapping、convert、warning、失敗時終了コードを集約する
- Agent向けJSON stream、result、diagnostic、exit code、atomicity契約を独立文書にする

## 2026-07-25 Streaming JSONL Conversion

### Scope

- GitHub Issue #8

### Adopted decisions

- mappingを列・型契約とし、JSONLを1 recordずつ処理する
- worksheet XMLとZIP/XLSXを一時file経由で逐次生成する
- mapping外のleaf pathをwarningで明示し、型不一致は停止する
- progressをstderrへ限定し、JSON resultへ処理record数とsheet別行数を含める
- mappingなしのstreaming推測変換は行わず、`inspect`と明示mappingを分離する

## 2026-07-25 Conversion Warning and Excel Safety

### Scope

- GitHub Issue #7

### Adopted decisions

- string列へ来たnumber/booleanはwarning付きで文字列化する
- formulaとして解釈され得るprefixの文字列はinline stringとして保存しwarningを返す
- unsafe integerはExcel numberへ渡さず文字列として保存しprecision warningを返す
- diagnostic sourceへrecord、line、JSON path、sheet、columnを保持する
- warningを含む安全な変換はsuccessとし、JSON resultとtext stderrの双方で報告する
- cell text、sheet row、sheet columnのExcel上限超過はartifact反映前に停止する
- 上限超過時の黙った切り捨てと自動sheet分割は行わない

## 2026-07-25 Typed XLSX and Child Sheets

### Scope

- GitHub Issue #5
- GitHub Issue #6

### Adopted decisions

- `miku-ms-office-core 0.6.0`の再現可能なZIP policyと`miku-md2xlsx 0.9.5`の責務分離を参照する
- Office package基盤とJSON mapping固有のXLSX XML生成を分離する
- rootのネストobjectをmapping pathに従って列へフラット化する
- rootを直接parentに持つ子配列をmapping順の別sheetへ展開する
- 子行へ安定した親record ID、1始まりの子順序、入力record番号を保持する
- sheet名はExcel制約と大文字小文字を無視した重複を事前検証する
- 固定ZIP timestamp、安定entry順、実行時刻を含まないpropertiesによりbyte再現性を保つ
- 一時fileへの生成完了後に出力へrenameし、既存出力は`--overwrite`なしでは保護する

### Initial scope boundary

- child-of-childと1つのchild sourcePathに複数の`[]`を持つ展開は後続設計とする
- 型揺れ、数式注入、巨大数値、XLSX上限のwarning体系はIssue #7で扱う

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
