'use strict';
// exp_miss.js — 시험 120(코드 316): 미국을 매매일 아침에 정한 그대로 끝까지 살지, 밤마다 직전 06:00 종가로 다시 뽑아 1위부터 살지 · LOC(직전 종가 +5%)를 놓쳤을 때 무엇을 살지
// ROLE : ad9.js가 run(T)를 부름. 다섯 가지를 같은 자료로 돌려 표·놓친 것마다의 결과·종목 절반 되풀이를 찍음(사이트 규칙은 안 바꿈)
// RULES: 다시 뽑을 때는 그때까지 끝난 밤의 종가까지만 씀(그 뒤는 미래) · 판정 기준 PASS는 결과를 보기 전에 정한 것이라 결과를 보고 고치지 않음
// FLOW : 지금 방식(장부와 같은지 확인) → 네 가지 → 밤마다 다시 뽑아 바뀐 것 → 놓친 것마다 견줌 → 종목 절반 되풀이 → 판정
// 까닭(2027-01-01 사용자 "둘다 테스트해보고 정하는게 좋을듯한데"): 지금은 놓친 그 종목을 다시 삼. 다음 날 추천 1위를 새로 뽑아 사는 쪽과 견줌
//   미국을 판 달에는 모두 팔린 다음 밤에 사므로 그 사이 종가가 더 나옴(2027-01-01 사용자 "이 기준으로 끝까지 가는게 좋은지 매일 계산해서 다시 그 직전일 6시 종가의 최고 점수로 하는게 좋은지도 테스트에 넣어줘")
const PASS = { cagr: 0.003, mdd: 0.01, half: 0.7 };      // 채택할 만함 = 연평균이 지금보다 0.3%p 이상 높고, 최대 낙폭이 1%p 넘게 커지지 않고, 종목 절반 되풀이의 70% 이상에서 연평균이 높음

