# 巨大JSONLストリーミング契約

## 対象

`convert`は`.jsonl`拡張子の入力、または`--input-format jsonl`を指定した入力を
1行ずつ処理する。stdinをストリーミング変換する場合は形式の先読みを避けるため
`--input-format jsonl`を明示する。

```bash
miku-json2xlsx convert \
  --input records.jsonl \
  --output records.xlsx \
  --mapping mapping.json \
  --progress-interval 10000 \
  --result-format json
```

## メモリ境界

- JSONL全体や`InputRecord[]`を作らず、1 recordずつparse・変換する。
- worksheet XMLは一時ファイルへ行単位で書く。
- `README`カバーはmappingと決定的なmetadataからメモリ上で生成し、左端sheetとして追加する。
  rootとchildのworksheet本体は引き続きfile-backedで処理する。
- ZIP/XLSXは一時worksheetを64 KiB単位で読み、完成package全体をメモリへ載せない。
- diagnosticは最大1000件、未知pathの追跡は最大1000種類に制限し、超過をwarningで示す。
- 1 JSONL行と、その行に含まれる1 record・子配列は処理中メモリに存在する。巨大な単一行や
  巨大な単一子配列のサイズまでは一定にできない。
- JSON配列と単一JSON objectはストリーミング対象外で、入力全体を読み込む。
- `--mapping`を省略したJSONLファイルは一度逐次走査してmappingを確定し、同じファイルを
  二度目に逐次読み込んで変換する。stdinでは`--mapping`を必須とする。

一時worksheetと一時XLSXは成功時・失敗時とも削除する。完成したXLSXは一時出力が
正常に閉じられた後にだけ指定pathへrenameする。

自動mappingの二段階走査間における入力変更の検知は初期版では行わない。将来のhash等による
整合性確認は[automatic-mapping.md](./automatic-mapping.md)へ記録する。

## 列と型の確定

手動モードではmappingを列・型契約とする。自動モードでは先頭N件のsampleではなく、
JSONLファイル全体を事前走査してmappingを確定する。これにより、後半に現れる列も
自動mappingへ含める。

未知構造を含むデータでは次の順序を使う。

1. `inspect --max-records <count>`で有界sampleを調べる。
2. inspection resultの`scope.mode`と`maxRecords`を推測範囲として確認する。
3. 明示的なmappingを作成・検証する。
4. 全件をストリーミング変換する。

後続recordにmappingで覆われないleaf pathが現れた場合は
`STREAM_UNKNOWN_PATH` warningを返す。値は出力しないが、黙って無視はしない。
mapping列と異なる型、無効な日時、非arrayのchild pathなど既存のerrorが見つかると
そのrecordで停止し、完成artifactを残さない。

## 結果と進捗

machine-readable結果には次を追加する。

- `inputMode: "streaming-jsonl"`
- `recordsProcessed`: 成功時は処理record総数、失敗時は停止したrecordまでの件数
- `rowsWritten`: sheet別のdata row数

`--progress-interval <count>`の進捗はstderrへだけ出力する。`--result-format json`の
stdoutは常に単一JSON objectのままであり、Agentが安全にparseできる。

## 再現可能な負荷測定

次のscriptは指定件数のJSONLを逐次生成し、同じmappingで変換して入力bytes、
出力bytes、経過時間、変換統計をJSONで返す。一時fixtureとXLSXは終了時に削除する。

```bash
npm run benchmark:jsonl -- 100000
```

macOSで最大常駐メモリも記録する場合:

```bash
/usr/bin/time -l npm run benchmark:jsonl -- 100000
```

回帰テストでは5000 recordをstdinから逐次変換し、行数、progressの出力先、
未知path warning、後続recordの型不一致停止を検証する。

ZIP writerのgeneric API、64 KiB buffer、incremental CRC32、ZIP32制約、
`miku-ms-office-core`との互換確認、および将来の移管手順は
[streaming-zip-portability.md](./streaming-zip-portability.md)を参照する。
