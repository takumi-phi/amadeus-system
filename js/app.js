import {GROUPS, CHECKS, MANUAL, LABEL, MARK, RANK, worst, count} from './standard.js';
import * as store from './store.js';
import {judge} from './gate.js';

const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const jst = (t, o = {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'}) => new Date(t).toLocaleString('ja-JP', {timeZone: 'Asia/Tokyo', ...o});
const ISSUE = {open: '未着手', doing: '対応中', done: '解決', wont: '見送り'}, SEV = {high: '重大', mid: '通常', low: '軽微'};
const closed = i => i.status === 'done' || i.status === 'wont';
let apps = [], audit = null, downloads = null;
const filter = {app: '', state: 'live', q: ''};
const appOf = id => apps.find(a => a.id === id), resOf = id => audit?.results.find(r => r.id === id);
const chk = id => CHECKS.find(c => c.id === id);
const tag = s => `<span class="st ${s}">${MARK[s]} ${LABEL[s]}</span>`;
const issueFor = (app, check) => store.all('issues').find(i => i.app === app && i.check === check && !closed(i));
const say = (t, bad) => { const e = $('#status'); e.textContent = t; e.classList.toggle('warn', !!bad); };
const alertBar = t => { $('#alert').textContent = t; $('#alert').hidden = !t; };
async function save(fn, done) { try { await fn(); say(done); return true; } catch (e) { alertBar(`保存できなかった（${e.message || e.code || '原因不明'}）。入力は閉じずに残してある。`); return false; } }

const openBtn = (app, check) => { const i = issueFor(app, check); return i ? `<button class="btn2" data-edit="${esc(i.id)}">${ISSUE[i.status]}の課題</button>` : `<button class="btn2" data-new="${app}|${check}">課題にする</button>`; };
const foundList = list => `<ul class="items">${list.map(x => `<li>${tag(x.s)}<div><b>${x.app ? esc(appOf(x.app).name) + '　' : ''}${esc(chk(x.id).name)}</b><span class="ev">${esc(x.e)}</span></div>${x.s === 'pass' ? '' : openBtn(x.on, x.id)}</li>`).join('')}</ul>`;

// 改善の依頼は GitHub の Issue に書く。公開されるので、書いてはいけないことを本文の先頭で知らせる
const REPO = 'takumi-phi/amadeus-system';
const askUrl = (a, r) => `https://github.com/${REPO}/issues/new?` + new URLSearchParams({title: `[改善][${a.id}] `, body: `<!-- この依頼は誰でも読めます。実験の内容、健康、職場、個人の情報は書かないでください -->

### どの画面で


### 困ったこと・こうしてほしいこと


---
アプリ：${a.name}
版：${r?.version ? 'v' + r.version : '不明'}（${r?.commit || '不明'}）
`});
const askBtn = (a, r) => a.improve ? `<a class="btnl" href="${esc(askUrl(a, r))}" target="_blank" rel="noopener">改善を依頼</a>` : '';
// ---- 一覧のカードと並び順 ----
const SORT = {custom: '自分の順', often: 'よく開く順（30日）', recent: '最近開いた順', state: '直すものが多い順'}, MONTH = 30 * 864e5;
let arranging = false, dragging = null;
const sortMode = () => Object.hasOwn(SORT, store.prefs().sort) ? store.prefs().sort : 'custom';
const opens = id => { const l = store.prefs().opens?.[id]; return Array.isArray(l) ? l.filter(t => Date.now() - t < MONTH) : []; };
const icon = id => `<img class="ico" src="icons/apps/${id}.png" alt="" width="72" height="72" draggable="false">`;
// 保存した順にない新しいアプリは後ろに足す。同点は「自分の順」のまま
function ordered() {
  const o = Array.isArray(store.prefs().order) ? store.prefs().order : [], at = id => { const i = o.indexOf(id); return i < 0 ? o.length + apps.findIndex(a => a.id === id) : i; };
  const l = audit.results.filter(r => appOf(r.id)).sort((a, b) => at(a.id) - at(b.id)), n = r => count(r.checks);
  const by = {often: (a, b) => opens(b.id).length - opens(a.id).length, recent: (a, b) => Math.max(0, ...opens(b.id)) - Math.max(0, ...opens(a.id)), state: (a, b) => n(b).fail - n(a).fail || n(b).unknown - n(a).unknown || n(b).warn - n(a).warn}[arranging ? 'custom' : sortMode()];
  return by ? l.sort(by) : l;
}
function card(r) {
  const a = appOf(r.id), n = count(r.checks), w = worst(Object.values(r.checks).map(c => c.s)), txt = w === 'pass' ? LABEL[w] : LABEL[w] + n[w];
  const body = `${icon(a.id)}<b>${esc(a.name)}</b><span class="badge ${w}" title="${txt}"><span aria-hidden="true">${MARK[w]}${w === 'pass' ? '' : n[w]}</span><span class="sr">${txt}</span></span>`;
  return arranging ? `<button class="card" data-card="${a.id}">${body}</button>` : `<a class="card" data-card="${a.id}" href="#app-${a.id}">${body}</a>`;
}
// 動かすカードそのものは DOM から外さず、まわりのカードを動かす（外すと指の追跡や選択が切れる）
function shift(el, to) {
  const box = el.parentElement, l = [...box.children], from = l.indexOf(el); to = Math.max(0, Math.min(l.length - 1, to)); if (to === from) return false;
  if (to > from) for (const x of l.slice(from + 1, to + 1)) box.insertBefore(x, el); else { const ref = el.nextSibling; for (const x of l.slice(to, from)) box.insertBefore(x, ref); }
  return true;
}
const keepOrder = el => { const l = [...document.querySelectorAll('.cards [data-card]')].map(e => e.dataset.card); return save(() => store.setPrefs({order: l, sort: 'custom'}), `${appOf(el.dataset.card).name}を${l.indexOf(el.dataset.card) + 1}番目に置いた`); };
function follow() {
  const g = dragging; if (!g) return;
  const edge = g.y < 90 ? -8 : g.y > innerHeight - 70 ? 8 : 0; if (edge) scrollBy(0, edge);
  const b = g.el.parentElement.getBoundingClientRect(), x = g.x - b.left, y = g.y - b.top, l = [...g.el.parentElement.children];
  const to = l.findIndex(e => e !== g.el && x > e.offsetLeft && x < e.offsetLeft + e.offsetWidth && y > e.offsetTop && y < e.offsetTop + e.offsetHeight);
  if (to >= 0 && shift(g.el, to)) g.moved = true;
  g.el.style.transform = `translate(${x - g.dx - g.el.offsetLeft}px,${y - g.dy - g.el.offsetTop}px) scale(1.05)`;
  g.raf = requestAnimationFrame(follow);
}
main.addEventListener('pointerdown', e => {
  const el = arranging && !dragging && e.button === 0 && e.target.closest('[data-card]'); if (!el) return;
  const b = el.getBoundingClientRect(); dragging = {el, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - b.left, dy: e.clientY - b.top, moved: false};
  el.setPointerCapture(e.pointerId); el.classList.add('drag'); follow();
});
main.addEventListener('pointermove', e => { if (dragging?.id === e.pointerId) { dragging.x = e.clientX; dragging.y = e.clientY; } });
const drop = e => { const g = dragging; if (g?.id !== e.pointerId) return; cancelAnimationFrame(g.raf); if (e.type === 'pointerup') { g.x = e.clientX; g.y = e.clientY; follow(); cancelAnimationFrame(g.raf); } dragging = null; g.el.classList.remove('drag'); g.el.style.transform = ''; if (g.moved) keepOrder(g.el); };
main.addEventListener('pointerup', drop); main.addEventListener('pointercancel', drop);
main.addEventListener('keydown', e => {
  const el = arranging && e.target.closest('[data-card]'); if (!el) return;
  const l = [...el.parentElement.children], cols = l.filter(x => x.offsetTop === l[0].offsetTop).length, d = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols}[e.key]; if (!d) return;
  e.preventDefault(); if (shift(el, l.indexOf(el) + d)) keepOrder(el);
});
// カードを開いた回数を30日分だけ数える。数えられなくても、開くのは妨げない
main.addEventListener('click', e => { const el = e.target.closest('a[data-card]'); if (el) store.setPrefs({opens: Object.fromEntries(apps.map(a => [a.id, [...opens(a.id), ...(a.id === el.dataset.card ? [Date.now()] : [])].slice(-300)]).filter(x => x[1].length))}).catch(() => {}); });
// 詳細の頭に出す、6分野の状態
const fields = r => `<div class="fields">${GROUPS.map(g => { const l = CHECKS.filter(c => c.g === g.id).map(c => r.checks[c.id].s), w = worst(l), k = l.filter(s => s === w).length; return `<span class="cell ${w}"><small class="muted">${g.name}</small>${MARK[w]}<small>${w === 'pass' ? LABEL[w] : LABEL[w] + k}</small></span>`; }).join('')}</div>`;

function overview() {
  if (!audit) return '<div class="empty"><b>監査結果がない</b>npm run audit を実行すると、ここに一覧が出る。</div>';
  const n = {pass: 0, warn: 0, fail: 0, unknown: 0};
  audit.results.forEach(r => Object.entries(count(r.checks)).forEach(([k, v]) => n[k] += v));
  const bad = audit.results.flatMap(r => CHECKS.filter(c => /fail|unknown/.test(r.checks[c.id].s)).map(c => ({app: r.id, on: r.id, id: c.id, ...r.checks[c.id]}))).sort((a, b) => RANK[b.s] - RANK[a.s]);
  const ngApps = new Set(bad.filter(x => x.s === 'fail').map(x => x.app)).size;
  return `<h1>OVERVIEW</h1>
  <p class="lead2">${ngApps ? `${apps.length}本のうち${ngApps}本に、必須の基準を満たさない項目がある。` : `${apps.length}本とも、必須の基準に不適合はない。`}監査 ${jst(audit.at)}</p>
  ${(() => { const all = n.pass + n.warn + n.fail + n.unknown, v = all ? (n.pass === all ? 1 : Math.floor(n.pass / all * 1e6) / 1e6).toFixed(6) : '-.------'; return `<div class="meter" role="img" aria-label="適合の割合 ${v}。${all}項目のうち${n.pass}項目が適合">${Nixie.html(v)}<small aria-hidden="true">適合 ${n.pass}／${all}</small></div>`; })()}
  <div class="tally">${['fail', 'unknown', 'warn', 'pass'].map(k => `<div><b class="${k}">${n[k]}</b><span>${LABEL[k]}</span></div>`).join('')}</div>
  <div class="sortbar"><label for="sort">並び順</label><select id="sort"${arranging ? ' disabled' : ''}>${opts(SORT, sortMode())}</select><button id="arrange" aria-pressed="${arranging}">${arranging ? '完了' : '並べ替える'}</button></div>
  ${arranging ? '<p class="small muted near">カードを押したまま動かす。キーボードなら、カードを選んで矢印キー。</p>' : ''}
  <div class="cards${arranging ? ' arranging' : ''}">${ordered().map(card).join('')}</div>
  <p class="key"><span>右上の印は、そのアプリでいちばん悪い状態と件数。</span>${['fail', 'unknown', 'warn', 'pass'].map(k => `<span><b class="${k}">${MARK[k]}</b> ${LABEL[k]}</span>`).join('')}</p>
  ${audit.changes.length ? `<h2>最近の変化（14日間）</h2><ul class="items">${audit.changes.map(c => `<li>${tag(c.to)}<div><b>${esc(appOf(c.app)?.name)}　${esc(chk(c.check)?.name)}</b><span class="ev">${c.at ? jst(c.at, {month: "numeric", day: "numeric"}) + "　" : ""}前は${LABEL[c.from]}</span></div></li>`).join('')}</ul>` : ''}
  <h2>先に直すもの</h2>${bad.length ? foundList(bad) : '<div class="empty"><b>必須の不適合なし</b></div>'}`;
}
function detail(id) {
  const a = appOf(id), r = resOf(id); if (!a) return overview();
  const iss = store.all('issues').filter(i => i.app === id && !closed(i));
  return `<a class="back" href="#overview">‹ 一覧へ</a><div class="top"><div class="who">${icon(id)}<div><h1 class="nm">${esc(a.name)}</h1><p class="lead2">${esc(a.role)}${r?.version ? '　v' + esc(r.version) : ''}${r?.local ? '　公開前' : ''}</p></div></div>
  <div class="row">${r?.local ? '' : `<a class="btnl primary" href="${esc(a.url)}" target="_blank" rel="noopener">アプリを開く</a>`}${askBtn(a, r)}<a class="btnl" href="https://github.com/${esc(a.repo)}" target="_blank" rel="noopener">GitHub</a><button data-rel="${id}">リリース判定</button></div></div>
  ${a.improve ? `<p class="small muted">改善の依頼は GitHub に投稿され、誰でも読める。実験の内容、健康、職場、個人の情報は書かない。　<a href="https://github.com/${REPO}/issues?q=${encodeURIComponent(`is:issue "[${a.id}]" in:title`)}" target="_blank" rel="noopener">依頼の一覧</a></p>` : ''}
  ${r?.local ? '<p class="small muted">まだ公開されていないため、main を手元で起動して測った。GitHub Pages で公開されると、公開版の測定に切り替わる。</p>' : ''}
  ${r ? `${fields(r)}<p class="small muted">最新のコミット ${esc(r.commit)}（${jst(r.date)}）${esc(r.msg)}</p>${iss.length ? `<h2>残っている課題</h2>${issueList(iss)}` : ''}
  ${GROUPS.map(g => `<h2>${g.en}　${g.name}</h2>${foundList(CHECKS.filter(c => c.g === g.id).map(c => ({on: id, id: c.id, ...r.checks[c.id]})).sort((x, y) => RANK[y.s] - RANK[x.s]))}`).join('')}` : '<div class="empty"><b>まだ監査していない</b></div>'}`;
}
const issueList = l => `<ul class="items">${l.map(i => `<li><span class="st ${closed(i) ? 'pass' : i.severity === 'high' ? 'fail' : 'warn'}">${ISSUE[i.status] || ''}</span><div><b>${esc(i.title)}</b><span class="ev">${esc(appOf(i.app)?.name || i.app)}　${SEV[i.severity] || ''}　${jst(i.updated)}${i.note ? '<br>' + esc(i.note) : ''}</span></div><button class="btn2" data-edit="${esc(i.id)}">編集</button></li>`).join('')}</ul>`;
function issueRows() {
  const l = store.all('issues').filter(i => (!filter.app || i.app === filter.app) && (filter.state === 'all' || (filter.state === 'live') === !closed(i)) && (i.title + i.note).toLowerCase().includes(filter.q.toLowerCase()));
  return l.length ? issueList(l) : `<div class="empty"><b>${store.all('issues').length ? '条件に合う課題なし' : '課題はまだない'}</b>${store.all('issues').length ? '' : '監査の結果から「課題にする」を押すか、ここで追加する。'}</div>`;
}
const appOpts = (v, any) => (any ? `<option value="">すべてのアプリ</option>` : '') + apps.map(a => `<option value="${a.id}"${a.id === v ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('');
// Pages で開いたときは、記録がこの端末にしか残らないことを知らせる
const localNote = () => store.mode === 'db' || store.mode === 'loading' ? '' : '<p class="lead2">ここでの記録は、このブラウザの中だけに残る。</p>';
const issues = () => `<div class="top"><h1>ISSUES</h1><button class="primary" data-new="|">課題を追加</button></div>${localNote()}
  <div class="filters"><select id="fApp" aria-label="アプリで絞る">${appOpts(filter.app, true)}</select><select id="fState" aria-label="状態で絞る">${opts({live: '残っているもの', closed: '終わったもの', all: 'すべて'}, filter.state)}</select><input id="fQ" type="search" placeholder="検索" aria-label="課題を検索" value="${esc(filter.q)}"></div><div id="issueRows">${issueRows()}</div>`;
function release() {
  const l = store.all('releases');
  return `<div class="top"><h1>RELEASE</h1><button class="primary" data-rel="">判定を始める</button></div><p class="lead2">版を出す前に、機械の監査と実機の確認をそろえて可否を決める。</p>${localNote()}
  ${l.length ? `<ul class="items">${l.map(r => { const n = r.approved ? 0 : judge(r, resOf(r.app), store.all('issues')).length; return `<li><span class="st ${r.approved ? 'pass' : 'warn'}">${r.approved ? '● 承認済み' : '▲ 判定中'}</span><div><b>${esc(appOf(r.app)?.name || r.app)}　v${esc(r.version)}</b><span class="ev">${r.approved ? '承認 ' + jst(r.approved) : n ? `残り${n}件` : '承認できる'}</span></div><a class="btn2" href="#rel-${esc(r.id)}">開く</a></li>`; }).join('')}</ul>` : '<div class="empty"><b>判定の記録はまだない</b>「判定を始める」でアプリと版を選ぶ。</div>'}`;
}
function relView(id) {
  const r = store.get('releases', id); if (!r) return release();
  const a = resOf(r.app), stop = judge(r, a, store.all('issues')), lock = !!r.approved;
  const need = a ? CHECKS.filter(c => c.level === 'must' && a.checks[c.id].s !== 'pass') : [];
  return `<a class="back" href="#release">‹ 判定の一覧へ</a><h1 class="nm">${esc(appOf(r.app)?.name || r.app)}　v${esc(r.version)}</h1>
  <div class="verdict ${lock || !stop.length ? 'ok' : 'ng'}">${lock ? `<b>承認済み</b><br><span class="small muted">${jst(r.approved)}。このときの監査は ${esc(r.auditAt ? jst(r.auditAt) : '記録なし')}</span>` : stop.length ? `<b>まだ出せない（残り${stop.length}件）</b><ul>${stop.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '<b>出せる</b><br><span class="small muted">必須の基準と人の確認がそろった。</span>'}</div>
  <h2>人が確かめること</h2>${MANUAL.map(m => `<label class="tick"><input type="checkbox" id="m-${m.id}" data-man="${m.id}"${r.manual?.[m.id] ? ' checked' : ''}${lock ? ' disabled' : ''}><span>${m.name}${r.manual?.[m.id] ? `<small>${jst(r.manual[m.id])} に確認</small>` : ''}</span></label>`).join('')}
  ${need.length ? `<h2>基準を満たさない項目</h2>${need.map(c => `<label for="w-${c.id}">${c.name}　${tag(a.checks[c.id].s)}</label><p class="small muted near">${esc(a.checks[c.id].e)}</p><input id="w-${c.id}" data-waive="${c.id}" placeholder="例外として通すなら理由を書く" value="${esc(r.waive?.[c.id])}"${lock ? ' disabled' : ''}>`).join('')}` : ''}
  <div class="actions">${lock ? `<button data-reopen="${id}">承認を取り消す</button>` : `<button class="primary" data-ok="${id}"${stop.length ? ' disabled' : ''}>この版を承認する</button>`}<button class="danger" data-delrel="${id}">この記録を削除</button></div>`;
}
const standard = () => `<h1>STANDARD</h1><p class="lead2">各アプリの開発メモにある規則をまとめた共通基準。必須を外すと不適合、推奨を外すと注意になる。</p>
  ${GROUPS.map(g => `<h2>${g.en}　${g.name}</h2><table class="std"><thead><tr><th class="w1">基準</th><th>測り方</th><th class="w3">区分</th></tr></thead><tbody>${CHECKS.filter(c => c.g === g.id).map(c => `<tr><td><b>${c.name}</b></td><td class="muted">${c.how}</td><td>${c.level === 'must' ? '必須' : '推奨'}</td></tr>`).join('')}</tbody></table>`).join('')}
  <h2>BACKUP　記録の控え</h2><p class="small muted">課題とリリース判定の保存先：${{db: 'この Artifact のデータベース。同じアカウントの端末で同じ記録が見える', local: 'このブラウザの中だけ', fallback: 'このブラウザの中だけ（データベースにつながらなかった）', loading: '確認中'}[store.mode]}。</p>
  <div class="actions"><button id="bkOut">${window.claude?.use && !downloads ? 'JSONをコピー' : 'JSONを書き出す'}</button><button id="bkIn">JSONから復元</button><input id="bkFile" type="file" accept="application/json,.json" hidden></div>`;

let view = '';
function draw(enter) {
  const h = location.hash.slice(1) || 'overview', [k, ...rest] = h.split('-'), id = rest.join('-');
  const f = {overview, issues, release, standard, app: () => detail(id), rel: () => relView(id)}[k] || overview;
  main.innerHTML = `<section class="screen${enter ? ' entering' : ''}">${f()}</section>`;
  for (const a of document.querySelectorAll('#tabs a')) a.getAttribute('href') === '#' + ({app: 'overview', rel: 'release'}[k] || k) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (enter && view && view !== h) scrollTo(0, 0);
  view = h;
}
// 入力中の欄を消さないよう、書いている間と小窓を開いている間は描き直しを待つ
let late = false;
const refresh = () => { if (dlg.open || arranging || main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') late = true; else { late = false; draw(); } };
main.addEventListener('focusout', () => setTimeout(() => late && refresh(), 0));
dlg.addEventListener('close', () => { dlg.innerHTML = ''; draw(); });

const acts = (del, ok) => `<div class="actions"><button type="submit" class="primary">${ok}</button><button type="button" data-close>やめる</button>${del ? `<button type="button" class="danger" data-delissue="${esc(del)}">削除</button>` : ''}</div>`;
function issueForm(i) {
  dlg.innerHTML = `<form><h2>${i.id ? '課題を編集' : '課題を追加'}</h2><label for="iTitle">内容</label><input id="iTitle" required maxlength="120" value="${esc(i.title)}"><label for="iApp">アプリ</label><select id="iApp">${appOpts(i.app)}</select>
  <div class="row"><div class="grow"><label for="iSev">重さ</label><select id="iSev">${opts(SEV, i.severity)}</select></div><div class="grow"><label for="iState">状態</label><select id="iState">${opts(ISSUE, i.status)}</select></div></div><label for="iNote">メモ</label><textarea id="iNote" maxlength="4000">${esc(i.note)}</textarea>${acts(i.id, '保存')}</form>`;
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const title = $('#iTitle').value.trim(); if (!title) return;
    const rec = {...i, id: i.id || store.newId(), created: i.created || new Date().toISOString(), title, app: $('#iApp').value, severity: $('#iSev').value, status: $('#iState').value, note: $('#iNote').value};
    if (await save(() => store.put('issues', rec), '課題を保存した')) { alertBar(''); dlg.close(); }
  };
  dlg.showModal();
}
function relForm(app) {
  dlg.innerHTML = `<form><h2>リリース判定を始める</h2><label for="rApp">アプリ</label><select id="rApp">${appOpts(app)}</select><label for="rVer">版</label><input id="rVer" required pattern="v?\\d+(\\.\\d+){1,3}" placeholder="0.1.0" autocapitalize="off">${acts('', '始める')}</form>`;
  const v = () => { $('#rVer').value = resOf($('#rApp').value)?.version || ''; }; v(); $('#rApp').onchange = v;
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const a = $('#rApp').value, version = $('#rVer').value.trim().replace(/^v/, '');
    const old = store.all('releases').find(r => r.app === a && r.version === version), id = old?.id || store.newId();
    if (old || await save(() => store.put('releases', {id, app: a, version, created: new Date().toISOString(), manual: {}, waive: {}, approved: ''}), '判定を始めた')) { dlg.close(); location.hash = 'rel-' + id; }
  };
  dlg.showModal();
}
function confirmBox(text, label, fn) {
  dlg.innerHTML = `<form><h2>${esc(text)}</h2><div class="actions"><button type="submit" class="primary">${label}</button><button type="button" data-close>やめる</button></div></form>`;
  dlg.querySelector('form').onsubmit = async e => { e.preventDefault(); if (await fn()) dlg.close(); };
  if (!dlg.open) dlg.showModal();
}
const relId = () => location.hash.replace('#rel-', '');
// 同じ記録への書き込みは順番に行う（続けて押しても前の変更を消さない）
let chain = Promise.resolve();
const patch = (id, fn, msg) => chain = chain.then(() => save(() => store.put('releases', fn(structuredClone(store.get('releases', id)))), msg)).then(ok => { refresh(); return ok; });

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'arrange') { arranging = !arranging; if (arranging && sortMode() !== 'custom') { if (!Array.isArray(store.prefs().order)) { arranging = false; const l = ordered().map(r => r.id); arranging = true; await save(() => store.setPrefs({order: l, sort: 'custom'}), ''); } else await save(() => store.setPrefs({sort: 'custom'}), ''); } late = false; draw(); $('#arrange')?.focus(); }
  else if ('close' in d) dlg.close();
  else if (d.new !== undefined) { const [app, check] = d.new.split('|'), r = check && resOf(app).checks[check]; issueForm({app: app || filter.app || apps[0].id, check: check || '', title: check ? chk(check).name + (r.s === 'unknown' ? 'を確認する' : 'を満たしていない') : '', note: r?.e || '', severity: r?.s === 'fail' ? 'high' : 'mid', status: 'open'}); }
  else if (d.edit) { const i = store.get('issues', d.edit); if (i) issueForm(i); }
  else if (d.delissue) confirmBox('この課題を削除する？ 元には戻せない。', '削除する', () => save(() => store.del('issues', d.delissue), '課題を削除した'));
  else if (d.rel !== undefined) relForm(d.rel);
  else if (d.ok) patch(d.ok, r => { if (judge(r, resOf(r.app), store.all('issues')).length) throw Error('条件がそろっていない'); return {...r, approved: new Date().toISOString(), auditAt: audit.at}; }, '承認を記録した');
  else if (d.reopen) patch(d.reopen, r => ({...r, approved: ''}), '承認を取り消した');
  else if (d.delrel) confirmBox('この判定の記録を削除する？ 元には戻せない。', '削除する', async () => { const ok = await save(() => store.del('releases', d.delrel), '記録を削除した'); if (ok) location.hash = 'release'; return ok; });
  else if (b.id === 'bkIn') $('#bkFile').click();
  else if (b.id === 'bkOut') {
    const text = store.dump(), name = `amadeus-system-${new Date().toLocaleDateString('sv')}.backup.json`;
    try {
      if (downloads) await downloads.save({filename: name, data: text});
      else if (window.claude?.use) { await navigator.clipboard.writeText(text); return say('JSONをコピーした'); }
      else { const u = URL.createObjectURL(new Blob([text], {type: 'application/json'})), l = Object.assign(document.createElement('a'), {href: u, download: name}); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
      say('控えを書き出した');
    } catch { say('控えは書き出していない', true); }
  }
});
main.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.man) patch(relId(), r => { r.manual = {...r.manual, [t.dataset.man]: t.checked ? new Date().toISOString() : ''}; return r; }, '確認を保存した');
  else if (t.dataset.waive) { const v = t.value; patch(relId(), r => { r.waive = {...r.waive, [t.dataset.waive]: v}; return r; }, '理由を保存した'); }
  else if (t.id === 'sort') { await save(() => store.setPrefs({sort: t.value}), '並び順を変えた'); draw(); $('#sort')?.focus(); }
  else if (t.id === 'fApp' || t.id === 'fState') { filter[t.id === 'fApp' ? 'app' : 'state'] = t.value; $('#issueRows').innerHTML = issueRows(); }
  else if (t.id === 'bkFile' && t.files[0]) { try { const n = await store.restore(await t.files[0].text()); say(`${n}件を取り込んだ`); alertBar(''); } catch (x) { alertBar('復元できなかった：' + x.message); } t.value = ''; }
});
main.addEventListener('input', e => { if (e.target.id === 'fQ') { filter.q = e.target.value; $('#issueRows').innerHTML = issueRows(); } });
addEventListener('hashchange', () => { arranging = false; dragging = null; draw(true); });

