# 画面設計書を作りなおす

`docs/画面設計書_StudyNest.xlsx` の画面の図は、いまのアプリの画面写真に赤い番号をつけたものです。
アプリの画面を変えたら、次の2つで作りなおします（自分のパソコン・MySQL・Playwright が必要）。

```sh
node tools/screen_doc/shots.js /tmp/screen_doc          # テスト用のDBに見本のデータを入れて、51画面の写真をとる（1〜2分）
python3 tools/screen_doc/build.py /tmp/screen_doc 2026/12/14   # Excel に入れる（最後は更新日）
```

- 画面の名前・部品・説明は `screens.js` に書きます（1部品 = セレクタ・名前（ID）・処理概要）
- 前からある画面のシートは、作成日と担当をのこして中身を入れかえます。新しい画面はシートを足します
- 写真に出ていない部品（21時だけ出るカードなど）は、処理概要に「（写真には出ていない）」とつきます
- PDF は LibreOffice で `soffice --headless --convert-to pdf docs/画面設計書_StudyNest.xlsx`
