// GitHub Actions で走った試験の結果を読み、判定する。main の最新コミットの分だけを見る
// 判定：ok＝true 合格／false 不合格／null 未確認
export function ciVerdict(runs, files) {
  const last = new Map; // 同じ設定が何度か走っていれば、いちばん新しいものを使う
  for (const r of runs) if (files.includes(r.path) && !(last.get(r.path)?.id > r.id)) last.set(r.path, r);
  const l = [...last.values()], name = r => r.path.split('/').pop(), bad = l.filter(r => /^(failure|timed_out|startup_failure)$/.test(r.conclusion));
  if (!l.length) return [null, '最新のコミットでは、まだ走っていない'];
  if (bad.length) return [false, `${bad.map(name).join('、')} が不合格`];
  const rest = l.filter(r => r.conclusion !== 'success');
  if (rest.length) return [null, `${rest.map(name).join('、')} が${rest.some(r => r.status !== 'completed') ? '実行中' : '最後まで走っていない'}`];
  return [true, `${l.map(name).join('、')} が合格`];
}
export async function ciRuns(repo, sha) {
  const url = `https://api.github.com/repos/${repo}/actions/runs?head_sha=${sha}&event=push&per_page=50`, token = process.env.GH_TOKEN;
  let why = '';
  for (const t of token ? [token, ''] : ['']) try {
    const r = await fetch(url, {headers: {accept: 'application/vnd.github+json', ...(t ? {authorization: 'Bearer ' + t} : {})}, signal: AbortSignal.timeout(15000)});
    if (r.ok) return (await r.json()).workflow_runs;
    why = 'HTTP ' + r.status;
  } catch (e) { why = e.name; }
  throw new Error(why);
}
