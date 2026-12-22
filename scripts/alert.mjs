// 今回の監査で新しく出た不適合があれば、終了コード1で知らせる
import {readFileSync} from 'node:fs';
import {CHECKS} from '../js/standard.js';
const a = JSON.parse(readFileSync(new URL('../data/audit.json', import.meta.url)));
const bad = a.changes.filter(c => c.at === a.at && c.to === 'fail');
for (const c of bad) console.log(`::error::${c.app}：${CHECKS.find(k => k.id === c.check).name}（${a.results.find(r => r.id === c.app).checks[c.check].e}）`);
process.exit(bad.length ? 1 : 0);
