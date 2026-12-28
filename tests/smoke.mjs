// 画面の試験：node tests/smoke.mjs（架空の監査結果ではなく data/ の実物で動かす）
import http from 'node:http'; import {readFileSync, existsSync} from 'node:fs'; import path from 'node:path'; import {chromium} from 'playwright';
import {CHECKS, MANUAL} from '../js/standard.js'; import {judge} from '../js/gate.js'; import {ciVerdict} from '../scripts/ci.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), T = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x').pathname, f = path.join(ROOT, u === '/' ? 'index.html' : u); if (!f.startsWith(ROOT) || !existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', T[path.extname(f)] || 'text/plain'); r.end(readFileSync(f)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };

// 判定の規則
const good = {version: '1.0.0', checks: Object.fromEntries(CHECKS.map(c => [c.id, {s: 'pass', e: ''}]))}, man = Object.fromEntries(MANUAL.map(m => [m.id, 'x'])), rel = {app: 'a', version: '1.0.0', manual: man, waive: {}};
const mod = (id, s) => ({...good, checks: {...good.checks, [id]: {s, e: ''}}});
ok(judge(rel, good, []).length === 0, 'すべてそろえば出せる');
ok(judge(rel, mod('safe-csp', 'fail'), []).length === 1, '必須の不適合で止まる');
ok(judge(rel, mod('test-suite', 'unknown'), []).length === 1, '必須の未確認でも止まる');
ok(judge(rel, mod('des-bg', 'warn'), []).length === 0, '推奨の注意では止めない');
ok(judge({...rel, waive: {'safe-csp': '試作のため'}}, mod('safe-csp', 'fail'), []).length === 0, '理由を書けば例外として通る');
ok(judge({...rel, waive: {'safe-csp': '  '}}, mod('safe-csp', 'fail'), []).length === 1, '空白だけの理由では通らない');
ok(judge({...rel, version: '1.1.0'}, good, []).length === 1, '監査した版と違えば止まる');
ok(judge(rel, null, []).length === 1, '監査がなければ止まる');
ok(judge(rel, good, [{app: 'a', severity: 'high', status: 'open', title: 't'}]).length === 1 && judge(rel, good, [{app: 'a', severity: 'high', status: 'done'}]).length === 0, '重大な課題が残れば止まる');

// 自動試験の結果の読み方
const W = ['.github/workflows/test.yml'], run = (id, conclusion, o = {}) => ({id, path: W[0], status: 'completed', conclusion, ...o});
ok(ciVerdict([run(1, 'success')], W)[0] === true, '自動試験：合格');
ok(ciVerdict([run(1, 'failure')], W)[0] === false && ciVerdict([run(2, 'failure'), run(1, 'success')], W)[0] === false && ciVerdict([run(1, 'failure'), run(2, 'success')], W)[0] === true, '自動試験：新しいほうの結果で決める');
ok(ciVerdict([], W)[0] === null && ciVerdict([run(1, null, {status: 'in_progress'})], W)[0] === null && ciVerdict([run(1, 'cancelled')], W)[0] === null, '自動試験：未実行・実行中・中止は合格に数えない');
ok(ciVerdict([run(1, 'success', {path: 'dynamic/pages/pages-build-deployment'})], W)[0] === null, '自動試験：配信の成功を試験の合格と取り違えない');

const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('request', q => { if (!q.url().startsWith(url) && !/^(blob|data):/.test(q.url())) errs.push('外部 ' + q.url()); });
await p.goto(url); ok(await p.isVisible('#splash'), '起動演出が出る'); await p.locator('#splash').click(); await p.waitForSelector('#splash', {state: 'hidden'});
ok(await p.locator('a.card').count() === JSON.parse(readFileSync(path.join(ROOT, 'data/audit.json'))).results.length, '監査したアプリがすべて並ぶ');
const fit = async n => { for (const w of [320, 390, 720, 1280]) { await p.setViewportSize({width: w, height: 844}); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) ok(false, `${n} 幅${w}で${o}pxはみ出す`); } await p.setViewportSize({width: 390, height: 844});
  const m = await p.evaluate(() => [...document.querySelectorAll('button,.tabs a,input:not([type=checkbox]):not([hidden]),select,textarea')].filter(e => e.offsetHeight && (e.offsetHeight < 43.5 || /INPUT|SELECT|TEXTAREA/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16)).map(e => e.id || e.textContent)); ok(!m.length, `${n}：はみ出しなし・44px・16px ${m}`); };
