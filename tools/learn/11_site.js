// 사이트(index.html·backtest.html)에 보이는 장부 기반 숫자를 새 장부에서 계산해 data/site_stats.json 으로 만들고,
// 언제: 장부가 바뀔 때마다(run.sh가 부름) · 쓰는 법: 아래 · 통과 기준: site_check.txt에 ⚠ 없음
// 장부·설명·비용이 서로 맞는지 점검해 data/site_check.txt 로 남긴다 (run.sh가 매번 실행, result/로 같이 올라감).
// 페이지는 [data-st] 요소의 글자를 이 파일 값으로 바꿔 보여 줌(이 파일이 없거나 실패하면 HTML에 적힌 값이 그대로 보임).
// 사용: node 11_site.js [--strict]  (--strict면 ⚠가 있으면 종료코드 1)
const { fs, path, DATA, pagePart } = require('./common'), { ixAcct, ixTrade } = pagePart('ix', ['ixAcct', 'ixTrade']), { usTaxYear } = pagePart('deal', ['usTaxYear']);
const ROOT = path.join(__dirname, '..', '..');
const rd = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const L = rd('ledger.json'), T = (() => { try { return rd('trades.json'); } catch (e) { return null; } })();
const meta = L.meta, ms = Object.keys(L.months).sort(), M = L.months, dep = meta.dep;
const warn = [], info = [];

