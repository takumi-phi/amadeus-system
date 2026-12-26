// 品質基準の正本。監査スクリプトと画面の両方がここを読む。
// level: must＝満たさなければ「不適合」、should＝満たさなければ「注意」
export const GROUPS = [
  {id: 'live', name: '公開', en: 'LIVE'},
  {id: 'device', name: '端末', en: 'DEVICE'},
  {id: 'safe', name: '安全', en: 'SAFETY'},
  {id: 'design', name: '意匠', en: 'DESIGN'},
  {id: 'care', name: '保守', en: 'CARE'},
  {id: 'test', name: '試験', en: 'TEST'},
];
export const CHECKS = [
  {id: 'live-200', g: 'live', level: 'must', name: '公開版が開く', how: '公開URLを開き、応答が200であること'},
  {id: 'live-errors', g: 'live', level: 'must', name: '画面のエラーなし', how: '起動して各画面へ移る間、例外とコンソールのエラーが出ないこと'},
  {id: 'live-sync', g: 'live', level: 'must', name: '公開版がmainと同じ', how: '公開中の index.html と main の index.html が一致すること'},
  {id: 'dev-overflow', g: 'device', level: 'must', name: '横はみ出しなし', how: '幅390pxと320pxで、測った全画面に横スクロールが出ないこと'},
  {id: 'dev-input', g: 'device', level: 'must', name: '入力欄16px以上', how: '文字入力欄の文字が16px以上であること（iOSの自動拡大を防ぐ）'},
  {id: 'dev-tap', g: 'device', level: 'should', name: 'ボタン44px以上', how: '見えているボタンの高さが44px以上であること'},
  {id: 'dev-zoom', g: 'device', level: 'should', name: '拡大を禁じない', how: 'viewport に user-scalable=no や maximum-scale=1 がないこと'},
  {id: 'safe-csp', g: 'safe', level: 'must', name: 'CSPがある', how: 'Content-Security-Policy で通信先を絞っていること'},
  {id: 'safe-inline', g: 'safe', level: 'should', name: 'CSPが緩くない', how: 'script-src に unsafe-inline・unsafe-eval・* がないこと'},
  {id: 'safe-net', g: 'safe', level: 'must', name: '想定外の通信なし', how: '起動して各画面へ移る間、許可した先以外へ通信しないこと'},
  {id: 'des-bg', g: 'design', level: 'should', name: '共通の黒地', how: '暗い表示で背景色が #000 であること'},
  {id: 'des-splash', g: 'design', level: 'should', name: '起動演出 A-UI-01', how: '共通の起動演出（.splash と .mark）を持つこと'},
  {id: 'des-motion', g: 'design', level: 'should', name: '動きを減らす設定に従う', how: 'prefers-reduced-motion の指定があること'},
  {id: 'des-home', g: 'design', level: 'should', name: 'ホーム画面用の設定', how: 'manifest と apple-touch-icon があり、画像が実在すること'},
  {id: 'care-version', g: 'care', level: 'should', name: '版が画面で分かる', how: 'アプリのコードに v0.0.0 形式の版表示があること'},
  {id: 'care-changelog', g: 'care', level: 'should', name: '変更履歴がある', how: 'CHANGELOG.md があること'},
  {id: 'care-notes', g: 'care', level: 'should', name: '引き継ぎメモがある', how: 'CLAUDE.md があること'},
  {id: 'care-readme', g: 'care', level: 'must', name: 'READMEがある', how: 'README.md があること'},
  {id: 'test-suite', g: 'test', level: 'must', name: '試験がすべて合格', how: 'アプリ自身の試験一式を実行し、終了コードが0であること'},
  {id: 'test-ci', g: 'test', level: 'should', name: '自動試験の設定', how: 'GitHub Actions が push か PR で試験を走らせる設定があること'},
  {id: 'test-green', g: 'test', level: 'must', name: 'GitHubの自動試験が合格', how: 'main の最新コミットで走った自動試験が、すべて合格していること'},
];
// 機械では確かめられず、人が見る項目
export const MANUAL = [
  {id: 'iphone', name: 'iPhone実機で一通り操作した'},
  {id: 'ipad', name: 'iPad実機で一通り操作した'},
  {id: 'backup', name: 'バックアップを書き出し、別の環境で復元できた'},
  {id: 'upgrade', name: '前の版のデータが新しい版で開けた'},
  {id: 'privacy', name: '公開リポジトリに個人・職場の情報がない'},
];
export const LABEL = {pass: '適合', warn: '注意', fail: '不適合', unknown: '未確認'};
export const MARK = {pass: '●', warn: '▲', fail: '×', unknown: '？'};
export const RANK = {fail: 3, unknown: 2, warn: 1, pass: 0};
export const worst = list => list.reduce((a, s) => RANK[s] > RANK[a] ? s : a, 'pass');
export const count = checks => { const n = {pass: 0, warn: 0, fail: 0, unknown: 0}; for (const c of Object.values(checks)) n[c.s]++; return n; };