await fit('OVERVIEW');
const order = () => p.$$eval('.cards [data-card]', l => l.map(e => e.dataset.card)), pref = () => p.evaluate(() => JSON.parse(localStorage['amadeus-system.overview'] || '{}'));
ok(await p.$$eval('.cards .ico', l => l.length > 0 && l.every(e => e.complete && e.naturalWidth === 180)), 'すべてのカードにアイコンが出る');
ok((await p.textContent('[data-card=amadeus] b')) === 'Amadeus Thesis', '論文執筆支援は Amadeus Thesis と出る');
const first = await order(), home = async () => { await p.goto(url + '#overview'); await p.waitForSelector('.cards'); }, visit = async id => { await home(); await p.click(`[data-card=${id}]`); await p.waitForSelector('.fields'); };
await visit('tex'); await visit('tex'); await visit('bio'); await home();
ok((await order()).join() === first.join(), '開いただけでは「自分の順」は変わらない');
await p.selectOption('#sort', 'often'); await p.waitForFunction(() => document.querySelector('.cards [data-card]').dataset.card === 'tex'); ok((await order()).slice(0, 2).join() === 'tex,bio', 'よく開く順に並ぶ');
await p.selectOption('#sort', 'recent'); await p.waitForFunction(() => document.querySelector('.cards [data-card]').dataset.card === 'bio'); ok((await order()).slice(0, 2).join() === 'bio,tex', '最近開いた順に並ぶ');
await p.reload(); await p.waitForFunction(() => document.querySelector('.cards [data-card]')?.dataset.card === 'bio'); ok(await p.inputValue('#sort') === 'recent', '読み直しても並び順が残る');
await p.selectOption('#sort', 'custom'); await p.waitForFunction(x => document.querySelector('.cards [data-card]').dataset.card === x, first[0]);
await p.click('#arrange'); await p.waitForSelector('.arranging'); await fit('並べ替え中'); await p.evaluate(() => scrollTo(0, document.querySelector('.cards').offsetTop - 150));
{ // 指で1枚目を5枚目の位置へ動かす
  const mid = async i => { const r = await p.locator('.cards [data-card]').nth(i).boundingBox(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; }, a = await mid(0), z = await mid(4), cdp = await ctx.newCDPSession(p), touch = (type, q) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: q ? [q] : []});
  await touch('touchStart', a); for (let i = 1; i <= 8; i++) { await touch('touchMove', {x: a.x + (z.x - a.x) * i / 8, y: a.y + (z.y - a.y) * i / 8}); await p.waitForTimeout(30); } await touch('touchEnd');
  await p.waitForTimeout(100); const now = await order(); ok(now.indexOf(first[0]) === 4 && new Set(now).size === first.length && now.filter(x => x !== first[0]).join() === first.slice(1).join(), '指でカードを動かせる');
  ok(await p.locator('.drag').count() === 0 && (await pref()).order.join() === now.join(), '離すと順番を保存する');
  await p.locator(`[data-card=${first[0]}]`).focus(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(50); ok((await order()).indexOf(first[0]) === 3 && await p.evaluate(x => document.activeElement.dataset.card === x, first[0]), '矢印キーでも動かせる');
}
const mine = (await order()).join(); await p.click('#arrange'); await p.waitForSelector('a.card'); await p.reload(); await p.waitForFunction(x => document.querySelectorAll('.cards [data-card]').length && [...document.querySelectorAll('.cards [data-card]')].map(e => e.dataset.card).join() === x, mine); ok(true, '読み直しても自分の順が残る');
await p.evaluate(() => { const k = 'amadeus-system.overview', v = JSON.parse(localStorage[k]); v.order = v.order.filter(x => x !== 'writing').concat('gone'); localStorage[k] = JSON.stringify(v); }); await p.reload(); await p.waitForSelector('.cards'); await p.waitForTimeout(100); ok((await order()).at(-1) === 'writing' && (await order()).length === first.length, '順番の記録にないアプリは後ろに出る');
{ // ほかのタブで足した課題を、カードを押しただけで消さない
  await p.evaluate(() => { localStorage['amadeus-system.v1'] = JSON.stringify({issues: [{id: 'other1', app: 'tex', title: '別のタブ', status: 'open', severity: 'mid', note: '', created: '2026', updated: '2026'}], releases: []}); }); await p.click('[data-card=tex]'); await p.waitForSelector('.fields'); await p.waitForTimeout(50); ok(await p.evaluate(() => JSON.parse(localStorage['amadeus-system.v1']).issues.length === 1), 'カードを押しても課題の記録は書き換えない'); await p.evaluate(() => localStorage.removeItem('amadeus-system.v1')); await home(); await p.reload(); await p.waitForSelector('.cards');
}
await p.locator('a.card[data-card=synthesis]').click(); await p.waitForSelector('h1.nm'); await fit('アプリ詳細');
const ask = new URL(await p.locator('a', {hasText: '改善を依頼'}).getAttribute('href')); ok(ask.origin + ask.pathname === 'https://github.com/takumi-phi/amadeus-system/issues/new' && ask.searchParams.get('title').startsWith('[改善][synthesis]') && /版：v\d/.test(ask.searchParams.get('body')), '改善の依頼にアプリと版が入る');
await p.goto(url + '#app-tex'); await p.waitForFunction(() => document.querySelector('h1.nm')?.textContent.includes('TeX')); ok(await p.locator('a', {hasText: '改善を依頼'}).count() === 0, '対象外のアプリには依頼ボタンを出さない'); 
const pre = JSON.parse(readFileSync(path.join(ROOT, 'data/audit.json'))).results.filter(r => r.local); ok(pre.every(r => r.checks['live-200'].s === 'unknown' && r.checks['live-sync'].s === 'unknown'), '公開前のアプリは、公開の項目を未確認にする');
if (pre.length) { await p.goto(url + '#app-' + pre[0].id); await p.waitForFunction(() => document.querySelector('#main').textContent.includes('まだ公開されていない')); ok(await p.locator('a', {hasText: 'アプリを開く'}).count() === 0, '公開前のアプリには開くボタンを出さない'); await fit('公開前のアプリ詳細'); }
await p.goto(url + '#app-synthesis'); await p.waitForFunction(() => document.querySelector('h1.nm')?.textContent.includes('Synthesis'));
await p.locator('[data-new]').first().click(); await fit('課題の小窓'); await p.fill('#iTitle', '<img src=x onerror=alert(1)>試験課題'); await p.fill('#iNote', 'メモ'); await p.locator('dialog [type=submit]').click(); await p.waitForSelector('dialog', {state: 'hidden'});
ok(await p.locator('[data-edit]').first().waitFor({timeout: 5000}).then(() => true, () => false), '監査結果に課題が結びつく');
await p.goto(url + '#issues'); await p.waitForSelector('#fQ'); ok((await p.textContent('#issueRows')).includes('<img src=x'), '記号は文字のまま表示される'); await fit('ISSUES');
await p.fill('#fQ', 'ない言葉'); ok((await p.textContent('#issueRows')).includes('条件に合う課題なし'), '検索で絞れる'); await p.fill('#fQ', '');
await p.reload(); await p.waitForSelector('#issueRows li'); ok(true, '読み直しても課題が残る');
await p.goto(url + '#release'); await p.locator('[data-rel]').click(); await p.selectOption('#rApp', 'tex'); ok(/^\d/.test(await p.inputValue('#rVer')), '監査した版が入る'); await p.locator('dialog [type=submit]').click(); await p.waitForSelector('.verdict');
ok(await p.locator('[data-ok]').isDisabled(), '確認前は承認できない'); await fit('判定');
for (const m of MANUAL) await p.locator('#m-' + m.id).click();
ok(await p.waitForFunction(n => Object.values(JSON.parse(localStorage['amadeus-system.v1']).releases[0].manual).filter(Boolean).length === n && document.querySelectorAll('[data-man]:checked').length === n, MANUAL.length, {timeout: 5000}).then(() => true, () => false), '続けて押しても確認が消えない');
for (const w of await p.locator('[data-waive]').all()) { await w.fill('試験'); await w.blur(); }
await p.locator('[data-ok]').click(); await p.waitForSelector('[data-reopen]'); ok((await p.textContent('.verdict')).includes('承認済み'), '承認を記録できる');
await p.goto(url + '#standard'); await p.waitForSelector('#bkOut'); await fit('STANDARD');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bkOut')]), file = await dl.path();
await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('#bkFile', {state: 'attached'}); await p.waitForFunction(() => document.querySelector('#main').textContent.includes('このブラウザの中だけ')); await p.setInputFiles('#bkFile', {name: 'x.json', mimeType: 'application/json', buffer: readFileSync(file)}); await p.waitForFunction(() => document.querySelector('#status').textContent.includes('2件'));
ok(await p.evaluate(() => JSON.parse(localStorage['amadeus-system.v1']).releases.length === 1), '控えから復元できる'); ok((await pref()).order?.length > 5, '並び順も控えから戻る');
await p.setInputFiles('#bkFile', {name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"x"}')}); await p.waitForSelector('#alert:not([hidden])'); ok(true, '別の JSON は取り込まない');
ok(!errs.length, '画面のエラー・外部通信なし ' + errs.join(' / '));
ok(await p.evaluate(() => fetch('https://example.com/').then(() => false, () => true)), 'CSP が外部への通信を止める');
await b.close(); srv.close(); console.log(bad ? `FAIL ${bad}件` : 'ALL OK'); process.exit(bad ? 1 : 0);