// ── 월별 수익률(일지 calcRets와 같은 식): (월말 총자산 − 그달 입금) ÷ 지난달 총자산 − 1
const RET = {}; for (let i = 1; i < ms.length; i++) { const a = M[ms[i]], b = M[ms[i - 1]]; RET[ms[i]] = (a.cash + a.holdVal - dep) / (b.cash + b.holdVal) - 1; }
const yr = {}, cnt = {}; Object.keys(RET).forEach(k => { const y = k.slice(0, 4); yr[y] = (yr[y] || 1) * (1 + RET[k]); cnt[y] = (cnt[y] || 0) + 1; });
const years = Object.keys(yr).sort();
// 연평균: 시작한 해는 12개월이 안 돼도 포함, 아직 진행 중인 마지막 해는 제외(수익률 탭과 같은 규칙)
const used = years.filter((y, i) => !(i === years.length - 1 && cnt[y] < 12 && years.length > 1));
const geo = ys => ys.length ? Math.pow(ys.reduce((p, y) => p * yr[y], 1), 1 / ys.length) - 1 : null;
const rng = (a, b, ys = used) => ys.filter(y => +y >= a && +y <= b);
const full = used.filter(y => cnt[y] === 12);
const pc = (v, d = 1) => v == null ? '-' : (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + '%';

// ── 누적·최대 낙폭
let c = 1, pk = 1, mdd = 0, pm = null, dd = null; for (const k of ms) { if (RET[k] == null) continue; c *= 1 + RET[k]; if (c > pk) { pk = c; pm = k; } if (c / pk - 1 < mdd) { mdd = c / pk - 1; dd = [pm, k]; } }
const ymLabel = ym => ym ? `${ym.slice(0, 4)}년 ${+ym.slice(4)}월` : '';

// ── 월 적립 IRR(연환산): 매달 입금(그달 dep) → 그 달 말 총자산(현금+보유 평가)
const irr = last => { const n = ms.filter(m => m <= last), fin = M[last].cash + M[last].holdVal; let lo = -0.5, hi = 1; const f = r => -n.reduce((s, m, i) => s + (M[m].dep || dep) * Math.pow(1 + r, n.length - 1 - i), 0) + fin; let mid = 0; for (let i = 0; i < 200; i++) { mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; } return Math.pow(1 + mid, 12) - 1; };

// ── 이익이 몰린 거래: 거래(종목+산 달)별 (판 돈 − 원가) + 아직 보유 중인 평가이익
const P = {}, NM = {};
for (const m of ms) for (const s of M[m].sells) { const k = s.y + '|' + s.buyYm; P[k] = (P[k] || 0) + s.amt - s.basis; NM[k] = s.name; }
const lastYm = ms[ms.length - 1];
if (T && T.snapshots && T.snapshots[lastYm]) for (const h of T.snapshots[lastYm]) { const us = !/\.(KS|KQ)$/.test(h.y), k = h.y + '|' + h.buyYm; P[k] = (P[k] || 0) + h.sh * h.curPx * (us ? M[lastYm].fx : 1) - h.basis; NM[k] = h.name; }
const tot = Object.values(P).reduce((a, b) => a + b, 0), top = Object.entries(P).sort((a, b) => b[1] - a[1]);
const t1 = top[0], t2 = top[1], top2 = (t1[1] + t2[1]) / tot, top1 = t1[1] / tot;
const short = n => n.replace(/ \(.*\)$/, '').replace(' ADR', '');

const text = {
  cagr21: pc(geo(used)), cagr0625: pc(geo(rng(2006, 2025, full))), cagr0611: pc(geo(rng(2006, 2011))), cagr0511: pc(geo(rng(+years[0], 2011))),
  cagr1225: pc(geo(rng(2012, 2025))), y2024: pc(yr['2024'] - 1, 0), y2005: pc(yr[years[0]] - 1, 0),
  ex2024: pc(geo(used.filter(y => y !== '2024'))), ex2020_24: pc(geo(used.filter(y => y !== '2024' && y !== '2020'))),
  mdd: pc(mdd, 0), mddTrough: dd ? ymLabel(dd[1]) : '', irr0511: pc(irr('201112')), irrAll: pc(irr(lastYm)), cum: pc(c - 1),
  top2pct: Math.round(top2 * 100) + '%', top2title: `이익의 ${Math.round(top2 * 100)}%가 두 거래`, top2names: `${short(NM[t1[0]])}(${Math.round(top1 * 100)}%)·${short(NM[t2[0]])}`,
  usedYears: used.length + '년', firstYear: years[0],
};
const num = { top2w: Math.round(top2 * 100) };
const oy = [2005, 2006, 2007, 2008, 2009, 2010, 2011].map(y => yr[y] != null ? Math.round((yr[y] - 1) * 1000) / 10 : null);
// ── 시험 묶음 41 결과(PC stock_exp.bat → result/exp_result.txt)에서 '수익은 어디서 나오나' 막대·손실/대박 배수를 채움. 묶음 41이 없으면 HTML에 적힌 값이 그대로 보임
try {
  const cand = [path.join(DATA, 'exp_result.txt'), path.join(__dirname, 'result', 'exp_result.txt')].filter(f => fs.existsSync(f));
  let sec = null;
  for (const f of cand) { const t = fs.readFileSync(f, 'utf8'), i = t.lastIndexOf('묶음 41 ·'); if (i >= 0) { const j = t.indexOf('\n================', i); sec = t.slice(i, j > 0 ? j : undefined); break; } }
  if (sec) {
    const L41 = sec.split('\n'), pn = x => parseFloat(x.replace('−', '-').replace('%', ''));
    const row = pre => { const i = L41.findIndex(l => l.startsWith(pre)); if (i < 0) return null; const m = L41[i].slice(pre.length).match(/[+\-−]?\d+\.?\d*%/g) || [], q = (L41[i + 1] || '').match(/큰 손실\(−20% 이하\) ([\d.]+)% · 대박\(\+100% 이상\) ([\d.]+)%/); return m.length >= 7 && q ? { irr: pn(m[4]), ix: pn(m[6]), loss: +q[1], big: +q[2] } : null; };
    const top = row('지금 규칙 · 점수 상위 4'), all = row('지금 규칙 · 후보 전부'), rs = [1, 2, 3, 4, 5].map(i => row(`대조: 매달 후보 중 무작위 4개(씨앗 ${i}`)).filter(Boolean);
    if (top && all && rs.length) {
      const av = k => rs.reduce((a, r) => a + r[k], 0) / rs.length, rIrr = av('irr'), fm = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%';
      Object.assign(text, { bTop: fm(top.irr), bIx: fm(top.ix), bAll: fm(all.irr), bRand: fm(rIrr), lossX: (top.loss / av('loss')).toFixed(2) + '배', bigX: (top.big / av('big')).toFixed(1) + '배', lossXpct: Math.round(top.loss / av('loss') * 100) });
      Object.assign(num, { bwIx: Math.round(top.ix / top.irr * 100), bwAll: Math.round(all.irr / top.irr * 100), bwRand: Math.round(rIrr / top.irr * 100), lossXpct: Math.round(top.loss / av('loss') * 100) });
      text.b41 = /비교 지수도 같은 조건/.test(sec) ? '양쪽 다 수수료·세금·배당·환율 반영' : '양쪽 다 배당 제외 · 지수는 비용 전';
      text.lossXpct = text.lossX; info.push(`막대(묶음 41): 상위 4 ${text.bTop} · 지수 ${text.bIx} · 후보 전부 ${text.bAll} · 무작위 4(5씨앗 평균) ${text.bRand} · 큰 손실 ${text.lossX} · 대박 ${text.bigX}`);
    } else warn.push('묶음 41 결과에서 막대 값을 읽지 못함(HTML 값 유지)');
  }
} catch (e) { warn.push('묶음 41 읽기 실패: ' + e.message); }
// ── 비교 지수: 우리 장부와 같은 달·같은 돈으로 실제 ETF를 사고판 것(셈은 화면과 같은 tools/pages/local.js @ix)
const sgn = v => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1), fxAt = ym => (M[ym] || {}).fx;
let iy = null;
try {      // ① 2005~2011 해마다: 적립 계좌의 달 수익률을 곱한 것(우리와 같은 달부터)
  const B = rd('bench.json'), IY = {}, span = (k, a) => Math.pow(IY[k].filter((v, i) => 2005 + i >= a).reduce((p, v) => p * (1 + v), 1), 1 / (2012 - a)) - 1; iy = {};
  for (const k of ['ks', 'sp', 'nq']) { const A = ixAcct(B, k, ms, meta.init != null ? meta.init : dep, dep, fxAt); IY[k] = [2005, 2006, 2007, 2008, 2009, 2010, 2011].map(y => ms.filter(m => +m.slice(0, 4) === y && A[m] && A[m].r != null).reduce((p, m) => p * (1 + A[m].r), 1) - 1); iy[k] = IY[k].map(v => Math.round(v * 1000) / 10);
    for (const [t, a] of [['0511', 2005], ['0611', 2006]]) text['ix' + k + t] = sgn(span(k, a)); }
  const n9 = ['ks', 'sp', 'nq'].map(k => iy[k][4]); text.ix2009 = `지수는 ${Math.min(...n9) >= 0 ? '+' : '−'}${Math.abs(Math.min(...n9)).toFixed(0)}~${Math.max(...n9).toFixed(0)}%`;
  info.push(`지수(비용·세금 뺌) 2005~2011 연평균: 코스피 ${text.ixks0511} · S&P500 ${text.ixsp0511} · 나스닥100 ${text.ixnq0511}`);
} catch (e) { warn.push('지수 연도별 계산 실패: ' + e.message); }
// ② 시장 상태별: 매도 끝난 거래를 산 때의 시장(지수 10개월 이평 위/아래)으로 나눠, 같은 때 사서 같은 때 판 지수(한국 KODEX 200·미국 SPY)와 비교. 양쪽 다 원화 · 사고팔 때 비용 · 세후 배당 · 미국 양도세(그해 차익에서 250만원을 빼고 22%를 번 거래끼리 나눔)
function divPerShare() {                     // 달마다 종목별 세후 배당(1주, 원) {달: {종목: 원}}
  const o = {}; for (const m of ms) { o[m] = {}; (M[m].divs || []).forEach(d => { o[m][d.y] = d.net / d.sh; }); } return o;
}
function shareCgTax(R, gain, out) {          // R 거래들의 미국 차익(R[i][gain], 원)에 드는 그해 양도세를 번 거래끼리 차익대로 나눠 R[i][out]에
  const C = JSON.parse(fs.readFileSync(path.join(__dirname, 'costs.json'), 'utf8')).us, Y = {};
  R.forEach(r => { r[out] = 0; if (r.us) { const y = Y[r.y] || (Y[r.y] = { net: 0, up: 0 }); y.net += r[gain]; y.up += Math.max(0, r[gain]); } });
  R.forEach(r => { if (r.us && r[gain] > 0) r[out] = C.cg_tax_rate * Math.max(0, Y[r.y].net - C.cg_exemption_krw) * r[gain] / Y[r.y].up; });
}
function pairTrades(B) {                     // 판 거래마다 {us, y 양도세가 몫인 해, strong 산 때 시장이 강했나, ret 우리, ixr 지수}
  const keys = {}, D = divPerShare(), R = [], ma10 = (ix, ym) => { const a = keys[ix] || (keys[ix] = Object.keys(B[ix]).sort()), i = a.indexOf(String(ym)); return i < 9 ? null : a.slice(i - 9, i + 1).reduce((t, m) => t + B[ix][m], 0) / 10; };
  for (const sm of ms) for (const s of M[sm].sells || []) {
    const ix = s.us ? 'sp' : 'ks', T = ixTrade(B, ix, s.buyYm, sm, fxAt, s.feeRate), mm = ma10(ix, s.buyYm); if (!T || mm == null || !(s.basis > 0)) continue;
    R.push({ us: s.us, y: usTaxYear(+sm), strong: B[ix][s.buyYm] > mm, basis: s.basis, mine: s.amt - s.basis, div: s.sh * ms.filter(m => +m > +s.buyYm && m <= sm).reduce((t, m) => t + (D[m][s.y] || 0), 0), its: T.gain * s.basis, idiv: T.div * s.basis });
  }
  shareCgTax(R, 'mine', 'tax'); shareCgTax(R, 'its', 'itax');
  R.forEach(r => { r.ret = (r.mine + r.div - r.tax) / r.basis; r.ixr = (r.its + r.idiv - r.itax) / r.basis; }); return R;
}
try {
  const R = pairTrades(rd('bench.json')), st = a => ({ n: a.length, r: a.reduce((x, y) => x + y.ret, 0) / a.length, i: a.reduce((x, y) => x + y.ixr, 0) / a.length });
  const S = st(R.filter(r => r.strong)), W = st(R.filter(r => !r.strong)), A = st(R), SK = st(R.filter(r => r.strong && !r.us)), SU = st(R.filter(r => r.strong && r.us)), WK = st(R.filter(r => !r.strong && !r.us));
  const pp = v => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + '%p', mx = Math.max(S.r, S.i, W.r, W.i);
  Object.assign(text, { rgSr: pc(S.r), rgSi: pc(S.i), rgSx: pp(S.r - S.i), rgWr: pc(W.r), rgWi: pc(W.i), rgWx: pp(W.r - W.i), rgAx: pp(A.r - A.i), rgSn: S.n + '건', rgWn: W.n + '건', rgSKx: pp(SK.r - SK.i), rgSUx: pp(SU.r - SU.i), rgWKx: pp(WK.r - WK.i), rgN: R.length + '건' });
  Object.assign(num, { rgSr: Math.round(S.r / mx * 100), rgSi: Math.round(S.i / mx * 100), rgWr: Math.round(W.r / mx * 100), rgWi: Math.round(W.i / mx * 100) });
  info.push(`시장 상태별: 강함 ${S.n}건 전략 ${text.rgSr} 지수 ${text.rgSi} (${text.rgSx}) · 약함 ${W.n}건 ${text.rgWr} 지수 ${text.rgWi} (${text.rgWx}) · 전체 ${text.rgAx}`);
} catch (e) { warn.push('시장 상태별 계산 실패: ' + e.message); }
// ── 시험 묶음 28 결과(종목 범위 ±10%): 인정 개수를 흔들면 연평균이 얼마나 달라지나 → '숫자가 흔들리는 폭' 카드. 묶음 28이 없으면 HTML 값 유지
try {
  const cand = [path.join(DATA, 'exp_result.txt'), path.join(__dirname, 'result', 'exp_result.txt')].filter(f => fs.existsSync(f));
  let sec = null;
  for (const f of cand) { const t = fs.readFileSync(f, 'utf8'), i = t.lastIndexOf('묶음 28 ·'); if (i >= 0) { const j = t.indexOf('\n================', i); sec = t.slice(i, j > 0 ? j : undefined); break; } }
  if (sec) {
    const get = lab => { const m = sec.match(new RegExp('^' + lab.replace(/[-+]/g, '\\$&') + ' · 한국6·미국10\\s+([+\\-−][\\d.]+)%', 'm')); return m ? parseFloat(m[1].replace('−', '-')) : null; };
    const V = { base: get('기본'), k270: get('코스피270'), k330: get('코스피330'), q180: get('코스닥180'), q220: get('코스닥220'), u450: get('미국450'), u550: get('미국550'), aLo: get('전체-10%'), aHi: get('전체+10%') };
    if (Object.values(V).every(v => v != null)) {
      const all = Object.values(V), lo = Math.min(...all), hi = Math.max(...all), fm = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%', mx = Math.max(hi, 1);
      Object.assign(text, { capBase: fm(V.base), capK270: fm(V.k270), capK330: fm(V.k330), capQ180: fm(V.q180), capQ220: fm(V.q220), capU450: fm(V.u450), capU550: fm(V.u550), capALo: fm(V.aLo), capAHi: fm(V.aHi), capLo: fm(lo), capHi: fm(hi), capKsp: ((V.k330 - V.k270)).toFixed(1) + '%p', capQd: Math.abs(V.q180 - V.q220).toFixed(1) + '%p', capUs: Math.abs(V.u550 - V.u450).toFixed(1) + '%p' });
      Object.assign(num, { capBase: Math.round(V.base / mx * 100), capK270: Math.round(V.k270 / mx * 100), capK330: Math.round(V.k330 / mx * 100), capALo: Math.round(V.aLo / mx * 100), capAHi: Math.round(V.aHi / mx * 100) });
      info.push(`종목 범위 ±10%(묶음 28, 한국6·미국10): 기본 ${text.capBase} · 코스피 270/330 ${text.capK270}/${text.capK330} · 코스닥 180/220 ${text.capQ180}/${text.capQ220} · 미국 450/550 ${text.capU450}/${text.capU550} · 전체 −10%/+10% ${text.capALo}/${text.capAHi} → 폭 ${text.capLo}~${text.capHi}`);
    } else warn.push('묶음 28 결과에서 종목 범위 9가지를 다 읽지 못함(HTML 값 유지)');
  }
} catch (e) { warn.push('묶음 28 읽기 실패: ' + e.message); }
// 이번 exp_result.txt에 없는 시험(예: 지난번 묶음 41의 막대·손실 배수, 28의 범위 폭)은 지난 site_stats.json 값을 그대로 이어 씀
try {
  const prev = JSON.parse(fs.readFileSync(path.join(__dirname, 'result', 'site_stats.json'), 'utf8'));
  const RE = /^(bTop|bIx|bAll|bRand|b41|lossX|lossXpct|bigX|bwIx|bwAll|bwRand|cap[A-Z]\w*)$/;
  Object.keys(prev.text || {}).filter(k => RE.test(k) && text[k] === undefined).forEach(k => { text[k] = prev.text[k]; });
  Object.keys(prev.num || {}).filter(k => RE.test(k) && num[k] === undefined).forEach(k => { num[k] = prev.num[k]; });
} catch (e) { }
const out = { made: new Date().toISOString(), ledgerMade: meta.made, first: ms[0], last: lastYm, text, num, oy, iy, usedYears: used };
fs.writeFileSync(path.join(DATA, 'site_stats.json'), JSON.stringify(out, null, 1));

