// 記録の保存。Artifact では共有DB（同じ人の iPhone と iPad で同じ記録）、それ以外ではこのブラウザの中。
// DB が使えないときはブラウザ内へ書くが、画面に必ず知らせる。
export const COLS = ['issues', 'releases'];
const KEY = 'amadeus-system.v1';
const data = {issues: new Map, releases: new Map};
let db = null, notify = () => {};
export let mode = 'loading';
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(COLS.map(c => [c, [...data[c].values()]])))); return true; } catch { return false; } };
const localMode = m => { mode = m; const l = readLocal(); for (const c of COLS) data[c] = new Map((l[c] || []).map(x => [x.id, x])); };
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
  } catch { db = null; localMode('fallback'); }
}
export const all = c => [...data[c].values()].sort((a, b) => a.created < b.created ? 1 : -1);
export const get = (c, id) => data[c].get(id);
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
export const dump = () => JSON.stringify({app: 'amadeus-system', schema: 1, exported: new Date().toISOString(), issues: all('issues'), releases: all('releases')}, null, 1);
// 新しいほうを残して取り込む。形の違う中身は1件も書かない
export async function restore(text) {
  const j = JSON.parse(text);
  if (j.app !== 'amadeus-system' || j.schema !== 1) throw Error('Amadeus System のバックアップではない');
  for (const c of COLS) if (!Array.isArray(j[c]) || j[c].some(x => !/^[a-z0-9]{6,40}$/.test(x?.id) || typeof x.updated !== 'string' || typeof x.app !== 'string')) throw Error('中身が壊れている');
  let n = 0;
  for (const c of COLS) for (const x of j[c]) { const o = get(c, x.id); if (!o || o.updated < x.updated) { await put(c, x, false); n++; } }
  return n;
}
