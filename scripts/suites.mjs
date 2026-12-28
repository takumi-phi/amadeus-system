// 各アプリの試験一式を実行し、結果を data/suites.json に記す。
// node scripts/suites.mjs <クローンを置いたフォルダ> [--changed] [アプリid ...]
// --changed：前回から commit が変わったもの、前回合格しなかったものだけを走らせる
import {spawn, execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync, readdirSync, symlinkSync} from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '../src'), rest = process.argv.slice(3), changed = rest.includes('--changed'), only = rest.filter(x => x !== '--changed');
const out = new URL('../data/suites.json', import.meta.url), PAR = +process.env.PAR || 2, LIMIT = 6 * 60e3;
const apps = JSON.parse(readFileSync(new URL('../data/apps.json', import.meta.url)));
const res = existsSync(out) ? JSON.parse(readFileSync(out)) : {};
const jobs = [], late = [];
// ES modules は NODE_PATH を見ないので、クローンの親に Playwright の入口を置く
if (!existsSync(path.join(root, 'node_modules'))) symlinkSync(path.resolve(import.meta.dirname, '../node_modules'), path.join(root, 'node_modules'), 'dir');
for (const a of apps.filter(a => !only.length || only.includes(a.id))) {
  const dir = path.join(root, a.repo.split('/')[1]), t = path.join(dir, 'tests');
  const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], {encoding: 'utf8'}).trim();
  if (changed && res[a.id]?.commit === commit && Object.values(res[a.id].files).every(f => f.code === 0)) { console.log(a.id, '変更なし'); continue; }
  const all = path.join(t, 'all.js');
  let cmds;
  if (existsSync(all)) { // all.js が並べている試験を1本ずつ走らせる
    const src = readFileSync(all, 'utf8'), names = readdirSync(t).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
    cmds = names.filter(n => new RegExp(`['"]${n}['"]`).test(src)).map(n => [n, [path.join('tests', n + '.js')]]);
  } else if (existsSync(path.join(t, 'smoke.js'))) cmds = [['smoke', ['tests/smoke.js']]];
  else { // *.test.js のすべてと、package.json の test に書かれた .mjs
    const pkg = path.join(dir, 'package.json'), script = existsSync(pkg) ? JSON.parse(readFileSync(pkg)).scripts?.test || '' : '';
    cmds = readdirSync(t).flatMap(f => f.endsWith('.test.js') ? [[f.replace('.test.js', ''), ['--test', 'tests/' + f]]] : f.endsWith('.mjs') && script.includes('tests/' + f) ? [[f.replace('.mjs', ''), ['tests/' + f]]] : []);
  }
  if (!cmds.length) { console.log(a.id, '試験が見つからない'); continue; }
  const r = {commit, at: '', files: {}};
  let left = cmds.length;
  for (const [n, args] of cmds) jobs.push({a, n, args, dir, done(v) { r.files[n] = v; if (!--left) { r.at = new Date().toISOString(); res[a.id] = r; } }});
}
const run = j => new Promise(ok => {
  const t0 = Date.now(), p = spawn(process.execPath, j.args, {cwd: j.dir}); let log = '', timeout = false;
  const k = setTimeout(() => { timeout = true; p.kill(); }, LIMIT);
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d);
  p.on('close', code => {
    clearTimeout(k);
    const fails = log.split('\n').filter(l => /^(FAIL|NG|not ok)\b/.test(l)).slice(0, 5);
    const v = {code: timeout ? null : code, timeout, sec: Math.round((Date.now() - t0) / 1000), fails};
    console.log(j.a.id, j.n, JSON.stringify(v));
    if (v.code && !j.again) { j.again = true; late.push(j); return ok(); } // 失敗は、ほかが終わってから単独でもう一度だけ試す
    if (j.again && v.code === 0) v.retried = true;
    j.done(v); ok();
  });
});
await Promise.all(Array.from({length: PAR}, async () => { while (jobs.length) await run(jobs.shift()); }));
for (const j of late) await run(j);
writeFileSync(out, JSON.stringify(res, null, 1));