// ── 점검 ──
const lines = [];
const say = s => lines.push(s);
// 1. 구매 없는 달 / 후보가 있는데 못 산 달 / 세금 낼 돈이 모자란 달
const zero = [], lowBuy = [], taxShort = [];
for (const m of ms) {
  const x = M[m], nb = x.buys.length, nc = (x.cands || []).length;
  if (nb === 0 && nc === 0) zero.push(m);
  else if (nb === 0) warn.push(`구매 0건인데 후보 ${nc}개: ${m} (현금 ${Math.round(x.cash / 1e4)}만원)`);
  else if (nb < 4 && nc >= 4) lowBuy.push(`${m}(후보 ${nc}·구매 ${nb}·이월 ${Math.round(x.cash / 1e4)}만원)`);
  if (x.tax + (x.finTax || 0) > 0 && x.cash === 0 && nb === 0) taxShort.push(m);
}
if (taxShort.length) warn.push('세금을 내느라 구매 못 한 달: ' + taxShort.join(', '));
say(`후보가 없어 구매 없는 달: ${zero.length}개 ${zero.join(' ')}`);
if (lowBuy.length) say(`후보가 4개 이상인데 구매가 4개 미만인 달: ${lowBuy.join(', ')}`);
// 2. 4월 말 확보한 세금 몫 ↔ 5월 세금 (확보가 세금과 비슷해야 함)
if (meta.taxMay && meta.taxPresell) for (const y of years) {
  const a = M[y + '04'], b = M[y + '05']; if (!a || !b) continue;
  const tx = b.tax + (b.finTax || 0);
  if (tx > 0 && a.cash < tx * 0.98) warn.push(`${y}년 4월 말 현금 ${Math.round(a.cash / 1e4)}만원 < 5월 세금 ${Math.round(tx / 1e4)}만원(미리 확보 부족)`);
  if (tx > 0) { const spent = b.buys.reduce((t, x) => t + x.amt, 0) + b.cash; if (spent < dep * 0.98) warn.push(`${y}년 5월: 세금을 내고 나서 구매+이월이 ${Math.round(spent / 1e4)}만원으로 새 입금 ${Math.round(dep / 1e4)}만원보다 적음(입금이 세금에 쓰였을 가능성)`); }
}
// 3. 비용(costs.json) ↔ 일지 설명 문구
try {
  const C = JSON.parse(fs.readFileSync(path.join(__dirname, 'costs.json'), 'utf8')), j = fs.readFileSync(path.join(ROOT, 'journal.html'), 'utf8');
  const m = j.match(/수수료\(한국 ([\d.]+)%, 미국 ([\d.]+)%\)/);
  if (m) {
    const kr = +(C.kr.commission * 100).toFixed(3), us = +((C.us.commission + C.us.fx_spread) * 100).toFixed(3);
    if (+m[1] !== kr || +m[2] !== us) warn.push(`일지 설명 수수료(한국 ${m[1]}%·미국 ${m[2]}%) ≠ costs.json(한국 ${kr}%·미국 ${us}%)`);
    else say(`비용 문구 일치: 한국 ${kr}%·미국 ${us}%`);
  }
} catch (e) { info.push('비용 문구 점검 못 함: ' + e.message); }
// 4. 체결 방식 ↔ 사이트 설명
try {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), jn = fs.readFileSync(path.join(ROOT, 'journal.html'), 'utf8'), sameDay = !meta.firstDay;
  if (sameDay && !/같은 날\(말일\)/.test(idx)) warn.push('장부는 같은 날 체결인데 index.html 설명에 "같은 날(말일)"이 없음');
  if (!sameDay && !/첫날/.test(idx)) warn.push('장부는 첫날 체결인데 index.html 설명에 "첫날"이 없음');
  if (sameDay && /시작한 달은 입금만/.test(jn)) warn.push('journal.html에 옛 문구 "시작한 달은 입금만"이 남음');
} catch (e) { info.push('설명 점검 못 함: ' + e.message); }
// 7. 구매 금액 나누기: 한 달 구매끼리 금액 차이는 '1주 값'의 2배 안쪽이어야 함(같은 금액으로 사고 남는 돈을 1주씩 나누므로 비싼 종목은 한 주만큼 모자라거나 더 받을 수 있음). 더 벌어지면 배분 오류
{ const bad = []; for (const m of ms) { const bs = M[m].buys; if (bs.length < 2) continue; const amts = bs.map(b => b.amt), one = Math.max(...bs.map(b => b.amt / Math.max(1, b.sh))); if (Math.max(...amts) - Math.min(...amts) > one * 2 + 10) bad.push(`${m}(최대 ${Math.round(Math.max(...amts) / 1e4)}만·최소 ${Math.round(Math.min(...amts) / 1e4)}만, 1주 값 ${Math.round(one / 1e4)}만)`); }
  if (bad.length) warn.push('구매 금액이 고르지 않은 달: ' + bad.join(', ')); else say('구매 금액 나누기 일치: 모든 달 금액 차이가 1주 값의 2배 안쪽'); }
