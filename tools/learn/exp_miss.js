'use strict';
// exp_miss.js — 시험 120(코드 316): 미국 LOC(전날 종가 +5%)를 첫날 밤에 놓쳤을 때 다음 거래일에 무엇을 살지
// ROLE : ad9.js가 run(T)를 부름. 네 가지를 같은 자료로 돌려 표·놓친 것마다의 결과·종목 절반 되풀이를 찍음(사이트 규칙은 안 바꿈)
// RULES: 다시 뽑을 때는 첫날 밤 종가까지만 씀(그 뒤는 미래) · 판정 기준 PASS는 결과를 보기 전에 정한 것이라 결과를 보고 고치지 않음
// FLOW : 지금 방식(장부와 같은지 확인) → 세 가지 → 놓친 것마다 견줌 → 종목 절반 되풀이 → 판정
// 까닭(2027-01-01 사용자 "둘다 테스트해보고 정하는게 좋을듯한데"): 지금은 놓친 그 종목을 다시 삼. 다음 날 추천 1위를 새로 뽑아 사는 쪽과 견줌
const PASS = { cagr: 0.003, mdd: 0.01, half: 0.7 };      // 채택할 만함 = 연평균이 지금보다 0.3%p 이상 높고, 최대 낙폭이 1%p 넘게 커지지 않고, 종목 절반 되풀이의 70% 이상에서 연평균이 높음

