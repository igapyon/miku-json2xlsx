# Development Log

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
