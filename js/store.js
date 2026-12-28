// 記録の保存。Artifact では共有DB（同じ人の iPhone と iPad で同じ記録）、それ以外ではこのブラウザの中。
// DB が使えないときはブラウザ内へ書くが、画面に必ず知らせる。
export const COLS = ['issues', 'releases'];
const KEY = 'amadeus-system.v1', PKEY = 'amadeus-system.overview';
const data = {issues: new Map, releases: new Map};
let db = null, notify = () => {}, pref = {};
export let mode = 'loading';
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(COLS.map(c => [c, [...data[c].values()]])))); return true; } catch { return false; } };
const localPref = () => { try { const v = JSON.parse(localStorage.getItem(PKEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const localMode = m => { mode = m; pref = localPref(); const l = readLocal(); for (const c of COLS) data[c] = new Map((l[c] || []).map(x => [x.id, x])); };
const wait = (p, ms) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(Error('時間切れ')), ms))]);

export async function open(onChange) {
  notify = onChange;
  if (!window.claude?.use) { localMode('local'); return; }
  try {
    db = await wait(window.claude.use('db'), 10000);
    if (!db) throw Error('DBなし');
    await wait(Promise.all(COLS.map(c => new Promise((ok, ng) => db.collection(c).onSnapshot(s => {
      data[c] = new Map(s.docs.map(d => [d.id, {...d.data(), id: d.id}]));
      ok(); if (mode === 'db') notify();
    }, ng)))), 10000);
    mode = 'db';
    // 並び順が読めなくても、課題と判定は使えるようにする
    db.collection('prefs').onSnapshot(s => { const d = s.docs.find(x => x.id === 'overview'); if (d) { pref = d.data(); notify(); } }, () => {});
  } catch { db = null; localMode('fallback'); }
}
export const all = c => [...data[c].values()].sort((a, b) => a.created < b.created ? 1 : -1);
export const get = (c, id) => data[c].get(id);
// 一覧の並び順と、カードを開いた記録。課題とは別に置き、カードを押すたびに課題を書き直さない
export const prefs = () => pref;
export async function setPrefs(change) {
  if (mode === 'loading') return;
  const next = {...(db ? pref : localPref()), ...change, updated: new Date().toISOString()}, old = pref;
  pref = next;
  try { if (db) await db.doc('prefs/overview').set(next); else localStorage.setItem(PKEY, JSON.stringify(next)); }
  catch (e) { pref = old; throw e; }
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function put(c, rec, touch = true) {
  if (touch) rec = {...rec, updated: new Date().toISOString()};
  if (db) { const {id, ...body} = rec; await db.doc(`${c}/${id}`).set(body); data[c].set(id, rec); }
  else { const old = data[c].get(rec.id); data[c].set(rec.id, rec); if (!writeLocal()) { old ? data[c].set(rec.id, old) : data[c].delete(rec.id); throw Error('この端末に保存できない'); } }
}
export async function del(c, id) {
  if (db) { await db.doc(`${c}/${id}`).delete(); data[c].delete(id); }
  else { const old = data[c].get(id); data[c].delete(id); if (!writeLocal()) { data[c].set(id, old); throw Error('この端末に保存できない'); } }
}
export const dump = () => JSON.stringify({app: 'amadeus-system', schema: 1, exported: new Date().toISOString(), issues: all('issues'), releases: all('releases'), prefs: pref}, null, 1);
// 新しいほうを残して取り込む。形の違う中身は1件も書かない
export async function restore(text) {
  const j = JSON.parse(text);
  if (j.app !== 'amadeus-system' || j.schema !== 1) throw Error('Amadeus System のバックアップではない');
  for (const c of COLS) if (!Array.isArray(j[c]) || j[c].some(x => !/^[a-z0-9]{6,40}$/.test(x?.id) || typeof x.updated !== 'string' || typeof x.app !== 'string')) throw Error('中身が壊れている');
  let n = 0;
  for (const c of COLS) for (const x of j[c]) { const o = get(c, x.id); if (!o || o.updated < x.updated) { await put(c, x, false); n++; } }
  if (j.prefs?.updated > (pref.updated || '')) await setPrefs(j.prefs);
  return n;
}