// 첫날 밤 종가로 다시 뽑은 그달 후보(점수 순). 미국은 그달 판단 값을 밤 종가로 잠깐 바꿔 지금과 같은 셈(pool·장부의 거르기)으로 다시 확정하고, 한국은 그날 종가로 정한 그대로
function reranker(T, S) {
  const { pool, px, ma10, isKR, rule10, ALL, mi, ymOf } = T, memo = new Map(), us = [...new Set(ALL.map(r => r.y))].filter(y => !isKR(y)).map(px).filter(o => o.nt);
  return k => {
    if (memo.has(k)) return memo.get(k);
    const old = us.map(o => o.m.get(k)); let L = [];
    us.forEach(o => { const n = o.nt.get(k); if (n) o.m.set(k, n[0]); });
    try {
      L = (pool({ thr: 0.1, rule: rule10, rateName: '국채10년 6개월', ck: 'miss' + k, sig: (r, o, t0) => !isKR(r.y) && t0 < k }).get(ymOf(k)) || []).filter(e => { const o = px(e.r.y), m = ma10(o, k); return o.nt && o.nt.has(k) && !(m && o.m.get(k) >= 2 * m); });
    } finally { us.forEach((o, i) => { if (old[i] !== undefined) o.m.set(k, old[i]); }); }
    L = L.concat(S.cand(ymOf(k)).filter(e => isKR(e.r.y))).sort((a, b) => b.s - a.s); memo.set(k, L); return L;
  };
}
// 그 달에 산 종목의 수익률(판 돈 ÷ 산 돈 − 1). 다 안 팔았으면 null
function retOf(sm, y, ym) {
  let b = 0, a = 0; const m = sm.ledger.get(ym), x = m && m.buys.find(q => q.y === y); if (!x) return null;
  for (const [, v] of sm.ledger) for (const s of v.sells) if (s.y === y && s.buyYm === ym) { b += s.basis; a += s.amt; }
  return b > x.amt * 0.97 ? a / b - 1 : null;
}
function run(T) {
  const S = require('./exp_loss').site(T), { pad, dash, pp } = S, { log, pc, summ, hash01, CO_NAME, ymOf } = T, TM = require('./timing'), N = +process.env.RMISS || 20;
  log(''); if (!TM.ON) { log('## 시험 120 — 새 매매 시점 자료(data/eom)가 없어 건너뜀. stock_learn.bat을 먼저'); return; }
  const again = reranker(T, S), nm = y => CO_NAME.get(y) || y, mid = a => { const b = [...a].sort((x, y) => x - y); return (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2; };
  const WAYS = [['같은 종목 다시(지금)', () => undefined], ['다시 뽑은 1위', (h, k) => again(k)], ['놓친 것 빼고 다음 순위', (h, k) => again(k).filter(e => e.r.y !== h.y)], ['포기(현금)', () => []]];
  // 한 번 돌림: 놓친 것을 {k, miss 놓친 종목, h 실제로 산 줄}로 모음
  const go = ([, f], keep, more) => { const miss = [], sm = S.run({ ...more, onMiss: (h, k, H) => { const L = f(h, k); miss.push({ k, miss: h.y, h }); return L && keep ? L.filter(keep) : L; } }, keep); return { sm, s: summ(sm), miss }; };
  const plain = S.run({ log: true }), R = WAYS.map(w => go(w, null, { log: true })), A = R[0];
  const H = WAYS.map(() => []); for (let b = 1; b <= N; b++) WAYS.forEach((w, i) => H[i].push(go(w, S.half(b))));
  log(`## 시험 120 결과 — 미국 LOC를 첫날 밤에 놓쳤을 때 (월 100만원, 비용·세금·배당 반영)`);
  log(pad('방식', 26) + pad('연평균 수익률', 16) + pad('최대 낙폭', 12) + pad('놓친 횟수', 12) + pad('다른 종목으로', 16) + '못 사고 끝남');
  R.forEach((x, i) => log(pad(WAYS[i][0], 26) + pad(pc(x.s.cagr), 16) + pad(pc(x.s.mdd), 12) + pad(String(x.miss.length), 12) + pad(String(x.miss.filter(m => m.h.sh && m.h.y !== m.miss).length), 16) + x.miss.filter(m => !m.h.sh).length));
  log(`놓친 것을 세기만 한 것과 아무것도 안 건드린 지금 방식이 같은지: ${JSON.stringify([...plain.ledger]) === JSON.stringify([...A.sm.ledger]) ? '같음' : '다름'} · ` + S.check([...plain.ledger]));
  log(''); log('## 시험 120 놓친 것마다 — 방식마다 산 종목과 그 수익률(그달에 산 것끼리, 판 뒤의 값)');
  A.miss.forEach(m => { const o = T.px(m.miss), n = o.nt.get(m.k); log(`${dash(ymOf(m.k))} ${nm(m.miss)} (첫날 밤 ${pc(n[0] / o.m.get(m.k) - 1)}): ` + R.map((x, i) => { const e = x.miss.find(q => q.k === m.k && q.miss === m.miss); if (!e) return `${WAYS[i][0]} — 그때는 안 놓침`; if (!e.h.sh) return `${WAYS[i][0]} — 못 삼`; const r = retOf(x.sm, e.h.y, ymOf(m.k)); return `${WAYS[i][0]} ${nm(e.h.y)} ${r === null ? '보유 중' : pc(r)}`; }).join(' · ')); });
  log(''); log(`## 시험 120 종목 절반 되풀이 — ${N}번, 지금 방식과 같은 절반끼리(한 번에 놓친 것 평균 ${(H[0].reduce((t, x) => t + x.miss.length, 0) / N).toFixed(1)}건)`);
  WAYS.forEach(([w], i) => {
    if (!i) return; const d = H[i].map((x, j) => x.s.cagr - H[0][j].s.cagr), dd = H[i].map((x, j) => x.s.mdd - H[0][j].s.mdd), win = d.filter(v => v > 1e-9).length, x = R[i].s;
    const ok = x.cagr - A.s.cagr >= PASS.cagr && x.mdd - A.s.mdd >= -PASS.mdd && win / N >= PASS.half;
    log(pad(w, 26) + `연평균 차이 가운데 ${pp(mid(d))} · 높은 것 ${win}번, 낮은 것 ${d.filter(v => v < -1e-9).length}번 · 낙폭 차이 가운데 ${pp(mid(dd))} → ${ok ? '기준을 넘음' : '기준을 못 넘음(지금 그대로)'}`);
  });
  log(`기준(미리 정함): 연평균 ${pp(PASS.cagr)} 이상, 최대 낙폭이 1%p 넘게 커지지 않음, 되풀이 ${PASS.half * 100}% 이상에서 높음`);
}
module.exports = { run };
