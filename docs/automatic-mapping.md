# Automatic Mapping

`convert`で`--mapping`を省略すると、入力JSON / JSONLを事前走査してmapping v1を生成し、
そのmappingを既存converterへ渡す。自動生成は決定的な規則で行い、AIによる推定は使用しない。

```bash
miku-json2xlsx convert \
  --input records.jsonl \
  --output records.xlsx
```

- `--mapping`あり: 指定されたmappingだけを変換契約として使用する
- `--mapping`なし: 入力全体からmappingを生成してから変換する

自動mappingは通常、メモリ上のobjectとしてconverterへ渡し、sidecarファイルを作らない。
生成結果を確認、編集、再利用したい場合は`--mapping-output <path>`を指定する。

```bash
miku-json2xlsx convert \
  --input records.jsonl \
  --output records.xlsx \
  --mapping-output generated-mapping.json
```

`--mapping-output`は`--mapping`省略時だけ使用できる。保存JSONは2-space indentと末尾改行を
持ち、生成時の決定的なsheet・column順を維持する。XLSX変換が成功した場合、JSON resultの
`artifacts`へXLSXとmappingの両方を列挙する。既存のXLSXまたはmapping出力は
`--overwrite`なしでは置換しない。

## Initial column rules

初期版は`Records` root sheetを生成し、JSON objectのプロパティをUTF-16 code unit順の
JSON pathで安定して並べる。

- トップレベルの各プロパティを列にする
- トップレベルobjectは`json`列として全体を保持する
- object配下の末端プロパティを`payload.customer`のような追加列へ展開する
- 配列は初期版では`json`列として保持し、自動child sheet化しない
- boolean、number、stringが単一型なら対応する型とする
- object、array、nullのみ、または混在型は`json`とする
- mapping v1で表現できないプロパティ名は、黙って落とさずerrorにする

明示mappingを指定した変換の列、型、順序、child sheet動作は変更しない。

通常JSONは入力全体を一度読み込み、その同じrecord集合を自動mapping生成とXLSX変換で
再利用する。自動mappingのためだけにJSONファイルを再読込しない。

## JSONL pre-scan

JSONLファイルは全行を保持せず、次の二段階で処理する。

1. 1行ずつ事前走査して自動mappingを確定する
2. 同じファイルを先頭から再度1行ずつ読み、既存streaming converterでXLSXを生成する

このためメモリ使用量は入力全体の大きさではなく、検出したpath数と処理中の1 recordを
中心に増える。初期版の自動mappingは二度読みできる入力ファイルだけを対象とし、
stdin `-`では`--mapping`を必須とする。手動mappingを使用するJSONLは従来どおり
一度の走査で変換する。

## Deferred consistency check

初期版では実装を単純に保つため、事前走査と本変換の間に入力ファイルが変更されたかを
file size、更新日時、content hashなどで照合しない。本変換中にmappingにないpathが現れた
場合は既存の`STREAM_UNKNOWN_PATH` warningで明示するが、完全な同一性確認ではない。

将来、実データ上の必要性が確認された場合は、事前走査中のhash計算と本変換前後の照合を
追加候補とする。