// 8. 비용·세금 계산 재검산: 구매 수수료율·한국 매도세·5월 양도세
try { const C = JSON.parse(fs.readFileSync(path.join(__dirname, 'costs.json'), 'utf8')), usFee = C.us.commission + C.us.fx_spread, krFee = C.kr.commission; let badF = 0, badT = 0;
  for (const m of ms) for (const b of M[m].buys) { const r = b.us ? usFee : krFee; if (Math.abs((b.feeRate ?? r) - r) > 1e-9 || Math.abs(b.fee - b.amt * r) > 2) badF++; }
  if (badF) warn.push(`구매 수수료가 costs.json과 다른 거래 ${badF}건`); else say('구매 수수료 재검산 일치');
  if (meta.taxMay) for (const y of years) { const b = M[(+y + 1) + '05']; if (!b) continue; let g = 0; for (const m of ms) if (usTaxYear(+m) === +y) for (const s2 of M[m].sells) if (s2.us) g += s2.amt - s2.basis; const exp = C.us.cg_tax_rate * Math.max(0, g - C.us.cg_exemption_krw); if (Math.abs(b.tax - exp) > Math.max(10000, exp * 0.01)) { badT++; warn.push(`${+y + 1}-05 양도세 ${Math.round(b.tax / 1e4)}만원 ≠ ${y}년 미국 매도 이익으로 계산한 ${Math.round(exp / 1e4)}만원`); } }
  if (!badT) say('5월 양도세 재검산 일치(작년 미국 매도 이익 − 250만원, 22%)'); } catch (e) { info.push('비용·세금 재검산 못 함: ' + e.message); }
