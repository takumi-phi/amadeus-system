// 公開版を実際に開いて品質基準を測り、data/audit.json に記す。
// node scripts/audit.mjs <クローンを置いたフォルダ>
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {CHECKS} from '../js/standard.js';
import {ciRuns, ciVerdict} from './ci.mjs';
const root = path.resolve(process.argv[2] || '../src');
const at = f => new URL('../data/' + f, import.meta.url), load = f => existsSync(at(f)) ? JSON.parse(readFileSync(at(f))) : null;
const apps = load('apps.json'), suites = load('suites.json') || {}, before = load('audit.json');
const level = Object.fromEntries(CHECKS.map(c => [c.id, c.level]));
const browser = await chromium.launch();
// 公開前のアプリは、main のクローンをこの場で配って測る
const TYPE = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json'};
const serve = dir => new Promise(ok => {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(dir, u.endsWith('/') ? u + 'index.html' : u);
    if (!f.startsWith(dir + path.sep) || !existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', TYPE[path.extname(f)] || 'text/plain'); r.end(readFileSync(f));
  }).listen(0, '127.0.0.1', () => ok(s));
});
// "pre" のアプリで、公開URLが404で、まだ一度も公開を確かめていないものだけを公開前とみなす（公開後に開けなくなれば不適合になる）
async function unpublished(a) {
  if (!a.pre || before?.results.find(r => r.id === a.id && !r.local)) return false;
  return fetch(a.url).then(r => r.status === 404, () => false);
}

