// リリース判定。未確認を合格に数えない。不適合は理由を書いたときだけ例外として通す。
import {CHECKS, MANUAL} from './standard.js';
export function judge(rel, audit, issues) {
  const stop = [];
  if (audit) {
    if (rel.version !== audit.version) stop.push(`監査したのは v${audit.version}。この版は未監査`);
    for (const c of CHECKS) {
      const s = audit.checks[c.id].s, need = c.level === 'must' && (s === 'fail' || s === 'unknown');
      if (need && !rel.waive?.[c.id]?.trim()) stop.push(`${c.name}：${s === 'fail' ? '不適合' : '未確認'}`);
    }
  } else stop.push('監査結果がない');
  for (const m of MANUAL) if (!rel.manual?.[m.id]) stop.push(`${m.name}：未確認`);
  for (const i of issues) if (i.app === rel.app && i.severity === 'high' && i.status !== 'done' && i.status !== 'wont') stop.push(`重大な課題が残っている：${i.title}`);
  return stop;
}
