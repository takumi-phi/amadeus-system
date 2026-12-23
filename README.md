# Amadeus System

Amadeus の各アプリを束ね、品質を管理する総合プラットフォーム。ビルドなしで動く。

| 画面 | できること |
| --- | --- |
| OVERVIEW | 各アプリ × 6分野の適合状況と、先に直すもの。前回の監査からの変化 |
| アプリ詳細 | 20項目の結果と根拠、残っている課題、アプリ・GitHub への入口 |
| ISSUES | 課題の登録・検索・状態管理。監査結果からそのまま登録できる |
| RELEASE | 版ごとの判定。必須の基準、人の確認、重大な課題がそろうまで承認できない |
| STANDARD | 品質基準と測り方。記録の控えの書き出しと復元 |

## 監査のしかた

各アプリを `../src/` に clone しておく。

```
npm install && npx playwright install chromium   # 初回のみ
npm run suites -- ../src         # 各アプリの試験一式を実行（数分）→ data/suites.json
npm run suites -- ../src tex     # 1本だけ
npm run audit -- ../src          # 公開版を開いて測る（約20秒）→ data/audit.json
npm test                         # このアプリ自身の試験
```

- 基準を変えるときは `js/standard.js`、アプリを足すときは `data/apps.json`。
- 試験の結果は commit と結びつく。アプリが新しくなれば「未確認」に戻る。
- 監査は公開リポジトリと公開版だけを読む。各アプリの記録・原稿は読まない。

## 自動の監査

`.github/workflows/audit.yml` が毎日 5:43（日本時間）ごろに走る。

1. 各アプリを取得し、変わったものだけ試験する（失敗したら単独で1回だけ再実行し、その旨を記す）
2. 公開版を測り、`data/` を更新して main に記録する
3. GitHub Pages に配信する
4. 新しい不適合があれば実行を失敗にする。GitHub の通知で気づける

手動では Actions の audit → Run workflow。main への push では、画面の試験と配信だけを行う。Artifact 版の監査結果は自動では変わらない。

Artifact に載せるときは、`index.html` の CSP の行を外す（Claude 側の機能を止めないため）。

## 改善の依頼

対象は `data/apps.json` で `"improve": true` のアプリ。手順の正本は `docs/improve.md`。

1. アプリ詳細の「改善を依頼」から、このリポジトリに Issue を書く（公開される）
2. 毎晩の巡回で Claude が修正し、アプリのリポジトリにプルリクエストを出す
3. 所有者が Merge すると公開版に反映される

## 測れる範囲

- 端末の項目は、Chromium で幅390pxと320pxにして測る。Safari の実機ではない。実機の確認は RELEASE で人が行う。
- 測るのは起動画面と、`#` のリンクでたどれる画面（最大10）。操作の途中で開く小窓は測らない。

## 保存先

課題と判定は、Artifact ではそのデータベース、ほかで開いたときはそのブラウザの中。監査の結果とは別に持つ。