// t번째 밤(0 = 매매일 밤) 종가로 다시 뽑은 그달 후보(점수 순). 미국은 그달 판단 값을 밤 종가로 잠깐 바꿔 지금과 같은 셈(pool·장부의 거르기)으로 다시 확정하고, 한국은 그날 종가로 정한 그대로
function reranker(T, S) {
  const { pool, px, ma10, isKR, rule10, ALL, mi, ymOf } = T, memo = new Map(), us = [...new Set(ALL.map(r => r.y))].filter(y => !isKR(y)).map(px).filter(o => o.nt);
  return (k, t) => {
    const id = k + '|' + t; if (memo.has(id)) return memo.get(id);
    const old = us.map(o => o.m.get(k)); let L = [];
    us.forEach(o => { const n = o.nt.get(k); if (n && n[t] > 0) o.m.set(k, n[t]); });
    try {
      L = (pool({ thr: 0.1, rule: rule10, rateName: '국채10년 6개월', ck: 'miss' + id, sig: (r, o, t0) => !isKR(r.y) && t0 < k }).get(ymOf(k)) || []).filter(e => { const o = px(e.r.y), m = ma10(o, k); return o.nt && o.nt.has(k) && o.nt.get(k)[t] > 0 && !(m && o.m.get(k) >= 2 * m); });
    } finally { us.forEach((o, i) => { if (old[i] !== undefined) o.m.set(k, old[i]); }); }
    L = L.concat(S.cand(ymOf(k)).filter(e => isKR(e.r.y))).sort((a, b) => b.s - a.s); memo.set(id, L); return L;
  };
}
// 그 달에 산 종목의 수익률(판 돈 ÷ 산 돈 − 1). 다 안 팔았으면 null
function retOf(sm, y, ym) {
  let b = 0, a = 0; const m = sm.ledger.get(ym), x = m && m.buys.find(q => q.y === y); if (!x) return null;
  for (const [, v] of sm.ledger) for (const s of v.sells) if (s.y === y && s.buyYm === ym) { b += s.basis; a += s.amt; }
  return b > x.amt * 0.97 ? a / b - 1 : null;
}
// 한 달에 같은 종목을 두 줄로 산 달들. 있으면 시험이 잘못 고른 것(2027-01-02 첫 결과에서 세 달 나와 7_backtest.js rePickUs를 고침)
const dupBuys = sm => [...sm.ledger].filter(([, m]) => new Set(m.buys.map(b => b.y)).size < m.buys.length).map(([ym]) => ym);
// 밤마다 다시 뽑아 종목이 바뀐 달: 정했던 것(A 지금 방식에서 산 결과) → 새로 산 것(B)과 그 수익률
function swapped(T, S, B, A) {
  const { log, pc, CO_NAME, ymOf } = T, nm = y => CO_NAME.get(y) || y, show = (sm, y, ym) => { const r = retOf(sm, y, ym); return [`${nm(y)} ${r === null ? '(결과 없음)' : pc(r)}`, r]; }, avg = a => (a.length ? pc(a.reduce((t, v) => t + v, 0) / a.length) : '-'), out = [], inn = [];
  const rows = B.night.map(({ k, was }) => { const ym = ymOf(k), now = B.sm.ledger.get(ym).buys.filter(b => b.us).map(b => b.y), a = was.filter(y => !now.includes(y)), b = now.filter(y => !was.includes(y)); return a.length || b.length ? { ym, a, b } : null; }).filter(Boolean);
  log(''); log(`## 시험 120 밤마다 다시 뽑은 달 — 둘째 밤부터 산 ${B.night.length}달 가운데 종목이 바뀐 ${rows.length}달 (정했던 것 → 새로 산 것, 판 뒤의 수익률)`);
  rows.forEach(({ ym, a, b }) => { const x = a.map(y => show(A.sm, y, ym)), y = b.map(q => show(B.sm, q, ym)); x.forEach(v => v[1] !== null && out.push(v[1])); y.forEach(v => v[1] !== null && inn.push(v[1])); log(`${S.dash(ym)} ${x.map(v => v[0]).join(' · ') || '-'} → ${y.map(v => v[0]).join(' · ') || '-'}`); });
  log(`평균: 정했던 것 ${avg(out)}(${out.length}건) · 새로 산 것 ${avg(inn)}(${inn.length}건)`);
  log(`한 달에 같은 종목을 두 번 산 달: ${dupBuys(B.sm).map(S.dash).join(' · ') || '없음(정상)'}`);
}
function run(T) {
  const S = require('./exp_loss').site(T), { pad, dash, pp } = S, { log, pc, summ, hash01, CO_NAME, ymOf } = T, TM = require('./timing'), N = +process.env.RMISS || 20;
  log(''); if (!TM.ON) { log('## 시험 120 — 새 매매 시점 자료(data/eom)가 없어 건너뜀. 매매 시점 값을 먼저 받아야 함(2c_firstday.js)'); return; }
  const again = reranker(T, S), nm = y => CO_NAME.get(y) || y, mid = a => { const b = [...a].sort((x, y) => x - y); return (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2; };
  const day = (h, k, H, t) => again(k, t);      // WAYS = [이름, 놓쳤을 때(없으면 같은 종목 다시), 살 밤에 다시 뽑기]
  const WAYS = [['정한 그대로 끝까지(지금)', () => undefined], ['밤마다 다시 뽑은 1위부터', day, again], ['놓쳤을 때만 다시 뽑은 1위', day], ['놓치면 그것 빼고 다음 순위', (h, k, H, t) => again(k, t).filter(e => e.r.y !== h.y)], ['놓치면 포기(현금)', () => []]];
  // 한 번 돌림: 놓친 것을 {k, miss 놓친 종목, h 실제로 산 줄}로, 살 밤에 다시 뽑은 달을 {k, was 정했던 종목}으로 모음
  const go = ([, f, re], keep, more) => {
    const miss = [], night = [], half = L => (L && keep ? L.filter(keep) : L), sm = S.run({ ...more, onMiss: (h, k, H, t) => { const L = f(h, k, H, t); miss.push({ k, miss: h.y, h }); return half(L); }, ...(re ? { rePick: (k, t, was) => { night.push({ k, was }); return half(re(k, t)); } } : {}) }, keep); return { sm, s: summ(sm), miss, night };
  };
  const plain = S.run({ log: true }), R = WAYS.map(w => go(w, null, { log: true })), A = R[0];
  const H = WAYS.map(() => []); for (let b = 1; b <= N; b++) WAYS.forEach((w, i) => H[i].push(go(w, S.half(b))));
  log(`## 시험 120 결과 — 미국: 정한 그대로 살까 · 밤마다 다시 뽑을까 · 놓치면 무엇을 살까 (월 100만원, 비용·세금·배당 반영)`);
  log(pad('방식', 30) + pad('연평균 수익률', 16) + pad('최대 낙폭', 12) + pad('놓친 횟수', 12) + pad('다른 종목으로', 16) + '못 사고 끝남');
  R.forEach((x, i) => log(pad(WAYS[i][0], 30) + pad(pc(x.s.cagr), 16) + pad(pc(x.s.mdd), 12) + pad(String(x.miss.length), 12) + pad(String(x.miss.filter(m => m.h.sh && m.h.y !== m.miss).length), 16) + x.miss.filter(m => !m.h.sh).length));
  log(`놓친 것을 세기만 한 것과 아무것도 안 건드린 지금 방식이 같은지: ${JSON.stringify([...plain.ledger]) === JSON.stringify([...A.sm.ledger]) ? '같음' : '다름'} · ` + S.check([...plain.ledger]));
  swapped(T, S, R[1], A);
  log(''); log('## 시험 120 놓친 것마다 — 방식마다 산 종목과 그 수익률(그달에 산 것끼리, 판 뒤의 값)');
  A.miss.forEach(m => { const o = T.px(m.miss), n = o.nt.get(m.k); log(`${dash(ymOf(m.k))} ${nm(m.miss)} (매매일 밤 ${pc(n[0] / o.m.get(m.k) - 1)}): ` + R.map((x, i) => { const e = x.miss.find(q => q.k === m.k && q.miss === m.miss); if (!e) return `${WAYS[i][0]} — 그때는 안 놓침`; if (!e.h.sh) return `${WAYS[i][0]} — 못 삼`; const r = retOf(x.sm, e.h.y, ymOf(m.k)); return `${WAYS[i][0]} ${nm(e.h.y)} ${r === null ? '보유 중' : pc(r)}`; }).join(' · ')); });
  log(''); log(`## 시험 120 종목 절반 되풀이 — ${N}번, 지금 방식과 같은 절반끼리(한 번에 놓친 것 평균 ${(H[0].reduce((t, x) => t + x.miss.length, 0) / N).toFixed(1)}건)`);
  WAYS.forEach(([w], i) => {
    if (!i) return; const d = H[i].map((x, j) => x.s.cagr - H[0][j].s.cagr), dd = H[i].map((x, j) => x.s.mdd - H[0][j].s.mdd), win = d.filter(v => v > 1e-9).length, x = R[i].s;
    const ok = x.cagr - A.s.cagr >= PASS.cagr && x.mdd - A.s.mdd >= -PASS.mdd && win / N >= PASS.half;
    log(pad(w, 30) + `연평균 차이 가운데 ${pp(mid(d))} · 높은 것 ${win}번, 낮은 것 ${d.filter(v => v < -1e-9).length}번 · 낙폭 차이 가운데 ${pp(mid(dd))} → ${ok ? '기준을 넘음' : '기준을 못 넘음(지금 그대로)'}`);
  });
  log(`기준(미리 정함): 연평균 ${pp(PASS.cagr)} 이상, 최대 낙폭이 1%p 넘게 커지지 않음, 되풀이 ${PASS.half * 100}% 이상에서 높음`);
}
module.exports = { run };