// 5. 페이지 HTML에 적힌 값(오프라인 대체값) ↔ 이번 계산값
for (const f of ['backtest.html', 'index.html']) {
  try {
    const h = fs.readFileSync(path.join(ROOT, f), 'utf8'), re = /data-st="(\w+)"[^>]*>([^<]*)</g; let m, bad = 0, n = 0;
    while ((m = re.exec(h))) { n++; const v = text[m[1]]; if (v != null && !m[2].includes(v)) { bad++; info.push(`${f} ${m[1]}: HTML "${m[2].trim().slice(0, 30)}" → 계산 "${v}" (화면은 계산값으로 표시됨)`); } }
    say(`${f}: 자동 갱신 숫자 ${n}곳, HTML 대체값이 옛 값인 곳 ${bad}곳`);
  } catch (e) { info.push(f + ' 점검 못 함'); }
}
// 6. 손으로 갱신해야 하는 숫자
say('막대·"큰 손실 배수" 카드는 result/exp_result.txt의 묶음 41 결과에서 자동으로 채움(stock_exp.bat에서 41을 돌렸을 때만 갱신, 없으면 HTML 값 유지). 시험 카드의 옛 숫자는 시험 당시 값.');

const head = [`# 사이트 숫자·설명 점검 (${new Date().toISOString().slice(0, 16)}Z, 장부 ${ms[0]}~${lastYm}, 체결 ${meta.firstDay ? '다음 달 첫날' : '같은 날'})`, '',
  `연평균 ${text.cagr21}(${used.length}년: ${used[0]}~${used[used.length - 1]}, 시작한 해 포함·올해 제외) · 누적 ${text.cum} · 최대 낙폭 ${text.mdd}(${text.mddTrough}) · IRR ${text.irrAll}`,
  `2006~2025(12개월 있는 해) ${text.cagr0625} · 2012~2025 ${text.cagr1225} · 2005~2011 ${text.cagr0511} · 2006~2011 ${text.cagr0611} · 2024년 ${text.y2024}(빼면 ${text.ex2024}, 2020·2024 빼면 ${text.ex2020_24})`,
  `이익이 몰린 거래: ${text.top2title} — ${text.top2names}`, ''];
const body = warn.length ? ['⚠ 확인 필요:', ...warn.map(s => '  - ' + s), ''] : ['✔ 이상 없음(⚠ 0개)', ''];
const all = head.concat(body, lines, info.length ? ['', '참고:', ...info.map(s => '  · ' + s)] : []).join('\n') + '\n';
fs.writeFileSync(path.join(DATA, 'site_check.txt'), all);
console.log(all);
if (warn.length && process.argv.includes('--strict')) process.exit(1);