async function splash() {
  try { if (sessionStorage.getItem('amadeus-system.splash')) return; sessionStorage.setItem('amadeus-system.splash', '1'); } catch {}
  const s = $('#splash'), w = ms => new Promise(r => setTimeout(r, ms)), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  s.hidden = false;
  await Promise.race([w(calm ? 400 : 1900), new Promise(r => { s.addEventListener('pointerdown', r, {once: true}); addEventListener('keydown', r, {once: true}); })]);
  s.classList.add('out'); await w(calm ? 0 : 350); s.hidden = true;
}
const json = async f => { const r = await fetch(f, {cache: 'no-cache'}); if (!r.ok) throw Error(f); return r.json(); };
splash();
try {
  [apps, audit] = await Promise.all([json('data/apps.json'), json('data/audit.json').catch(() => null)]);
  // 基準を足した直後は、前の監査にその項目がない。未確認として扱う
  for (const r of audit?.results || []) for (const c of CHECKS) r.checks[c.id] ??= {s: 'unknown', e: '次の監査で測る'};
  draw(true);
  await store.open(refresh);
  if (store.mode === 'fallback') alertBar('データベースにつながらない。課題と判定はこのブラウザの中だけに保存する。');
  downloads = window.claude?.use ? await Promise.race([window.claude.use('downloads').catch(() => null), new Promise(r => setTimeout(r, 8000, null))]) : null;
  refresh();
} catch (e) { main.innerHTML = '<div class="empty"><b>起動できなかった</b>通信を確かめて、開き直す。</div>'; console.error(e); }