async function audit(a) {
  const dir = path.join(root, a.repo.split('/')[1]), c = {};
  const put = (id, ok, e) => { c[id] = {s: ok === null ? 'unknown' : ok ? 'pass' : level[id] === 'must' ? 'fail' : 'warn', e}; };
  const file = f => existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), 'utf8') : null;
  const git = (...x) => execFileSync('git', ['-C', dir, ...x], {encoding: 'utf8'}).trim();
  const srv = await unpublished(a) ? await serve(dir) : null, url = srv ? `http://127.0.0.1:${srv.address().port}/` : a.url;
  const src = git('ls-files').split('\n').filter(f => /^(index\.html|js\/.*\.js|css\/.*\.css)$/.test(f)).map(file).join('\n');

  // ---- 公開版を iPhone 相当で開く ----
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'block', colorScheme: 'dark'});
  const p = await ctx.newPage(), errs = new Set, ext = new Set, origin = new URL(url).origin;
  p.on('pageerror', e => errs.add(e.message.slice(0, 140)));
  p.on('console', m => { if (m.type() !== 'error') return; if ((a.known404 || []).some(x => m.location().url.includes(x))) known++; else errs.add(m.text().slice(0, 140)); });
  p.on('request', q => { const u = q.url(); if (/^https?:/.test(u) && !u.startsWith(origin) && !a.allow.some(x => u.startsWith(x))) ext.add(new URL(u).host); });
  p.on('dialog', d => d.dismiss().catch(() => {}));
  let html = '', screens = 0, known = 0; const over = [], inputs = new Set, taps = new Map;
  try {
    const r = await p.goto(url, {waitUntil: 'load', timeout: 25000});
    html = await r.text();
    put('live-200', srv ? null : r.status() === 200, srv ? '公開前（HTTP 404）。ほかの項目は main を手元で起動して測った' : `HTTP ${r.status()}`);
    await p.waitForTimeout(2600); // 起動演出が明けるまで
    const measure = async name => {
      screens++;
      for (const w of [390, 320]) {
        await p.setViewportSize({width: w, height: 844}); await p.waitForTimeout(60);
        const n = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (n > 1) over.push(`${name}（幅${w}で${n}px）`);
      }
      await p.setViewportSize({width: 390, height: 844});
      const m = await p.evaluate(() => {
        const nm = e => (e.getAttribute('aria-label') || e.textContent.trim() || e.id || e.placeholder || e.tagName).replace(/\s+/g, ' ').slice(0, 18);
        const seen = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        return {
          i: [...document.querySelectorAll('input,textarea,select')].filter(e => !/^(hidden|file|checkbox|radio|range|color|button|submit)$/.test(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => `${nm(e)} ${getComputedStyle(e).fontSize}`),
          t: [...document.querySelectorAll('button,[role=button]')].filter(seen).map(e => [nm(e), e.offsetHeight]).filter(x => x[1] < 44),
        };
      });
      m.i.forEach(x => inputs.add(x)); m.t.forEach(([n, h]) => taps.set(n, h));
    };
    await measure('起動画面');
    // 画面内リンク（#…）をたどり、見つかった画面も測る
    const todo = [], seen = new Set([new URL(p.url()).hash, '', '#']);
    const find = async () => { for (const h of await p.$$eval('a[href^="#"]', l => l.map(e => e.getAttribute('href')))) if (!seen.has(h)) { seen.add(h); todo.push(h); } };
    await find();
    while (todo.length && screens < 10) {
      const h = todo.shift();
      await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(500);
      await measure(h); await find();
    }
    const n = `${screens}画面を測定`;
    put('live-errors', !errs.size, errs.size ? [...errs].slice(0, 3).join(' / ') : n + '、エラーなし' + (known ? `（既知の404：${a.known404.join('、')}）` : ''));
    put('safe-net', !ext.size, ext.size ? '想定外の通信先：' + [...ext].join('、') : n + '、許可外の通信なし');
    put('dev-overflow', !over.length, over.length ? over.slice(0, 4).join('、') : n + '、はみ出しなし');
    put('dev-input', !inputs.size, inputs.size ? `${inputs.size}か所：` + [...inputs].slice(0, 4).join('、') : n + '、すべて16px以上');
    put('dev-tap', !taps.size, taps.size ? `${taps.size}種類：` + [...taps].sort((x, y) => x[1] - y[1]).slice(0, 5).map(([n, h]) => `「${n}」${h}px`).join('、') : n + '、すべて44px以上');
    const d = await p.evaluate(() => ({
      vp: document.querySelector('meta[name=viewport]')?.content || '', bg: getComputedStyle(document.body).backgroundColor,
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '',
      splash: !!document.querySelector('.splash .mark'), man: document.querySelector('link[rel=manifest]')?.href, ico: document.querySelector('link[rel=apple-touch-icon]')?.href,
    }));
    put('dev-zoom', !/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(d.vp), d.vp || 'viewport の指定なし');
    put('safe-csp', !!d.csp, d.csp ? d.csp.slice(0, 160) : 'CSP の指定なし');
    const ss = (d.csp.match(/script-src([^;]*)/) || d.csp.match(/default-src([^;]*)/) || [])[1];
    put('safe-inline', !!d.csp && !/unsafe-inline|unsafe-eval|\s\*/.test(ss || ' *'), d.csp ? 'script-src' + (ss || ' の指定なし') : 'CSP がないため制限なし');
    put('des-bg', d.bg === 'rgb(0, 0, 0)', `背景 ${d.bg}`);
    put('des-splash', d.splash || /class="splash/.test(html) && /class="mark/.test(html), d.splash || /class="splash/.test(html) ? '起動演出あり' : '起動演出なし');
    const miss = [];
    if (!d.man) miss.push('manifest'); if (!d.ico) miss.push('apple-touch-icon');
    for (const u of [d.man, d.ico].filter(Boolean)) if (!u.startsWith('data:') && (await ctx.request.get(u)).status() !== 200) miss.push(u + ' が開けない');
    put('des-home', !miss.length, miss.length ? '不足：' + miss.join('、') : 'manifest とアイコンあり');
  } catch (e) {
    if (!c['live-200']) put('live-200', false, String(e.message).split('\n')[0].slice(0, 140));
  }
  await ctx.close(); srv?.close();

  // ---- リポジトリ ----
  const local = file('index.html');
  if (srv) put('live-sync', null, '公開前'); else if (html) put('live-sync', html === local, html === local ? 'main と一致' : '公開版と main が異なる（反映待ち、またはキャッシュの可能性）');
  put('des-motion', /prefers-reduced-motion/.test(src), /prefers-reduced-motion/.test(src) ? '指定あり' : '指定なし');
  const pkg = JSON.parse(file('package.json') || '{}'), log = file('CHANGELOG.md');
  // 全アプリ共通の部品にある数字（時計の初期値 0000.00.00 や KaTeX の版）を、アプリの版と取り違えない
  const own = git('ls-files').split('\n').filter(f => /^(index\.html|js\/.*\.js)$/.test(f) && !/^js\/(nixie|math|theme|katex.*)\.js$/.test(f)).map(file).join('\n').replaceAll('0000.00.00', '');
  const shown = own.match(/v(\d+\.\d+\.\d+(?:\.\d+)?)/)?.[1] || own.match(/VERSION\s*=\s*['"](\d+\.\d+[\d.]*)/)?.[1] || own.match(/['"](\d+\.\d+\.\d+)['"]/)?.[1];
  put('care-version', !!shown, shown ? 'v' + shown : 'アプリのコードに版の表示が見つからない');
  put('care-changelog', !!log, log ? 'CHANGELOG.md あり' : 'CHANGELOG.md なし');
  put('care-notes', !!file('CLAUDE.md'), file('CLAUDE.md') ? 'CLAUDE.md あり' : 'CLAUDE.md なし');
  put('care-readme', !!file('README.md'), file('README.md') ? 'README.md あり' : 'README.md なし');
  const wf = git('ls-files', '.github/workflows').split('\n').filter(f => /\.ya?ml$/.test(f)).filter(f => /tests?\/|npm (run )?test/.test(file(f)));
  put('test-ci', !!wf.length, wf.length ? wf.join('、') : '試験を走らせる設定なし');
  if (!wf.length) put('test-green', null, '自動試験の設定がない');
  else try { put('test-green', ...ciVerdict(await ciRuns(a.repo, git('rev-parse', 'HEAD')), wf)); } catch (e) { put('test-green', null, `結果を取得できなかった（${e.message}）`); }
  const s = suites[a.id], head = git('rev-parse', '--short', 'HEAD');
  if (!s) put('test-suite', null, '試験を実行していない');
  else if (s.commit !== head) put('test-suite', null, `最新版（${head}）では未実行。前回は ${s.commit}`);
  else {
    const f = Object.entries(s.files), bad = f.filter(([, v]) => v.code), late = f.filter(([, v]) => v.timeout), sec = f.reduce((n, [, v]) => n + v.sec, 0);
    put('test-suite', bad.length ? false : late.length ? null : true, bad.length ? bad.map(([n, v]) => `${n}：${v.fails.join(' / ') || '終了コード ' + v.code}`).join('、').slice(0, 220) : late.length ? `時間切れ：${late.map(x => x[0]).join('、')}` : `${f.length}本すべて合格（${sec}秒）` + (f.some(([, v]) => v.retried) ? `。${f.filter(([, v]) => v.retried).map(x => x[0]).join('、')} は1回失敗し、再実行で合格` : ''));
  }
  for (const k of CHECKS) if (!c[k.id]) c[k.id] = {s: 'unknown', e: '公開版を開けず、測れなかった'};
  const [commit, date, msg] = git('log', '-1', '--format=%h%x09%cI%x09%s').split('\t');
  const ver = shown || pkg.version || log?.match(/v(\d+\.\d+\.\d+)/)?.[1] || git('log', '-30', '--format=%s').match(/^v(\d+\.\d+(?:\.\d+)?)/m)?.[1] || '';
  return {id: a.id, ...(srv ? {local: true} : {}), version: ver, commit, date, msg, screens, checks: Object.fromEntries(CHECKS.map(k => [k.id, c[k.id]]))};
}
const now = new Date().toISOString(), list = [...apps], got = {};
await Promise.all([0, 1, 2].map(async () => { let a; while (a = list.shift()) { got[a.id] = await audit(a); if (!got[a.id].local && got[a.id].checks['live-200'].s !== 'pass' || got[a.id].checks['live-errors'].s === 'unknown' || /status of (429|5\d\d)/.test(got[a.id].checks['live-errors'].e)) got[a.id] = await audit(a); /* 一時的な通信の失敗なら、もう一度だけ測る */ console.log('済', a.id); } }));
await browser.close();
// 一覧のカードに使うアイコンを、各アプリの今のものにそろえる
for (const a of apps) { const f = path.join(root, a.repo.split('/')[1], 'icons/icon-180.png'); if (existsSync(f)) copyFileSync(f, new URL(`../icons/apps/${a.id}.png`, import.meta.url)); }
const results = apps.map(a => got[a.id]), changes = [];
for (const r of results) { const o = before?.results.find(x => x.id === r.id); if (o) for (const k of CHECKS) { const f = o.checks[k.id]?.s, t = r.checks[k.id].s; if (f && f !== t) changes.push({at: now, app: r.id, check: k.id, from: f, to: t}); } }
const old = (before?.changes || []).map(c => ({at: before.at, ...c})).filter(c => Date.parse(now) - Date.parse(c.at) < 14 * 864e5);
writeFileSync(at('audit.json'), JSON.stringify({at: now, prev: before?.at || null, changes: [...changes, ...old], results}, null, 1));
for (const r of results) console.log(r.id, 'v' + r.version, r.screens + '画面', Object.entries(r.checks).filter(([, v]) => v.s !== 'pass').map(([k, v]) => `\n   ${v.s} ${k}: ${v.e}`).join(''));
