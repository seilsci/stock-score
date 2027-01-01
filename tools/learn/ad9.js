'use strict';
// ad9.js — 시험 블록 모음(on(코드)마다 하나). 7_backtest.js의 STAGE14 안에서 AD9=코드(쉼표로 여러 개) 또는 all 로 부름. 코드 ↔ 시험 번호는 docs/EXP-ORDER.md
//   기준(A) = 지금 규칙(확인 매수 + 익절 2배 트레일 + 유예 2달 + 국채10년 금리, 상위 4, 월 100만원, 시총 기준 events.csv).
//   묶음: 1 매수 신호 · 2 순위 · 3 점수 모델 · 4 비중·구성 · 5 매도 · 6 자금·비용·세금 · 7 체결·시점 · 8 종목 범위 · 9 검증 · 10 다른 전략과 비교 · 11부터는 exp.sh NAME의 이름
//   결과는 7_backtest.js의 "확인 매수 후속 ..." 표로 나오고(전체·앞쪽·뒤쪽·낙폭·절반 되풀이), 9·10과 2의 일부는 따로 "## ..." 보고가 붙음.
//   한 시험이 오류여도 나머지는 계속 돌고 이름 끝에 [오류: ...]가 붙음. 자료가 없는 시험은 그 시험만 건너뜀.

function build(c, which) {
  const { V, AD8, pool, simulate, simOpt, summ, C1, DEP, mi, ymOf, px, fx, ma10, maAtN, F, fi, US, TURN, ETF, hash01, rateJ, MACRO, scored, kA, byYm, CO_NAME, coKey, chg, rtk,
    YEARS_ALL, log, cagrOver, END, rescore, ALL, dailyOf, score, z, prep, fitRidge, MK, divOf, fs, path, DATA } = c;
  const want = String(which).split(',').map(s => s.trim());
  const on = n => want.includes('all') || want.includes(String(n));
  const pc = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
  const { pagePart } = require('./common'), TM = require('./timing'), SIG = TM.ON ? 0 : 1;                      // 산 달에서 신호가 난 달까지 거슬러 갈 달 수(새 매매 시점은 같은 달, 옛 시점은 다음 달 첫날에 사서 1)
  const X = {}; ['gap', 'below', 'high24', 'c_ma60', 'upwick', 'prev_fail', 'ret12', 'idx_ret12', 'volat12', 'ret3', 'slope1'].forEach(n => { X[n] = fi(n); });

  // ── 공통 도구
  const isKR = y => /\.(KS|KQ)$/.test(y);
  const turnAt = (o, j) => { const v = o.vol.get(j), p = o.m.get(j); return v > 0 && p > 0 ? v * p : null; };
  const avgTurn = (o, j, n) => { let s = 0, k = 0; for (let i = j - n; i < j; i++) { const t = turnAt(o, i); if (t) { s += t; k++; } } return k >= n / 2 ? s / k : null; };
  const retN = (o, j, n) => { const a = o.m.get(j), b = o.m.get(j - n); return a > 0 && b > 0 ? a / b - 1 : null; };
  const pctl = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.max(0, Math.floor(p * b.length)))] : NaN; };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
  const sdOf = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
  let BENCH = {}; try { BENCH = JSON.parse(fs.readFileSync(path.join(DATA, 'bench.json'), 'utf8')); } catch (e) {}
  const { ixTrade, finExtra } = pagePart('ix', ['ixTrade', 'finExtra']), { usTaxYear } = pagePart('deal', ['usTaxYear']);          // 비교 지수를 우리와 같은 조건으로(화면과 같은 셈)
  const idxAt = (key, k) => (BENCH[key] || {})[ymOf(k)];
  const idxMa = (key, k, n) => { let s = 0; for (let j = k; j > k - n; j--) { const v = idxAt(key, j); if (!v) return null; s += v; } return s / n; };
  const idxBelow = (key, k) => { const a = idxAt(key, k), m = idxMa(key, k, 10); return a && m ? a < m : null; };
  const CAP = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')).forEach(x => CAP.set(x.y, x.cap)); } catch (e) {}
  const mc = m => { const x = m && MACRO[m]; return x || {}; };
  const num = v => (v === '' || v == null ? null : +v);

  const posts = [];                                                           // 묶음별 따로 붙는 보고(9·10)
  const rule10 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6) };
  const mk = (q, rule) => pool({ thr: 0.1, rule: rule || rule10, rateName: (rule && rule.rateName) || '국채10년 6개월', ...q });
  const candOf = m => ym => m.get(ym) || [];
  const mBase = mk({}), OLD10 = { exitMaFn: null };      // mBase = 지금 규칙의 후보(2배·6이평·수급 거르기까지). OLD10 = 2026-11-27 전 판매 기준(한국도 10이평) — '지금 규칙 · …'으로 견주는 짝만 씀
  const mFree = mk({ off: 'flow' });                                          // 수급 거르기만 뺀 후보(수급을 바꿔 보는 시험용)
  try { const pr = new Set(); mk({ off: 'x2,k6,flow' }).forEach(arr => arr.forEach(e => { if (isKR(e.r.y)) pr.add(String(e.r.y).slice(0, 6) + '|' + ymOf(e.cj)); })); fs.writeFileSync(path.join(DATA, 'kr_cand_pairs.txt'), [...pr].sort().join('\n')); } catch (e) {}          // 키움 대차·신용 받기(2s_kiwoom_kr.js)가 읽는 후보 목록
  V.push({ sec: '기준', name: 'A 지금(확인 매수·tp2x·유예2·금리·상위 4)', cand: candOf(mBase), rule: rule10 });
  const add = (sec, name, extra) => { V.push({ sec, name, rule: rule10, ...extra }); };
  const addPool = (sec, name, q, extra = {}, rule) => { const m = mk(q, rule); add(sec, name, { cand: candOf(m), ...(rule ? { rule } : {}), ...extra }); return m; };
  const wrap = (m, f) => ym => f(m.get(ym) || [], ym);
  const sortBy = (m, key, dir) => wrap(m, a => {
    const rows = a.map(e => { const v = key(e); return [e, v == null || !Number.isFinite(v) ? (dir > 0 ? -1e18 : 1e18) : v]; });
    rows.sort((x, y) => dir * (y[1] - x[1])); return rows.map(x => x[0]);
  });

  // 월봉에서 가격 지표를 다시 만드는 도구(묶음 18·20 공용): featAt(px, 월, 기본 지표 배열) → 갱신한 지표 배열(못 만들면 null)
  const FI = {}; ['gap', 'slope1', 'slope3', 'cross24', 'below', 'above24', 'c_ma12', 'ma10_ma24', 'vol', 'vol3', 'body', 'upwick', 'lowwick', 'range', 'ret1', 'ret3', 'ret12', 'high24', 'dd36', 'volat12', 'turn', 'up6', 'slope6', 'c_ma60', 'hi12_break', 'vol_max36', 'ma_up6', 'close_pos', 'gap_prev'].forEach(n => { FI[n] = fi(n); });
  const MANs = +process.env.MA_N || 10;
  const featAt = (o, k, x0) => {
    const c = j => o.m.get(k - j), ma = j => maAtN(o, k - j, MANs), ab = j => { const a = c(j), m = ma(j); return a > 0 && m > 0 ? a > m : null; };
    const c0 = c(0), ma0 = ma(0); if (!(c0 > 0) || !(ma0 > 0)) return null;
    const x = x0.slice(), set = (n, v) => { if (v != null && Number.isFinite(v)) x[FI[n]] = v; };
    const avgC = (a, b2) => { let t = 0; for (let j = a; j <= b2; j++) { const v = c(j); if (!(v > 0)) return null; t += v; } return t / (b2 - a + 1); };
    const maxHi = (a, b2) => { let t = -1; for (let j = a; j <= b2; j++) { const v = o.hi.get(k - j); if (v > t) t = v; } return t > 0 ? t : null; };
    const avgV = (a, b2) => { let t = 0, n = 0; for (let j = a; j <= b2; j++) { const v = o.vol.get(k - j); if (v > 0) { t += v; n++; } } return n ? t / n : null; };
    set('gap', c0 / ma0 - 1);
    const m1 = ma(1), m3 = ma(3), m6 = ma(6); if (m1) set('slope1', ma0 / m1 - 1); if (m3) set('slope3', ma0 / m3 - 1); if (m6) set('slope6', ma0 / m6 - 1);
    { let cr = 0, a24 = 0, ok = true; for (let j = 1; j <= 24; j++) { const a = ab(j), b2 = ab(j + 1); if (a == null || b2 == null) { ok = false; break; } if (a !== b2) cr++; if (a) a24++; } if (ok) { set('cross24', cr); set('above24', a24 / 24); } }
    { let bl = 0; for (let j = 1; j < 120; j++) { const a = ab(j); if (a === false) bl++; else break; } set('below', bl); }
    const a12 = avgC(0, 11), a24m = avgC(0, 23), a60 = avgC(0, 59); if (a12) set('c_ma12', c0 / a12 - 1); if (a24m) set('ma10_ma24', ma0 / a24m - 1); if (a60) set('c_ma60', c0 / a60 - 1);
    const op = o.op.get(k), h = o.hi.get(k), l = o.lo.get(k);
    if (op > 0 && h > 0 && l > 0) { const hl = h - l || 1; set('body', (c0 - op) / op); set('upwick', (h - Math.max(op, c0)) / hl); set('lowwick', (Math.min(op, c0) - l) / hl); set('range', hl / op); set('close_pos', (c0 - l) / hl); }
    const c1 = c(1), c3 = c(3), c12 = c(12); if (c1 > 0) set('ret1', c0 / c1 - 1); if (c3 > 0) set('ret3', c0 / c3 - 1); if (c12 > 0) set('ret12', c0 / c12 - 1);
    { const h24 = maxHi(1, 24), h36 = maxHi(1, 36), h12 = maxHi(1, 12); if (h24) set('high24', c0 / h24 - 1); if (h36) set('dd36', c0 / h36 - 1); if (h12) set('hi12_break', c0 >= h12 ? 1 : 0); }
    { const lr = []; let ok = true; for (let j = 0; j < 12; j++) { const a = c(j), b2 = c(j + 1); if (!(a > 0 && b2 > 0)) { ok = false; break; } lr.push(Math.log(a / b2)); } if (ok) { const mu = lr.reduce((t, v) => t + v, 0) / 12; set('volat12', Math.sqrt(lr.reduce((t, v) => t + (v - mu) ** 2, 0) / 12)); } }
    { let up = 0, mu = 0, ok = true; for (let j = 0; j < 6; j++) { const a = c(j), b2 = c(j + 1), ma1 = ma(j), ma2 = ma(j + 1); if (!(a > 0 && b2 > 0 && ma1 > 0 && ma2 > 0)) { ok = false; break; } if (a > b2) up++; if (ma1 > ma2) mu++; } if (ok) { set('up6', up); set('ma_up6', mu); } }
    { const pg = ab(1) != null && c1 > 0 && ma(1) > 0 ? c1 / ma(1) - 1 : null; set('gap_prev', pg); }
    { const v = o.vol.get(k), v12 = avgV(1, 12), v3 = avgV(0, 2), vb = avgV(3, 14); const v36 = (() => { let t = 0; for (let j = 1; j <= 36; j++) { const q = o.vol.get(k - j); if (q > t) t = q; } return t; })();
      if (v > 0 && v12) { set('vol', Math.log((v + 1) / (v12 + 1))); set('turn', Math.log10(v12 * c0 + 1)); } if (v3 && vb) set('vol3', Math.log((v3 + 1) / (vb + 1))); if (v > 0 && v36 > 0) set('vol_max36', v / v36); }
    return x;
  };


  // ═════ 묶음 22~27 공용 도구(월봉 지표·시장 폭·업종·한국6/미국10 규칙) ═════
  const KR6 = (h, k) => maAtN(h.px, k, isKR(h.y) ? 6 : 10);               // 판매 후보 규칙: 한국 6이평 · 미국 10이평
  const IDXKEY = y => (isKR(y) ? 'ks' : 'sp');
  const cl = (o, k) => o.m.get(k);
  const smaK = (o, k, n) => maAtN(o, k, n);
  const emaCache2 = new Map();
  const emaK = (o, k, N) => { let by = emaCache2.get(o); if (!by) { by = new Map(); emaCache2.set(o, by); } let ser = by.get(N); if (!ser) { ser = new Map(); const keys = [...o.m.keys()].sort((a, b) => a - b), al = 2 / (N + 1); let e = null; keys.forEach((kk, i) => { const c0 = o.m.get(kk); e = e == null ? c0 : al * c0 + (1 - al) * e; ser.set(kk, i >= N ? e : null); }); by.set(N, ser); } return ser.get(k) ?? null; };
  const rsiK = (o, k, n = 14) => { let g = 0, l = 0; for (let j = 0; j < n; j++) { const a = cl(o, k - j), b2 = cl(o, k - j - 1); if (!(a > 0 && b2 > 0)) return null; const d = a - b2; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
  const macdK = (o, k) => { const a = emaK(o, k, 12), b2 = emaK(o, k, 26); return a != null && b2 != null ? a - b2 : null; };
  const bbK = (o, k, n = 20) => { const m = smaK(o, k, n); if (!m) return null; let v = 0; for (let j = 0; j < n; j++) v += (cl(o, k - j) - m) ** 2; return { m, sd: Math.sqrt(v / n) }; };
  const trK = (o, k) => { const h = o.hi.get(k), l = o.lo.get(k), pc2 = cl(o, k - 1); if (!(h > 0 && l > 0 && pc2 > 0)) return null; return Math.max(h - l, Math.abs(h - pc2), Math.abs(l - pc2)); };
  const atrK = (o, k, n = 14) => { let t = 0; for (let j = 0; j < n; j++) { const v = trK(o, k - j); if (v == null) return null; t += v; } return t / n; };
  const adxK = (o, k, n = 14) => { let pdm = 0, ndm = 0, tr = 0; const dxs = []; for (let i = n * 2; i >= 0; i--) { const kk = k - i, h = o.hi.get(kk), l = o.lo.get(kk), h0 = o.hi.get(kk - 1), l0 = o.lo.get(kk - 1), t = trK(o, kk); if (!(h > 0 && l > 0 && h0 > 0 && l0 > 0 && t != null)) return null; const up = h - h0, dn = l0 - l; const p = up > dn && up > 0 ? up : 0, q = dn > up && dn > 0 ? dn : 0; if (i > n) { pdm += p; ndm += q; tr += t; } else { pdm = pdm - pdm / n + p; ndm = ndm - ndm / n + q; tr = tr - tr / n + t; const pi = 100 * pdm / (tr || 1), ni = 100 * ndm / (tr || 1); dxs.push(100 * Math.abs(pi - ni) / ((pi + ni) || 1)); } } return dxs.slice(-n).reduce((s, x) => s + x, 0) / Math.min(n, dxs.length); };
  const midHL = (o, k, n) => { let h = -1, l = 1e18; for (let j = 0; j < n; j++) { const a = o.hi.get(k - j), b2 = o.lo.get(k - j); if (!(a > 0 && b2 > 0)) return null; h = Math.max(h, a); l = Math.min(l, b2); } return (h + l) / 2; };
  const cloudTop = (o, k) => { const kk = k - 13, ta = midHL(o, kk, 5), ki = midHL(o, kk, 13), sb = midHL(o, kk, 26); if (ta == null || ki == null || sb == null) return null; return Math.max((ta + ki) / 2, sb); };    // 일목 구름(5·13·26개월, 13개월 이동)
  const r2K = (o, k, n = 12) => { const y = []; for (let j = n - 1; j >= 0; j--) { const v = cl(o, k - j); if (!(v > 0)) return null; y.push(Math.log(v)); } const xm = (n - 1) / 2, ym2 = y.reduce((s, v) => s + v, 0) / n; let sxy = 0, sxx = 0, syy = 0; y.forEach((v, i) => { sxy += (i - xm) * (v - ym2); sxx += (i - xm) ** 2; syy += (v - ym2) ** 2; }); return syy ? sxy * sxy / (sxx * syy) : null; };
  const betaK = (o, k, key, n = 36) => { const xs = [], ys = []; for (let j = 0; j < n; j++) { const a = cl(o, k - j), b2 = cl(o, k - j - 1), ia = idxAt(key, k - j), ib = idxAt(key, k - j - 1); if (!(a > 0 && b2 > 0 && ia > 0 && ib > 0)) continue; ys.push(a / b2 - 1); xs.push(ia / ib - 1); } if (xs.length < 18) return null; const mx = mean(xs), my = mean(ys); let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; }); return sxx ? sxy / sxx : null; };
  const sfn = y => y.replace(/[^A-Za-z0-9.\-]/g, '_');
  let SICJ = null; const sicG = y => { if (isKR(y)) return null; if (SICJ === null) { try { SICJ = JSON.parse(fs.readFileSync(path.join(DATA, 'sic.json'), 'utf8')); } catch (e) { SICJ = {}; } } const a = SICJ[sfn(y)]; return a && a.sic ? String(a.sic).padStart(4, '0').slice(0, 2) : null; };
  let BRD = null;                                                          // 시장 폭: 월별 이평 위 비율·신고가−신저가 수(범위 종목 전체)
  const breadth = k => { if (BRD === null) { BRD = new Map(); const syms = [...new Set(ALL.map(r => r.y))]; syms.forEach(y => { const o = px(y), keys = [...o.m.keys()].sort((a, b2) => a - b2); keys.forEach(kk => { const m = maAtN(o, kk, 10), c0 = o.m.get(kk); if (!(m > 0 && c0 > 0)) return; const e = BRD.get(kk) || { n: 0, up: 0, hi: 0, lo: 0 }; e.n++; if (c0 > m) e.up++; let h12 = -1, l12 = 1e18, ok = true; for (let j = 1; j <= 12; j++) { const v = o.m.get(kk - j); if (!(v > 0)) { ok = false; break; } h12 = Math.max(h12, v); l12 = Math.min(l12, v); } if (ok) { if (c0 > h12) e.hi++; if (c0 < l12) e.lo++; } BRD.set(kk, e); }); }); } const e = BRD.get(k); return e && e.n > 100 ? { up: e.up / e.n, nhnl: e.hi - e.lo } : null; };
  let SECM = null;                                                         // 업종(SIC 앞 2자리)별 월 12개월 수익률 중앙값
  const secMed = (g, k) => { if (SECM === null) { SECM = new Map(); const by = new Map(); [...new Set(ALL.map(r => r.y))].forEach(y => { const gg = sicG(y); if (!gg) return; const o = px(y); o.m.forEach((c0, kk) => { const c1 = o.m.get(kk - 12); if (c0 > 0 && c1 > 0) { const key2 = gg + '|' + kk; (by.get(key2) || by.set(key2, []).get(key2)).push(c0 / c1 - 1); } }); }); by.forEach((a, key2) => { if (a.length >= 4) SECM.set(key2, pctl(a, 0.5)); }); } return SECM.get(g + '|' + k); };
  const dailyRets = (y, k0, k1) => { const D = dailyOf(y); if (!D) return null; const out = []; for (let kk = k0; kk <= k1; kk++) { const rg = D.month.get(kk); if (!rg) continue; for (let i = Math.max(rg[0], 1); i < rg[1]; i++) out.push(D.c[i] / D.c[i - 1] - 1); } return out; };

  const avgV = (o, kEnd, n) => { let t = 0, c = 0; for (let j = 0; j < n; j++) { const v = o.vol.get(kEnd - j); if (v > 0) { t += v; c++; } } return c >= n / 2 ? t / c : null; };
  // ═════ 묶음 1: 매수 신호 (돌파·확인 조건)
  if (on(1)) {
    const S = n => `1-${n}`;
    [1.5, 2, 3].forEach(m => addPool(S('01 돌파 달 거래대금'), `돌파 달 거래대금이 평소(직전 12개월)의 ${m}배 이상인 돌파만`, { ck: 'tv' + m, sig: (r, o, t0) => { const t = turnAt(o, t0), a = avgTurn(o, t0, 12); return !!(t && a && t / a >= m); } }));
    [0.02, 0.05, 0.1].forEach(g => addPool(S('02 돌파 강도'), `돌파 달 종가가 10이평보다 ${g * 100}% 이상 위`, { ck: 'gp' + g, sig: (r, o, t0) => { const ma = maAtN(o, t0, 10), cl = o.m.get(t0); return !!(ma && cl / ma - 1 >= g); } }));
    [6, 12, 24].forEach(n => addPool(S('03 10이평 아래 있던 기간'), `돌파 전 10이평 아래 연속 ${n}개월 이상`, { ck: 'bl' + n, sig: r => r.x[X.below] >= n }));
    addPool(S('04 신고가'), '24개월 신고가를 같이 돌파', { ck: 'h24a', sig: r => r.x[X.high24] >= 0 });
    addPool(S('04 신고가'), '24개월 고점 대비 −10% 이내', { ck: 'h24b', sig: r => r.x[X.high24] >= -0.1 });
    addPool(S('05 이평 방향'), '확인 달에 10이평이 올라가는 중', { ck: 'mar', cond: ({ o, j }) => { const a = maAtN(o, j, 10), b = maAtN(o, j - 1, 10); return !!(a && b && a > b); } });
    addPool(S('06 60이평'), '돌파 달 종가 > 60이평일 때만', { ck: 'm60a', sig: r => r.x[X.c_ma60] > 0 });
    addPool(S('06 60이평'), '60이평 아래에서의 첫 돌파만', { ck: 'm60b', sig: r => r.x[X.c_ma60] < 0 });
    [0.2, 0.35].forEach(u => addPool(S('07 윗꼬리'), `돌파 봉 윗꼬리 ${u * 100}% 초과 제외`, { ck: 'uw' + u, sig: r => !(r.x[X.upwick] > u) }));
    [2, 3].forEach(n => addPool(S('08 연속 상승'), `확인 때까지 ${n}개월 연속 상승`, { ck: 'up' + n, cond: ({ o, j }) => o.m.get(j) > o.m.get(j - 1) && (n < 3 || o.m.get(j - 1) > o.m.get(j - 2)) }));
    [1, 2].forEach(n => addPool(S('09 돌파 실패 이력'), `최근 3년 돌파 실패 ${n + 1}번 이상이면 제외`, { ck: 'pf' + n, sig: r => !(r.x[X.prev_fail] > n) }));
    [2, 3].forEach(n => addPool(S('10 확인 조건 바꾸기'), `확인 = +10% 대신 ${n}개월 연속 10이평 위`, { ck: 'cf' + n, confirm: ({ o, j }) => { for (let i = 0; i < n; i++) { const cl = o.m.get(j - i), ma = maAtN(o, j - i, 10); if (!(cl > ma)) return false; } return true; } }));
    addPool(S('11 확인 조건 바꾸기'), '확인 = +10% 대신 돌파 달 고가를 넘음', { ck: 'cfh', confirm: ({ o, j, t0 }) => o.m.get(j) > (o.hi.get(t0) || Infinity) });
    addPool(S('12 정배열 강화'), '정배열 5>10>20>60', { ck: 'al4', alignFn: (o, j) => { const a = maAtN(o, j, 5), b = maAtN(o, j, 10), d = maAtN(o, j, 20), e = maAtN(o, j, 60); return !!(a && b && d && e && a > b && b > d && d > e); } });
    [0.3, 0.5, 0.8].forEach(x => addPool(S('13 과열 제외'), `확인 달 종가가 10이평보다 ${x * 100}% 이상 벌어지면 제외`, { ck: 'oh' + x, cond: ({ o, j, p }) => { const ma = maAtN(o, j, 10); return !!(ma && p / ma - 1 < x); } }));
    [2, 3].forEach(x => addPool(S('14 많이 오른 종목 제외'), `36개월 저점 대비 +${x * 100}% 이상 오른 종목 제외`, { ck: 'lo' + x, cond: ({ o, j, p }) => { let lo = Infinity; for (let i = j - 35; i <= j; i++) { const v = o.lo.get(i) || o.m.get(i); if (v && v < lo) lo = v; } return lo < Infinity && p / lo - 1 < x; } }));
    [0.05, 0.1].forEach(b => addPool(S('15 눌림 매수'), `+10% 확인 뒤 10이평 +${b * 100}% 안으로 눌릴 때 삼(6개월 안)`, { ck: 'pb' + b, confirm: ({ o, j, p, p0, st }) => { const ma = maAtN(o, j, 10); if (!st.armed) { if (p / p0 - 1 >= 0.1) { st.armed = true; st.t = j; } else return false; } return !!(ma && j - st.t <= 6 && p > ma && p / ma - 1 <= b); } }));
    [[0.15, 0.1], [0.1, 0.15], [0.05, 0.1], [0.1, 0.05], [0.2, 0.1]].forEach(([k, u]) => addPool(S('16 문턱을 시장별로'), `확인 문턱 한국 ${k * 100}% · 미국 ${u * 100}%`, { ck: 'th' + k + '_' + u, thrFn: r => (isKR(r.y) ? k : u) }));
    addPool(S('19 상대강도'), '12개월 수익률이 시장 지수보다 높을 때만', { ck: 'rs', sig: r => r.x[X.ret12] > r.x[X.idx_ret12] });
    { const sizes = []; mBase.forEach(a => sizes.push(a.length)); const med = pctl(sizes, 0.5), p90 = pctl(sizes, 0.9);
      add(S('20 후보가 몰린 달'), `후보가 많은 달(중앙값 ${med}개 이상)만 매수`, { cand: wrap(mBase, a => (a.length >= med ? a : [])) });
      add(S('20 후보가 몰린 달'), `후보가 너무 많은 달(상위 10%, ${p90}개 이상)은 쉼`, { cand: wrap(mBase, a => (a.length >= p90 ? [] : a)) }); }
    { const bm = ym => (ym % 100) % 12 + 1;
      add(S('21 계절성'), '11~4월 매수만', { cand: wrap(mBase, (a, ym) => ([11, 12, 1, 2, 3, 4].includes(bm(ym)) ? a : [])) });
      add(S('21 계절성'), '5~10월 매수만', { cand: wrap(mBase, (a, ym) => ([5, 6, 7, 8, 9, 10].includes(bm(ym)) ? a : [])) });
      add(S('21 계절성'), '12월 매수 쉼', { cand: wrap(mBase, (a, ym) => (bm(ym) === 12 ? [] : a)) }); }
    add(S('22 금리차'), '장단기 금리차가 역전(10년−2년<0)된 달은 신규 매수 쉼', { cand: candOf(mBase), o: { buyBlock: (k, ym) => { const v = num(mc(ym).t10y2y); return v != null && v < 0; } } });
    add(S('23 VIX'), 'VIX 30 이상인 달은 신규 매수 쉼', { cand: candOf(mBase), o: { buyBlock: (k, ym) => { const v = num(mc(ym).vix); return v != null && v >= 30; } } });
    add(S('23 VIX'), 'VIX 30 이상인 달에만 신규 매수', { cand: candOf(mBase), o: { buyBlock: (k, ym) => { const v = num(mc(ym).vix); return !(v != null && v >= 30); } } });
    add(S('24 금리 상승기'), '국채10년 금리 오르는 중이면 신규 매수 쉼', { cand: candOf(mBase), o: { buyBlock: k => rateJ(k - 1) === true } });
    add(S('24 금리 상승기'), '국채10년 금리 오르는 중이면 2종목만', { cand: candOf(mBase), o: { nFn: ym => (rateJ(mi(ym)) === true ? 2 : 4) } });
  }

  // ═════ 묶음 2: 순위 (점수 대신·함께)
  if (on(2)) {
    const S = n => `2-${n}`;
    const j0 = e => mi(e.r.ym), o0 = e => px(e.r.y);
    const mom = n => e => retN(o0(e), j0(e), n);
    add(S('26 점수 하위(대조)'), '점수 낮은 순 4종목', { cand: sortBy(mBase, e => e.s, -1) });
    [12, 6, 3].forEach(n => { add(S('27 모멘텀'), `${n}개월 수익률 큰 순`, { cand: sortBy(mBase, mom(n), 1) }); add(S('27 모멘텀'), `${n}개월 수익률 작은 순(대조)`, { cand: sortBy(mBase, mom(n), -1) }); });
    add(S('29 변동성'), '12개월 변동성 작은 순', { cand: sortBy(mBase, e => e.r.x[X.volat12], -1) });
    add(S('29 변동성'), '12개월 변동성 큰 순(대조)', { cand: sortBy(mBase, e => e.r.x[X.volat12], 1) });
    const capEst = e => { const cap = CAP.get(e.r.y), o = o0(e), cl = o.m.get(j0(e)); return cap > 0 && cl > 0 && o.lastC > 0 ? cap * cl / o.lastC : null; };
    add(S('30 시총'), '그 시점 시총 큰 순(추정)', { cand: sortBy(mBase, capEst, 1) });
    add(S('30 시총'), '그 시점 시총 작은 순(추정)', { cand: sortBy(mBase, capEst, -1) });
    add(S('31 확인까지 걸린 기간'), '확인까지 짧게 걸린 순', { cand: sortBy(mBase, e => e.wait, -1) });
    add(S('31 확인까지 걸린 기간'), '확인까지 오래 걸린 순', { cand: sortBy(mBase, e => e.wait, 1) });
    add(S('32 10이평에 가까운 순'), '확인 달 종가가 10이평에 가까운 순', { cand: sortBy(mBase, e => { const o = o0(e), j = j0(e), ma = maAtN(o, j, 10), cl = o.m.get(j); return ma && cl ? Math.abs(cl / ma - 1) : null; }, -1) });
    add(S('33 52주 고점'), '12개월 고점에 가까운 순', { cand: sortBy(mBase, e => { const o = o0(e), j = j0(e); let h = 0; for (let i = j - 11; i <= j; i++) { const v = o.hi.get(i) || o.m.get(i); if (v > h) h = v; } const cl = o.m.get(j); return h && cl ? cl / h : null; }, 1) });
    add(S('34 거래대금 증가'), '확인 달 거래대금이 평소보다 많이 늘어난 순', { cand: sortBy(mBase, e => { const o = o0(e), j = j0(e), t = turnAt(o, j), a = avgTurn(o, j, 12); return t && a ? t / a : null; }, 1) });
    add(S('37 정배열 간격'), '5이평÷20이평 간격이 큰 순', { cand: sortBy(mBase, e => { const o = o0(e), j = j0(e), a = maAtN(o, j, 5), d = maAtN(o, j, 20); return a && d ? a / d - 1 : null; }, 1) });
    add(S('35 점수+모멘텀 섞기'), '점수 순위와 12개월 모멘텀 순위의 평균', { cand: wrap(mBase, a => {
      const rk = f => { const r = new Map(), s = [...a].sort((x, y) => (f(y) ?? -1e18) - (f(x) ?? -1e18)); s.forEach((e, i) => r.set(e, i)); return r; };
      const r1 = rk(e => e.s), r2 = rk(mom(12));
      return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); }) });
    { const allS = []; mBase.forEach(a => a.forEach(e => allS.push(e.s)));
      [['0점(예상 수익 0) 이상', 0], ['하위 25% 제외', pctl(allS, 0.25)], ['상위 50%만', pctl(allS, 0.5)], ['상위 25%만', pctl(allS, 0.75)]].forEach(([nm, th]) =>
        add(S('36 점수 문턱'), `점수 ${nm}만 사고 나머지는 현금`, { cand: wrap(mBase, a => a.filter(e => e.s >= th)) })); }
  }

  const trainFiltered = (pred, hz) => Y => {                                  // data.js trainSet과 같은 시점 규칙(Y년 1월 1일에 알던 정답만). hz: 정답을 hz개월 뒤 수익으로 고정
    const cut = (Y - 1) * 12 + 12, out = [];
    for (const r of ALL) {
      const e = cut - (Math.floor(r.ym / 100) * 12 + r.ym % 100); if (e < 1) continue;
      if (pred && !pred(r, cut)) continue;
      let t = null;
      if (hz) { const q = MK.indexOf(hz); if (e >= hz && r.mk[q] !== null) t = r.mk[q]; }
      else if (r.exoff !== null && r.exoff <= e) t = r.t;
      else if (e >= 12) { for (let q = MK.length - 1; q >= 0; q--) if (MK[q] <= e && r.mk[q] !== null) { t = r.mk[q]; break; } }
      if (t !== null) out.push({ ym: r.ym, x: r.x, t, y: r.y });
    }
    return out;
  };

  // ═════ 묶음 3: 점수 모델 (학습 방식 바꾸기) — 해마다 그 전까지 알던 것만으로 다시 학습
  if (on(3)) {
    const S = n => `3-${n}`;
    const alt = (name, opts, ck) => {
      const m2 = rescore(opts), old = scored[kA]; scored[kA] = m2;
      let pm; try { pm = mk({ ck }); } finally { scored[kA] = old; }
      add(S('모델'), name, { cand: candOf(pm) });
    };
    [5, 3].forEach(y => alt(`38 최근 ${y}년 신호에 가중치 2배로 학습`, { recentDup: y }, 'rd' + y));
    [6, 12, 24].forEach(h => alt(`39 정답을 ${h}개월 뒤 수익으로 고정해 학습`, { trainFn: trainFiltered(null, h) }, 'hz' + h));
    [10, 15].forEach(n => alt(`40 기여가 큰 지표 ${n}개만 쓰기`, { topCols: n }, 'tc' + n));
    { const candKey = new Map(); mBase.forEach(a => a.forEach(e => candKey.set(e.r.y + '|' + e.sym, e.cj)));
      alt('43 확인 매수 후보가 된 신호만으로 학습', { trainFn: trainFiltered((r, cut) => { const cj = candKey.get(r.y + '|' + r.ym); return cj !== undefined && cj <= cut; }) }, 'cd'); }
  }

  // ═════ 묶음 4: 비중·구성
  if (on(4)) {
    const S = n => `4-${n}`, cm = candOf(mBase);
    add(S('44 변동성 낮은 종목에 더'), '비중 ∝ 1/변동성(12개월)', { cand: cm, o: { wFn: r => 1 / Math.max(0.03, r.x[X.volat12] || 0.1) } });
    add(S('44 변동성 낮은 종목에 더'), '비중 ∝ 1/√변동성', { cand: cm, o: { wFn: r => 1 / Math.sqrt(Math.max(0.03, r.x[X.volat12] || 0.1)) } });
    add(S('45 분할 매수'), '첫 달 절반, 산 달 말에도 10이평 위면 나머지 절반', { cand: cm, o: { firstFrac: 0.5 } });
    [[2, 6], [3, 5], [2, 8], [4, 8]].forEach(([a, b]) => add(S('46 후보 수에 따라 종목 수'), `후보 수대로 ${a}~${b}종목`, { cand: cm, o: { nFn: (ym, list) => Math.max(a, Math.min(b, list.length)) } }));
    [0.15, 0.2, 0.3].forEach(cap => add(S('47 한 종목 비중 한도'), `한 종목이 전체 자산의 ${cap * 100}%를 넘으면 넘는 만큼 판매(매월)`, { cand: cm, o: { trim: { months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], cap } } }));
    add(S('48 리밸런싱'), '12월 말마다 보유 평균보다 큰 종목을 평균으로 줄임', { cand: cm, o: { trim: { months: [12], over: 0 } } });
    add(S('48 리밸런싱'), '분기 말마다 보유 평균의 1.5배를 넘으면 줄임', { cand: cm, o: { trim: { months: [3, 6, 9, 12], over: 0.5 } } });
    add(S('50 시장 비중 한도'), '한 시장이 보유의 80%를 넘으면 그 시장 신규 매수 쉼', { cand: cm, o: { mktCap: 0.8 } });
    add(S('50 시장 비중 한도'), '한 시장이 보유의 65%를 넘으면 그 시장 신규 매수 쉼', { cand: cm, o: { mktCap: 0.65 } });
  }

  // ═════ 묶음 5: 매도
  if (on(5)) {
    const S = n => `5-${n}`, cm = candOf(mBase);
    const R = (extra, nm) => ({ ...rule10, ...extra, rateName: nm || rule10.rateName });
    // (정정) 예전 "이탈 즉시" 시험은 유예 0 = 10이평 이탈 때 안 파는 상태였을 수 있어 유예 1달 = 즉시로 다시 넣음
    [[1, true, '이탈 즉시'], [1, false, '이탈 즉시(금리 판단 없음)'], [2, false, '유예 2달(금리 판단 없음)'], [3, true, '유예 3달+금리'], [4, true, '유예 4달+금리']].forEach(([g, rt, nm]) => {
      const rule = { tp: 2, grace: g, rate: rt, ...(rt ? { rateFn: chg('dgs10', 6) } : {}), rateName: rt ? '국채10년 6개월' : '금리 없음' };
      addPool(S('00 유예 달 수(정정 재시험)'), `익절 2배 · ${nm}`, { ck: 'g' + g + rt }, {}, rule);
    });
    [[6, 0], [12, 0], [12, 0.1], [24, 0.1], [24, 0.3]].forEach(([T, th]) => add(S('51 시간 손절'), `${T}개월이 지나도 수익이 ${th * 100}% 미만이면 판매`, { cand: cm, o: { exitFn: (h, k) => ((k - h.buyK >= T && h.last / h.buyPx - 1 < th) ? 'time' : null) } }));
    [24, 36, 60].forEach(T => add(S('52 최대 보유 기간'), `최대 ${T}개월 보유`, { cand: cm, o: { exitFn: (h, k) => (k - h.buyK >= T ? 'maxhold' : null) } }));
    [0.2, 0.3, 0.4].forEach(x => add(S('53 고점 대비 하락'), `보유 중 고점(월말 종가)에서 −${x * 100}%면 판매`, { cand: cm, o: { exitFn: h => (h.last <= h.peak * (1 - x) ? 'ddstop' : null) } }));
    [2, 3].forEach(X0 => add(S('54 부분 익절'), `${X0}배 도달 때 절반 판매, 나머지는 트레일`, { cand: cm, o: { exitFn: (h, k, cx) => { const ma = ma10(h.px, k); if (!h.half && ma && h.last >= X0 * ma) { h.half = true; cx.part(0.5, 'tp-half'); } return null; } } }));
    [20, 5].forEach(n => addPool(S('55 판매 기준 이평'), `진입은 10이평, 판매 기준은 ${n}이평`, { ck: 'ex' + n }, { o: { exitMaN: n } }, R({ exitMaN: n }, '국채10년 6개월')));
    [0.03, 0.05, 0.1].forEach(b => addPool(S('56 이탈 완충'), `10이평 × ${(1 - b).toFixed(2)} 아래로 내려와야 이탈로 봄`, { ck: 'bf' + b }, { o: { exitBuf: b } }, R({ exitBuf: b }, '국채10년 6개월')));
    [1, 0.5].forEach(th => add(S('57 이긴 종목은 20이평'), `수익 +${th * 100}% 넘은 종목은 판매 기준을 20이평으로`, { cand: cm, o: { exitMaFn: (h, k) => (h.last / h.buyPx - 1 >= th ? maAtN(h.px, k, 20) : ma10(h.px, k)) } }));
    add(S('58 이익·손실 따라 유예'), '손실 중인 종목은 유예 없이 즉시 판매', { cand: cm, o: { graceN2: h => (h.last < h.buyPx ? 1 : undefined) } });
    add(S('58 이익·손실 따라 유예'), '이익 중인 종목은 유예 없이 즉시 판매', { cand: cm, o: { graceN2: h => (h.last >= h.buyPx ? 1 : undefined) } });
    add(S('59 2배 뒤 5이평'), '2배 도달 뒤에는 5이평 이탈 때 판매', { cand: cm, o: { exitFn: (h, k) => { if (!h.t2x) { const ma = ma10(h.px, k); if (ma && h.last >= 2 * ma) h.t2x = true; } if (h.t2x) { const m5 = maAtN(h.px, k, 5); if (m5 && h.last < m5) return 'tp5'; } return null; } } });
    { const macro = {
        'VIX 25 이상': k => { const v = num(mc(ymOf(k)).vix); return v == null ? null : v >= 25; },
        'VIX 30 이상': k => { const v = num(mc(ymOf(k)).vix); return v == null ? null : v >= 30; },
        '하이일드 스프레드 6개월 전보다 큼': k => { const a = num(mc(ymOf(k)).hy), b = num(mc(ymOf(k - 6)).hy); return a == null || b == null ? null : a > b; },
        '달러 강세(12개월 변화 > 0)': k => { const v = num(mc(ymOf(k)).usd_chg12); return v == null ? null : v > 0; },
        '장단기 금리차 역전': k => { const v = num(mc(ymOf(k)).t10y2y); return v == null ? null : v < 0; } };
      Object.entries(macro).forEach(([nm, fn]) => {
        addPool(S('60 금리 대신 다른 신호'), `국채금리 대신 [${nm}]이면 즉시 판매`, { ck: 'mr' + nm }, {}, { tp: 2, grace: 2, rate: true, rateFn: fn, rateName: '대체:' + nm });
        const un = k => { const a = rateJ(k), b = fn(k); return (a === true || b === true) ? true : (a == null && b == null ? null : false); };
        addPool(S('60 금리 대신 다른 신호'), `국채금리 또는 [${nm}]이면 즉시 판매`, { ck: 'mu' + nm }, {}, { tp: 2, grace: 2, rate: true, rateFn: un, rateName: '합침:' + nm });
      }); }
    add(S('61 지수가 약할 때'), '그 시장 지수가 10이평 아래면 유예 없이 즉시 판매', { cand: cm, o: { graceN2: (h, k) => (idxBelow(isKR(h.y) ? 'ks' : 'sp', k) === true ? 1 : undefined) } });
    [6, 12].forEach(n => add(S('62 재매수 금지'), `판 뒤 ${n}개월은 같은 종목 재매수 금지`, { cand: cm, o: { banMonths: n } }));
    addPool(S('63 재매수 허용'), '팔린 뒤 조건을 다시 채우면 같은 돌파 종목도 다시 삼', { ck: 'rb', rebuy: true });
    add(S('64 세금 늦추기'), '11월 말 판매될 미국 이익 종목은 12월로 미룸(결제가 1월이라 세금이 한 해 늦어짐)', { cand: cm, o: { taxDefer: true } });
  }

  // ═════ 묶음 6: 자금·비용·세금
  if (on(6)) {
    const S = n => `6-${n}`, cm = candOf(mBase);
    const Cx = f => { const x = JSON.parse(JSON.stringify(C1)); f(x); return x; };
    [100000, 500000, 3000000, 10000000].forEach(d => add(S('65 월 입금액'), `월 불입금 ${d / 10000}만원(정수 주 영향)`, { cand: cm, dep: d }));
    [1e8, 1e9].forEach(L => add(S('66 거치식'), `첫 달 ${L / 1e8}억원 한 번에, 추가 입금 없음`, { cand: cm, dep: 0, o: { lump: L } }));
    [3, 6].forEach(n => add(S('67 입금 주기'), `${n}개월마다 ${n}배 입금`, { cand: cm, o: { depEvery: n } }));
    add(S('68 남는 현금 굴리기'), '남는 현금을 S&P500(원화 환산)에 넣어 둠', { cand: cm, o: { cashRetFn: k => { const a = idxAt('sp', k), b = idxAt('sp', k - 1); return a && b ? (a * fx(k)) / (b * fx(k - 1)) - 1 : 0; } } });
    add(S('68 남는 현금 굴리기'), '남는 현금을 코스피에 넣어 둠', { cand: cm, o: { cashRetFn: k => { const a = idxAt('ks', k), b = idxAt('ks', k - 1); return a && b ? a / b - 1 : 0; } } });
    [0.1, 0.2].forEach(x => add(S('69 현금 유지'), `항상 현금 ${x * 100}% 남기고 삼`, { cand: cm, o: { cashKeep: x } }));
    [2, 3, 5, 10].forEach(m => add(S('70 비용 배수'), `수수료·환전 비용 ${m}배`, { cand: cm, C: Cx(x => { x.us.commission *= m; x.us.fx_spread *= m; x.kr.commission *= m; }) }));
    add(S('71 환율 효과'), '환율을 시작 시점으로 고정(달러 기준 성과에 가까움)', { cand: cm, o: { fxFlat: true } });
    add(S('72 금투세 가정'), '국내 주식 이익에도 22%(공제 5천만원)', { cand: cm, o: { krGainTax: { rate: 0.22, exempt: 50000000 } } });
    add(S('72 금투세 가정'), '국내 주식 이익에도 22%(공제 250만원)', { cand: cm, o: { krGainTax: { rate: 0.22, exempt: 2500000 } } });
    add(S('72 금투세 가정'), '국내 주식 이익에도 22%(공제 없음)', { cand: cm, o: { krGainTax: { rate: 0.22, exempt: 0 } } });
    add(S('73 양도세 공제'), '미국 양도세 공제 500만원(부부 분산)', { cand: cm, C: Cx(x => { x.us.cg_exemption_krw = 5000000; }) });
    add(S('73 양도세 공제'), '미국 양도세 공제 750만원(3인 분산)', { cand: cm, C: Cx(x => { x.us.cg_exemption_krw = 7500000; }) });
    const dv = { divFn: divOf, divTaxUS: 0.15, divTaxKR: 0.154, divSkipBuy: true };
    add(S('74 배당 포함 재확인'), '배당을 빼고(기준에는 세후 배당이 들어 있음)', { cand: cm, o: { divFn: null } });
    [[0, 2], [3, 2], [2, 1], [2, 3]].forEach(([tp, g]) => { const rule = { tp, grace: g, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월' };
      addPool(S('74 배당 포함 재확인'), `배당(세후) + 익절 ${tp ? tp + '배' : '없음'} · 유예 ${g}달`, { ck: 'dv' + tp + g }, { o: dv }, rule); });
  }

  // ═════ 묶음 7: 체결·시점
  if (on(7)) {
    const S = n => `7-${n}`, cm = candOf(mBase);
    add(S('75 첫날 시가'), '구매를 첫날 종가 대신 시가에', { cand: cm, o: { fdOpen: true } });
    add(S('76 판매 시점'), '판매를 다음 달 첫날 종가에(월말 대신)', { cand: cm, o: { sellDelay: 1, sellFd: true } });
    add(S('78 판매 시점'), '판매를 한 달 늦게(다음 달 말)', { cand: cm, o: { sellDelay: 1 } });
    [1, 2].forEach(n => add(S('77 구매 시점'), `구매를 ${n}달 늦게(신호가 얼마나 오래 유효한가)`, { cand: cm, o: { buyDelay: n } }));
    [0.05, 0.1].forEach(p => [1, 2].forEach(sd => add(S('82 주문 실패'), `확률 ${p * 100}%로 주문 실패 → 다음 순위(무작위 ${sd})`, { cand: cm, o: { failP: p, failSeed: sd } })));
    [[1 / 12, '1/12'], [1 / 6, '1/6']].forEach(([p, nm]) => [1, 2].forEach(sd => add(S('83 한 달 놓침'), `무작위 ${nm}의 달에 구매를 통째로 건너뜀(무작위 ${sd})`, { cand: cm, o: { buyBlock: k => hash01('sk|' + k + '|' + sd) < p } })));
  }

  // ═════ 묶음 8: 종목 범위
  if (on(8)) {
    const S = n => `8-${n}`;
    const nameOf = r => CO_NAME.get(r.y) || '';
    const allT = []; byYm.forEach(a => a.forEach(x => { const t = x.r.x[TURN]; if (Number.isFinite(t)) allT.push(t); }));
    [[0.1, 10], [0.25, 25], [0.5, 50], [0.75, 75]].forEach(([p, lab]) => { const th = pctl(allT, p); add(S('84 91 유동성·범위 크기'), `거래대금(turn) 하위 ${lab}% 제외 = 더 좁은(큰) 종목군`, { cand: wrap(mBase, a => a.filter(e => !(e.r.x[TURN] < th))) }); });
    { const t1 = pctl(allT, 1 / 3), t2 = pctl(allT, 2 / 3);
      add(S('92 규모별'), '거래대금 하위 1/3 종목만(소형에 가까움)', { cand: wrap(mBase, a => a.filter(e => e.r.x[TURN] < t1)) });
      add(S('92 규모별'), '거래대금 중간 1/3 종목만', { cand: wrap(mBase, a => a.filter(e => e.r.x[TURN] >= t1 && e.r.x[TURN] < t2)) });
      add(S('92 규모별'), '거래대금 상위 1/3 종목만(대형에 가까움)', { cand: wrap(mBase, a => a.filter(e => e.r.x[TURN] >= t2)) }); }
    add(S('85 시장'), '코스닥 제외(코스피+미국)', { cand: wrap(mBase, a => a.filter(e => !/\.KQ$/.test(e.r.y))) });
    add(S('85 시장'), '코스피만(미국·코스닥 제외)', { cand: wrap(mBase, a => a.filter(e => /\.KS$/.test(e.r.y))) });
    add(S('85 시장'), '코스닥만', { cand: wrap(mBase, a => a.filter(e => /\.KQ$/.test(e.r.y))) });
    add(S('85 시장'), '미국만', { cand: wrap(mBase, a => a.filter(e => !isKR(e.r.y))) });
    add(S('87 우선주'), '우선주 제외', { cand: wrap(mBase, a => a.filter(e => !(isKR(e.r.y) ? /(우|우B|우C|2우B|3우B)$/.test(nameOf(e.r)) : /Preferred|Pfd/i.test(nameOf(e.r))))) });
    add(S('88 ADR'), 'ADR(미국 상장 외국 기업) 제외', { cand: wrap(mBase, a => a.filter(e => !/ADR|ADS/.test(nameOf(e.r)))) });
    add(S('89 비싼 주식'), '1주 가격이 100만원 이상인 종목 제외', { cand: candOf(mBase), o: { skipFn: (r, o, p, k) => p * (r.x[US] === 1 ? fx(k) : 1) >= 1e6 } });
    [36, 60].forEach(L => add(S('90 상장 기간'), `월봉이 ${L}개월 이상 있는 종목만`, { cand: candOf(mBase), o: { skipFn: (r, o, p, k) => !o.m.has(k - L) } }));
  }

  // ═════ 묶음 9: 검증 (규칙은 그대로, 결과를 믿어도 되는지)
  if (on(9)) {
    const S = n => `9-${n}`, cm = candOf(mBase);
    [0.01, 0.02, 0.05].forEach(p => [1, 2].forEach(sd => add(S('93 생존 편향 가정'), `거래의 ${p * 100}%가 36개월 안에 상장폐지(가치 0)된다고 가정(무작위 ${sd})`, { cand: cm, o: { delistP: p, delistSeed: sd } })));
    posts.push(() => post9());
  }

  // ═════ 묶음 10: 다른 전략과 비교
  if (on(10)) {
    const S = n => `10-${n}`, U = { members: k => universe().members(k) };           // 범위 목록은 처음 쓸 때 읽음(약 10~30초)
    const mkX = s => { const x = new Array(F.length).fill(0); x[US] = s.grp === 'US' ? 1 : 0; x[ETF] = s.etf ? 1 : 0; x[TURN] = 8; return x; };
    const memCache = new Map(), members = k => { if (!memCache.has(k)) memCache.set(k, U.members(k)); return memCache.get(k); };
    const momCand = (n, keep) => ym => {                                          // ym(YYYYMM) 월말 기준: 그달 시총 상위 범위 안 종목을 n개월 수익률 큰 순으로
      const k = mi(ym), out = [];
      for (const s of members(k)) {
        const a = s.cl.get(k), b = s.cl.get(k - n); if (!(a > 0 && b > 0)) continue;
        const r = a / b - 1; if (keep && !keep(s, r, k)) continue;
        out.push({ r: { y: s.y, ym, exoff: null, x: mkX(s) }, s: r });
      }
      out.sort((x, y) => y.s - x.s); return out.slice(0, 40);
    };
    const oneMonth = { exitFn: () => 'rebal' };
    add(S('105 단순 모멘텀'), '매달 12개월 수익률 상위 4, 한 달 보유 후 다시 고름', { cand: momCand(12), rule: {}, o: oneMonth });
    add(S('105 단순 모멘텀'), '매달 6개월 수익률 상위 4, 한 달 보유', { cand: momCand(6), rule: {}, o: oneMonth });
    add(S('106 듀얼 모멘텀'), '12개월 수익률이 0 넘고 그 시장 지수도 12개월 플러스인 종목 중 상위 4, 한 달 보유', { cand: momCand(12, (s, r, k) => { if (!(r > 0)) return false; const key = s.grp === 'US' ? 'sp' : 'ks', a = idxAt(key, k), b = idxAt(key, k - 12); return !!(a && b && a > b); }), rule: {}, o: oneMonth });
    posts.push(() => post10(U, members));
  }

  // ═════ 묶음 11: 조합·일관성 점검 — 묶음 1~10에서 앞·뒤·낙폭이 같이 좋아 보인 것들을 합쳐 보고, 해마다 이겼는지(15년 중 몇 해) 확인
  if (on(11)) {
    const S = n => `11-${n}`;
    const up2 = ({ o, j }) => o.m.get(j) > o.m.get(j - 1);
    const ruleMa5 = { ...rule10, exitMaN: 5 };
    const dd20 = { exitFn: h => (h.last <= h.peak * 0.8 ? 'ddstop' : null) };
    const spCash = { cashRetFn: k => { const a = idxAt('sp', k), b = idxAt('sp', k - 1); return a && b ? (a * fx(k)) / (b * fx(k - 1)) - 1 : 0; } };
    const nUp = { nFn: ym => (rateJ(mi(ym)) === true ? 2 : 4) };
    const mUp = mk({ ck: 'c_up2', cond: up2 }), mUp5 = mk({ ck: 'c_up2m5', cond: up2 }, ruleMa5), mM5 = mk({ ck: 'c_m5' }, ruleMa5);
    add(S('단독'), '단독 ① 확인 때까지 2개월 연속 상승', { cand: candOf(mUp) });
    add(S('단독'), '단독 ② 보유 중 고점에서 −20%면 판매', { cand: candOf(mBase), o: dd20 });
    add(S('단독'), '단독 ③ 판매 기준을 5이평으로', { cand: candOf(mM5), rule: ruleMa5, o: { exitMaN: 5 } });
    add(S('단독'), '단독 ④ 국채금리 오르는 중이면 2종목만', { cand: candOf(mBase), o: nUp });
    add(S('단독'), '단독 ⑤ 남는 현금을 S&P500에(운용 방식)', { cand: candOf(mBase), o: spCash });
    add(S('단독'), '단독 ⑥ 윗꼬리 20% 초과 돌파 제외', { cand: candOf(mk({ ck: 'uw0.2', sig: r => !(r.x[X.upwick] > 0.2) })) });
    add(S('조합'), '①+② 연속 상승 + 고점 −20% 판매', { cand: candOf(mUp), o: dd20 });
    add(S('조합'), '①+③ 연속 상승 + 5이평 판매', { cand: candOf(mUp5), rule: ruleMa5, o: { exitMaN: 5 } });
    add(S('조합'), '①+④ 연속 상승 + 금리 오르면 2종목', { cand: candOf(mUp), o: nUp });
    add(S('조합'), '①+②+③ 연속 상승 + 고점 −20% + 5이평', { cand: candOf(mUp5), rule: ruleMa5, o: { ...dd20, exitMaN: 5 } });
    add(S('조합'), '①+② + 남는 현금 S&P500', { cand: candOf(mUp), o: { ...dd20, ...spCash } });
    add(S('조합'), '①+⑥ 연속 상승 + 윗꼬리 20% 제외', { cand: candOf(mk({ ck: 'c_up2uw', cond: up2, sig: r => !(r.x[X.upwick] > 0.2) })) });
    add(S('조합'), '①+②+④ 연속 상승 + 고점 −20% + 금리 오르면 2종목', { cand: candOf(mUp), o: { ...dd20, ...nUp } });
    posts.push(() => post11());
  }

  // ═════ 묶음 12: 판매 기준 이평 파고들기 — PC 결과에서 "판매 기준을 5이평으로"(③)가 크게 좋아져서 길이·유예·익절·비용·거래 횟수·해마다 일관성을 같이 봄
  if (on(12)) {
    const S = n => `12-${n}`;
    const Cx = f => { const x = JSON.parse(JSON.stringify(C1)); f(x); return x; };
    const dd20 = { exitFn: h => (h.last <= h.peak * 0.8 ? 'ddstop' : null) };
    const spCash = { cashRetFn: k => { const a = idxAt('sp', k), b = idxAt('sp', k - 1); return a && b ? (a * fx(k)) / (b * fx(k - 1)) - 1 : 0; } };
    const up2 = ({ o, j }) => o.m.get(j) > o.m.get(j - 1);
    // 판매 기준 이평 N · 유예 g달 · 금리 판단 rt · 익절 tp(0=없음) · 이탈 완충 buf — 후보 풀의 가상 포지션도 같은 규칙(rule)으로 팔리게 함
    const mkRule = (N, g, rt, tp, buf) => ({ tp, grace: g, rate: rt, ...(rt ? { rateFn: chg('dgs10', 6) } : {}), rateName: rt ? '국채10년 6개월' : '금리 없음', exitMaN: N, ...(buf ? { exitBuf: buf } : {}) });
    const addM = (sec, name, N, g, rt, tp, buf, extra = {}, q = {}) => {
      const rule = mkRule(N, g, rt, tp, buf), o = { exitMaN: N, ...(buf ? { exitBuf: buf } : {}), ...(extra.o || {}) };
      const m = mk({ ck: `m${N}g${g}r${rt ? 1 : 0}t${tp}b${buf || 0}${q.ck || ''}`, ...q }, rule);
      add(S(sec), name, { cand: candOf(m), rule, ...extra, o });
    };
    [3, 4, 5, 6, 7, 8, 9, 12, 15].forEach(N => addM('A 판매 기준 이평 길이(유예 2달+금리, 익절 2배)', `판매 기준 ${N}이평`, N, 2, true, 2));
    [[1, '즉시'], [2, '유예 2달(지금)'], [3, '유예 3달'], [4, '유예 4달']].forEach(([g, nm]) => addM('B 5이평 × 유예', `5이평 · ${nm}+금리`, 5, g, true, 2));
    addM('B 5이평 × 유예', '5이평 · 유예 2달(금리 판단 없음)', 5, 2, false, 2);
    [[0, '익절 없음'], [3, '익절 3배']].forEach(([tp, nm]) => addM('C 5이평 × 익절', `5이평 · 유예 2달+금리 · ${nm}`, 5, 2, true, tp));
    [2, 3, 5].forEach(m => addM('D 5이평 × 비용', `5이평 · 수수료·환전 ${m}배`, 5, 2, true, 2, 0, { C: Cx(x => { x.us.commission *= m; x.us.fx_spread *= m; x.kr.commission *= m; }) }));
    addM('E 5이평 × 이탈 완충', '5이평 × 0.97 아래로 내려와야 이탈', 5, 2, true, 2, 0.03);
    addM('F 5이평 × 다른 변경', '5이평 + 보유 고점 −20% 판매', 5, 2, true, 2, 0, { o: dd20 });
    addM('F 5이평 × 다른 변경', '5이평 + 남는 현금 S&P500', 5, 2, true, 2, 0, { o: spCash });
    addM('F 5이평 × 다른 변경', '5이평 + 확인 때까지 2개월 연속 상승(①)', 5, 2, true, 2, 0, {}, { cond: up2, ck: 'u2' });
    addM('F 5이평 × 다른 변경', '5이평 + ①+고점 −20% + 남는 현금 S&P500', 5, 2, true, 2, 0, { o: { ...dd20, ...spCash } }, { cond: up2, ck: 'u2' });
    // 이익 난 종목만 5이평으로(손실 종목은 10이평) / 손실 종목만 5이평으로 — 어디서 이득이 나는지
    { const rule = mkRule(10, 2, true, 2);
      add(S('G 5이평을 쓰는 종목'), '이익 난 종목만 5이평 판매(손실 종목은 10이평)', { cand: candOf(mBase), rule, o: { exitMaFn: (h, k) => (h.last >= h.buyPx ? maAtN(h.px, k, 5) : ma10(h.px, k)) } });
      add(S('G 5이평을 쓰는 종목'), '손실 난 종목만 5이평 판매(이익 종목은 10이평)', { cand: candOf(mBase), rule, o: { exitMaFn: (h, k) => (h.last < h.buyPx ? maAtN(h.px, k, 5) : ma10(h.px, k)) } });
      add(S('G 5이평을 쓰는 종목'), '미국 종목만 5이평 판매(한국은 10이평)', { cand: candOf(mBase), rule, o: { exitMaFn: (h, k) => (!isKR(h.y) ? maAtN(h.px, k, 5) : ma10(h.px, k)) } });
      add(S('G 5이평을 쓰는 종목'), '한국 종목만 5이평 판매(미국은 10이평)', { cand: candOf(mBase), rule, o: { exitMaFn: (h, k) => (isKR(h.y) ? maAtN(h.px, k, 5) : ma10(h.px, k)) } }); }
    posts.push(() => post12());
  }


  // ═════ 묶음 13: 판매 규칙 2 — 5이평(③)을 여러 방향에서 흔들어 봄: 시장별 길이·두 이평 조합·금리 기간·익절·종목 수·문턱·재매수·손절·현금 굴리기·순위·타이밍·시장·무작위 순위
  if (on(13)) {
    const S = n => `13-${n}`;
    const dd = p => ({ exitFn: h => (h.last <= h.peak * (1 - p) ? 'ddstop' : null) });
    const cashIdx = key => ({ cashRetFn: k => { const a = idxAt(key, k), b = idxAt(key, k - 1); return a && b ? (a * (key === 'sp' || key === 'nq' ? fx(k) : 1)) / (b * (key === 'sp' || key === 'nq' ? fx(k - 1) : 1)) - 1 : 0; } });
    const cashMix = { cashRetFn: k => { const f = key => { const a = idxAt(key, k), b = idxAt(key, k - 1); return a && b ? (a * (key === 'sp' ? fx(k) : 1)) / (b * (key === 'sp' ? fx(k - 1) : 1)) - 1 : 0; }; return (f('sp') + f('ks')) / 2; } };
    const mkRule = (N, g, rt, tp, buf, months) => ({ tp, grace: g, rate: rt, ...(rt ? { rateFn: chg('dgs10', months || 6) } : {}), rateName: rt ? `국채10년 ${months || 6}개월` : '금리 없음', exitMaN: N, ...(buf ? { exitBuf: buf } : {}) });
    const cache = {};
    const PL = (key, rule, q = {}) => (cache[key] = cache[key] || mk({ ck: key, ...q }, rule));
    const r5 = mkRule(5, 2, true, 2);
    const m5 = PL('x5', r5);                                                  // 5이평으로 팔리는 가상 포지션을 쓰는 후보 풀
    const A = (sec, name, cand, rule, o = {}, extra = {}) => add(S(sec), name, { cand, rule, o, ...extra });
    const R5 = (sec, name, o = {}, extra = {}) => A(sec, name, candOf(m5), r5, { exitMaN: 5, ...o }, extra);      // 5이평 기준에 o만 바꿈
    const R10 = (sec, name, o = {}, extra = {}) => A(sec, name, candOf(mBase), rule10, o, extra);                  // 지금(10이평) 기준에 o만 바꿈
    const U = (sec, name, krN, usN, poolRule) => A(sec, name, candOf(poolRule ? m5 : mBase), poolRule ? r5 : rule10, { exitMaFn: (h, k) => maAtN(h.px, k, isKR(h.y) ? krN : usN) });
    R5('기준', '5이평 · 12묶음과 같은 규칙(재현 확인)');
    // A 시장별 길이: 한국 n이평 × 미국 n이평(후보 풀은 지금 10이평 가상 포지션, 12묶음 G와 같은 방식)
    [4, 5, 6, 7].forEach(kr => [10, 7, 5].forEach(us => { if (!(kr === 5 && us === 10)) U('A 시장별 이평 길이', `한국 ${kr}이평 · 미국 ${us}이평`, kr, us); }));
    U('A 시장별 이평 길이', '한국 5이평 · 미국 10이평(후보 풀도 5이평 가상 포지션)', 5, 10, true);
    // B 두 이평 조합: 둘 다 아래여야 이탈(min) / 하나만 아래여도 이탈(max) / 평균
    [[5, 10], [5, 20], [7, 15], [3, 10]].forEach(([a, b]) => {
      A('B 두 이평 조합', `${a}이평·${b}이평 둘 다 아래여야 이탈`, candOf(mBase), rule10, { exitMaFn: (h, k) => Math.min(maAtN(h.px, k, a), maAtN(h.px, k, b)) });
      A('B 두 이평 조합', `${a}이평·${b}이평 하나라도 아래면 이탈`, candOf(mBase), rule10, { exitMaFn: (h, k) => Math.max(maAtN(h.px, k, a), maAtN(h.px, k, b)) });
    });
    [[5, 10], [5, 20]].forEach(([a, b]) => A('B 두 이평 조합', `판매 기준 = ${a}이평·${b}이평의 평균`, candOf(mBase), rule10, { exitMaFn: (h, k) => (maAtN(h.px, k, a) + maAtN(h.px, k, b)) / 2 }));
    // C 금리 판단 기간(5이평)
    [3, 9, 12].forEach(mo => { const r = mkRule(5, 2, true, 2, 0, mo), m = PL('x5r' + mo, r); A('C 5이평 × 금리 기간', `5이평 · 국채10년 ${mo}개월 전보다 높으면 즉시`, candOf(m), r, { exitMaN: 5 }); });
    // D 익절 기준(5이평)
    [1.5, 2.5, 4].forEach(tp => { const r = mkRule(5, 2, true, tp), m = PL('x5t' + tp, r); A('D 5이평 × 익절', `5이평 · 익절 ${tp}배`, candOf(m), r, { exitMaN: 5 }); });
    // E 보유 종목 수
    [2, 3, 5, 6, 8].forEach(n => R5('E 5이평 × 종목 수', `5이평 · ${n}종목`, { nFn: () => n }));
    [3, 5, 6, 8].forEach(n => R10('E 5이평 × 종목 수', `지금 규칙 · ${n}종목`, { nFn: () => n }));
    // F 확인 문턱·정배열
    [0.05, 0.15, 0.2].forEach(t => { const m = PL('x5th' + t, r5, { thr: t }); A('F 5이평 × 확인 조건', `5이평 · 확인 문턱 +${t * 100}%`, candOf(m), r5, { exitMaN: 5 }); });
    { const m = PL('x5al0', r5, { alignFn: () => true }); A('F 5이평 × 확인 조건', '5이평 · 정배열 조건 없음', candOf(m), r5, { exitMaN: 5 }); }
    { const m = PL('x5al1', r5, { alignFn: (o, j) => { const a = maAtN(o, j, 5), b = maAtN(o, j, 10); return !!(a && b && a > b); } }); A('F 5이평 × 확인 조건', '5이평 · 정배열 5>10만', candOf(m), r5, { exitMaN: 5 }); }
    // G 재매수
    { const m = PL('x5rb', r5, { rebuy: true }); A('G 5이평 × 재매수', '5이평 · 팔린 뒤 조건 다시 채우면 같은 종목 재매수', candOf(m), r5, { exitMaN: 5 }); }
    { const m = PL('x5rb', r5, { rebuy: true }); A('G 5이평 × 재매수', '5이평 · 재매수 + 남는 현금 S&P500', candOf(m), r5, { exitMaN: 5, ...cashIdx('sp') }); }
    // H 손절(고점 대비)
    [0.15, 0.25, 0.3].forEach(p => R5('H 5이평 × 고점 대비 손절', `5이평 · 보유 고점 −${p * 100}% 판매`, dd(p)));
    // I 남는 현금 굴리기
    [6, 7].forEach(n => { const r = mkRule(n, 2, true, 2), m = PL('x' + n, r); A('I 남는 현금', `${n}이평 + 남는 현금 S&P500`, candOf(m), r, { exitMaN: n, ...cashIdx('sp') }); });
    [[0, '익절 없음'], [3, '익절 3배']].forEach(([tp, nm]) => { const r = mkRule(5, 2, true, tp), m = PL('x5t' + tp, r); A('I 남는 현금', `5이평 + 남는 현금 S&P500 · ${nm}`, candOf(m), r, { exitMaN: 5, ...cashIdx('sp') }); });
    R5('I 남는 현금', '5이평 + 남는 현금 나스닥100', cashIdx('nq'));
    R5('I 남는 현금', '5이평 + 남는 현금 코스피', cashIdx('ks'));
    R5('I 남는 현금', '5이평 + 남는 현금 S&P500·코스피 절반씩', cashMix);
    R5('I 남는 현금', '5이평 + 남는 현금 S&P500 + 고점 −25%', { ...cashIdx('sp'), ...dd(0.25) });
    R10('I 남는 현금', '지금 규칙 + 남는 현금 S&P500', cashIdx('sp'));
    R10('I 남는 현금', '지금 규칙 + 남는 현금 나스닥100', cashIdx('nq'));
    A('I 남는 현금', '한국 5이평(미국 10이평) + 남는 현금 S&P500', candOf(mBase), rule10, { exitMaFn: (h, k) => maAtN(h.px, k, isKR(h.y) ? 5 : 10), ...cashIdx('sp') });
    // J 후보 순위(5이평 풀)
    add(S('J 5이평 × 후보 순위'), '5이평 · 변동성(12개월) 낮은 순', { cand: sortBy(m5, e => -(e.r.x[X.volat12] ?? 9), 1), rule: r5, o: { exitMaN: 5 } });
    add(S('J 5이평 × 후보 순위'), '5이평 · 12개월 상승률 큰 순', { cand: sortBy(m5, e => e.r.x[X.ret12], 1), rule: r5, o: { exitMaN: 5 } });
    add(S('J 5이평 × 후보 순위'), '5이평 · 3개월 상승률 작은 순(눌림)', { cand: sortBy(m5, e => -(e.r.x[X.ret3] ?? 9), 1), rule: r5, o: { exitMaN: 5 } });
    add(S('J 5이평 × 후보 순위'), '5이평 · 점수 낮은 순(대조)', { cand: sortBy(m5, e => -e.s, 1), rule: r5, o: { exitMaN: 5 } });
    // K 타이밍·누락 내성
    R5('K 5이평 × 타이밍', '5이평 · 판매를 다음 달 첫날 종가에', { sellDelay: 1, sellFd: true });
    R5('K 5이평 × 타이밍', '5이평 · 판매를 한 달 늦게', { sellDelay: 1 });
    R5('K 5이평 × 타이밍', '5이평 · 구매를 한 달 늦게', { buyDelay: 1 });
    [1, 2].forEach(sd => { R5('K 5이평 × 달 건너뛰기', `5이평 · 무작위 1/6의 달 구매 건너뜀(${sd})`, { buyBlock: k => hash01('sk|' + k + '|' + sd) < 1 / 6 }); R10('K 5이평 × 달 건너뛰기', `지금 규칙 · 무작위 1/6의 달 구매 건너뜀(${sd})`, { buyBlock: k => hash01('sk|' + k + '|' + sd) < 1 / 6 }); });
    // L 시장·종류
    R5('L 5이평 × 시장', '5이평 · 한국 종목만 거래', { skipFn: r => !isKR(r.y) });
    R5('L 5이평 × 시장', '5이평 · 미국 종목만 거래', { skipFn: r => isKR(r.y) });
    R10('L 5이평 × 시장', '지금 규칙 · 한국 종목만 거래', { skipFn: r => !isKR(r.y) });
    R10('L 5이평 × 시장', '지금 규칙 · 미국 종목만 거래', { skipFn: r => isKR(r.y) });
    R5('L 5이평 × 시장', '5이평 · ETF 제외', { skipFn: r => r.x[ETF] === 1 });
    // M 점수가 5이평에서도 쓸모 있나: 후보 순위를 무작위로(씨앗 5개)
    [1, 2, 3, 4, 5].forEach(sd => { const rnd = m => wrap(m, a => [...a].sort((x, y) => hash01('rk|' + sd + '|' + x.r.y + x.r.ym) - hash01('rk|' + sd + '|' + y.r.y + y.r.ym)));
      add(S('M 무작위 순위'), `5이평 · 후보 순위 무작위(${sd})`, { cand: rnd(m5), rule: r5, o: { exitMaN: 5 } });
      add(S('M 무작위 순위'), `지금 규칙 · 후보 순위 무작위(${sd})`, { cand: rnd(mBase), rule: rule10, o: {} }); });
    posts.push(() => post12('13-', '13 판매 규칙 2'));
  }

  // ═════ 묶음 14: 점수 학습 — 학습 정답(타깃)·벌점을 바꿔 다시 학습한 점수로 5이평·10이평 규칙을 같이 시험(해마다 그 전까지 알던 것만)
  if (on(14)) {
    const S = n => `14-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const tf = fn => Y => { const rows = trainFiltered(null)(Y), by = new Map(); rows.forEach(r => { const a = by.get(r.ym) || []; a.push(r); by.set(r.ym, a); });
      const mu = mean(rows.map(r => r.t)), sd = sdOf(rows.map(r => r.t)) || 1, out = [];
      by.forEach(a => { const ts = fn(a); a.forEach((r, i) => out.push({ ...r, t: ts[i] })); });
      const m2 = mean(out.map(r => r.t)), s2 = sdOf(out.map(r => r.t)) || 1; return out.map(r => ({ ...r, t: mu + (r.t - m2) / s2 * sd })); };
    const demean = a => { const m = mean(a.map(r => r.t)); return a.map(r => r.t - m); };
    const rankT = a => { const idx = a.map((r, i) => [r.t, i]).sort((x, y) => x[0] - y[0]), out = new Array(a.length); idx.forEach(([, i], q) => { out[i] = (q + 0.5) / a.length; }); return out; };
    const topQ = a => { const sorted = a.map(r => r.t).sort((x, y) => x - y), th = sorted[Math.floor(sorted.length * 0.75)]; return a.map(r => (r.t >= th ? 1 : 0)); };
    const alt = (name, opts, ck) => {
      const m2 = rescore(opts), old = scored[kA]; scored[kA] = m2;
      let pm, pm5; try { pm = mk({ ck: 'y' + ck }); pm5 = mk({ ck: 'y5' + ck }, r5); } finally { scored[kA] = old; }
      add(S('지금 규칙'), name, { cand: candOf(pm) });
      add(S('5이평 규칙'), name, { cand: candOf(pm5), rule: r5, o: { exitMaN: 5 } });
    };
    { const m5b = mk({ ck: 'y5base' }, r5); add(S('5이평 규칙'), '점수 모델 그대로(기준)', { cand: candOf(m5b), rule: r5, o: { exitMaN: 5 } }); }
    alt('정답에서 그달 평균 뺌', { trainFn: tf(demean) }, 'dm');
    alt('정답을 그달 순위(백분위)로 바꿈', { trainFn: tf(rankT) }, 'rk');
    alt('정답을 그달 상위 25% 여부(0/1)로 바꿈', { trainFn: tf(topQ) }, 'tq');
    [0.3, 3].forEach(x => alt(`벌점(λ) ${x}배`, { lamMul: x }, 'lm' + x));
    alt('기여가 큰 지표 12개만', { topCols: 12 }, 'tc12');
    alt('최근 3년 신호 가중 2배', { recentDup: 3 }, 'rd3');
    alt('신호의 절반만 무작위 추출해 학습(씨앗 1)', { subsample: { seed: 'a1', frac: 0.5 } }, 'ss1');
    alt('신호의 절반만 무작위 추출해 학습(씨앗 2)', { subsample: { seed: 'a2', frac: 0.5 } }, 'ss2');
    alt('신호의 절반만 무작위 추출해 학습(씨앗 3)', { subsample: { seed: 'a3', frac: 0.5 } }, 'ss3');
    posts.push(() => post12('14-', '14 점수 학습'));
  }

  // ═════ 묶음 15: 신호 쪽 이평 길이 — 3_build.js를 MA_N=n으로 다시 돌려 만든 events(신호·정답·지표가 n이평 기준)에서 판매 기준 이평을 바꿔 봄. exp.sh가 n마다 events를 다시 만들고 끝나면 원래대로 되돌림
  if (on(15)) {
    const MAN = +process.env.MA_N || 10, S = n => `15-신호 ${MAN}이평`;
    const mkr = N => ({ tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: N });
    V[0].name = `A 신호 ${MAN}이평 · 판매도 ${MAN}이평(기준 재계산)`; V[0].o = OLD10;      // 판매 기준이 신호 이평을 따라가는 짝
    add(S(), `신호 ${MAN}이평 · 판매 한국6·미국10(지금 규칙)`, { cand: candOf(mBase) });
    [5, 7, 10, 15].filter(N => N !== MAN).forEach(N => { const r = mkr(N), m = mk({ ck: 'sg' + N }, r); add(S(), `신호 ${MAN}이평 · 판매 ${N}이평`, { cand: candOf(m), rule: r, o: { exitMaN: N } }); });
    [[2, '유예 2달'], [1, '즉시']].forEach(([g, nm]) => { const r = { ...mkr(MAN), grace: g }, m = mk({ ck: 'sgg' + g }, r); add(S(), `신호 ${MAN}이평 · 판매 ${MAN}이평 · ${nm}`, { cand: candOf(m), rule: r, o: { exitMaN: MAN } }); });
    posts.push(() => post12('15-', '15 신호 이평 길이'));
  }


  // ═════ 묶음 16: 일봉 판단 — 보유 중 일 단위로 손절·이평 이탈을 보고 그날 값으로 팔기(data/daily, 2g_daily.js로 받음). 월봉 판단(지금)에 더하거나 대신함.
  //   일봉이 없는 종목·달, 월말 종가와 일봉 종가가 3% 넘게 어긋나는 달(액면·감자 조정 불일치)은 일봉 규칙을 쓰지 않고 월봉 규칙만 씀. 매수 후 첫날(구매일)은 건너뛰고 다음 날부터 봄.
  if (on(16)) {
    const S = n => `16-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 'd5' }, r5);
    let miss = 0, used = 0;
    // 규칙: stopPeak(고점 종가 대비 하락률, 종가 기준·그날 종가에 판매) · stopLow(고점 종가 대비 저가 하락률, 손절가에 판매·종가가 더 낮으면 종가) · stopBuy(매수가 대비 하락률, 종가) · ma(일봉 N일 이평 아래 종가가 days일 연속이면 그날 종가에 판매)
    //       · armUp/armStop(매수가의 armUp배를 넘긴 뒤 고점 종가 대비 armStop 하락이면 판매)
    const mkDaily = (cfg) => (h, k) => {
      const D = dailyOf(h.y); if (!D) { return null; }
      const rg = D.month.get(k); if (!rg) return null;
      const mc = (h.px.a || h.px.m).get(k), lastC = D.c[rg[1] - 1];
      if (mc && Math.abs(lastC / mc - 1) > 0.03) { if (!h.dBadK || h.dBadK !== k) { h.dBadK = k; miss++; } return null; }
      const St = h.dS || (h.dS = { peak: h.buyPx || 0, below: 0 });
      used++;
      for (let i = rg[0]; i < rg[1]; i++) {
        if (h.buyK === k && i === rg[0]) continue;                          // 구매일(그달 첫 거래일)은 건너뜀
        const c = D.c[i], l = D.l[i];
        if (cfg.stopLow && l <= St.peak * (1 - cfg.stopLow)) return { px: Math.min(c, St.peak * (1 - cfg.stopLow)), rs: 'd-저가손절' };
        if (cfg.stopPeak && c <= St.peak * (1 - cfg.stopPeak)) return { px: c, rs: 'd-고점손절' };
        if (cfg.stopBuy && h.buyPx && c <= h.buyPx * (1 - cfg.stopBuy)) return { px: c, rs: 'd-매수가손절' };
        if (cfg.ma && i + 1 >= cfg.ma) {
          const sma = (D.cs[i + 1] - D.cs[i + 1 - cfg.ma]) / cfg.ma;
          if (c < sma) { St.below++; if (St.below >= (cfg.days || 1)) return { px: c, rs: 'd-일봉이평' }; } else St.below = 0;
        }
        if (cfg.armUp) { if (c >= h.buyPx * cfg.armUp) St.armed = true; if (St.armed && c <= St.peak * (1 - cfg.armStop)) return { px: c, rs: 'd-익절후하락' }; }
        if (c > St.peak) St.peak = c;
      }
      return null;
    };
    const base = (sec, name, cfg, five, extra = {}) => add(S(sec), name, five ? { cand: candOf(m5), rule: r5, o: { exitMaN: 5, dailyFn: mkDaily(cfg), ...extra } } : { cand: candOf(mBase), rule: rule10, o: { dailyFn: mkDaily(cfg), ...extra } });
    add(S('기준'), '월봉 규칙 그대로(기준, 일봉 안 봄) 10이평', { cand: candOf(mBase), rule: rule10 });
    add(S('기준'), '월봉 규칙 그대로(기준, 일봉 안 봄) 5이평', { cand: candOf(m5), rule: r5, o: { exitMaN: 5 } });
    [false, true].forEach(five => {
      const T = five ? '5이평 + ' : '지금 규칙 + ';
      [0.15, 0.2, 0.25, 0.3, 0.4].forEach(p => base('A 일봉 고점 대비 손절(종가)', `${T}일봉 종가가 고점 종가 −${p * 100}%면 그날 종가에 판매`, { stopPeak: p }, five));
      [0.15, 0.2, 0.25, 0.3].forEach(p => base('B 일봉 고점 대비 손절(저가 기준, 손절가에 판매 — 종가가 더 낮으면 종가)', `${T}일봉 저가가 고점 종가 −${p * 100}%면 손절가(종가가 더 낮으면 종가)에 판매`, { stopLow: p }, five));
      [0.15, 0.2, 0.3].forEach(p => base('C 일봉 매수가 대비 손절', `${T}일봉 종가가 매수가 −${p * 100}%면 그날 종가에 판매`, { stopBuy: p }, five));
      [[0.2, 0.15], [0.3, 0.2]].forEach(([a, b]) => base('D 일봉 매수가+고점 이중 손절', `${T}매수가 −${a * 100}% 또는 고점 −${(a + 0.05) * 100}%`, { stopBuy: a, stopPeak: a + 0.05 }, five));
      [[1.5, 0.15], [2, 0.15], [2, 0.2], [2, 0.25], [3, 0.2]].forEach(([u, q]) => base('E 일봉 익절 뒤 하락', `${T}매수가의 ${u}배를 넘긴 뒤 고점 −${q * 100}%면 판매`, { armUp: u, armStop: q }, five));
    });
    // F 일봉 이평 이탈(월봉 이탈에 더함: 일봉 이평 아래 종가가 days일 연속이면 그날 판매) — 월봉 판단은 그대로 남음
    [[50, 1], [50, 5], [100, 1], [100, 5], [100, 10], [150, 5], [200, 1], [200, 5], [200, 10]].forEach(([n, d]) => base('F 일봉 이평 이탈(월봉 판단에 더함)', `지금 규칙 + 일봉 ${n}일 이평 아래 종가 ${d}일 연속이면 판매`, { ma: n, days: d }, false));
    [[50, 5], [100, 5], [200, 5]].forEach(([n, d]) => base('F 일봉 이평 이탈(월봉 판단에 더함)', `5이평 + 일봉 ${n}일 이평 아래 종가 ${d}일 연속이면 판매`, { ma: n, days: d }, true));
    // G 일봉 이평만 쓰고 월봉 이탈 판단은 끔(익절 트레일만 남음)
    [[50, 5], [100, 5], [150, 5], [200, 5], [100, 1], [200, 10]].forEach(([n, d]) => base('G 일봉 이평만(월봉 이탈 끔)', `일봉 ${n}일 이평 아래 종가 ${d}일 연속이면 판매, 월봉 이탈 판단 없음`, { ma: n, days: d }, false, { exitMaFn: () => 0 }));
    // H 조합
    base('H 조합', '지금 규칙 + 일봉 100일 이평 5일 연속 + 고점 −25%', { ma: 100, days: 5, stopPeak: 0.25 }, false);
    base('H 조합', '5이평 + 일봉 100일 이평 5일 연속 + 고점 −25%', { ma: 100, days: 5, stopPeak: 0.25 }, true);
    base('H 조합', '지금 규칙 + 매수가 −20% + 고점 −25% + 익절 뒤 −20%(2배)', { stopBuy: 0.2, stopPeak: 0.25, armUp: 2, armStop: 0.2 }, false);
    posts.push(() => { post12('16-', '16 일봉 판단'); post16(); });
    function post16() {                                                       // 일봉 규칙이 실제로 판 거래: 이유별 건수·평균 수익, 그리고 일봉을 쓴/못 쓴 달 수
      const mine = V.filter((v, i) => String(v.sec).startsWith('16-'));
      log(''); log('## 16 일봉 판단 — 판매 이유별 건수(평균 수익) · 일봉 규칙을 쓴 보유-달 수 / 월봉과 어긋나 못 쓴 달 수(전체 시험 합계)');
      log(`일봉을 쓴 보유-달 ${used} · 월봉과 3% 넘게 어긋나 건너뛴 달 ${miss}` + (used === 0 ? ' → 일봉 자료가 없음: node 2g_daily.js 먼저 실행' : ''));
      log('방식                                                       이유별(건수 · 평균 수익)');
      mine.forEach(v => { safe('16 이유', () => {
        const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, v.C || C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, v.dep != null ? v.dep : DEP), by = {};
        (sm.trades || []).filter(t => t.ret != null && t.sellYm).forEach(t => { const r = String(t.reason).replace(/^ma10-.*/, '월봉 이탈').replace(/^tpTrail$/, '월봉 익절').replace(/^ma10$/, '월봉 이탈'); (by[r] = by[r] || []).push(t.ret); });
        log(`${v.name.slice(0, 54).padEnd(54)} ` + Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([r, a]) => `${r} ${a.length}(${pc(mean(a))})`).join(' · '));
      }); });
    }
  }


  // ═════ 묶음 17: 미국 공매도 거래량 — FINRA 일별 공매도 거래량(2h_short.js로 받음)에서 월 공매도 비율(공매도 거래량 ÷ 전체 거래량)을 만들어, 그 달 미국 종목 중 순위(백분위)로 후보를 거르거나 순서를 바꿈.
  //   확인(구매 결정) 달 말까지의 값만 씀(미래 정보 없음). 한국 종목·자료 없는 종목은 '중립'(거르지 않음, 순위 0.5). 자료가 없으면 이 묶음은 기준과 똑같이 나옴.
  if (on(17)) {
    const S = n => `17-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 's5' }, r5);
    const normSym = y => String(y).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const SH = new Map();
    const shMonth = k => {                                                       // 그 달(k) 종목별 공매도 비율. 거래량이 너무 적은 종목(받은 날 합계 10만 주 미만·3일 미만)은 뺌
      if (SH.has(k)) return SH.get(k);
      let v = null;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(DATA, 'short', ymOf(k) + '.json'), 'utf8')), m = new Map(), arr = [];
        for (const [sym, a] of Object.entries(j.d || {})) if (a[1] >= 1e5 && a[2] >= 3) { const r = a[0] / a[1]; m.set(normSym(sym), r); arr.push(r); }
        arr.sort((x, y) => x - y); if (arr.length > 200) v = { m, arr };
      } catch (e) {}
      SH.set(k, v); return v;
    };
    const shRatio = (y, k) => { if (isKR(y)) return null; const v = shMonth(k); const r = v && v.m.get(normSym(y)); return r == null ? null : r; };
    const shPct = (y, k) => { const r = shRatio(y, k); if (r == null) return null; const a = shMonth(k).arr; let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < r) lo = mid + 1; else hi = mid; } return lo / a.length; };
    const shChg = (y, k) => { const a = shPct(y, k); if (a == null) return null; let t = 0, n = 0; for (let i = 1; i <= 3; i++) { const b = shPct(y, k - i); if (b != null) { t += b; n++; } } return n ? a - t / n : null; };
    let have = 0, total = 0; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y)) { total++; if (shPct(e.r.y, e.cj) != null) have++; } }));
    const keep = (m, f) => wrap(m, a => a.filter(e => { const p = shPct(e.r.y, e.cj); return p == null || f(p, e); }));       // 자료 없는 종목은 거르지 않음
    const rankBy = (m, f, dir) => wrap(m, a => { const rows = a.map(e => { const p = shPct(e.r.y, e.cj); return [e, p == null ? 0.5 : p]; }); rows.sort((x, y) => dir * (x[1] - y[1])); return rows.map(x => x[0]); });
    const both = (sec, name, mk10, mk5) => { add(S(sec), '지금 규칙 · ' + name, { cand: mk10, rule: rule10 }); add(S(sec), '5이평 · ' + name, { cand: mk5, rule: r5, o: { exitMaN: 5 } }); };
    add(S('기준'), '지금 규칙 기준', { cand: candOf(mBase), rule: rule10 });
    add(S('기준'), '5이평 기준', { cand: candOf(m5), rule: r5, o: { exitMaN: 5 } });
    [0.1, 0.2, 0.3].forEach(q => both('A 공매도 비율 높은 종목 제외', `그 달 미국 종목 중 공매도 비율 상위 ${q * 100}% 제외`, keep(mBase, p => p < 1 - q), keep(m5, p => p < 1 - q)));
    [0.5, 0.7].forEach(q => both('B 공매도 비율 낮은 종목만', `공매도 비율 하위 ${q * 100}% 안인 미국 종목만(한국·자료 없음은 그대로)`, keep(mBase, p => p <= q), keep(m5, p => p <= q)));
    both('C 대조', '공매도 비율 상위 20%인 미국 종목만(나머지 미국은 제외)', keep(mBase, p => p >= 0.8), keep(m5, p => p >= 0.8));
    [0.3, 0.2].forEach(t => both('D 공매도 증가', `공매도 비율 순위가 최근 3개월 평균보다 ${t} 넘게 올라간 종목 제외`, wrap(mBase, a => a.filter(e => { const c = shChg(e.r.y, e.cj); return c == null || c < t; })), wrap(m5, a => a.filter(e => { const c = shChg(e.r.y, e.cj); return c == null || c < t; }))));
    both('E 공매도 감소', '공매도 비율 순위가 최근 3개월 평균보다 0.2 넘게 내려간 종목만(미국, 한국·자료 없음은 그대로)', wrap(mBase, a => a.filter(e => { const c = shChg(e.r.y, e.cj); return c == null || c <= -0.2; })), wrap(m5, a => a.filter(e => { const c = shChg(e.r.y, e.cj); return c == null || c <= -0.2; })));
    both('F 순위', '공매도 비율 낮은 순(자료 없음은 가운데)', rankBy(mBase, 0, 1), rankBy(m5, 0, 1));
    both('F 순위', '공매도 비율 높은 순(대조)', rankBy(mBase, 0, -1), rankBy(m5, 0, -1));
    const mix = m => wrap(m, a => { const rk = f => { const r = new Map(), s2 = [...a].sort((x, y) => f(y) - f(x)); s2.forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => -(shPct(e.r.y, e.cj) ?? 0.5)); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
    both('G 점수와 섞기', '점수 순위와 공매도 낮은 순위의 평균', mix(mBase), mix(m5));
    [0.5, 0.6].forEach(t => both('H 절대 비율', `월 공매도 비율이 ${t * 100}% 넘는 미국 종목 제외`, wrap(mBase, a => a.filter(e => { const r = shRatio(e.r.y, e.cj); return r == null || r <= t; })), wrap(m5, a => a.filter(e => { const r = shRatio(e.r.y, e.cj); return r == null || r <= t; }))));
    posts.push(() => { post12('17-', '17 공매도'); post17(); post17b(); });
    function post17b() {                                                      // 공매도 자료가 있는 해(2019~)만 따로: 같은 규칙 기준 대비 연평균
      const ys = YEARS_ALL.filter(y => y >= 2019); if (!ys.length) return;
      log(''); log(`## 17 공매도 자료가 있는 ${ys[0]}~${ys[ys.length - 1]}만 본 연평균(자료는 2018-08부터) — 같은 규칙 기준 대비`);
      const base = { '지금 규칙': V.find(v => v.name === '지금 규칙 기준'), '5이평': V.find(v => v.name === '5이평 기준') };
      const b = Object.fromEntries(Object.entries(base).map(([k2, v]) => [k2, v && v.full && v.full.yearly ? cagrOver(v.full.yearly, ys) : null]));
      log(`기준: 지금 규칙 ${b['지금 규칙'] == null ? '-' : pc(b['지금 규칙'])} · 5이평 ${b['5이평'] == null ? '-' : pc(b['5이평'])}`);
      V.filter(v => String(v.sec).startsWith('17-') && !String(v.sec).startsWith('17-기준')).forEach(v => { if (!v.full || !v.full.yearly) return; const k2 = v.name.startsWith('5이평') ? '5이평' : '지금 규칙', c0 = cagrOver(v.full.yearly, ys); log(`${v.name.slice(0, 56).padEnd(56)} ${pc(c0).padStart(7)}  (기준 대비 ${b[k2] == null ? '-' : (c0 - b[k2] >= 0 ? '+' : '') + ((c0 - b[k2]) * 100).toFixed(1) + '%p'})`); });
    }
    function post17() {                                                       // 실제 거래를 공매도 비율 순위 구간별로 나눠 봄(신호 달 = 구매 전달 말)
      safe('17 연결 진단', () => {                                              // 어디가 비었나: 연도별로 공매도 자료가 있는 달 수 / 그 해 미국 후보 중 값이 연결된 비율(달은 있는데 비율이 낮으면 종목 이름이 안 맞는 것, 달이 비면 받기가 덜 된 것)
        const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; if (shPct(e.r.y, e.cj) != null) o.h++; }));
        const lines = Object.keys(byY).sort().map(Y => { let mo = 0; for (let mth = 1; mth <= 12; mth++) if (shMonth(mi(+Y * 100 + mth))) mo++; return `${Y}: 자료 있는 달 ${mo}/12 · 후보 ${byY[Y].n}건 중 연결 ${byY[Y].h}건(${byY[Y].n ? (byY[Y].h / byY[Y].n * 100).toFixed(0) : 0}%)`; });
        log(''); log('## 17 연결 진단 — ' + lines.join(' | '));
      });
      log(''); log(`## 17 공매도 — 자료 연결: 미국 후보 ${total}건 중 공매도 값이 있는 것 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%)` + (have === 0 ? ' → 공매도 자료가 없음: node 2h_short.js 먼저 실행' : ''));
      log('## 17 공매도 — 실제 거래를 구매 전달 말의 공매도 비율 순위(미국 종목 중 백분위)로 나눈 성과(전체 기간)');
      log('방식                       구간                    거래 수   이긴 거래   평균 수익   중앙값');
      V.filter(v => String(v.sec).startsWith('17-기준')).forEach(v => safe('17 구간', () => {
        const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP), by = { '없음(한국·자료 없음)': [], '상위 20%': [], '중상(50~80%)': [], '중하(20~50%)': [], '하위 20%': [] };
        (sm.trades || []).filter(t => t.ret != null && t.buyYm).forEach(t => { const p = shPct(t.y, mi(t.buyYm) - SIG); (p == null ? by['없음(한국·자료 없음)'] : p >= 0.8 ? by['상위 20%'] : p >= 0.5 ? by['중상(50~80%)'] : p >= 0.2 ? by['중하(20~50%)'] : by['하위 20%']).push(t.ret); });
        Object.entries(by).forEach(([nm, a]) => log(`${v.name.slice(0, 22).padEnd(22)} ${nm.padEnd(22)} ${String(a.length).padStart(6)}   ${a.length ? (a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5) + '%' : '    -'}   ${a.length ? pc(mean(a)).padStart(8) : '       -'}   ${a.length ? pc(pctl(a, 0.5)).padStart(7) : '      -'}`));
      }));
    }
  }


  // ═════ 묶음 18: 남은 시험 모음 — A 지수에 같은 규칙(108) · B 판매 기준 EMA(17·18 판매 쪽) · C 쌍별 순위 학습(41) · D 확인 시점 지표 다시 계산(42) · E 업종 분산(49·86·SIC) · F S&P500 편입 전후(122)
  //   E·F는 data/sic.json(2i_sic.js)·data/sp500.json(2j_sp500.js)가 있어야 효과가 있음(없으면 기준과 똑같이 나옴, 연결 건수를 보고에 적음). 한국 종목은 업종·편입 자료가 없어 그대로 둠.
  if (on(18)) {
    const S = n => `18-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 'g5' }, r5);
    const A5 = (sec, name, cand, o = {}) => add(S(sec), name, { cand, rule: r5, o: { exitMaN: 5, ...o } });
    const A10 = (sec, name, cand, o = {}) => add(S(sec), name, { cand, rule: rule10, o });
    add(S('기준'), '지금 규칙 기준', { cand: candOf(mBase), rule: rule10 });
    A5('기준', '5이평 기준', candOf(m5));
    // B 판매 기준 EMA(지수이동평균): 같은 길이의 단순이평보다 최근 값에 가중
    const emaCache = new Map();
    const emaAt = (o, k, N) => {
      let byN = emaCache.get(o); if (!byN) { byN = new Map(); emaCache.set(o, byN); }
      let ser = byN.get(N);
      if (!ser) { ser = new Map(); const keys = [...o.m.keys()].sort((a, b) => a - b), al = 2 / (N + 1); let e = null; keys.forEach((kk, i) => { const c = o.m.get(kk); e = e == null ? c : al * c + (1 - al) * e; ser.set(kk, i >= N ? e : null); }); byN.set(N, ser); }
      return ser.get(k) ?? null;
    };
    [3, 4, 5, 6, 7, 9, 12].forEach(N => A10('B 판매 기준 EMA', `판매 기준 EMA ${N}(유예 2달+금리·익절 2배, 후보 풀은 10이평)`, candOf(mBase), { exitMaFn: (h, k) => emaAt(h.px, k, N) }));
    // C 쌍별 순위 학습: 같은 달 안에서 (A가 B보다 수익이 큰) 쌍을 골라 점수 차이가 맞도록 로지스틱으로 학습(그달 순위를 직접 맞추는 방식)
    const pairFit = (opt = {}) => (Z, T, G) => {
      const d = Z[0].length, w = new Array(d + 1).fill(0), by = new Map();
      G.forEach((g, i) => { (by.get(g) || by.set(g, []).get(g)).push(i); });
      const groups = [...by.values()].filter(a => a.length >= 5), E = opt.epochs || 6, K = opt.k || 4, lam = opt.lam ?? 0.001, lr0 = opt.lr || 0.05, mg = opt.margin ?? 0.05;
      let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let ep = 0; ep < E; ep++) {
        const lr = lr0 / (1 + ep);
        for (const g of groups) {
          const n = g.length;
          for (let q = 0; q < n * K; q++) {
            const a = g[Math.floor(rnd() * n)], b2 = g[Math.floor(rnd() * n)]; if (a === b2) continue;
            const dt = T[a] - T[b2]; if (Math.abs(dt) < mg) continue;
            const sg = dt > 0 ? 1 : -1; let sdiff = 0; for (let k = 0; k < d; k++) sdiff += w[k + 1] * (Z[a][k] - Z[b2][k]);
            const gr = 1 / (1 + Math.exp(sg * sdiff));
            for (let k = 0; k < d; k++) w[k + 1] += lr * (gr * sg * (Z[a][k] - Z[b2][k]) - lam * w[k + 1]);
          }
        }
      }
      return w;
    };
    const altModel = (name, opts, ck) => {
      const m2 = rescore(opts), old = scored[kA]; scored[kA] = m2;
      let pm, pm5; try { pm = mk({ ck: 'q' + ck }); pm5 = mk({ ck: 'q5' + ck }, r5); } finally { scored[kA] = old; }
      A10('C 쌍별 순위 학습', '지금 규칙 · ' + name, candOf(pm)); A5('C 쌍별 순위 학습', '5이평 · ' + name, candOf(pm5));
    };
    altModel('쌍별 순위 학습(기본, 벌점 0.001)', { fitFn: pairFit() }, 'pw1');
    altModel('쌍별 순위 학습(벌점 0.01)', { fitFn: pairFit({ lam: 0.01 }) }, 'pw2');
    altModel('쌍별 순위 학습(수익 차이 0.3 넘는 쌍만)', { fitFn: pairFit({ margin: 0.3 }) }, 'pw3');
    altModel('쌍별 순위 학습(쌍 2배·12번 반복)', { fitFn: pairFit({ k: 8, epochs: 12 }) }, 'pw4');
    // D 확인 시점 지표 다시 계산: 지금 점수는 돌파 달 지표인데, 확인 달(구매 결정 달)의 가격 지표로 다시 계산해 같은 모델로 점수를 냄. 월봉 가격으로 만들 수 있는 지표만 갱신(거시·지수·돌파 실패 횟수는 돌파 때 값 그대로)
    { const keep = {}; rescore({ keep });
      const sc2 = (e, avg) => { const Y = Math.floor(e.r.ym / 100), M = keep[Y]; if (!M) return e.s; const x2 = featAt(px(e.r.y), e.cj, e.r.x); if (!x2) return e.s; const s2 = score(M.w, z({ x: x2 }, M.P)); return avg ? (s2 + e.s) / 2 : s2; };
      [[false, '확인 달 지표로 다시 계산한 점수 순'], [true, '돌파 때 점수와 확인 달 점수의 평균 순']].forEach(([avg, nm]) => {
        A10('D 확인 시점 지표', '지금 규칙 · ' + nm, wrap(mBase, a => [...a].sort((x, y) => sc2(y, avg) - sc2(x, avg))));
        A5('D 확인 시점 지표', '5이평 · ' + nm, wrap(m5, a => [...a].sort((x, y) => sc2(y, avg) - sc2(x, avg)))); }); }
    // E 업종 분산 · F S&P500 편입 전후
    let SIC = {}, SPM = {}; try { SIC = JSON.parse(fs.readFileSync(path.join(DATA, 'sic.json'), 'utf8')); } catch (e) {} try { SPM = JSON.parse(fs.readFileSync(path.join(DATA, 'sp500.json'), 'utf8')); } catch (e) {}
    const normSym = y => String(y).replace(/[^A-Za-z0-9]/g, '').toUpperCase(), sf = y => y.replace(/[^A-Za-z0-9.\-]/g, '_');
    const SPN = new Map(); Object.entries(SPM).forEach(([k2, v]) => SPN.set(normSym(k2), v));
    const sicGroup = y => { if (isKR(y)) return null; const a = SIC[sf(y)]; return a && a.sic ? String(a.sic).padStart(4, '0').slice(0, 2) : null; };
    const spAddedYm = y => { if (isKR(y)) return undefined; const a = SPN.get(normSym(y)); if (!a) return undefined; const d = String(a.added || '').match(/^(\d{4})-(\d{2})/); return d ? +d[1] * 100 + +d[2] : 0; };    // undefined = 목록에 없음, 0 = 편입일 모름
    let nUs = 0, nSic = 0, nSp = 0; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y)) { nUs++; if (sicGroup(e.r.y) != null) nSic++; if (spAddedYm(e.r.y) !== undefined) nSp++; } }));
    const diversify = (m, cap) => wrap(m, a => { const cnt = new Map(), first = [], rest = []; for (const e of a) { const g = sicGroup(e.r.y); if (g == null) { first.push(e); continue; } const c = cnt.get(g) || 0; if (c < cap) { first.push(e); cnt.set(g, c + 1); } else rest.push(e); } return first.concat(rest); });
    [1, 2].forEach(cap => { A10('E 업종 분산', `지금 규칙 · 같은 업종(SIC 앞 2자리)은 한 달에 ${cap}종목까지 먼저 고르고 나머지는 뒤로`, diversify(mBase, cap)); A5('E 업종 분산', `5이평 · 같은 업종(SIC 앞 2자리)은 한 달에 ${cap}종목까지 먼저 고르고 나머지는 뒤로`, diversify(m5, cap)); });
    [['미래에 S&P500에 들어갈 종목은 제외(그 시점엔 편입 전)', (d, y) => !(d !== undefined && d > 0 && d > y)], ['S&P500에 이미 들어가 있던 미국 종목만(한국은 그대로, 편입 안 된 미국 종목 제외)', (d, y) => d === undefined ? false : d <= y], ['아직 S&P500 편입 전이던 종목만(대조, 한국은 그대로)', (d, y) => d !== undefined && d > y]].forEach(([nm, f], i) => {
      const f2 = (d, y) => d === undefined && !(nm.startsWith('S&P500에 이미') || nm.startsWith('아직')) ? true : f(d, y);
      const g2 = (m) => wrap(m, a => a.filter(e => isKR(e.r.y) ? true : f2(spAddedYm(e.r.y), ymOf(e.cj))));
      A10('F S&P500 편입 전후', '지금 규칙 · ' + nm, g2(mBase)); A5('F S&P500 편입 전후', '5이평 · ' + nm, g2(m5)); });
    posts.push(() => { post12('18-', '18 남은 시험'); post18(); });
    function post18() {
      log(''); log(`## 18 연결 상태 — 미국 후보 ${nUs}건 중 업종(SIC) 값 ${nSic}건(${nUs ? (nSic / nUs * 100).toFixed(0) : 0}%) · S&P500 현재 편입 종목 ${nSp}건(${nUs ? (nSp / nUs * 100).toFixed(0) : 0}%)` + (nSic === 0 ? ' → 업종 자료 없음: node 2i_sic.js' : '') + (nSp === 0 ? ' → S&P500 자료 없음: node 2j_sp500.js' : ''));
      safe('18 검산', () => {                                                 // 검산: 돌파 달에서 다시 계산한 지표가 events의 원래 값과 같아야 함(다르면 D의 결과는 믿지 말 것)
        const rows = ALL.filter((r, i) => i % Math.max(1, Math.floor(ALL.length / 3000)) === 0), bad = {}, tot = {}; let nulls = 0;
        rows.forEach(r => { const x2 = featAt(px(r.y), mi(r.ym), r.x); if (!x2) { nulls++; return; } Object.entries(FI).forEach(([n, j]) => { const a = r.x[j], b2 = x2[j]; if (!Number.isFinite(a)) return; tot[n] = (tot[n] || 0) + 1; if (!(Math.abs(a - b2) <= 1e-3 * Math.max(1, Math.abs(a)))) bad[n] = (bad[n] || 0) + 1; }); });
        const worst = Object.keys(tot).map(n => [n, (bad[n] || 0) / tot[n]]).filter(x => x[1] > 0.02).sort((x, y) => y[1] - x[1]);
        log(`## 18 검산 — 돌파 달에서 다시 계산한 가격 지표 ${Object.keys(tot).length}개 vs events 원래 값(표본 ${rows.length}행, 계산 못 한 행 ${nulls}): ` + (worst.length ? '2% 넘게 다른 지표: ' + worst.map(([n, f]) => `${n} ${(f * 100).toFixed(0)}%`).join(' · ') + ' → D 결과는 이 지표 차이를 감안해서 볼 것' : '모두 일치'));
      });
      log(''); log('## 18 지수에 같은 규칙(108) — 지수 이평 타이밍(10이평 위면 보유, 아래로 g달 연속 내려가면 현금, 다시 위로 오면 보유; 2012-01~2026-10, 월 수익률 복리, 왕복 비용 포함)');
      log('지수                  이평 길이   유예 1달(즉시)         유예 2달            (연평균 · 낙폭)');
      safe('108 지수', () => {
        const k0 = mi(201201), k1 = mi(202610);
        [['ks', '코스피', 0.001], ['sp', 'S&P500(원화)', 0.0035], ['nq', '나스닥100(원화)', 0.0035]].forEach(([key, nm, cost]) => {
          const rk = k => { const a = idxAt(key, k), b2 = idxAt(key, k - 1); return a && b2 ? (key === 'ks' ? a / b2 : (a * fx(k)) / (b2 * fx(k - 1))) - 1 : 0; };
          const bh = []; for (let k = k0; k <= k1; k++) bh.push(rk(k));
          log(`${nm.padEnd(18)} 그냥 보유            ${pc(cagrOf(bh)).padStart(7)} · ${pc(mddOf(bh)).padStart(7)}`);
          [3, 4, 5, 6, 7, 8, 10, 12].forEach(N => {
            const res = [1, 2].map(g => { let pos = false, below = 0; const a = []; for (let k = k0; k <= k1; k++) { const p = idxAt(key, k - 1), mm = idxMa(key, k - 1, N); if (!p || !mm) { a.push(0); continue; } const isB = p < mm; below = isB ? below + 1 : 0; const want = !isB ? true : (pos && below < g); let r = want ? rk(k) : 0; if (want !== pos) { r -= cost; pos = want; } a.push(r); } return `${pc(cagrOf(a)).padStart(7)} · ${pc(mddOf(a)).padStart(7)}`; });
            log(`${nm.padEnd(18)} ${String(N).padStart(2)}이평            ${res[0]}      ${res[1]}`);
          });
        });
      });
    }
  }


  // ═════ 묶음 19: 점수 오답 분석 · 손실 걸러내기 — "점수가 높았는데 크게 잃은 거래"와 "점수가 낮았는데 크게 번 거래"가 어떤 지표 구조였는지 보고(분석 표), 손실 위험·큰 이익을 따로 예측하는 점수로 후보를 걸러내거나 순위를 섞어 봄(해마다 그 전 자료만으로 학습)
  //   분석 표는 같은 자료에서 고르는 것이라 과장될 수 있어 앞쪽(~2019)·뒤쪽(2020~)이 모두 같은 방향인 것만 믿을 것. 시험 변형(걸러내기·순위 섞기)은 걸어가며 학습이라 그런 편향이 없음.
  if (on(19)) {
    const S = n => `19-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 'h5' }, r5);
    const A5 = (sec, name, cand) => add(S(sec), name, { cand, rule: r5, o: { exitMaN: 5 } });
    const A10 = (sec, name, cand) => add(S(sec), name, { cand, rule: rule10 });
    A10('기준', '지금 규칙 기준', candOf(mBase)); A5('기준', '5이평 기준', candOf(m5));
    const indModel = (name, f) => {                                           // 정답을 0/1(손실이었나·크게 올랐나)로 바꿔 해마다 학습 → (종목|신호월) → 예측 값
      const m2 = rescore({ trainFn: Y => trainFiltered(null)(Y).map(r => ({ ...r, t: f(r.t) ? 1 : 0 })) }), mp = new Map();
      m2.forEach(a => a.forEach(x => mp.set(x.r.y + '|' + x.r.ym, x.s))); return mp;
    };
    const LOSS10 = indModel('loss10', t => t < Math.log(0.9)), LOSS20 = indModel('loss20', t => t < Math.log(0.8)), GAIN50 = indModel('gain50', t => t > Math.log(1.5));
    const key = e => e.r.y + '|' + e.sym;
    const vetoBy = (m, MP, q) => wrap(m, a => { if (a.length < 5) return a; const sc = a.map(e => MP.get(key(e)) ?? 0), idx = a.map((e, i) => i).sort((i, j) => sc[j] - sc[i]), drop = new Set(idx.slice(0, Math.floor(a.length * q))); return a.filter((e, i) => !drop.has(i)); });
    const rk = (a, f) => { const r = new Map(), s2 = [...a].sort((x, y) => f(y) - f(x)); s2.forEach((e, i) => r.set(e, i)); return r; };
    const blend = (m, wl, wg, lossMp) => wrap(m, a => { if (a.length < 2) return a; const r0 = rk(a, e => e.s), rl = rk(a, e => -(lossMp.get(key(e)) ?? 0)), rg = rk(a, e => GAIN50.get(key(e)) ?? 0); return [...a].sort((x, y) => (r0.get(x) + wl * rl.get(x) + wg * rg.get(x)) - (r0.get(y) + wl * rl.get(y) + wg * rg.get(y))); });
    [[mBase, A10, '지금 규칙'], [m5, A5, '5이평']].forEach(([m, A, nm]) => {
      [0.1, 0.2, 0.3].forEach(q => A('A 손실 위험 높은 후보 제외', `${nm} · 손실(−10% 이하) 위험 예측 상위 ${q * 100}% 제외`, vetoBy(m, LOSS10, q)));
      A('A 손실 위험 높은 후보 제외', `${nm} · 큰 손실(−20% 이하) 위험 예측 상위 20% 제외`, vetoBy(m, LOSS20, 0.2));
      A('B 점수 + 손실 위험', `${nm} · 점수 순위 + 0.5 × 손실 위험 낮은 순위`, blend(m, 0.5, 0, LOSS10)); A('B 점수 + 손실 위험', `${nm} · 점수 순위 + 1 × 손실 위험 낮은 순위`, blend(m, 1, 0, LOSS10));
      A('C 점수 + 큰 이익', `${nm} · 점수 순위 + 0.5 × 큰 이익(+50%↑) 예측 순위`, blend(m, 0, 0.5, LOSS10));
      A('D 세 가지 섞기', `${nm} · 점수 + 0.5 × 큰 이익 + 0.5 × 손실 위험 낮은 순위`, blend(m, 0.5, 0.5, LOSS10));
      A('E 대조', `${nm} · 손실 위험 낮은 순만`, wrap(m, a => [...a].sort((x, y) => (LOSS10.get(key(x)) ?? 0) - (LOSS10.get(key(y)) ?? 0))));
    });
    posts.push(() => { post12('19-', '19 점수 오답 분석·손실 걸러내기'); post19(); });
    function post19() {
      const FN = c.F || []; const vArr = V.filter(v => String(v.sec).startsWith('19-기준'));
      vArr.forEach(v => safe('19 분석', () => {
        const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP);
        const T = (sm.trades || []).filter(t => t.ret != null && t.buyYm && t.score != null && Array.isArray(t.feats));
        if (T.length < 50) { log(`(19 분석: 거래 ${T.length}건뿐이라 건너뜀)`); return; }
        const byS = [...T].sort((a, b) => b.score - a.score), n = T.length;
        log(''); log(`## 19 점수 구간별 성과 — ${v.name} (실제 거래 ${n}건, 구매 때 점수 순위 5구간)`);
        log('구간          거래 수   이긴 거래   평균 수익   중앙값    큰 손실(−15% 이하)   큰 이익(+50% 이상)');
        for (let q = 0; q < 5; q++) { const a = byS.slice(Math.floor(n * q / 5), Math.floor(n * (q + 1) / 5)).map(t => t.ret); log(`${['상위 20%', '중상 20%', '가운데 20%', '중하 20%', '하위 20%'][q].padEnd(10)} ${String(a.length).padStart(7)}   ${(a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5)}%   ${pc(mean(a)).padStart(8)}  ${pc(pctl(a, 0.5)).padStart(7)}   ${(a.filter(x => x <= -0.15).length / a.length * 100).toFixed(0).padStart(10)}%   ${(a.filter(x => x >= 0.5).length / a.length * 100).toFixed(0).padStart(14)}%`); }
        const cut40 = byS[Math.floor(n * 0.4)].score, cutL = byS[Math.floor(n * 0.6)].score;
        const HL = T.filter(t => t.score >= cut40 && t.ret <= -0.15), LW = T.filter(t => t.score <= cutL && t.ret >= 0.5);
        const zdiff = G => { const out = []; FN.forEach((nm, j) => { const all = T.map(t => t.feats[j]).filter(Number.isFinite), g = G.map(t => t.feats[j]).filter(Number.isFinite); if (all.length < 30 || g.length < 5) return; const mu = mean(all), sd = sdOf(all) || 1; out.push([nm, (mean(g) - mu) / sd, g.length]); }); return out.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8); };
        log(''); log(`## 19 오답 분석 — ${v.name}: 점수 상위 60%인데 −15% 이하로 잃은 거래 ${HL.length}건 vs 점수 하위 60%인데 +50% 이상 번 거래 ${LW.length}건, 그 거래들의 지표 평균이 전체 거래 평균과 얼마나 달랐나(표준편차 단위, 큰 순 8개)`);
        log('점수 높았는데 크게 잃음: ' + zdiff(HL).map(([nm, d]) => `${nm} ${d >= 0 ? '+' : ''}${d.toFixed(2)}`).join(' · '));
        log('점수 낮았는데 크게 번 : ' + zdiff(LW).map(([nm, d]) => `${nm} ${d >= 0 ? '+' : ''}${d.toFixed(2)}`).join(' · '));
        // 지표 하나로 손실 걸러내기: 그 지표가 가장 나쁜 10% 거래를 뺐을 때 거래 평균 수익이 어떻게 바뀌나 — 앞쪽(~2019)·뒤쪽(2020~) 모두 좋아지는 지표만 (같은 자료에서 고른 것이라 과장됨)
        const E1 = T.filter(t => t.buyYm <= 201912), E2 = T.filter(t => t.buyYm > 201912), res = [];
        FN.forEach((nm, j) => { if (nm.startsWith('m_') || nm === 'us' || nm === 'etf') return; [1, -1].forEach(dir => {
          const effect = A => { const vals = A.map(t => t.feats[j]).filter(Number.isFinite); if (vals.length < 30) return null; const th = pctl(vals, dir > 0 ? 0.9 : 0.1); const kept = A.filter(t => !(Number.isFinite(t.feats[j]) && (dir > 0 ? t.feats[j] >= th : t.feats[j] <= th))); return kept.length ? mean(kept.map(t => t.ret)) - mean(A.map(t => t.ret)) : null; };
          const a = effect(E1), b = effect(E2); if (a != null && b != null) res.push([nm + (dir > 0 ? ' 큰 값 10% 제외' : ' 작은 값 10% 제외'), a, b]); }); });
        log(''); log(`## 19 지표 하나로 손실 걸러내기(${v.name}) — 그 지표가 가장 나쁜 10% 거래를 빼면 거래 평균 수익이 얼마나 오르나 (앞쪽 ${E1.length}건 / 뒤쪽 ${E2.length}건, 둘 다 오르는 것만, 같은 자료에서 고른 것이라 과장됨)`);
        res.filter(x => x[1] > 0 && x[2] > 0).sort((x, y) => Math.min(y[1], y[2]) - Math.min(x[1], x[2])).slice(0, 8).forEach(([nm, a, b]) => log(`${nm.padEnd(30)} 앞쪽 ${pc(a).padStart(7)} · 뒤쪽 ${pc(b).padStart(7)}`));
      }));
    }
  }


  // ═════ 묶음 20: 지친 말 점수 — "달리는 말에 타고, 지치면 내리고, 다시 달리는 말에 탄다". 지금 점수는 올라탈 때(돌파) 고르는 점수인데, 보유 중인 종목이 지쳤는지(곧 꺾일지)·더 갈지를 따로 점수로 만들어
  //   ① 지쳤다고 보면 이평 이탈 전에 판매 ② 이평 아래로 내려왔어도 안 지쳤으면 유예를 늘림 ③ 지쳤으면 유예 없이 즉시 판매 를 시험. 점수는 '이평 위에 있는 모든 종목-달'(보유 상태) 자료로 해마다 그 전까지만 학습: 다음 달 −8% 이하 하락 여부(위험)·다음 3개월 수익(기대).
  if (on(20)) {
    const S = n => `20-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 'k5' }, r5);
    const base = new Array(F.length).fill(NaN), COLS = Object.values(FI), MANt = +process.env.MA_N || 10;
    // 보유 상태 표: 이평 위에 있는 종목-달마다 지표 + 다음 달 하락 여부 + 다음 3개월 수익
    const syms = [...new Set(ALL.map(r => r.y))], panel = [];
    syms.forEach(y => { const o = px(y), keys = [...o.m.keys()].sort((a, b) => a - b); if (keys.length < 60) return;
      keys.forEach(k => { if (k < keys[0] + 40 || ymOf(k) < 200901) return; const c0 = o.m.get(k), c1 = o.m.get(k + 1), c3 = o.m.get(k + 3); if (!(c0 > 0 && c1 > 0 && c3 > 0)) return;
        const ma = maAtN(o, k, MANt); if (!(ma > 0) || c0 <= ma) return; const x = featAt(o, k, base); if (!x) return;
        panel.push({ k, y, x, t1: c1 / c0 - 1 <= -0.08 ? 1 : 0, r1: c1 / c0 - 1, t3: Math.max(-1, Math.min(1, Math.log(c3 / c0))) }); }); });
    const models = {};                                                          // 연도 → { P, wR(위험), wE(기대), q(위험 분위값들), e(기대 분위값들) }
    const yrsM = [...new Set(panel.map(r => Math.floor(ymOf(r.k) / 100)))].filter(Y => Y >= 2012).sort();
    yrsM.forEach(Y => { const cut = mi(Y * 100 + 1) - 3, tr = panel.filter((r, i) => r.k < cut && i % 2 === 0); if (tr.length < 2000) return;
      const P = prep(tr, COLS), Zs = tr.map(r => z(r, P)), wR = fitRidge(Zs, tr.map(r => r.t1), 300), wE = fitRidge(Zs, tr.map(r => r.t3), 300);
      const pr = Zs.map(zx => score(wR, zx)).sort((a, b) => a - b), pe = Zs.map(zx => score(wE, zx)).sort((a, b) => a - b), qf = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
      models[Y] = { P, wR, wE, q: { 5: qf(pr, 0.95), 10: qf(pr, 0.9), 20: qf(pr, 0.8), 50: qf(pr, 0.5), 70: qf(pr, 0.3) }, e: { 10: qf(pe, 0.1), 50: qf(pe, 0.5) } }; });
    const cache = new Map();
    const sc = (h, k) => { const key = h.y + '|' + k; if (cache.has(key)) return cache.get(key); const M = models[Math.floor(ymOf(k) / 100)]; let v = null;
      if (M) { const x = featAt(h.px, k, base); if (x) { const zx = z({ x }, M.P); v = { risk: score(M.wR, zx), exp: score(M.wE, zx), M }; } } cache.set(key, v); return v; };
    const tired = (h, k, p) => { const v = sc(h, k); return !!(v && v.risk >= v.M.q[p]); };
    const fresh = (h, k, p) => { const v = sc(h, k); return !!(v && v.risk <= v.M.q[p]); };
    const lowExp = (h, k) => { const v = sc(h, k); return !!(v && v.exp <= v.M.e[10]); };
    add(S('기준'), '지금 규칙 기준', { cand: candOf(mBase), rule: rule10 }); add(S('기준'), '5이평 기준', { cand: candOf(m5), rule: r5, o: { exitMaN: 5 } });
    [[mBase, rule10, {}, '지금 규칙'], [m5, r5, { exitMaN: 5 }, '5이평']].forEach(([m, rule, o0, nm]) => {
      const A = (sec, name, extra) => add(S(sec), `${nm} · ${name}`, { cand: candOf(m), rule, o: { ...o0, ...extra } });
      [[20, '상위 20%'], [10, '상위 10%'], [5, '상위 5%']].forEach(([p, t]) => A('A 지쳤으면 이평 위여도 판매', `다음 달 큰 하락 위험이 ${t}이면 판매`, { exitFn: (h, k) => (tired(h, k, p) ? 'tired' : null) }));
      A('A 지쳤으면 이평 위여도 판매', '다음 3개월 기대 수익이 하위 10%면 판매', { exitFn: (h, k) => (lowExp(h, k) ? 'tired' : null) });
      A('B 안 지쳤으면 유예 연장', '이평 아래여도 위험이 하위 30%면 유예 3달', { graceN2: (h, k) => (fresh(h, k, 70) ? 3 : undefined) });
      A('B 안 지쳤으면 유예 연장', '이평 아래여도 위험이 하위 50%면 유예 3달', { graceN2: (h, k) => (fresh(h, k, 50) ? 3 : undefined) });
      A('C 지쳤으면 유예 없이 판매', '이평 아래이고 위험이 상위 50%면 유예 없이 즉시', { graceN2: (h, k) => (tired(h, k, 50) ? 1 : undefined) });
      A('D 섞기', '유예 3달(안 지침) + 즉시(지침) 같이', { graceN2: (h, k) => (fresh(h, k, 70) ? 3 : tired(h, k, 50) ? 1 : undefined) });
      A('D 섞기', '유예 3달/즉시 + 위험 상위 10% 이평 위여도 판매', { graceN2: (h, k) => (fresh(h, k, 70) ? 3 : tired(h, k, 50) ? 1 : undefined), exitFn: (h, k) => (tired(h, k, 10) ? 'tired' : null) });
    });
    posts.push(() => { post12('20-', '20 지친 말 점수'); post20(); });
    function post20() {                                                       // 지친 말을 미리 알 수 있나: 점수 구간별 다음 달·3개월 수익(그 해 이전 자료로만 학습한 점수, 학습에 안 쓴 해의 자료)
      log(''); log(`## 20 지친 말 점수 — 보유 상태 표 ${panel.length}행(이평 위 종목-달) · 학습한 해 ${Object.keys(models).length}개`);
      const bins = (lo, hi) => { const out = Array.from({ length: 5 }, () => ({ n: 0, r1: 0, t1: 0, t3: 0 }));
        panel.forEach(r => { const Y = Math.floor(ymOf(r.k) / 100); if (Y < lo || Y > hi) return; const M = models[Y]; if (!M) return; const zx = z(r, M.P), v = score(M.wR, zx); const b = v >= M.q[10] ? 0 : v >= M.q[20] ? 1 : v >= M.q[50] ? 2 : v >= M.q[70] ? 3 : 4; const o = out[b]; o.n++; o.r1 += r.r1; o.t1 += r.t1; o.t3 += r.t3; });
        return out; };
      [['앞쪽 2012~2019', 2012, 2019], ['뒤쪽 2020~', 2020, 2100]].forEach(([nm, lo, hi]) => { const b = bins(lo, hi);
        log(`${nm}: 위험 점수 구간별 — 행 수 · 다음 달 평균 수익 · 다음 달 −8% 이하 비율 · 다음 3개월 평균 로그수익`);
        ['상위 10%(가장 지침)', '상위 10~20%', '중간(20~50%)', '50~70%', '하위 30%(가장 건강)'].forEach((l, i) => { const o = b[i]; log(`  ${l.padEnd(20)} ${String(o.n).padStart(7)}  ${pc(o.r1 / (o.n || 1)).padStart(7)}  ${(o.t1 / (o.n || 1) * 100).toFixed(1).padStart(5)}%  ${(o.t3 / (o.n || 1)).toFixed(3).padStart(7)}`); }); });
    }
  }


  // ═════ 묶음 21: 바벨 구성 — 점수는 손실을 피하는 일은 하지만 대박(변동성 크고 봉이 긴 종목)은 못 찾으므로, 4종목 중 일부 칸을 '대박 예측' 순으로 채움(나머지는 점수 순). 해마다 그 전 자료로만 학습한 '+50% 이상 오를 가능성' 점수 등을 씀.
  //   g칸을 대박 칸으로: 점수 순 (4−g)종목 + 대박 순 g종목. 대조로 같은 칸을 무작위로 채운 것(분산 효과만 보려고)과 5종목(점수 4 + 대박 1)도 시험.
  if (on(21)) {
    const S = n => `21-${n}`;
    const r5 = { tp: 2, grace: 2, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: 5 };
    const m5 = mk({ ck: 'bb5' }, r5);
    const indModel = f => { const m2 = rescore({ trainFn: Y => trainFiltered(null)(Y).map(r => ({ ...r, t: f(r.t) ? 1 : 0 })) }), mp = new Map(); m2.forEach(a => a.forEach(x => mp.set(x.r.y + '|' + x.r.ym, x.s))); return mp; };
    const GAIN50 = indModel(t => t > Math.log(1.5)), GAIN100 = indModel(t => t > Math.log(2)), LOSS10 = indModel(t => t < Math.log(0.9));
    const key = e => e.r.y + '|' + e.sym, VOL = fi('volat12'), RNG = fi('range');
    // 점수 순 (4−g)종목 + (남은 후보 중 rankFn이 큰 순) g종목 + 나머지(점수 순). pool: 점수 상위 몇 %의 후보 안에서만 대박 칸을 고름, veto: 손실 위험 상위 몇 %는 대박 칸에서도 뺌
    const barbell = (m, g, rankFn, o = {}) => wrap(m, a0 => {
      const a = [...a0].sort((x, y) => y.s - x.s); if (a.length < 2) return a;
      const k = Math.max(0, 4 - g), first = a.slice(0, k), fs2 = new Set(first);
      let pool = a.filter(e => !fs2.has(e));
      if (o.pool) { const lim = Math.ceil(a.length * o.pool); pool = pool.filter(e => a.indexOf(e) < lim); }
      if (o.veto && pool.length >= 4) { const sc = pool.map(e => LOSS10.get(key(e)) ?? 0), idx = pool.map((e, i) => i).sort((i, j) => sc[j] - sc[i]), drop = new Set(idx.slice(0, Math.floor(pool.length * o.veto))); pool = pool.filter((e, i) => !drop.has(i)); }
      const big = [...pool].sort((x, y) => rankFn(y) - rankFn(x)).slice(0, g), chosen = new Set([...first, ...big]);
      return [...first, ...big, ...a.filter(e => !chosen.has(e))];
    });
    const gainR = e => GAIN50.get(key(e)) ?? 0, gain100R = e => GAIN100.get(key(e)) ?? 0, volR = e => e.r.x[VOL] ?? 0, rngR = e => e.r.x[RNG] ?? 0, rndR = e => hash01('bb|' + e.r.y + '|' + e.sym);
    [[mBase, rule10, {}, '지금 규칙'], [m5, r5, { exitMaN: 5 }, '5이평']].forEach(([m, rule, o0, nm]) => {
      const A = (sec, name, cand, extra = {}) => add(S(sec), `${nm} · ${name}`, { cand, rule, o: { ...o0, ...extra } });
      A('기준', '점수 순 4종목(지금)', candOf(m));
      A('A 대박 칸 1개', '점수 3 + 대박(+50%↑ 가능성) 1', barbell(m, 1, gainR));
      A('A 대박 칸 1개', '점수 3 + 대박(+100%↑ 가능성) 1', barbell(m, 1, gain100R));
      A('A 대박 칸 1개', '점수 3 + 변동성(12개월) 큰 순 1', barbell(m, 1, volR));
      A('A 대박 칸 1개', '점수 3 + 봉 길이(range) 큰 순 1', barbell(m, 1, rngR));
      A('B 대박 칸 조건', '점수 3 + 대박 1(점수 상위 50% 안에서만 고름)', barbell(m, 1, gainR, { pool: 0.5 }));
      A('B 대박 칸 조건', '점수 3 + 대박 1(손실 위험 상위 30%는 뺌)', barbell(m, 1, gainR, { veto: 0.3 }));
      A('C 대박 칸 2개', '점수 2 + 대박 2', barbell(m, 2, gainR));
      A('D 대조', '점수 3 + 무작위 1(대박 효과가 아니라 분산 효과인지)', barbell(m, 1, rndR));
      A('D 대조', '점수 2 + 무작위 2', barbell(m, 2, rndR));
      A('E 5종목', '점수 4 + 대박 1 (5종목)', barbell(m, 1, gainR), { nFn: () => 5 });
    });
    posts.push(() => post12('21-', '21 바벨 구성'));
  }


  // ═════ 묶음 22: 매수 신호 2 — 압축·거래량 마름·저점 높이기·이평 방향·골든크로스·보조지표(RSI·MACD·볼린저·ADX·일목)·상대강도·업종·시장 폭·가격·환율·일봉 조건 (모두 10이평(지금) 규칙과 한국 6·미국 10 규칙에 각각 적용)
  if (on(22)) {
    const S = n => `22-${n}`;
    const X = (sec, name, q, extra = {}, candFn) => {
      const ck = 'z22' + sec + name, m = q && Object.keys(q).length ? mk({ ck, ...q }) : mBase, cand = candFn ? candFn(m) : candOf(m);
      add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } });
    };
    X('기준', '기준', {});
    const pct = (arr, p) => pctl(arr.filter(Number.isFinite), p);
    const VOLAT = fi('volat12'), CPOS = fi('close_pos'), DD36 = fi('dd36');
    const band = (o, t0) => { let h = -1, l = 1e18; for (let j = 1; j <= 12; j++) { const a = o.hi.get(t0 - j), b2 = o.lo.get(t0 - j); if (!(a > 0 && b2 > 0)) return null; h = Math.max(h, a); l = Math.min(l, b2); } return h / l - 1; };
    const bandAll = []; ALL.forEach((r, i) => { if (i % 5) return; const v = band(px(r.y), mi(r.ym)); if (v != null) bandAll.push(v); });
    const b30 = pct(bandAll, 0.3), v30 = pct(ALL.map(r => r.x[VOLAT]), 0.3), cp80 = pct(ALL.map(r => r.x[CPOS]), 0.8);
    X('A 압축·거래량', '돌파 전 12개월 고저폭이 하위 30%(압축 뒤 돌파)', { ck: 'a1', sig: (r, o, t0) => { const v = band(o, t0); return v != null && v <= b30; } });
    X('A 압축·거래량', '12개월 변동성이 하위 30%', { ck: 'a1b', sig: r => r.x[VOLAT] <= v30 });
    X('A 압축·거래량', '돌파 전 3개월 거래량이 12개월 평균의 70% 이하(거래량이 마른 뒤)', { ck: 'a2', sig: (r, o, t0) => { const v3 = avgV(o, t0 - 1, 3), v12 = avgV(o, t0 - 4, 12); return v3 != null && v12 != null && v3 <= 0.7 * v12; } });
    X('A 압축·거래량', '최근 3개월 저가가 그 전 6개월 저가보다 높음(저점 높이기)', { ck: 'a3', sig: (r, o, t0) => { const mn = (a, n) => { let m2 = 1e18; for (let j = 0; j < n; j++) { const v = o.lo.get(a - j); if (!(v > 0)) return null; m2 = Math.min(m2, v); } return m2; }; const x1 = mn(t0, 3), x2 = mn(t0 - 3, 6); return x1 != null && x2 != null && x1 > x2; } });
    X('A 압축·거래량', '돌파 봉 종가가 봉 안 위치 상위 20%(고가 근처 마감)', { ck: 'a4', sig: r => r.x[CPOS] >= cp80 });
    X('A 압축·거래량', '24개월 고점 대비 −30% 넘게 빠졌다가 돌파(회복형)', { ck: 'a5', sig: r => r.x[DD36] <= -0.3 });
    const rising = (o, j, n) => { const a = maAtN(o, j, n), b2 = maAtN(o, j - 1, n); return !!(a && b2 && a > b2); };
    X('B 이평 방향·교차', '확인 달에 5·10·20이평이 모두 오르는 중', { ck: 'b1', cond: ({ o, j }) => rising(o, j, 5) && rising(o, j, 10) && rising(o, j, 20) });
    X('B 이평 방향·교차', '10이평이 20이평을 최근 3개월 안에 막 넘음(골든크로스)', { ck: 'b2', cond: ({ o, j }) => { for (let i = 0; i <= 3; i++) { const a0 = maAtN(o, j - i - 1, 10), b0 = maAtN(o, j - i - 1, 20), a1 = maAtN(o, j - i, 10), b1 = maAtN(o, j - i, 20); if (a0 && b0 && a1 && b1 && a0 <= b0 && a1 > b1) return true; } return false; } });
    X('B 이평 방향·교차', '10이평과 20이평을 같은 달에 함께 돌파', { ck: 'b3', sig: (r, o, t0) => { const m20 = maAtN(o, t0, 20), p20 = maAtN(o, t0 - 1, 20); return !!(m20 && p20 && cl(o, t0) > m20 && cl(o, t0 - 1) <= p20); } });
    X('B 이평 방향·교차', '5이평÷20이평이 1.05 넘음(정배열 간격)', { ck: 'b4', alignFn: (o, j) => { const a = maAtN(o, j, 5), b2 = maAtN(o, j, 10), d = maAtN(o, j, 20); return !!(a && b2 && d && a > b2 && b2 > d && a / d > 1.05); } });
    X('C 보조지표', '확인 달 월봉 RSI(14) 70 이하', { ck: 'c1', cond: ({ o, j }) => { const v = rsiK(o, j); return v != null && v <= 70; } });
    X('C 보조지표', '확인 달 월봉 MACD가 0 위이고 오르는 중', { ck: 'c2', cond: ({ o, j }) => { const a = macdK(o, j), b2 = macdK(o, j - 1); return a != null && b2 != null && a > 0 && a > b2; } });
    X('C 보조지표', '확인 달 종가가 볼린저 밴드(20개월, 2σ) 상단을 넘음', { ck: 'c3', cond: ({ o, j }) => { const bb = bbK(o, j); return !!bb && cl(o, j) > bb.m + 2 * bb.sd; } });
    X('C 보조지표', '확인 달 ADX(14) 20 이상(추세 강도)', { ck: 'c4', cond: ({ o, j }) => { const v = adxK(o, j); return v != null && v >= 20; } });
    X('C 보조지표', '확인 달 종가가 일목 구름 위(5·13·26개월)', { ck: 'c5', cond: ({ o, j }) => { const t = cloudTop(o, j); return t != null && cl(o, j) > t; } });
    X('C 보조지표', '확인 달 종가가 구름 위가 아니면 제외(구름 계산 못 하는 종목은 그대로)', { ck: 'c5b', cond: ({ o, j }) => { const t = cloudTop(o, j); return t == null || cl(o, j) > t; } });
    X('D 상대강도·시장', '상대강도선(종목÷지수)이 자기 10개월 평균 위', { ck: 'd1', cond: ({ o, j, r }) => { const key = IDXKEY(r ? r.y : ''); let sm = 0; for (let i = 0; i < 10; i++) { const a = cl(o, j - i), ix = idxAt(key, j - i); if (!(a > 0 && ix > 0)) return false; sm += a / ix; } const a0 = cl(o, j), i0 = idxAt(key, j); return a0 / i0 > sm / 10; } });
    X('D 상대강도·시장', '돌파 달에 그 시장 지수도 10이평을 처음 넘음(시장과 동시 출발)', { ck: 'd2', sig: (r, o, t0) => idxBelow(IDXKEY(r.y), t0 - 1) === true && idxBelow(IDXKEY(r.y), t0) === false });
    X('D 상대강도·시장', '그 시장 지수가 10이평 아래일 때만 매수(역발상)', {}, { skipFn: (r, o, p, k) => idxBelow(IDXKEY(r.y), k - 1) === false });
    X('D 상대강도·시장', '범위 종목 중 10이평 위 비율이 50% 넘을 때만 매수', {}, { buyBlock: (k) => { const b2 = breadth(k - 1); return b2 != null && b2.up < 0.5; } });
    X('D 상대강도·시장', '시장 폭(10이평 위 비율)이 3개월 전보다 좋아질 때만 매수', {}, { buyBlock: (k) => { const a = breadth(k - 1), b2 = breadth(k - 4); return a != null && b2 != null && a.up <= b2.up; } });
    X('D 상대강도·시장', '12개월 신고가 종목 수에서 신저가 종목 수를 뺀 값이 양수일 때만', {}, { buyBlock: (k) => { const b2 = breadth(k - 1); return b2 != null && b2.nhnl <= 0; } });
    X('E 업종', '같은 업종(SIC 앞 2자리)에서 12개월 수익률이 업종 중앙값 이상', { ck: 'e1', sig: (r, o, t0) => { const g = sicG(r.y); if (!g) return true; const med = secMed(g, t0), c1 = cl(o, t0 - 12); return med == null || !(c1 > 0) || cl(o, t0) / c1 - 1 >= med; } });
    X('E 업종', '그달 후보가 가장 많이 몰린 업종 먼저(업종 쏠림 우선)', {}, {}, m => wrap(m, a => { const cnt = new Map(); a.forEach(e => { const g = sicG(e.r.y); if (g) cnt.set(g, (cnt.get(g) || 0) + 1); }); return [...a].map((e, i) => [e, i]).sort((x, y) => ((cnt.get(sicG(y[0].r.y)) || 0) - (cnt.get(sicG(x[0].r.y)) || 0)) || x[1] - y[1]).map(x => x[0]); }));
    X('F 가격·환율', '1주 가격 1천원 미만(한국)·5달러 미만(미국) 제외', {}, { skipFn: (r, o, p) => p < (isKR(r.y) ? 1000 : 5) });
    X('F 가격·환율', '원/달러가 1,400원을 넘으면 미국 신규 매수 쉼', {}, { skipFn: (r, o, p, k) => !isKR(r.y) && fx(k) > 1400 });
    X('F 가격·환율', '구매 첫날 −5% 넘게 갭 하락하면 건너뜀', {}, { firstDay: true, fdKeep: true, skipFn: (r, o, p, k) => { const b2 = o.m.get(k - 1); return b2 > 0 && p / b2 - 1 < -0.05; } });
    X('F 가격·환율', '확인 문턱을 종목 변동성에 맞춤(1×월 변동성, 5~30%)', { ck: 'f4', thrFn: r => Math.max(0.05, Math.min(0.3, 1 * (r.x[VOLAT] || 0.1))) });
    X('F 가격·환율', '확인 문턱 1.5×월 변동성(5~30%)', { ck: 'f4b', thrFn: r => Math.max(0.05, Math.min(0.3, 1.5 * (r.x[VOLAT] || 0.1))) });
    X('F 가격·환율', '확인 문턱을 금리 국면별로(금리 상승 중 15%, 아니면 10%)', { ck: 'f5', thrFn: r => (rateJ(mi(r.ym)) === true ? 0.15 : 0.1) });
    X('F 가격·환율', '확인 기준점을 돌파 달 종가로(지금은 다음 달 시가)', { ck: 'f6', refClose: true });
    X('G 일봉', '최근 3개월에 하루 ±30% 넘게 움직인 종목 제외', {}, { skipFn: (r, o, p, k) => { const a = dailyRets(r.y, k - 3, k - 1); return !!a && a.some(v => Math.abs(v) > 0.3); } });
    X('G 일봉', '최근 3개월에 상한가(하루 +29% 이상)가 있었던 한국 종목 제외', {}, { skipFn: (r, o, p, k) => { if (!isKR(r.y)) return false; const a = dailyRets(r.y, k - 3, k - 1); return !!a && a.some(v => v >= 0.29); } });
    X('G 일봉', '최근 3개월에 상한가가 있었던 한국 종목만(미국은 그대로)', {}, { skipFn: (r, o, p, k) => { if (!isKR(r.y)) return false; const a = dailyRets(r.y, k - 3, k - 1); return !(a && a.some(v => v >= 0.29)); } });
    posts.push(() => post12('22-', '22 매수 신호 2'));
  }

  if (on(73)) {                                                                // ═════ 묶음 73: 이미 많이 오른 종목(확인 달 종가가 10이평의 2배 근처 이상)을 후보에서 뺀다 — 사용자 지적(2026-12-01): 매수 대상인데 익절 2배 '도달·트레일 중'인 종목(예 지니언스, 10이평 +113%)이 후보로 나옴
    const S = n => `73-${n}`;
    const X = (sec, name, cond) => {
      const ck = 'z73' + sec + name, m = mk({ ck, cond, off: 'x2' }), cand = candOf(m);
      add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: OLD10 }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6 } });
    };
    X('기준', '기준(2배 거르기 없음)', () => true);
    const gapOf = (o, j) => { const m = maAtN(o, j, 10), c = cl(o, j); return m && c ? c / m - 1 : null; };
    [[2.0, '2배(+100%)'], [1.8, '+80%'], [1.6, '+60%'], [1.5, '+50%'], [1.3, '+30%']].forEach(([lim, nm]) =>
      X('A 10이평 대비 너무 높음 제외', `확인 달 종가가 10이평의 ${lim}배(${nm}) 이상이면 제외`, ({ o, j }) => { const g = gapOf(o, j); return g == null || g + 1 < lim; }));
    X('B 급등 제외', '확인 달 종가가 12개월 전 종가의 3배 이상이면 제외', ({ o, j }) => { const a = cl(o, j), b2 = cl(o, j - 12); return !(a > 0 && b2 > 0) || a / b2 < 3; });
    X('B 급등 제외', '확인 달 종가가 12개월 전 종가의 2배 이상이면 제외', ({ o, j }) => { const a = cl(o, j), b2 = cl(o, j - 12); return !(a > 0 && b2 > 0) || a / b2 < 2; });
    X('B 급등 제외', '확인 달 종가가 3개월 전 종가의 1.8배 이상이면 제외(최근 급등)', ({ o, j }) => { const a = cl(o, j), b2 = cl(o, j - 3); return !(a > 0 && b2 > 0) || a / b2 < 1.8; });
    X('C 대조', '10이평의 2배 이상인 종목만 삼(반대로 해 보기)', ({ o, j }) => { const g = gapOf(o, j); return g != null && g + 1 >= 2.0; });
    posts.push(() => { log(''); log('## 73 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고, 거래 평균도 나빠지지 않을 때만 채택. 결과를 보고 기준을 바꾸지 않음. 제외 조건은 확인 달 값(월말에 알 수 있는 값)만 사용. 사용자 지적 사례 하나가 계기라 과적합 위험이 큼(한 건 때문에 규칙을 바꾸지 않음).'); });
    posts.push(() => post12('73-', '73 이미 많이 오른 종목 제외'));
    posts.push(() => safe('73 진단', () => { let t = 0, h2 = 0, h15 = 0; mk({ off: 'x2' }).forEach(arr => arr.forEach(e => { const o = px(e.r.y), j = e.cj; const g = gapOf(o, j); if (g == null) return; t++; if (g + 1 >= 2) h2++; if (g + 1 >= 1.5) h15++; })); log(''); log(`## 73 진단 — 확인 후보 ${t}건 중 확인 달 종가가 10이평의 2배 이상 ${h2}건(${t ? (h2 / t * 100).toFixed(1) : 0}%), 1.5배 이상 ${h15}건(${t ? (h15 / t * 100).toFixed(1) : 0}%)`); }));
  }

  if (on(74)) {                                                                // ═════ 묶음 74: 한국 후보가 실제 판매 기준(6이평)을 이미 밑돌면 후보에서 뺀다 — 후보 풀의 가상 포지션은 10이평 기준이라 '10이평 위·6이평 아래'인 종목이 매수 대상이면서 유예 대상이 될 수 있는 틈
    const S = n => `74-${n}`;
    const X = (sec, name, cond) => {
      const ck = 'z74' + sec + name, m = mk({ ck, cond, off: 'k6' }), cand = candOf(m);
      add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: OLD10 }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6 } });
    };
    X('기준', '기준(6이평 거르기 없음)', () => true);
    const below6 = ({ o, j, r }) => { if (!isKR(r.y)) return false; const m6 = maAtN(o, j, 6), c = cl(o, j); return !!(m6 && c && c < m6); };
    X('A 판매 이평 아래 제외', '한국: 확인 달 종가가 6이평 아래면 제외(미국은 10이평=판매 기준이라 이미 위)', c => !below6(c));
    X('B 여유 두기', '한국: 확인 달 종가가 6이평의 1.03배 이상일 때만(바로 유예에 걸리지 않게)', ({ o, j, r }) => { if (!isKR(r.y)) return true; const m6 = maAtN(o, j, 6), c = cl(o, j); return !(m6 && c) || c >= m6 * 1.03; });
    X('C 대조', '한국: 6이평 아래인 종목만 삼(반대로 해 보기)', c => below6(c) || !isKR(c.r.y));
    posts.push(() => { log(''); log('## 74 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고, 거래 평균도 나빠지지 않을 때만 채택. 성적이 같으면(±0.3%p) 논리 정리 목적으로 넣을지 사용자 판단. 결과를 보고 기준을 바꾸지 않음.'); });
    posts.push(() => post12('74-', '74 한국 판매 이평(6이평) 아래 후보 제외'));
    posts.push(() => safe('74 진단', () => { let t = 0, b6 = 0; mk({ off: 'k6' }).forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const o = px(e.r.y), j = e.cj, m6 = maAtN(o, j, 6), c = cl(o, j); if (!(m6 && c)) return; t++; if (c < m6) b6++; })); log(''); log(`## 74 진단 — 한국 확인 후보 ${t}건 중 확인 달 종가가 6이평 아래 ${b6}건(${t ? (b6 / t * 100).toFixed(1) : 0}%)`); }));
  }


  // ═════ 묶음 23: 후보 순위 2 — 지표 하나씩 순위(양방향)·추세 매끄러움·위험조정·가속·베타·업종 모멘텀·한미 백분위·국면별·시장 우선·시총 섞기·종목 성적 기억·환율 국면 (10이평 · 한국6/미국10 규칙)
  if (on(23)) {
    const S = n => `23-${n}`;
    const Y = (sec, name, candFn) => { const cand = candFn(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: OLD10 }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6 } }); };
    Y('기준', '기준(점수 순)', m => candOf(m));
    const sortKey = (m, f, dir) => wrap(m, a => { const rows = a.map(e => { const v = f(e); return [e, v == null || !Number.isFinite(v) ? null : v]; }); rows.sort((x, y) => (x[1] == null) - (y[1] == null) || (x[1] == null ? 0 : dir * (y[1] - x[1]))); return rows.map(x => x[0]); });
    const mixKey = (m, f, w) => wrap(m, a => { const rk = (g) => { const r = new Map(), s2 = [...a].sort((x, y) => (g(y) ?? -1e18) - (g(x) ?? -1e18)); s2.forEach((e, i) => r.set(e, i)); return r; }; const r0 = rk(e => e.s), r1 = rk(f); return [...a].sort((x, y) => (r0.get(x) + w * r1.get(x)) - (r0.get(y) + w * r1.get(y))); });
    // A 지표 하나씩(양방향): m_ 거시·시장 구분 지표는 같은 달 후보끼리 값이 같거나 의미 없어 뺌
    F.forEach((nm, j) => { if (/^m_|^us$|^etf$/.test(nm)) return; [1, -1].forEach(dir => Y('A 지표 하나씩 순위', `${nm} ${dir > 0 ? '큰 순' : '작은 순'}`, m => sortKey(m, e => e.r.x[j], dir))); });
    // B 새 순위 기준
    Y('B 새 순위 기준', '추세가 매끄러운 순(12개월 직선 회귀 R²)', m => sortKey(m, e => r2K(px(e.r.y), e.cj), 1));
    Y('B 새 순위 기준', '12개월 수익률÷변동성이 큰 순', m => sortKey(m, e => e.r.x[fi('ret12')] / Math.max(0.03, e.r.x[fi('volat12')] || 0.1), 1));
    Y('B 새 순위 기준', '모멘텀 가속이 큰 순(최근 3개월 수익 − 그 전 3개월 수익)', m => sortKey(m, e => { const o = px(e.r.y), a = cl(o, e.cj), b2 = cl(o, e.cj - 3), c2 = cl(o, e.cj - 6); return a > 0 && b2 > 0 && c2 > 0 ? (a / b2 - 1) - (b2 / c2 - 1) : null; }, 1));
    Y('B 새 순위 기준', '베타(지수 민감도) 낮은 순', m => sortKey(m, e => betaK(px(e.r.y), e.cj, IDXKEY(e.r.y)), -1));
    Y('B 새 순위 기준', '베타 높은 순(대조)', m => sortKey(m, e => betaK(px(e.r.y), e.cj, IDXKEY(e.r.y)), 1));
    Y('B 새 순위 기준', '점수÷변동성(12개월) 큰 순(위험조정)', m => sortKey(m, e => e.s / Math.max(0.03, e.r.x[fi('volat12')] || 0.1), 1));
    Y('B 새 순위 기준', '점수 − 변동성(12개월) 벌점', m => sortKey(m, e => e.s - 1 * (e.r.x[fi('volat12')] || 0.1), 1));
    Y('B 새 순위 기준', '업종(SIC) 12개월 수익률 중앙값이 큰 순', m => sortKey(m, e => { const g = sicG(e.r.y); return g ? secMed(g, e.cj) : null; }, 1));
    // C 섞기·국면
    Y('C 섞기·국면', '한·미 각각 점수 백분위로 바꾼 뒤 순위(같은 잣대)', m => wrap(m, a => { const pc2 = new Map(); [true, false].forEach(kr => { const g = a.filter(e => isKR(e.r.y) === kr).sort((x, y) => y.s - x.s); g.forEach((e, i) => pc2.set(e, g.length > 1 ? i / (g.length - 1) : 0)); }); return [...a].sort((x, y) => pc2.get(x) - pc2.get(y)); }));
    Y('C 섞기·국면', '금리 상승 중엔 변동성 낮은 순, 아니면 점수 순', m => wrap(m, (a, ym) => (rateJ(mi(ym)) === true ? [...a].sort((x, y) => (x.r.x[fi('volat12')] ?? 9) - (y.r.x[fi('volat12')] ?? 9)) : a)));
    Y('C 섞기·국면', '지수가 더 강한(6개월 수익률) 시장의 후보 먼저', m => wrap(m, (a, ym) => { if (!a.length) return a; const k = mi(ym) + 1, rk = key => { const x = idxAt(key, k - 1), y = idxAt(key, k - 7); return x > 0 && y > 0 ? x / y : 1; }; const krBetter = rk('ks') >= rk('sp'); return [...a].map((e, i) => [e, i]).sort((x, y) => ((isKR(x[0].r.y) === krBetter ? 0 : 1) - (isKR(y[0].r.y) === krBetter ? 0 : 1)) || x[1] - y[1]).map(x => x[0]); }));
    Y('C 섞기·국면', '원화 약세(12개월 환율 상승)면 미국 후보 먼저, 아니면 한국 후보 먼저', m => wrap(m, (a, ym) => { if (!a.length) return a; const k = mi(ym) + 1, weak = fx(k - 1) > fx(k - 13); return [...a].map((e, i) => [e, i]).sort((x, y) => ((isKR(x[0].r.y) === !weak ? 0 : 1) - (isKR(y[0].r.y) === !weak ? 0 : 1)) || x[1] - y[1]).map(x => x[0]); }));
    const capAt = (e) => { const o = px(e.r.y), c0 = cl(o, e.cj), cap = CAPM.get(e.r.y); return c0 > 0 && cap > 0 && o.lastC > 0 ? cap * c0 / o.lastC : null; };
    const CAPM = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')).forEach(x => CAPM.set(x.y, x.cap)); } catch (e) {}
    Y('C 섞기·국면', '점수 순위 + 시총 큰 순위 반반', m => mixKey(m, capAt, 1));
    Y('C 섞기·국면', '점수 순위 + 시총 작은 순위 반반', m => mixKey(m, e => { const v = capAt(e); return v == null ? null : -v; }, 1));
    // D 종목 성적 기억: 같은 종목의 이전 돌파들(12개월 전까지 결과가 난 것)의 평균 정답
    const PRIOR = new Map(); ALL.forEach(r => { (PRIOR.get(r.y) || PRIOR.set(r.y, []).get(r.y)).push(r); });
    const priorMean = (e) => { const L = PRIOR.get(e.r.y) || [], lim = mi(e.r.ym); const v = L.filter(r => r !== e.r && mi(r.ym) + 12 <= lim && Number.isFinite(r.t)).map(r => r.t); return v.length ? mean(v) : null; };
    Y('D 종목 성적 기억', '같은 종목의 이전 돌파 평균 성적이 좋은 순(기억 없으면 뒤)', m => sortKey(m, priorMean, 1));
    Y('D 종목 성적 기억', '점수 순위 + 종목 성적 기억 순위 반반', m => mixKey(m, priorMean, 1));
    Y('D 종목 성적 기억', '이전 돌파 평균 성적이 나쁜 종목 제외(평균 0 미만)', m => wrap(m, a => a.filter(e => { const v = priorMean(e); return v == null || v >= 0; })));
    posts.push(() => post12('23-', '23 후보 순위 2'));
  }


  // ═════ 묶음 24: 점수 모델 2 — 순수 JS 경사 부스팅 트리(GBM)·랜덤포레스트 근사·k-최근접 이웃·분위 회귀·상호작용·부호 제약·그달 안 표준화·국면별/시장별 따로 학습·확인 달 지표로 학습·새 지표(52주 저점 위치·최대 낙폭·일 변동성·상한가·시총·계절·업종)·점수 섞기
  if (on(24)) {
    const S = n => `24-${n}`;
    const gbm = require('./gbm');
    const alt = (name, opts, ck) => {
      const m2 = rescore(opts), old = scored[kA]; scored[kA] = m2;
      let pm; try { pm = mk({ ck: 'q24' + ck }); } finally { scored[kA] = old; }
      add(S('점수 모델'), '10이평 · ' + name, { cand: candOf(pm), rule: rule10, o: OLD10 }); add(S('점수 모델'), '한국6·미국10 · ' + name, { cand: candOf(pm), rule: rule10, o: { exitMaFn: KR6 } });
      return m2;
    };
    add(S('기준'), '10이평 · 점수 모델 그대로(기준)', { cand: candOf(mBase), rule: rule10, o: OLD10 }); add(S('기준'), '한국6·미국10 · 점수 모델 그대로(기준)', { cand: candOf(mBase), rule: rule10, o: { exitMaFn: KR6 } });
    const gbmModel = opt => (Z, t, ym, w, P, trr) => { const cols = P.map(p => p.j), model = gbm.fit(trr.map(r => r.x), t, cols, opt); return (zx, x) => gbm.predict(model, x); };
    alt('GBM 트리(깊이 3, 300번)', { modelFn: gbmModel({}) }, 'g1');
    alt('GBM 트리(깊이 2, 200번)', { modelFn: gbmModel({ depth: 2, rounds: 200 }) }, 'g2');
    alt('GBM 트리(깊이 5, 잎 80, 200번)', { modelFn: gbmModel({ depth: 5, minLeaf: 80, rounds: 200 }) }, 'g3');
    alt('랜덤포레스트 근사(무작위성 강한 부스팅: 지표 40%·표본 50%·깊이 5)', { modelFn: gbmModel({ depth: 5, minLeaf: 80, ff: 0.4, bag: 0.5, rounds: 300 }) }, 'g4');
    alt('GBM 씨앗 3개 평균', { modelFn: (Z, t, ym, w, P, trr) => { const cols = P.map(p => p.j), ms = [1, 2, 3].map(sd => gbm.fit(trr.map(r => r.x), t, cols, { seed: sd })); return (zx, x) => mean(ms.map(m => gbm.predict(m, x))); } }, 'g5');
    const knn = K => (Z, t, ym, w) => { const idx = w.slice(1).map((v, i) => [Math.abs(v), i]).sort((a, b) => b[0] - a[0]).slice(0, 12).map(a => a[1]); const step = Math.max(1, Math.floor(Z.length / 8000)), pts = [], ts = []; for (let i = 0; i < Z.length; i += step) { pts.push(idx.map(c => Z[i][c])); ts.push(t[i]); } return zx => { const q = idx.map(c => zx[c]), ds = pts.map((p, i) => { let d = 0; for (let c = 0; c < q.length; c++) { const e = p[c] - q[c]; d += e * e; } return [d, i]; }); ds.sort((a, b) => a[0] - b[0]); let sm = 0; for (let i = 0; i < K; i++) sm += ts[ds[i][1]]; return sm / K; }; };
    alt('k-최근접 이웃 50(비슷한 과거 돌파의 평균 정답)', { modelFn: knn(50) }, 'k1');
    alt('k-최근접 이웃 150', { modelFn: knn(150) }, 'k2');
    const quant = tau => (Z, t) => { const d = Z[0].length, w = new Array(d + 1).fill(0); w[0] = (() => { const a = [...t].sort((x, y) => x - y); return a[Math.floor(a.length * tau)]; })(); const n = Z.length; for (let ep = 0; ep < 150; ep++) { const lr = 0.05 / (1 + ep / 30), g = new Array(d + 1).fill(0); for (let i = 0; i < n; i++) { let p = w[0]; for (let c = 0; c < d; c++) p += w[c + 1] * Z[i][c]; const u = t[i] >= p ? -tau : 1 - tau; g[0] += u; for (let c = 0; c < d; c++) g[c + 1] += u * Z[i][c]; } for (let c = 0; c <= d; c++) w[c] -= lr * g[c] / n + (c ? lr * 0.002 * w[c] : 0); } return w; };
    alt('분위 회귀 25%(나쁠 때의 수익을 예측)', { fitFn: quant(0.25) }, 'q1');
    alt('분위 회귀 50%(중앙값 회귀)', { fitFn: quant(0.5) }, 'q2');
    alt('지표 상호작용(기여 큰 6개끼리 곱 15개 추가)', { modelFn: (Z, t, ym, w, P) => { const top = w.slice(1).map((v, i) => [Math.abs(v), i]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(a => a[1]), ex = zx => { const o2 = []; for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) o2.push(zx[top[i]] * zx[top[j]]); return zx.concat(o2); }, Zi = Z.map(ex), w2 = fitRidge(Zi, t, 300); return zx => score(w2, ex(zx)); } }, 'i1');
    const sg = {}; ['gap', 'volat12', 'range', 'body', 'ret1'].forEach(n => { sg[fi(n)] = -1; }); sg[fi('dd36')] = 1;
    alt('부호 제약 릿지(조용한 돌파 방향만 허용: 이격·변동성·봉 길이·봉 몸통·전월 수익은 −, 36개월 낙폭은 +)', { signs: sg }, 's1');
    alt('지표를 그달 안에서 표준화한 뒤 학습·점수', { monthStd: true }, 'm1');
    alt('금리 상승기·아닌 때를 따로 학습', { splitBy: r => rateJ(mi(r.ym)) === true }, 'r1');
    const MKT = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')).forEach(x => MKT.set(x.y, x.mk)); } catch (e) {}
    alt('코스피·코스닥·미국 셋으로 따로 학습', { splitBy: r => MKT.get(r.y) || 'US' }, 'mk1');
    alt('한국·미국 둘로 따로 학습', { splitBy: r => (isKR(r.y) ? 'KR' : 'US') }, 'mk2');
    // 확인 달 지표로 학습·점수: 돌파 신호마다 확인된 달이 있으면 그 달의 가격 지표로 바꿔서 같은 정답으로 학습
    const CJ = new Map(); mBase.forEach(arr => arr.forEach(e => CJ.set(e.r.y + '|' + e.sym, e.cj)));
    alt('확인 달 지표로 학습하고 같은 방식으로 점수', { xFn: r => { const cj = CJ.get(r.y + '|' + r.ym); if (cj) { const x2 = featAt(px(r.y), cj, r.x); if (x2) return x2; } return r.x; } }, 'c1');
    // 새 지표 4+4개
    const LISTCAP = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')).forEach(x => LISTCAP.set(x.y, x.cap)); } catch (e) {}
    const nF = F.length;
    const newF = r => { const o = px(r.y), t0 = mi(r.ym), x = r.x.slice(); const c0 = cl(o, t0);
      let mn = 1e18, pk = -1, mdd = 0, ok = true; for (let j = 11; j >= 0; j--) { const v = cl(o, t0 - j), l = o.lo.get(t0 - j); if (!(v > 0)) { ok = false; break; } if (l > 0) mn = Math.min(mn, l); pk = Math.max(pk, v); mdd = Math.min(mdd, v / pk - 1); }
      x[nF] = ok && mn < 1e17 ? c0 / mn - 1 : NaN; x[nF + 1] = ok ? mdd : NaN;
      const dr = dailyRets(r.y, t0 - 2, t0); x[nF + 2] = dr && dr.length > 10 ? sdOf(dr) : NaN; const dr6 = dailyRets(r.y, t0 - 5, t0); x[nF + 3] = dr6 ? dr6.filter(v => v >= 0.29).length : NaN;
      const cap = LISTCAP.get(r.y); x[nF + 4] = cap > 0 && c0 > 0 && o.lastC > 0 ? Math.log10(cap * c0 / o.lastC) : NaN; const mo = r.ym % 100; x[nF + 5] = Math.sin(2 * Math.PI * mo / 12); x[nF + 6] = Math.cos(2 * Math.PI * mo / 12);
      const g = sicG(r.y), md = g ? secMed(g, t0) : null; x[nF + 7] = md != null ? md : NaN; return x; };
    alt('새 지표 4개(52주 저점 위치·12개월 최대 낙폭·일 변동성·6개월 상한가 일수) 추가', { xFn: r => newF(r), extraCols: [nF, nF + 1, nF + 2, nF + 3] }, 'n1');
    alt('새 지표 4개(시총·계절 사인/코사인·업종 12개월 수익률) 추가', { xFn: r => newF(r), extraCols: [nF + 4, nF + 5, nF + 6, nF + 7] }, 'n2');
    alt('새 지표 8개 모두 추가', { xFn: r => newF(r), extraCols: [nF, nF + 1, nF + 2, nF + 3, nF + 4, nF + 5, nF + 6, nF + 7] }, 'n3');
    // 점수 섞기: 릿지·k-최근접·분위 회귀의 월별 백분위 평균
    { const mk1 = scored[kA], mk2 = rescore({ modelFn: knn(50) }), mk3 = rescore({ fitFn: quant(0.25) }), mk4 = rescore({ modelFn: gbmModel({}) });
      const pctMap = mp => { const out = new Map(); mp.forEach((arr, ym) => { const n = arr.length; arr.forEach((x, i) => out.set(x.r.y + '|' + ym, n > 1 ? 1 - i / (n - 1) : 0.5)); }); return out; };
      const p1 = pctMap(mk1), p2 = pctMap(mk2), p3 = pctMap(mk3), p4 = pctMap(mk4);
      [['릿지+k-최근접+분위 회귀', [p1, p2, p3]], ['릿지+GBM', [p1, p4]], ['릿지+k-최근접+분위+GBM', [p1, p2, p3, p4]]].forEach(([nm, ps], i) => {
        const bl = new Map(); mk1.forEach((arr, ym) => { const a2 = arr.map(x => ({ r: x.r, s: mean(ps.map(p => p.get(x.r.y + '|' + ym) ?? 0.5)) })); a2.sort((x, y) => y.s - x.s); bl.set(ym, a2); });
        const old = scored[kA]; scored[kA] = bl; let pm; try { pm = mk({ ck: 'q24bl' + i }); } finally { scored[kA] = old; }
        add(S('점수 섞기'), '10이평 · ' + nm + ' 백분위 평균', { cand: candOf(pm), rule: rule10, o: OLD10 }); add(S('점수 섞기'), '한국6·미국10 · ' + nm + ' 백분위 평균', { cand: candOf(pm), rule: rule10, o: { exitMaFn: KR6 } }); }); }
    posts.push(() => post12('24-', '24 점수 모델 2'));
  }


  // ═════ 묶음 25: 비중·포트폴리오 2 — 불타기·물타기·지수 상태별 종목 수·VIX별 현금·변동성 목표·낙폭 회로 차단·낙폭 때 절반 현금·수익곡선 이탈 때 지수로·부진 때 종목 수 줄이기·코어·위성 비율·레버리지 (10이평 · 한국6/미국10)
  if (on(25)) {
    const S = n => `25-${n}`;
    const Z = (sec, name, extra, candFn) => { const cand = (candFn || candOf)(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } }); };
    Z('기준', '기준', {});
    const spR = k => { const a = idxAt('sp', k), b2 = idxAt('sp', k - 1); return a && b2 ? (a * fx(k)) / (b2 * fx(k - 1)) - 1 : 0; };
    // A 불타기·물타기
    [0.2, 0.5].forEach(g => [0.5, 1].forEach(f => Z('A 불타기·물타기', `보유 종목이 +${g * 100}%가 되면 처음 산 금액의 ${f}배 추가(1회)`, { addFn: (h, k) => { if (h.added) return 0; if (h.last >= h.buyPx * (1 + g)) { h.added = true; return f; } return 0; } })));
    Z('A 불타기·물타기', '보유 종목이 이평 위에서 −10%가 되면 처음 금액의 0.5배 추가(물타기 대조)', { addFn: (h, k) => { if (h.added) return 0; const m = ma10(h.px, k); if (m && h.last > m && h.last <= h.buyPx * 0.9) { h.added = true; return 0.5; } return 0; } });
    // B 지수·시장 상태별 종목 수·현금
    Z('B 상태별 종목 수·현금', '지수(코스피·S&P500)가 둘 다 10이평 위면 6종목, 하나만 위면 4종목, 둘 다 아래면 3종목', { nFn: (ym) => { const k = mi(ym), n = [idxBelow('sp', k), idxBelow('ks', k)].filter(v => v === true).length; return n === 0 ? 6 : n === 1 ? 4 : 3; } });
    Z('B 상태별 종목 수·현금', '최근 12개월 전략 수익이 마이너스면 2종목, 아니면 4종목', { nFn: (ym, list, st) => (st.nM >= 12 && st.ret12 < 0 ? 2 : 4) });
    Z('B 상태별 종목 수·현금', '최근 12개월 전략 수익이 마이너스면 6종목(분산), 아니면 4종목', { nFn: (ym, list, st) => (st.nM >= 12 && st.ret12 < 0 ? 6 : 4) });
    Z('B 상태별 종목 수·현금', 'VIX 20/30/40 이상이면 현금 25/40/50%', { cashKeepFn: (k) => { const v = num(mc(ymOf(k - 1)).vix); return v == null ? 0 : v >= 40 ? 0.5 : v >= 30 ? 0.4 : v >= 20 ? 0.25 : 0; } });
    Z('B 상태별 종목 수·현금', 'VIX 30 이상이면 현금 50%', { cashKeepFn: (k) => { const v = num(mc(ymOf(k - 1)).vix); return v != null && v >= 30 ? 0.5 : 0; } });
    [0.15, 0.2, 0.3].forEach(tv => Z('C 변동성 목표', `전략 12개월 변동성이 연 ${tv * 100}%를 넘으면 그만큼 현금(목표 변동성)`, { cashKeepFn: (k, st) => (st.vol12 ? Math.max(0, 1 - tv / st.vol12) : 0) }));
    // D 낙폭 대응
    [0.1, 0.15, 0.2].forEach(d => Z('D 낙폭 대응', `전략 낙폭이 −${d * 100}%보다 깊은 동안 신규 매수 쉼(회로 차단)`, { buyBlock: (k, ym, st) => st.dd <= -d }));
    [0.15, 0.2].forEach(d => Z('D 낙폭 대응', `전략 낙폭이 −${d * 100}%보다 깊어지면 보유 종목 절반을 현금으로`, { exitFn: (h, k, hp) => { if (hp.st.dd > -0.05) h.derisk = false; if (hp.st.dd <= -d && !h.derisk) { h.derisk = true; hp.part(0.5, 'derisk'); } return null; } }));
    Z('D 낙폭 대응', '전략 수익곡선이 자기 10개월 평균 아래면 전부 팔고 S&P500(원화)에 두기', { exitFn: (h, k, hp) => (hp.st.eqBelow ? 'eqoff' : null), buyBlock: (k, ym, st) => st.eqBelow, cashRetFn: (k, st) => (st.eqBelow ? spR(k) : 0) });
    Z('D 낙폭 대응', '전략 수익곡선이 자기 6개월 평균 아래면 전부 팔고 S&P500에 두기', { eqMaN: 6, exitFn: (h, k, hp) => (hp.st.eqBelow ? 'eqoff' : null), buyBlock: (k, ym, st) => st.eqBelow, cashRetFn: (k, st) => (st.eqBelow ? spR(k) : 0) });
    posts.push(() => { post12('25-', '25 비중·포트폴리오 2'); post25(); });
    function post25() {                                                       // 전략 월 수익률에 지수·레버리지를 섞는 계산(전략 자체는 그대로)
      const mkRet = (v) => simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand }, DEP).rets.filter(x => !x.partial);
      const bases = V.filter(v => /기준$/.test(v.name) && String(v.sec).startsWith('25-기준'));
      bases.forEach(v => safe('25 코어·위성', () => {
        const rs = mkRet(v), ks = rs.map(x => x.k), arr = rs.map(x => x.r);
        const idxR = key => ks.map(k => { const a = idxAt(key, k), b2 = idxAt(key, k - 1); return a && b2 ? (key === 'ks' ? a / b2 : (a * fx(k)) / (b2 * fx(k - 1))) - 1 : 0; });
        log(''); log(`## 25 코어·위성 — ${v.name}: 전략 비중 W% + 지수 (100−W)% (매월 재조정, 연평균 · 낙폭)`);
        [['sp', 'S&P500'], ['nq', '나스닥100'], ['ks', '코스피']].forEach(([key, nm]) => { const ix = idxR(key); const cells = [100, 70, 50, 30, 10].map(W => { const a = arr.map((x, i) => W / 100 * x + (1 - W / 100) * ix[i]); return `${W}%: ${pc(cagrOf(a))} · ${pc(mddOf(a))}`; }); log(`${nm.padEnd(10)} ${cells.join('   ')}`); });
        const ix = idxR('sp'); let idx = 1, pk = 1; const dyn = arr.map((x, i) => { const dd = idx / pk - 1, w = Math.max(0.2, Math.min(1, 1 + 2 * dd)); const r = w * x + (1 - w) * ix[i]; idx *= 1 + x; pk = Math.max(pk, idx); return r; });
        log(`낙폭이 깊을수록 전략 비중을 줄이고 S&P500을 늘림(비중 = 1 + 2×낙폭, 최소 20%): ${pc(cagrOf(dyn))} · ${pc(mddOf(dyn))}`);
        log('레버리지(전략 수익률×L − (L−1)×(미국 기준금리+1%)÷12):');
        [1, 1.2, 1.5, 2].forEach(L => { const a = arr.map((x, i) => { const ff = num(mc(ymOf(ks[i] - 1)).ff); return L * x - (L - 1) * ((ff == null ? 2 : ff) / 100 + 0.01) / 12; }); log(`  ${L}배: ${pc(cagrOf(a))} · ${pc(mddOf(a))}`); });
      }));
    }
  }


  // ═════ 묶음 26: 매도 2 — ATR 트레일·변동성 손절·RSI 익절·월별 점수 재계산·갈아타기·지수/업종 대비 부진·유예 조건(변동성·이탈 깊이·동시 이탈·한미 따로)·보유 기간별 이평·매수가 2배 익절·장대음봉·거래량 급증 하락·단계적 매도·위험 회피·금리 대상/문턱·채널 이탈·WMA/Hull/KAMA (10이평 · 한국6/미국10)
  if (on(26)) {
    const S = n => `26-${n}`;
    const VOLF = fi('volat12');
    const W = (sec, name, extra, rule) => { const rl = rule || rule10, cand = rule ? candOf(mk({ ck: 'w26' + sec + name }, rl)) : candOf(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rl, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rl, o: { exitMaFn: KR6, ...extra } }); };
    W('기준', '기준', {});
    // A 손절·익절 규칙
    [2, 3, 4].forEach(kk => W('A 변동폭 트레일·손절', `ATR(14개월) ${kk}배 트레일: 고점 종가에서 ${kk}×ATR 내려오면 판매`, { exitFn: (h, k) => { const a = atrK(h.px, k); return a && h.last <= h.peak - kk * a ? 'atr' : null; } }));
    [1, 2, 3].forEach(mm => W('A 변동폭 트레일·손절', `변동성 비례 손절: 매수가에서 ${mm}×(12개월 월 변동성)만큼 내려오면 판매`, { exitFn: (h, k) => { const v = h.buyFeats && h.buyFeats[VOLF]; return v > 0 && h.last <= h.buyPx * (1 - mm * v) ? 'volstop' : null; } }));
    W('A 변동폭 트레일·손절', '월봉 RSI(14)가 85를 넘으면 절반 익절(1회)', { exitFn: (h, k, hp) => { if (!h.rsiDone) { const v = rsiK(h.px, k); if (v != null && v > 85) { h.rsiDone = true; hp.part(0.5, 'rsi'); } } return null; } });
    W('A 변동폭 트레일·손절', '매수가의 2배에 닿은 뒤 처음 10이평 아래로 내려오면 즉시 판매(익절 기준을 매수가로)', { tpTrail: 0, exitFn: (h, k) => { if (h.last >= 2 * h.buyPx) h.tp2 = true; const m = ma10(h.px, k); return h.tp2 && m && h.last < m ? 'tp2buy' : null; } });
    W('A 변동폭 트레일·손절', '6개월 최저가 아래로 내려오면 판매(채널 이탈)', { exitFn: (h, k) => { let mn = 1e18; for (let j = 1; j <= 6; j++) { const v = h.px.lo.get(k - j); if (!(v > 0)) return null; mn = Math.min(mn, v); } return h.last < mn ? 'chan' : null; } });
    // B 점수·상대 비교로 판매
    const keep = {}; rescore({ keep });
    const evSc = {}; scored[kA].forEach((arr, ym) => { const Y = Math.floor(ym / 100); (evSc[Y] = evSc[Y] || []).push(...arr.map(x => x.s)); });
    const sdS = sdOf(Object.values(evSc).flat());
    const reScore = (h, k) => { const M = keep[Math.floor(ymOf(k) / 100)]; if (!M || !h.buyFeats) return null; const x2 = featAt(h.px, k, h.buyFeats); return x2 ? score(M.w, z({ x: x2 }, M.P)) : null; };
    [0.1, 0.2, 0.3].forEach(q => W('B 점수·상대 비교', `보유 종목 점수를 매달 다시 계산해서 그해 점수 하위 ${q * 100}%면 판매`, { exitFn: (h, k) => { if (h.buyK === k) return null; const v = reScore(h, k), arr = evSc[Math.floor(ymOf(k) / 100)]; return v != null && arr && v < pctl(arr, q) ? 'rescore' : null; } }));
    [0.5, 1].forEach(mg => W('B 점수·상대 비교', `갈아타기: 새 1위 후보 점수가 보유 최저 점수보다 ${mg}σ 넘게 높으면 그 종목 교체`, { exitFn: (h, k, hp) => { if (h.buyK === k) return null; const low = hp.holds.reduce((a, x) => (a == null || (x.buyScore ?? 9) < (a.buyScore ?? 9) ? x : a), null); if (low !== h) return null; const top = hp.cands.find(e => !hp.holds.some(x => x.y === e.r.y)); return top && top.s - (h.buyScore ?? 0) >= mg * sdS ? 'swap' : null; } }));
    W('B 점수·상대 비교', '지수 대비 3개월 연속 부진하면 판매', { exitFn: (h, k) => { if (h.buyK >= k - 2) return null; const key = IDXKEY(h.y); for (let j = 0; j < 3; j++) { const a = cl(h.px, k - j), b2 = cl(h.px, k - j - 1), ia = idxAt(key, k - j), ib = idxAt(key, k - j - 1); if (!(a > 0 && b2 > 0 && ia > 0 && ib > 0) || a / b2 >= ia / ib) return null; } return 'weak'; } });
    W('B 점수·상대 비교', '12개월 수익률이 업종(SIC) 중앙값보다 낮으면 판매(미국만)', { exitFn: (h, k) => { const g = sicG(h.y); if (!g || h.buyK === k) return null; const md = secMed(g, k), c1 = cl(h.px, k - 12); return md != null && c1 > 0 && h.last / c1 - 1 < md ? 'secweak' : null; } });
    W('B 점수·상대 비교', '지수가 10이평 아래이고 금리가 오르는 중이면 보유 전부 판매(위험 회피)', { exitFn: (h, k) => (idxBelow(IDXKEY(h.y), k) === true && rateJ(k) === true ? 'riskoff' : null) });
    // C 월봉 모양으로 판매
    W('C 월봉 모양', '월봉 몸통이 −15% 이하이거나(장대음봉) 윗꼬리가 봉 폭의 60%를 넘는 음봉이면 판매', { exitFn: (h, k) => { const op = h.px.op.get(k), hi = h.px.hi.get(k), lo = h.px.lo.get(k), c0 = h.last; if (!(op > 0 && hi > 0 && lo > 0) || h.buyK === k) return null; const hl = hi - lo || 1; return (c0 - op) / op <= -0.15 || (c0 < op && (hi - Math.max(op, c0)) / hl > 0.6) ? 'candle' : null; } });
    W('C 월봉 모양', '거래량이 12개월 평균의 2배 넘게 터지며 −10% 넘게 빠지면 판매', { exitFn: (h, k) => { const v = h.px.vol.get(k), av = avgV(h.px, k - 1, 12), c1 = cl(h.px, k - 1); return v > 0 && av && v >= 2 * av && c1 > 0 && h.last / c1 - 1 <= -0.1 ? 'volcrash' : null; } });
    // D 유예 조건
    const vmed = pctl(ALL.map(r => r.x[VOLF]).filter(Number.isFinite), 0.5);
    W('D 유예 조건', '변동성 큰 종목은 유예 3달, 작은 종목은 유예 1달', { graceN2: (h) => ((h.buyFeats && h.buyFeats[VOLF] >= vmed) ? 3 : 1) });
    W('D 유예 조건', '변동성 큰 종목은 유예 1달, 작은 종목은 유예 3달', { graceN2: (h) => ((h.buyFeats && h.buyFeats[VOLF] >= vmed) ? 1 : 3) });
    const depthG = maFn => (h, k) => { const m = maFn(h, k); if (!m) return undefined; const d = h.last / m - 1; return d >= -0.03 ? 2 : d <= -0.1 ? 1 : undefined; };
    W('D 유예 조건', '이평보다 −3% 이내로만 내려오면 유예 2달, −10% 이하로 깊게 내려오면 즉시', { graceN2: (h, k) => depthG((x, kk) => (isKR(x.y) && false ? 0 : ma10(x.px, kk)))(h, k) });
    W('D 유예 조건', '유예 중 첫 이탈 가격보다 −15% 더 떨어지면 즉시 판매', { graceN2: (h, k) => { if (h.fbp == null) h.fbp = h.last; return h.last <= h.fbp * 0.85 ? 1 : undefined; }, exitFn: (h, k) => { const m = ma10(h.px, k); if (m && h.last >= m) h.fbp = null; return null; } });
    W('D 유예 조건', '유예 중 이평 위로 올라와도 이탈 횟수를 초기화하지 않고 누적', { graceNoReset: true });
    W('D 유예 조건', '이평 아래 보유 종목이 3개 넘게 동시에 생기면(시장 급락) 유예 3달로 연장', { graceN2: (h, k, ctx) => (ctx.nBelow >= 3 ? 3 : undefined) });
    W('D 유예 조건', '한국은 유예 1달·미국은 유예 3달', { graceN2: (h) => (isKR(h.y) ? 1 : 3) });
    W('D 유예 조건', '한국은 유예 3달·미국은 유예 1달', { graceN2: (h) => (isKR(h.y) ? 3 : 1) });
    W('D 유예 조건', '한국은 유예 2달·미국은 유예 4달', { graceN2: (h) => (isKR(h.y) ? 2 : 4) });
    W('D 유예 조건', '매수 후 6개월 안에는 유예 1달, 그 뒤에는 유예 2달', { graceN2: (h, k) => (k - h.buyK < 6 ? 1 : 2) });
    W('D 유예 조건', '단계적 매도: 처음 이탈 달에 절반 팔고 다음 달에도 아래면 나머지', { exitFn: (h, k, hp) => { if (h.graceCnt === 1 && !h.halfSold) { h.halfSold = true; hp.part(0.5, 'half'); } if (h.graceCnt === 0) h.halfSold = false; return null; } });
    // E 판매 이평 모양
    const wmaK = (o, k, n) => { let sm = 0, ws = 0; for (let j = 0; j < n; j++) { const v = cl(o, k - j); if (!(v > 0)) return null; sm += v * (n - j); ws += n - j; } return sm / ws; };
    const hullK = (o, k, n) => { const h2 = Math.max(2, Math.round(n / 2)), sq = Math.max(2, Math.round(Math.sqrt(n))), ser = []; for (let j = sq - 1; j >= 0; j--) { const a = wmaK(o, k - j, h2), b2 = wmaK(o, k - j, n); if (a == null || b2 == null) return null; ser.push(2 * a - b2); } let sm = 0, ws = 0; ser.forEach((v, i) => { sm += v * (i + 1); ws += i + 1; }); return sm / ws; };
    const kamaC = new Map(); const kamaK = (o, k, n) => { let by = kamaC.get(o); if (!by) { by = new Map(); kamaC.set(o, by); } let ser = by.get(n); if (!ser) { ser = new Map(); const keys = [...o.m.keys()].sort((a, b2) => a - b2), fast = 2 / 3, slow = 2 / 31; let kv = null; keys.forEach((kk, i) => { const c0 = o.m.get(kk); if (i < n) { ser.set(kk, null); kv = c0; return; } let ch = Math.abs(c0 - o.m.get(keys[i - n])), vol = 0; for (let j = 0; j < n; j++) vol += Math.abs(o.m.get(keys[i - j]) - o.m.get(keys[i - j - 1])); const er = vol ? ch / vol : 0, sc = (er * (fast - slow) + slow) ** 2; kv = kv + sc * (c0 - kv); ser.set(kk, kv); }); by.set(n, ser); } return ser.get(k) ?? null; };
    [5, 7, 10].forEach(n => { W('E 판매 이평 모양', `판매 기준을 가중이평(WMA ${n})으로`, { exitMaFn: (h, k) => wmaK(h.px, k, n) }); W('E 판매 이평 모양', `판매 기준을 헐 이평(Hull ${n})으로`, { exitMaFn: (h, k) => hullK(h.px, k, n) }); W('E 판매 이평 모양', `판매 기준을 적응형 이평(KAMA ${n})으로`, { exitMaFn: (h, k) => kamaK(h.px, k, n) }); });
    W('E 판매 이평 모양', '보유 처음 3개월은 10이평, 그 뒤는 5이평', { exitMaFn: (h, k) => maAtN(h.px, k, k - h.buyK < 3 ? 10 : 5) });
    W('E 판매 이평 모양', '보유 처음 3개월은 5이평, 그 뒤는 10이평', { exitMaFn: (h, k) => maAtN(h.px, k, k - h.buyK < 3 ? 5 : 10) });
    W('E 판매 이평 모양', '코스닥은 5이평·코스피는 10이평·미국은 10이평', { exitMaFn: (h, k) => maAtN(h.px, k, /\.KQ$/.test(h.y) ? 5 : 10) });
    W('E 판매 이평 모양', '코스닥은 6이평·코스피는 8이평·미국은 10이평', { exitMaFn: (h, k) => maAtN(h.px, k, /\.KQ$/.test(h.y) ? 6 : isKR(h.y) ? 8 : 10) });
    // F 금리 판단 바꾸기(후보 풀도 같은 규칙으로 다시 만듦)
    const lvl = (key, k) => { const v = rtk(k)[key]; return v != null ? +v : null; };
    const rl = (nm, fn) => ({ ...rule10, rateFn: fn, rateName: nm });
    W('F 금리 판단', '금리 판단을 기준금리(연방기금)가 6개월 전보다 높으면 즉시로', null, rl('기준금리 6개월', k => { const a = num(mc(ymOf(k)).ff), b2 = num(mc(ymOf(k - 6)).ff); return a != null && b2 != null ? a > b2 : null; }));
    W('F 금리 판단', '금리 판단을 10년−2년 스프레드가 6개월 전보다 줄면(평탄화) 즉시로', null, rl('스프레드 6개월', k => { const a = num(mc(ymOf(k)).t10y2y), b2 = num(mc(ymOf(k - 6)).t10y2y); return a != null && b2 != null ? a < b2 : null; }));
    [0.25, 0.5].forEach(th => W('F 금리 판단', `국채 10년이 6개월 전보다 ${th}%p 넘게 올라야 즉시(문턱)`, null, rl('문턱' + th, k => { const a = lvl('dgs10', k), b2 = lvl('dgs10', k - 6); return a != null && b2 != null ? a - b2 > th : null; })));
    W('F 금리 판단', '국채 10년이 직전 6개월 평균보다 높으면 즉시(평균과 비교)', null, rl('평균 6개월', k => { const a = lvl('dgs10', k); let sm = 0, n = 0; for (let j = 1; j <= 6; j++) { const v = lvl('dgs10', k - j); if (v != null) { sm += v; n++; } } return a != null && n >= 4 ? a > sm / n : null; }));
    W('F 금리 판단', '국채 10년이 6개월 전보다 높고 12개월 전보다도 높아야 즉시', null, rl('6·12개월', k => { const a = lvl('dgs10', k), b2 = lvl('dgs10', k - 6), c2 = lvl('dgs10', k - 12); return a != null && b2 != null && c2 != null ? a > b2 && a > c2 : null; }));
    posts.push(() => post12('26-', '26 매도 2'));
  }


  // ═════ 묶음 27: 체결·운용·검증·비교 전략 — 결정 주기·매수일(2·3·5·10거래일·15일·첫 5일 평균·반반)·적립 방식(성장·낙폭 2배·가치평균)·은퇴 인출·배당락·미국 선거 주기·판매 이평×유예×문턱×익절 격자(걸어가며 고르기·PBO·보정 샤프)·가격 잡음·한국/미국 따로 이평·단순 전략 비교(평균회귀·저변동성·시총 상위 보유)
  if (on(27)) {
    const S = n => `27-${n}`;
    const T = (sec, name, extra, candFn, vx = {}) => { const cand = (candFn || candOf)(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rule10, ...vx, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, ...vx, o: { exitMaFn: KR6, ...extra } }); };
    T('기준', '기준', {});
    // A 결정 주기·매수일
    [2, 3].forEach(n => T('A 결정 주기', `${n}개월에 한 번만 사고팔기(그 사이엔 판매 판단도 쉼)`, { decideEvery: n, buyBlock: (k) => (k - mi(201112)) % n !== 0 }));
    const dpx = (kind) => (y, k) => { const D = dailyOf(y); if (!D) return null; const rg = D.month.get(k); if (!rg) return null; const nth = n2 => (rg[0] + n2 - 1 < rg[1] ? D.c[rg[0] + n2 - 1] : null); const day15 = () => { for (let i = rg[0]; i < rg[1]; i++) if (D.d[i] % 100 >= 15) return D.c[i]; return null; };
      if (kind === 'n2') return nth(2); if (kind === 'n3') return nth(3); if (kind === 'n5') return nth(5); if (kind === 'n10') return nth(10); if (kind === 'd15') return day15();
      if (kind === 'avg5') { let t = 0, c0 = 0; for (let n2 = 1; n2 <= 5; n2++) { const v = nth(n2); if (v) { t += v; c0++; } } return c0 ? t / c0 : null; }
      if (kind === 'half') { const a = nth(1), b2 = day15(); return a && b2 ? (a + b2) / 2 : null; } return null; };
    [['n2', '매수를 이틀째 종가에(신호가 하루 늦어도)'], ['n3', '매수를 사흘째 종가에'], ['n5', '매수를 5거래일째 종가에'], ['n10', '매수를 10거래일째 종가에'], ['d15', '매수를 15일(달력) 이후 첫 종가에'], ['avg5', '첫 5거래일 평균가로 매수'], ['half', '1일 종가와 15일 종가의 평균가로 매수(반씩 나눠 사기)']].forEach(([kd, nm]) => T('A 결정 주기', nm, { fdPxFn: dpx(kd) }));
    // B 적립 방식·인출
    T('B 적립·인출', '월 입금액을 해마다 +5%씩 늘리기', { depFn: (k, st, dep, val, def) => dep * Math.pow(1.05, Math.floor((k - mi(201112)) / 12)) });
    T('B 적립·인출', '전략 낙폭이 −15%보다 깊으면 그달 입금 2배', { depFn: (k, st, dep, val, def) => (st.dd <= -0.15 ? 2 * dep : dep) });
    T('B 적립·인출', '가치평균법: 목표 평가액(매월 1% 복리로 커지는 경로)에 맞춰 입금(0~3배)', { depFn: (k, st, dep, val) => { const n = k - mi(201112), target = dep * ((Math.pow(1.01, n + 1) - 1) / 0.01); return Math.max(0, Math.min(3 * dep, target - val)); } });
    [0.04, 0.06].forEach(wr => T('B 적립·인출', `은퇴 인출: 첫 달 1억원, 이후 입금 없이 매년 ${wr * 100}%(월 ${(wr / 12 * 100).toFixed(2)}%)를 인출`, { lump: 1e8, depFn: (k, st, dep, val, def) => (k === mi(201112) ? def : -wr / 12 * 1e8) }, null, { dep: 0, ret: wr }));
    T('B 적립·인출', '그달 배당락이 있는 종목은 구매 건너뜀(배당락 직전 매수 피하기)', { skipFn: (r, o, p, k) => divOf(r.y, k) > 0 });
    [[[2013, 2017, 2021, 2025], '미국 대선 다음 해'], [[2014, 2018, 2022], '중간선거 해'], [[2012, 2016, 2020, 2024], '대선 해'], [[2015, 2019, 2023], '대선 전해']].forEach(([ys, nm]) => T('B 적립·인출', `${nm}(${ys.join('·')})에는 신규 매수 쉼`, { buyBlock: (k) => ys.includes(Math.floor(ymOf(k) / 100)) }));
    // C 가격 잡음(판매 판단에 ±σ 잡음)
    [0.01, 0.02].forEach(sg => [1, 2, 3].forEach(sd => { const nz = (h, k) => 1 + sg * (2 * hash01('nz|' + sd + '|' + h.y + '|' + k) - 1); add(S('C 판단 잡음'), `10이평 · 판매 이평에 ±${sg * 100}% 잡음(씨앗 ${sd})`, { cand: candOf(mBase), rule: rule10, o: { exitMaFn: (h, k) => { const m = ma10(h.px, k); return m ? m * nz(h, k) : m; } } }); add(S('C 판단 잡음'), `한국6·미국10 · 판매 이평에 ±${sg * 100}% 잡음(씨앗 ${sd})`, { cand: candOf(mBase), rule: rule10, o: { exitMaFn: (h, k) => { const m = KR6(h, k); return m ? m * nz(h, k) : m; } } }); }));
    // D 한국/미국 따로 이평 길이(시장 간 검증): 한 시장만 거래하며 판매 이평 3~12
    [3, 4, 5, 6, 7, 8, 9, 10, 12].forEach(n => { [['한국', r => !isKR(r.y)], ['미국', r => isKR(r.y)]].forEach(([nm, skip]) => add(S('D 시장별 이평'), `${nm}만 거래 · 판매 ${n}이평`, { cand: candOf(mBase), rule: rule10, o: { skipFn: (r) => skip(r), exitMaFn: (h, k) => maAtN(h.px, k, n) } })); });
    // E 격자: 판매 이평 × 유예 / × 확인 문턱 / × 익절 (후보 풀도 같은 규칙으로 다시 만듦)
    const mkR = (N, g, tp) => ({ tp, grace: g, rate: true, rateFn: chg('dgs10', 6), rateName: '국채10년 6개월', exitMaN: N });
    const grid = (type, N, g, tp, thr) => { const rl = mkR(N, g, tp), m = mk({ ck: `g27${type}${N}_${g}_${tp}_${thr}`, ...(thr ? { thr } : {}) }, rl); add(S('E 격자 ' + type), `격자${type} 이평 ${N} · 유예 ${g}달 · 익절 ${tp || '없음'} · 문턱 ${(thr || 0.1) * 100}%`, { cand: candOf(m), rule: rl, o: { exitMaN: N }, grid: { type, N, g, tp, thr: thr || 0.1 } }); };
    [4, 5, 6, 7, 8, 10].forEach(N => { [1, 2, 3, 4].forEach(g => grid('A', N, g, 2)); [0.05, 0.075, 0.15, 0.2].forEach(th => grid('B', N, 2, 2, th)); [0, 1.5, 2.5, 3].forEach(tp => grid('C', N, 2, tp)); });
    posts.push(() => { post12('27-', '27 체결·운용·검증'); post27(); });
    function post27() {
      const mkRet = (v) => simulate(ym => v.cand(ym).slice(0, 4), 4, v.C || C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, v.dep != null ? v.dep : DEP);
      // 1) 적립 방식: 돈 가중 수익률(IRR)·최종 평가액
      const irrCf = (cfs, liq) => { const k0 = cfs[0][0], kL = cfs[cfs.length - 1][0], f = r => { let t = 0; cfs.forEach(([k, fl]) => { t += fl / Math.pow(1 + r, k - k0); }); return t + liq / Math.pow(1 + r, kL - k0); }; let lo = -0.05, hi = 0.1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return Math.pow(1 + lo, 12) - 1; };
      log(''); log('## 27 적립·인출 방식 — 돈 가중 수익률(IRR, 입금 시점 반영)·총 입금·최종 세후 평가액(청산 가정)');
      V.filter(v => String(v.sec).startsWith('27-기준') || (String(v.sec) === '27-B 적립·인출' && /입금|가치평균|인출/.test(v.name))).forEach(v => safe('27 적립', () => {
        const sm = mkRet(v), tot = sm.cfs.reduce((a, [k, fl]) => a - fl, 0);
        log(`${v.name.slice(0, 58).padEnd(58)} IRR ${pc(irrCf(sm.cfs, sm.liq)).padStart(7)} · 총 입금(−인출) ${(tot / 1e8).toFixed(2)}억 · 최종 ${(sm.liq / 1e8).toFixed(2)}억`);
      }));
      // 2) 격자 표·걸어가며 고르기·PBO·보정 샤프
      const G = V.filter(v => v.grid && v.full && v.full.yearly), Yrs = YEARS_ALL.filter(y => y < 2026);
      if (G.length >= 10) {
        log(''); log(`## 27 격자 — 판매 이평 × 유예(익절 2배·문턱 10%): 연평균 (행 = 이평, 열 = 유예 1·2·3·4달)`);
        const cell = (type, N, a) => { const v = G.find(x => x.grid.type === type && x.grid.N === N && (type === 'A' ? x.grid.g === a : type === 'B' ? x.grid.thr === a : x.grid.tp === a)); return v ? pc(v.full.cagr).padStart(7) : '      -'; };
        [4, 5, 6, 7, 8, 10].forEach(N => log(`이평 ${String(N).padStart(2)}: ${[1, 2, 3, 4].map(g => cell('A', N, g)).join(' ')}`));
        log('판매 이평 × 확인 문턱 (열 = 5%·7.5%·15%·20%; 10%는 위 표 유예 2달 열):'); [4, 5, 6, 7, 8, 10].forEach(N => log(`이평 ${String(N).padStart(2)}: ${[0.05, 0.075, 0.15, 0.2].map(t => cell('B', N, t)).join(' ')}`));
        log('판매 이평 × 익절 (열 = 없음·1.5배·2.5배·3배; 2배는 위 표 유예 2달 열):'); [4, 5, 6, 7, 8, 10].forEach(N => log(`이평 ${String(N).padStart(2)}: ${[0, 1.5, 2.5, 3].map(t => cell('C', N, t)).join(' ')}`));
        const ycol = v => Yrs.map(y => v.full.yearly[y] ?? 0), M = G.map(ycol), nV = G.length, nY = Yrs.length;
        // 걸어가며 고르기: 그 전 연도 성과가 가장 좋은 설정을 다음 해에 씀(확장 창 / 최근 3년)
        const wf = (mode) => { const chosen = []; const res = []; for (let yi = 4; yi < nY; yi++) { let best = -1, bv = -1e9; for (let i = 0; i < nV; i++) { const lo = mode === 3 ? yi - 3 : 0; let p = 1; for (let j = lo; j < yi; j++) p *= 1 + M[i][j]; const sc2 = Math.pow(p, 1 / (yi - lo)); if (sc2 > bv) { bv = sc2; best = i; } } res.push(M[best][yi]); chosen.push(G[best].name.replace('격자', '')); } return { res, chosen }; };
        const cg = a => Math.pow(a.reduce((p, x) => p * (1 + x), 1), 1 / a.length) - 1;
        const w1 = wf(0), w3 = wf(3), mean0 = []; for (let yi = 4; yi < nY; yi++) mean0.push(mean(M.map(r => r[yi])));
        const bs = V.find(v => v.name === '10이평 · 기준'); const bY = bs ? Yrs.slice(4).map(y => bs.full.yearly[y] ?? 0) : null;
        log(`걸어가며 고르기(${Yrs[4]}~${Yrs[nY - 1]}, 격자 ${nV}개 중 그 전 성과 최고): 확장 창 ${pc(cg(w1.res))} · 최근 3년 ${pc(cg(w3.res))} · 격자 평균 ${pc(cg(mean0))}` + (bY ? ` · 지금 규칙(10이평) ${pc(cg(bY))}` : ''));
        log('  해마다 고른 설정(확장 창): ' + w1.chosen.join(' / '));
        // PBO(CSCV): 연도를 반으로 나눠 앞에서 고른 최고 설정이 뒤에서 중앙값 아래인 비율
        const comb = (n, k) => { const out = []; const rec = (st, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let i = st; i < n; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); } }; rec(0, []); return out; };
        let bad = 0, tot = 0; comb(nY, nY / 2 | 0).forEach(Is => { const set = new Set(Is), Os = [...Array(nY).keys()].filter(i => !set.has(i)); const isM = M.map(r => mean(Is.map(i => r[i]))), osM = M.map(r => mean(Os.map(i => r[i]))); let bi = 0; isM.forEach((v, i) => { if (v > isM[bi]) bi = i; }); const rank = osM.filter(v => v < osM[bi]).length; const w = (rank + 1) / (nV + 1); if (Math.log(w / (1 - w)) <= 0) bad++; tot++; });
        log(`과최적화 확률(PBO): ${(bad / tot * 100).toFixed(0)}% (격자 ${nV}개, 연도 ${nY}개를 반씩 나눈 ${tot}가지; 50%에 가까울수록 '앞에서 고른 설정이 뒤에서 평범', 낮을수록 선택이 통함)`);
        // 보정 샤프 비율(Deflated Sharpe): 격자 최고 설정이 격자 크기만큼 시험한 효과를 빼도 통계적으로 의미 있나
        safe('27 보정 샤프', () => {
          const phi = x => 0.5 * (1 + (() => { const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2); return x >= 0 ? y : -y; })());
          const phiInv = p => { let lo = -8, hi = 8; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
          const series = G.map(v => mkRet(v).rets.filter(x => !x.partial).map(x => x.r)), srs = series.map(a => mean(a) / sdOf(a)), bi = srs.indexOf(Math.max(...srs)), a = series[bi], n2 = a.length, mu = mean(a), sd = sdOf(a), sk = mean(a.map(x => ((x - mu) / sd) ** 3)), ku = mean(a.map(x => ((x - mu) / sd) ** 4)), gam = 0.5772156649, vS = sdOf(srs) ** 2;
          const sr0 = Math.sqrt(vS) * ((1 - gam) * phiInv(1 - 1 / nV) + gam * phiInv(1 - 1 / (nV * Math.E))), sr = srs[bi], dsr = phi((sr - sr0) * Math.sqrt(n2 - 1) / Math.sqrt(1 - sk * sr + (ku - 1) / 4 * sr * sr));
          log(`보정 샤프(Deflated Sharpe): 격자 최고(${G[bi].name.replace('격자', '')}) 월 샤프 ${sr.toFixed(3)}(연 ${(sr * Math.sqrt(12)).toFixed(2)}) · ${nV}번 시험했을 때 우연히 나올 최고 월 샤프 ${sr0.toFixed(3)} → 진짜일 확률 ${(dsr * 100).toFixed(0)}% (95% 넘으면 보정 후에도 유의)`);
        });
      }
      // 3) 거래 단위 부트스트랩(평균 거래 수익 신뢰구간)
      safe('27 부트스트랩', () => { ['10이평 · 기준', '한국6·미국10 · 기준'].forEach(nm => { const v = V.find(x => x.name === nm); if (!v) return; const tr = (mkRet(v).trades || []).filter(t => t.ret != null && t.sellYm).map(t => t.ret), R = rng(11), means = []; for (let i = 0; i < 3000; i++) { let t = 0; for (let j = 0; j < tr.length; j++) t += tr[Math.floor(R() * tr.length)]; means.push(t / tr.length); } log(`거래 단위 부트스트랩 ${nm}: 평균 거래 수익 ${pc(mean(tr))} · 95% 구간 ${pc(pctl(means, 0.025))}~${pc(pctl(means, 0.975))} · 평균이 0 이하일 확률 ${(means.filter(x => x <= 0).length / means.length * 100).toFixed(1)}%`); }); });
      // 4) 단순 전략 비교(범위 전체에서 매달 다시 고르기, 비용 0.15%/월)
      safe('27 단순 전략', () => {
        const U2 = universe(), k0 = mi(201201), k1 = mi(202610), cost = 0.0015;
        const vol12 = (s, k) => { const r = []; for (let j = 0; j < 12; j++) { const a = s.cl.get(k - j), b2 = s.cl.get(k - j - 1); if (!(a > 0 && b2 > 0)) return null; r.push(Math.log(a / b2)); } return sdOf(r); };
        const strat = (pick) => { const out = []; for (let k = k0; k <= k1; k++) { const mem = U2.members(k - 1), ch = pick(mem, k - 1); const rr = []; ch.forEach(s => { const a = s.cl.get(k - 1), b2 = s.cl.get(k); if (a > 0 && b2 > 0) rr.push(b2 / a - 1); }); out.push(rr.length ? mean(rr) - cost : 0); } return out; };
        const rows = [
          ['평균회귀 4종목: 10이평에서 가장 멀리 아래로 빠진 종목(한 달 보유)', (mem, k) => mem.map(s => { const m = smaK({ m: s.cl }, k, 10), c0 = s.cl.get(k); return m && c0 ? [s, c0 / m - 1] : null; }).filter(Boolean).sort((a, b2) => a[1] - b2[1]).slice(0, 4).map(x => x[0])],
          ['평균회귀 20종목', (mem, k) => mem.map(s => { const m = smaK({ m: s.cl }, k, 10), c0 = s.cl.get(k); return m && c0 ? [s, c0 / m - 1] : null; }).filter(Boolean).sort((a, b2) => a[1] - b2[1]).slice(0, 20).map(x => x[0])],
          ['저변동성 20종목: 12개월 변동성이 가장 낮은 종목(한 달 보유)', (mem, k) => mem.map(s => [s, vol12(s, k)]).filter(x => x[1] != null).sort((a, b2) => a[1] - b2[1]).slice(0, 20).map(x => x[0])],
          ['12개월 모멘텀 상위 20종목(한 달 보유)', (mem, k) => mem.map(s => { const a = s.cl.get(k), b2 = s.cl.get(k - 12); return a > 0 && b2 > 0 ? [s, a / b2 - 1] : null; }).filter(Boolean).sort((a, b2) => b2[1] - a[1]).slice(0, 20).map(x => x[0])],
          ['코스피 시총 상위 10종목 보유', (mem, k) => mem.filter(s => s.grp === 'KOSPI').sort((a, b2) => (b2.cap * b2.cl.get(k) / b2.last) - (a.cap * a.cl.get(k) / a.last)).slice(0, 10)],
          ['미국 시총 상위 10종목 보유', (mem, k) => mem.filter(s => s.grp === 'US').sort((a, b2) => (b2.cap * b2.cl.get(k) / b2.last) - (a.cap * a.cl.get(k) / a.last)).slice(0, 10)],
        ];
        log(''); log('## 27 단순 전략과 비교(범위 종목 전체에서 매달 다시 고름·한 달 보유·비용 0.15%/월, 2012-01~2026-10, 생존 편향 포함)');
        rows.forEach(([nm, f]) => { const a = strat(f); log(`${nm.padEnd(66)} 연평균 ${pc(cagrOf(a)).padStart(7)} · 낙폭 ${pc(mddOf(a)).padStart(7)}`); });
      });
    }
  }


  // ═════ 묶음 28: 종목 범위(시총 상위 개수) — exp.sh가 3_build.js를 CAP_KOSPI·CAP_KOSDAQ·CAP_US로 다시 돌려 만든 events에서 같은 규칙을 시험(결과는 설정마다 따로 붙음). '기본'은 다시 만들어도 지금 결과와 같은지 확인용
  if (on(28)) {
    const lab = process.env.CAP_LABEL || '기본', S = n => `28-${n}`;
    add(S('범위'), `${lab} · 10이평(예전)`, { cand: candOf(mBase), rule: rule10, o: OLD10 });
    add(S('범위'), `${lab} · 한국6·미국10`, { cand: candOf(mBase), rule: rule10, o: { exitMaFn: KR6 } });
    add(S('범위'), `${lab} · 5이평`, { cand: candOf(mk({ ck: 'r28' }, { ...rule10, exitMaN: 5 })), rule: { ...rule10, exitMaN: 5 }, o: { exitMaN: 5 } });
    posts.push(() => post12('28-', '28 종목 범위 ' + lab));
  }

  // ═════ 묶음 29: 5번 후보 확인 — (A) 지수 아래+금리 상승이면 보유 전부 판매(위험 회피)와 (B) 불타기를 강도별로 흔들고, 합치고, 지수 이평·금리 기간·절반 판매·매수 쉼으로 분해 (10이평 · 한국6·미국10 각각)
  if (on(29)) {
    const S = n => `29-${n}`;
    const Z = (sec, name, extra) => { const cand = candOf(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } }); };
    const below = (key, k, n) => { const a = idxAt(key, k), m = idxMa(key, k, n); return a && m ? a < m : null; };
    const rj = mo => (mo === 6 ? rateJ : chg('dgs10', mo));
    const off = (n, mo, which) => (h, k) => { const b = below(IDXKEY(h.y), k, n), r = rj(mo)(k); const ok = which === 'idx' ? b === true : which === 'rate' ? r === true : (b === true && r === true); return ok ? 'riskoff' : null; };
    const add1 = (g, f) => ({ addFn: (h, k) => { if (h.added) return 0; if (h.last >= h.buyPx * (1 + g)) { h.added = true; return f; } return 0; } });
    Z('기준', '기준', {});
    Z('기준', '지수(10이평 아래)+금리(6개월) 전부 판매 · 5번 후보 그대로', { exitFn: off(10, 6) });
    // A 강도·분해
    [6, 8, 12].forEach(n => Z('A 지수 이평 길이', `지수 ${n}이평 아래 + 금리 6개월 상승 → 보유 전부 판매`, { exitFn: off(n, 6) }));
    [3, 9, 12].forEach(mo => Z('A 금리 기간', `지수 10이평 아래 + 금리 ${mo}개월 상승 → 보유 전부 판매`, { exitFn: off(10, mo) }));
    Z('A 분해', '지수 10이평 아래이기만 하면 전부 판매(금리 무시)', { exitFn: off(10, 6, 'idx') });
    Z('A 분해', '금리 6개월 상승이기만 하면 전부 판매(지수 무시)', { exitFn: off(10, 6, 'rate') });
    Z('A 분해', '지수 아래+금리 상승이면 보유의 절반만 판매(1회)', { exitFn: (h, k, hp) => { const hit = off(10, 6)(h, k); if (!hit) { h.halfOff = false; return null; } if (!h.halfOff && h.buyK !== k) { h.halfOff = true; hp.part(0.5, 'riskoff'); } return null; } });
    Z('A 분해', '지수 아래+금리 상승이면 전부 판매 + 코스피·S&P500 둘 다 아래인 달은 신규 매수도 쉼', { exitFn: off(10, 6), buyBlock: (k) => (below('sp', k, 10) === true && below('ks', k, 10) === true && rateJ(k) === true) });
    Z('A 분해', '미국 종목만 위험 회피 판매(한국은 기존 규칙)', { exitFn: (h, k) => (isKR(h.y) ? null : off(10, 6)(h, k)) });
    Z('A 분해', '한국 종목만 위험 회피 판매(미국은 기존 규칙)', { exitFn: (h, k) => (isKR(h.y) ? off(10, 6)(h, k) : null) });
    Z('A 분해', '이번 달에 처음 산 종목은 건너뛰고 판매(산 달 말 즉시 판매 방지)', { exitFn: (h, k) => (h.buyK === k ? null : off(10, 6)(h, k)) });
    // B 불타기 강도
    [0.1, 0.2, 0.3, 0.5].forEach(g => [0.5, 1, 1.5].forEach(f => Z('B 불타기', `보유 종목이 +${g * 100}%가 되면 처음 산 금액의 ${f}배 추가(1회)`, add1(g, f))));
    // C 합치기
    Z('C 합치기', '위험 회피 판매 + 불타기(+20%에 1배)', { exitFn: off(10, 6), ...add1(0.2, 1) });
    Z('C 합치기', '위험 회피 판매 + 불타기(+20%에 0.5배)', { exitFn: off(10, 6), ...add1(0.2, 0.5) });
    Z('C 합치기', '위험 회피 판매(지수 8이평) + 불타기(+20%에 1배)', { exitFn: off(8, 6), ...add1(0.2, 1) });
    posts.push(() => post12('29-', '29 5번 후보 확인'));
  }

  // ═════ 묶음 30: 29 후속 — (A) 판매 없이 "신규 매수만 쉼"(지수 둘 다 이평 아래 + 금리 상승)의 지수 이평 × 금리 기간 민감도·분해, (B) 한국6·미국10 불타기 강도 곡선·합치기 (3·5년 창·절반 되풀이는 post12가 같이 냄)
  if (on(30)) {
    const S = n => `30-${n}`;
    const Z = (sec, name, extra) => { const cand = candOf(mBase); add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } }); };
    const below = (key, k, n) => { const a = idxAt(key, k), m = idxMa(key, k, n); return a && m ? a < m : null; };
    const rj = mo => (mo === 6 ? rateJ : chg('dgs10', mo));
    const blk = (n, mo, mode) => (k) => { const s1 = below('sp', k, n) === true, s2 = below('ks', k, n) === true, r = rj(mo)(k) === true; return mode === 'any' ? ((s1 || s2) && r) : mode === 'idx' ? (s1 && s2) : mode === 'rate' ? r : (s1 && s2 && r); };
    const add1 = (g, f) => ({ addFn: (h, k) => { if (h.added) return 0; if (h.last >= h.buyPx * (1 + g)) { h.added = true; return f; } return 0; } });
    Z('기준', '기준', {});
    // A 신규 매수 쉼만(판매 규칙은 그대로)
    [8, 10, 12].forEach(n => [3, 6, 9].forEach(mo => Z('A 매수 쉼 민감도', `코스피·S&P500 둘 다 ${n}이평 아래 + 금리 ${mo}개월 상승이면 신규 매수만 쉼`, { buyBlock: blk(n, mo) })));
    Z('A 매수 쉼 분해', '지수 둘 다 10이평 아래이기만 하면 신규 매수 쉼(금리 무시)', { buyBlock: blk(10, 6, 'idx') });
    Z('A 매수 쉼 분해', '금리 6개월 상승이기만 하면 신규 매수 쉼(지수 무시)', { buyBlock: blk(10, 6, 'rate') });
    Z('A 매수 쉼 분해', '지수 하나라도 10이평 아래 + 금리 6개월 상승이면 신규 매수 쉼', { buyBlock: blk(10, 6, 'any') });
    // B 불타기 곡선(한국6·미국10에서 고원이었는지)
    [0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7, 1].forEach(g => Z('B 불타기 기준 곡선', `보유 종목이 +${Math.round(g * 100)}%가 되면 처음 산 금액의 1배 추가(1회)`, add1(g, 1)));
    [0.25, 0.5, 0.75, 1.5, 2].forEach(f => Z('B 불타기 추가 비율 곡선', `보유 종목이 +30%가 되면 처음 산 금액의 ${f}배 추가(1회)`, add1(0.3, f)));
    // C 합치기
    Z('C 합치기', '신규 매수 쉼(10이평·6개월) + 불타기(+30%에 1배)', { buyBlock: blk(10, 6), ...add1(0.3, 1) });
    Z('C 합치기', '신규 매수 쉼(10이평·6개월) + 불타기(+20%에 1배)', { buyBlock: blk(10, 6), ...add1(0.2, 1) });
    posts.push(() => post12('30-', '30 매수 쉼·불타기 곡선'));
  }

  // ═════ 묶음 31: 마무리 점검 — (A) 한국·미국 판매 이평 × 유예 격자(72개)를 해마다 걸어가며 고르기 vs 한국6·미국10 고정, (B) 불타기 격자(33개)를 걸어가며 고르기 vs 불타기 없음, (C) 큰 수익 종목 상위 3·5·10개를 후보에서 빼고 다시 돌렸을 때 불타기 이득이 남는지
  if (on(31)) {
    const S = n => `31-${n}`;
    const base = candOf(mBase), add1 = (g, f) => ({ addFn: (h, k) => { if (h.added) return 0; if (h.last >= h.buyPx * (1 + g)) { h.added = true; return f; } return 0; } });
    const exitN = (nk, nu) => ({ exitMaFn: (h, k) => maAtN(h.px, k, isKR(h.y) ? nk : nu) });
    // A 판매 이평 격자: 한국 {4,5,6,7,8,10} × 미국 {5,7,10,12} × 유예 {1,2,3}
    [4, 5, 6, 7, 8, 10].forEach(nk => [5, 7, 10, 12].forEach(nu => [1, 2, 3].forEach(g => add(S('A 판매 격자'), `격자A 한국 ${nk}이평 · 미국 ${nu}이평 · 유예 ${g}달`, { cand: base, rule: { ...rule10, grace: g }, o: { ...exitN(nk, nu) }, wf: 'A' }))));
    // B 불타기 격자(한국6·미국10 위에): 없음 + 기준 8가지 × 추가 비율 4가지
    add(S('B 불타기 격자'), '격자B 불타기 없음', { cand: base, rule: rule10, o: { ...exitN(6, 10) }, wf: 'B' });
    [0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7, 1].forEach(g => [0.5, 1, 1.5, 2].forEach(f => add(S('B 불타기 격자'), `격자B 불타기 +${Math.round(g * 100)}%에 ${f}배`, { cand: base, rule: rule10, o: { ...exitN(6, 10), ...add1(g, f) }, wf: 'B' })));
    // C 큰 수익 종목 빼기: 한국6·미국10 기준 거래에서 수익률 큰 종목(중복 없이) 상위 K개를 후보에서 제외
    const trB = simulate(ym => base(ym).slice(0, 4), 4, C1, { ...simOpt(rule10, { ...exitN(6, 10) }), cand: base, log: true }, DEP).trades.filter(t => t.ret != null && t.y);
    const seen = new Set(), tops = []; trB.slice().sort((a, b) => b.ret - a.ret).forEach(t => { if (!seen.has(t.y)) { seen.add(t.y); tops.push(t.y); } });
    log(''); log('## 31-C 후보에서 뺀 큰 수익 종목(기준 거래 수익률 순): ' + tops.slice(0, 10).join(', '));
    [0, 3, 5, 10].forEach(K => {
      const ex = new Set(tops.slice(0, K)), cand = K ? (ym => base(ym).filter(e => !ex.has(e.r.y))) : base, tag = K ? `수익 상위 ${K}종목 뺌` : '전체 종목';
      add(S('C 큰 수익 종목 빼기'), `${tag} · 불타기 없음`, { cand, rule: rule10, o: { ...exitN(6, 10) }, cK: K, cKind: '없음' });
      [[0.2, 1], [0.25, 1], [0.3, 1], [0.3, 1.5]].forEach(([g, f]) => add(S('C 큰 수익 종목 빼기'), `${tag} · 불타기 +${Math.round(g * 100)}%에 ${f}배`, { cand, rule: rule10, o: { ...exitN(6, 10), ...add1(g, f) }, cK: K, cKind: g + '/' + f }));
    });
    posts.push(() => { post12('31-', '31 마무리 점검'); post31(); });
    function post31() {
      const Yrs = YEARS_ALL.filter(y => y < 2026), nY = Yrs.length, cg = a => Math.pow(a.reduce((p, x) => p * (1 + x), 1), 1 / a.length) - 1;
      const walk = (kind, label, refName) => safe('31 걸어가며 ' + kind, () => {
        const G = V.filter(v => v.wf === kind && v.full && v.full.yearly); if (G.length < 5) return;
        const M = G.map(v => Yrs.map(y => v.full.yearly[y] ?? 0)), res = { e: [], r3: [] }, chosen = [], mean0 = [];
        for (let yi = 4; yi < nY; yi++) {
          [['e', 0], ['r3', yi - 3]].forEach(([key, lo]) => { let bi = 0, bv = -1e9; M.forEach((row, i) => { let p = 1; for (let j = lo; j < yi; j++) p *= 1 + row[j]; const sc = Math.pow(p, 1 / (yi - lo)); if (sc > bv) { bv = sc; bi = i; } }); res[key].push(M[bi][yi]); if (key === 'e') chosen.push(G[bi].name.replace('격자', '')); });
          mean0.push(mean(M.map(r => r[yi])));
        }
        const ref = V.find(v => v.name === refName), rY = ref ? Yrs.slice(4).map(y => ref.full.yearly[y] ?? 0) : null;
        log(''); log(`## 31 걸어가며 고르기 ${label} (${Yrs[4]}~${Yrs[nY - 1]}, 후보 ${G.length}개)`);
        log(`확장 창 ${pc(cg(res.e))} · 최근 3년 ${pc(cg(res.r3))} · 후보 평균 ${pc(cg(mean0))}` + (rY ? ` · 고정(${refName.replace('격자', '')}) ${pc(cg(rY))}` : ''));
        log('  해마다 고른 설정: ' + chosen.join(' / '));
        const eq = res.e.filter((x, i) => rY && x >= rY[i]).length; if (rY) log(`  고정 설정보다 높았던 해: ${eq}/${res.e.length}년`);
      });
      walk('A', '판매 이평·유예 격자', '격자A 한국 6이평 · 미국 10이평 · 유예 2달');
      walk('B', '불타기 격자', '격자B 불타기 없음');
      safe('31 C 요약', () => {
        log(''); log('## 31-C 큰 수익 종목을 빼도 불타기 이득이 남는가 (한국6·미국10, 연평균 · 불타기 없음 대비)');
        [0, 3, 5, 10].forEach(K => { const b = V.find(v => v.cK === K && v.cKind === '없음'); if (!b) return; const cells = V.filter(v => v.cK === K && v.cKind !== '없음').map(v => `${v.cKind}: ${pc(v.full.cagr)} (${((v.full.cagr - b.full.cagr) * 100 >= 0 ? '+' : '') + ((v.full.cagr - b.full.cagr) * 100).toFixed(1)}%p)`); log(`${K ? '상위 ' + K + '종목 뺌' : '전체'}: 불타기 없음 ${pc(b.full.cagr)} | ${cells.join(' · ')}`); });
      });
    }
  }

  // ═════ 묶음 32: 양봉만 사기 — 구매 직전 월봉(확인 달·돌파 달)이 양봉(종가>시가)인 종목만 후보로 (10이평 · 한국6·미국10 각각)
  if (on(32)) {
    const S = n => `32-${n}`;
    const X = (sec, name, q, extra = {}) => {
      const ck = 'z32' + sec + name, m = q && Object.keys(q).length ? mk({ ck, ...q }) : mBase, cand = candOf(m);
      add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } });
    };
    const body = (o, k) => { const a = o.op.get(k), c = o.m.get(k); return a > 0 && c > 0 ? c / a - 1 : null; };          // 월봉 몸통(종가÷시가−1)
    X('기준', '기준', {});
    X('A 확인 달 양봉', '확인 달 월봉이 양봉(종가>시가)', { ck: 'b1', cond: ({ o, j }) => { const b = body(o, j); return b != null && b > 0; } });
    [0.03, 0.05, 0.1].forEach(x => X('A 확인 달 양봉', `확인 달 월봉이 몸통 +${x * 100}% 이상 양봉`, { ck: 'b2' + x, cond: ({ o, j }) => { const b = body(o, j); return b != null && b >= x; } }));
    X('A 확인 달 양봉', '확인 달 월봉이 양봉이고 종가가 봉 안 위쪽 70% 이상(윗꼬리 짧음)', { ck: 'b3', cond: ({ o, j }) => { const b = body(o, j), h = o.hi.get(j), l = o.lo.get(j), c = o.m.get(j); return b != null && b > 0 && h > l && (c - l) / (h - l) >= 0.7; } });
    X('B 돌파 달 양봉', '돌파 달 월봉이 양봉', { ck: 'b4', sig: (r, o, t0) => { const b = body(o, t0); return b != null && b > 0; } });
    X('B 돌파 달 양봉', '돌파 달·확인 달 월봉이 모두 양봉', { ck: 'b5', sig: (r, o, t0) => { const b = body(o, t0); return b != null && b > 0; }, cond: ({ o, j }) => { const b = body(o, j); return b != null && b > 0; } });
    X('C 연속 양봉', '확인 달과 그 전달 월봉이 모두 양봉(2개월 연속)', { ck: 'b6', cond: ({ o, j }) => { const b = body(o, j), b1 = body(o, j - 1); return b != null && b > 0 && b1 != null && b1 > 0; } });
    X('D 대조', '확인 달 월봉이 음봉인 종목만(대조)', { ck: 'b7', cond: ({ o, j }) => { const b = body(o, j); return b != null && b <= 0; } });
    posts.push(() => post12('32-', '32 양봉만 사기'));
  }

  // ═════ 묶음 33: 꼬리 없는 짧은 양봉 — 확인 달 월봉의 몸통 비율(몸통÷고저폭)·봉 길이(고저폭÷시가)·위아래 꼬리 길이로 후보를 거름 (10이평 · 한국6·미국10 각각)
  if (on(33)) {
    const S = n => `33-${n}`;
    const X = (sec, name, q, extra = {}) => {
      const ck = 'z33' + sec + name, m = q && Object.keys(q).length ? mk({ ck, ...q }) : mBase, cand = candOf(m);
      add(S(sec), '10이평 · ' + name, { cand, rule: rule10, o: { ...OLD10, ...extra } }); add(S(sec), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6, ...extra } });
    };
    const cn = (o, k) => { const op = o.op.get(k), c = o.m.get(k), h = o.hi.get(k), l = o.lo.get(k); if (!(op > 0 && c > 0 && h > 0 && l > 0 && h > l)) return null; const rg = h - l; return { up: c > op, body: Math.abs(c - op) / rg, upw: (h - Math.max(c, op)) / rg, loww: (Math.min(c, op) - l) / rg, len: rg / op, bodyP: c / op - 1 }; };
    const cc = (f) => ({ cond: ({ o, j }) => { const x = cn(o, j); return !!(x && x.up && f(x)); } });
    X('기준', '기준', {});
    [0.6, 0.7, 0.8].forEach(t => X('A 몸통 비율', `양봉 · 몸통이 고저폭의 ${t * 100}% 이상(꼬리 짧음)`, { ck: 'c1' + t, ...cc(x => x.body >= t) }));
    [0.1, 0.2].forEach(t => X('B 위아래 꼬리', `양봉 · 윗꼬리·아래꼬리 모두 고저폭의 ${t * 100}% 이하`, { ck: 'c2' + t, ...cc(x => x.upw <= t && x.loww <= t) }));
    [0.1, 0.15, 0.2].forEach(t => X('C 짧은 양봉', `양봉 · 고저폭이 시가의 ${t * 100}% 이하(짧은 봉) · 몸통 비율 60% 이상`, { ck: 'c3' + t, ...cc(x => x.len <= t && x.body >= 0.6) }));
    [0.1, 0.15].forEach(t => X('C 짧은 양봉', `양봉 · 고저폭이 시가의 ${t * 100}% 이하(꼬리 무관)`, { ck: 'c4' + t, ...cc(x => x.len <= t) }));
    X('D 작은 몸통', '양봉 · 몸통 +10% 이하 · 몸통 비율 60% 이상', { ck: 'c5', ...cc(x => x.bodyP <= 0.1 && x.body >= 0.6) });
    X('D 작은 몸통', '양봉 · 몸통 +3~10% · 윗꼬리·아래꼬리 각각 20% 이하', { ck: 'c6', ...cc(x => x.bodyP >= 0.03 && x.bodyP <= 0.1 && x.upw <= 0.2 && x.loww <= 0.2) });
    X('E 대조', '양봉 · 몸통이 고저폭의 40% 미만(꼬리 긴 양봉, 대조)', { ck: 'c7', ...cc(x => x.body < 0.4) });
    X('E 대조', '양봉 · 윗꼬리가 고저폭의 40% 이상(대조)', { ck: 'c8', ...cc(x => x.upw >= 0.4) });
    posts.push(() => post12('33-', '33 꼬리 없는 짧은 양봉'));
  }

  // ═════ 묶음 34: 같은 지수를 따라가는 ETF는 하나만 사기 — 코스피 대형주(200·200TR·코스피·코스피100·MSCI Korea)·코스닥150·미국 S&P500·나스닥100 ETF를 같은 묶음으로 보고 한 번에 하나만(보유 중인 묶음도 또 안 삼)
  if (on(34)) {
    const S = n => `34-${n}`;
    const BR = '(?:KODEX|TIGER|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|KBSTAR|PLUS|KIWOOM|1Q|TIMEFOLIO)';
    const reKR = new RegExp('^' + BR + '\\s*(200|200TR|코스피|코스피100|MSCI Korea( TR)?)\\s*$', 'i'), reKQ = new RegExp('^' + BR + '\\s*코스닥150\\s*$', 'i'), reSP = new RegExp('^' + BR + '\\s*미국S&P500(\\(H\\))?\\s*$', 'i'), reNQ = new RegExp('^' + BR + '\\s*미국나스닥100(\\(H\\))?\\s*$', 'i');
    const grp = (names) => y => { const n = CO_NAME.get(y); if (n) for (const [re, k] of names) if (re.test(n)) return 'IDX:' + k; return null; };
    const gAll = grp([[reKR, '코스피대형'], [reKQ, '코스닥150'], [reSP, 'S&P500'], [reNQ, '나스닥100']]), gKR = grp([[reKR, '코스피대형']]);
    const mkFn = g => y => g(y) || coKey(y);
    const Z = (name, extra) => { add(S('A 같은 지수 ETF'), '10이평 · ' + name, { cand: candOf(mBase), rule: rule10, o: { ...OLD10, ...extra } }); add(S('A 같은 지수 ETF'), '한국6·미국10 · ' + name, { cand: candOf(mBase), rule: rule10, o: { exitMaFn: KR6, ...extra } }); };
    Z('기준(같은 회사만 하나)', {});
    Z('코스피 대형주 지수 ETF(200·200TR·코스피·코스피100·MSCI Korea)는 하나만', { coKeyFn: mkFn(gKR) });
    Z('코스피 대형주·코스닥150·S&P500·나스닥100 ETF는 지수마다 하나만', { coKeyFn: mkFn(gAll) });
    posts.push(() => post12('34-', '34 같은 지수 ETF 하나만'));
  }

  // ═════ 묶음 35: 한국 수급(외국인·기관 순매수) — KRX [12010] 투자자별 순매수(2k_flow.js로 받음, data/krx_flow/<YYYYMM>.json)로 한국 후보를 거르거나 순서를 바꿈 (10이평 · 한국6·미국10 각각)
  //   확인(구매 결정) 달 말까지의 값만 씀(그달 수급은 마지막 거래일 장 마감 뒤 공개, 구매는 다음 달 첫날 종가). 미국 종목·자료 없는 한국 종목은 '중립'(거르지 않음, 순위 가운데).
  //   매수 우위 비율 = 순매수대금 ÷ (매수대금 + 매도대금) — 그 투자자의 거래 중 사는 쪽이 얼마나 많았나(−1~+1). 백분위는 그달 KRX 전 종목 중 순위.
  // ═════ 묶음 97: 처음 보는 시장 — 일본·영국·유럽 대형주(지금 지수 구성 종목, 현지 통화)에 지금 규칙·점수 방식을 그대로 씀. exp.sh가 DATA=data/intl로 돌림(2u_intl.js가 준비)
  //   점수 = 해외 신호만으로 해마다 다시 학습(방식이 통하나) · 옮겨 쓰기 = 한국·미국 신호로 학습한 점수(MAIN_DATA). 비용은 한국 주식 수수료·거래세로 근사, 환율·현지 세금·배당 없음
  if (on(97) || on(81)) {
    const EMB = !on(97), PN = EMB ? '81' : '97';                                         // 81 = 신흥시장(인도·브라질·홍콩·중국 본토), 같은 코드·같은 판정 방식
    const S = n => `${PN}-${n}`;
    let LS = [], XI = {}; try { LS = JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')); } catch (e) {} try { XI = JSON.parse(fs.readFileSync(path.join(DATA, 'idx.json'), 'utf8')); } catch (e) {}
    const KRUS = !!process.env.AD9_KRUS;                                                 // 묶음 50: 우리 한국·미국 목록(DATA=data)을 같은 방식·같은 판정으로 — 지수는 코스피·S&P500
    if (KRUS) XI = { KR: '^KS11', US: '^GSPC' };
    const MK97 = new Map(LS.map(s => [s.y, s.mk])), EUR = ['UK', 'DE', 'FR', 'ES', 'NL', 'BE', 'CH', 'SE', 'FI'];
    const EMK = KRUS ? ['KR', 'US'] : [...new Set(LS.map(s => s.mk).filter(k => k && !['US', 'KOSPI', 'KOSDAQ'].includes(k)))], EMN = {}; LS.forEach(s => { if (s.mk && s.cn) EMN[s.mk] = s.cn; });
    const EMD = { IN: '인도(Nifty 200)', BR: '브라질(Ibovespa)', HK: '홍콩(항셍)', CN: '중국 본토(SSE·CSI)' };
    const GR = KRUS ? [['KR', '한국(코스피·코스닥, 코스피 지수)', ['KOSPI', 'KOSDAQ'], 'KR'], ['US', '미국(S&P500)', ['US'], 'US'], ['ALL', '한국+미국 전체(우리 전략)', null, null]] : (EMB ? EMK.map(k => [k, EMN[k] || EMD[k] || k, [k], k]).concat(EMK.length > 1 ? [['ALL', `${EMK.length}곳 전체`, null, null]] : []) : [['JP', '일본(닛케이225)', ['JP'], 'JP'], ['UK', '영국(FTSE100)', ['UK'], 'UK'], ['DE', '독일(DAX·MDAX)', ['DE'], 'DE'], ['FR', '프랑스(CAC40)', ['FR'], 'FR'],
      ['EO', '유럽 나머지 6개국', ['ES', 'NL', 'BE', 'CH', 'SE', 'FI'], 'EU'], ['EU', '유럽 전체(영국 포함)', EUR, 'EU'], ['ALL', '해외 전체(일본+유럽)', null, null]])
      .filter(g => !g[2] || LS.some(s => g[2].includes(s.mk)));
    if (!KRUS && !LS.some(s => s.mk && !['US', 'KOSPI', 'KOSDAQ'].includes(s.mk))) log('## 97 주의: 이 자료 폴더는 해외 목록이 아님(exp.sh 묶음 97로 돌려야 data/intl을 씀) — 아래 97 결과는 의미 없음');
    const inG = mks => e => !mks || mks.includes(MK97.get(e.r.y));
    const ruleNR = { tp: 2, grace: 2, rate: false }, mNR = mk({ ck: 'q97nr' }, ruleNR);
    let mTR = null;
    if (process.env.MAIN_DATA) { try {
      const D = require('./data'), ld = D.load(process.env.MAIN_DATA), jm = F.map(n => ld.F.indexOf(n)), L2 = ld.L.map(r => ({ ...r, x: jm.map(j => (j < 0 ? NaN : r.x[j])) }));
      const m2 = rescore({ trainFn: Y => D.trainSet(L2, Y) }), old = scored[kA]; scored[kA] = m2; try { mTR = mk({ ck: 'q97tr' }); } finally { scored[kA] = old; }
      log(`(97 옮겨 쓰기: 한국·미국 신호 ${ld.L.length}건으로 해마다 학습한 점수를 해외 신호에 씀, 지표 ${jm.filter(j => j >= 0).length}/${F.length}개 이름 일치)`);
    } catch (e) { log('(97 옮겨 쓰기 오류: ' + String((e && e.message) || e).slice(0, 80) + ')'); } }
    const G97 = [];
    GR.forEach(([key, nm, mks, ik]) => {
      const f = inG(mks), c1 = wrap(mBase, a => a.filter(f)), c2 = wrap(mNR, a => a.filter(f)), c3 = mTR ? wrap(mTR, a => a.filter(f)) : null;
      add(S(nm), `${nm} · 지금 규칙(점수 상위 4)`, { cand: c1, rule: rule10 });
      add(S(nm), `${nm} · 금리 판단 없이`, { cand: c2, rule: ruleNR });
      if (c3) add(S(nm), `${nm} · 한국·미국 점수 옮겨 쓰기`, { cand: c3, rule: rule10 });
      G97.push({ key, nm, mks, isym: ik ? XI[ik] : null, c1, c3 });
    });
    const FIVE = EMB ? EMK : ['JP', 'UK', 'DE', 'FR', 'EO'], FIVE_NM = EMB ? EMK.map(k => EMN[k] || EMD[k] || k).join('·') : '일본·영국·독일·프랑스·유럽 나머지';
    posts.push(() => { post12(PN + '-', PN + (KRUS ? ' 한국·미국(처음 보는 시장과 같은 조건)' : EMB ? (EMK.length > 4 ? ' 추가 나라 ' + EMK.length + '곳' : ' 신흥시장(인도·브라질·홍콩·중국)') : ' 처음 보는 시장(일본·영국·유럽)'));
      safe('97 시장별', () => {
        const o4 = simOpt(rule10, {}), N97 = +process.env.R97 || 60;
        const iRet = (sym, k) => { if (!sym) return null; let o; try { o = px(sym); } catch (e) { return null; } if (!o || !o.m) return null; const a = o.m.get(k), b = o.m.get(k - 1); return a > 0 && b > 0 ? a / b - 1 : null; };
        const ewRet = (mks, k) => { const v = []; LS.forEach(s => { if (mks && !mks.includes(s.mk)) return; const o = px(s.y), a = o.m.get(k), b = o.m.get(k - 1); if (a > 0 && b > 0) v.push(a / b - 1); }); return v.length ? mean(v) : null; };
        const cg = a => { const b = a.filter(v => v != null); return b.length >= a.length * 0.9 && b.length >= 24 ? cagrOf(b) : null; };
        log(''); log(`## 97 처음 보는 시장 — 시장별 비교(같은 달 구간, 월 수익률 복리 연평균 · 현지 통화 · 배당 없음(양쪽 다), 지수·목록 보유도 살 때 비용을 뺌; 무작위 = 같은 후보에서 순위만 무작위 ${N97}번)`);
        log('시장                       후보 있는 달  거래 수  점수 상위 4    낙폭   무작위 중앙  무작위 90%  점수≥무작위  옮겨 쓰기  지수 보유  목록 균등');
        const R = [];
        G97.forEach(g => { safe('97 ' + g.key, () => {
          const sm = simulate(ym => g.c1(ym).slice(0, 4), 4, C1, { ...o4, cand: g.c1, log: true }), rets = sm.rets.filter(x => !x.partial), arr = rets.map(x => x.r), ks = rets.map(x => x.k);
          if (arr.length < 24) { log(`${g.nm.padEnd(26)} (자료 부족: ${arr.length}개월)`); return; }
          const st = cagrOf(arr), rnd = [], rdd = [];
          for (let sd = 1; sd <= N97; sd++) {
            const cd = ym => g.c1(ym).map(e => [e, hash01('r97|' + sd + '|' + e.r.y + '|' + ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0]);
            const ra = simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o4, cand: cd }).rets.filter(x => !x.partial).map(x => x.r); rnd.push(cagrOf(ra)); rdd.push(mddOf(ra));
          }
          const tr = g.c3 ? cagrOf(simulate(ym => g.c3(ym).slice(0, 4), 4, C1, { ...o4, cand: g.c3 }).rets.filter(x => !x.partial).map(x => x.r)) : null;
          const hold = f => cg(ks.map((k, i) => { const r = f(k); return r == null || i ? r : (1 + r) * (1 - (g.key === 'KR' ? C1.kr.commission : C1.us.commission + C1.us.fx_spread)) - 1; })), ic = hold(k => iRet(g.isym, k)), ec = hold(k => ewRet(g.mks, k)), cm = ks.filter(k => g.c1(ymOf(k - SIG)).length > 0).length, nt = (sm.trades || []).filter(t => t.buyYm).length;
          const med = pctl(rnd, 0.5), beat = rnd.filter(v => st >= v).length;
          R.push({ g, st, med, ic, ec, tr, dd: mddOf(arr), ddMed: pctl(rdd, 0.5), ddBetter: rdd.filter(v => mddOf(arr) > v).length, n: N97 });
          log(`${g.nm.padEnd(26)} ${(cm + '/' + ks.length).padStart(10)}  ${String(nt).padStart(6)}  ${pc(st).padStart(10)}  ${pc(mddOf(arr)).padStart(7)}  ${pc(med).padStart(9)}  ${pc(pctl(rnd, 0.9)).padStart(9)}  ${(beat + '/' + N97).padStart(9)}  ${(tr == null ? '-' : pc(tr)).padStart(8)}  ${(ic == null ? '-' : pc(ic)).padStart(8)}  ${(ec == null ? '-' : pc(ec)).padStart(8)}`);
        }); });
        log(''); log(`## 97 낙폭 비교(무작위 ${N97}번과; 낙폭은 작을수록 좋음) — 점수 순 낙폭 · 무작위 낙폭 중앙 · 점수 순이 무작위보다 낙폭이 작았던 횟수`);
        R.forEach(x => log(`${x.g.nm.padEnd(26)} ${pc(x.dd).padStart(8)} ${pc(x.ddMed).padStart(8)}  ${(x.ddBetter + '/' + x.n).padStart(8)}`));
        { const f5 = R.filter(x => FIVE.includes(x.g.key)), nb = f5.filter(x => x.dd > x.ddMed).length;
          log(`낙폭 판정(미리 정함): 나라 묶음 ${f5.length}개 중 점수 순 낙폭이 무작위 중앙보다 작은 나라 ${nb}개 → ` + (nb >= Math.ceil(f5.length * 0.8) ? '해외에서도 낙폭을 줄임' : nb <= Math.floor(f5.length * 0.4) ? '해외에서는 낙폭도 못 줄임' : '섞임')); }
        const five = R.filter(x => FIVE.includes(x.g.key)), n5 = five.length;
        const a1 = five.filter(x => x.st > x.med).length, a2 = five.filter(x => x.ic != null && x.st > x.ic).length, a3 = five.filter(x => x.ec != null && x.st > x.ec).length, a4 = five.filter(x => x.tr != null && x.tr > x.med).length;
        log(''); log(`## 97 판정(미리 정한 기준, 나라 묶음 ${n5}개 = ${FIVE_NM}): ① 점수 상위 4 > 무작위 중앙 ${a1}/${n5} · ② > 지수 보유 ${a2}/${n5} · ③ > 목록 균등(같은 생존 편향) ${a3}/${n5} · ④ 옮겨 쓰기 점수 > 무작위 중앙 ${a4}/${n5}`);
        const hi = Math.ceil(n5 * 0.8), lo = Math.floor(n5 * 0.4);
        const v = n5 < 3 ? '나라 묶음이 3개 미만이라 판단 못 함' : (a1 >= hi && a3 >= hi) ? '처음 보는 시장에서도 통함(점수 고르기·규칙 모두)' : (a1 <= lo && a3 <= lo) ? '한국·미국에 맞춘 결과일 가능성이 큼' : '섞임(시장마다 다름)';
        log(`→ ${v}. ①·③이 ${hi}개 이상이면 통함, ${lo}개 이하면 맞춘 결과, 그 사이는 섞임. 지수 보유는 생존 편향 없는 비교라 참고(목록 균등이 지수보다 높은 만큼이 대략 생존 편향).`);
      });
    });
  }

  // ═════ 묶음 71: 인도 ETF(INDA·EPI·SMIN·INDY)가 우리 전략 후보가 된 적 있나 — 후보가 된 달·점수 순위를 적고, 후보를 인도 ETF 4개로만 좁혀 지금 규칙(점수 상위 4)을 돌려 봄. 자료는 우리 한국·미국 목록(DATA=data)
  if (on(71)) {
    const IND = new Set((process.env.IND_SYMS || 'INDA,EPI,SMIN,INDY').split(',')), inI = e => IND.has(e.r.y);
    const cI = wrap(mBase, a => a.filter(inI)), cA = wrap(mBase, a => a);
    add('71-인도 ETF', '인도 ETF만 후보(점수 상위 4)', { cand: cI, rule: rule10 });
    posts.push(() => { post12('71-', '71 인도 ETF만 후보로 돌려 본 결과');
      safe('71 순위', () => {
        const o4 = simOpt(rule10, {}), sm = simulate(ym => cA(ym).slice(0, 4), 4, C1, { ...o4, cand: cA, log: true }), ks = sm.rets.filter(x => !x.partial).map(x => x.k);
        log(''); log('## 71 인도 ETF가 우리 전략 후보가 된 달 — 월 · 종목 · 점수 순위/후보 수(순위 4 이내면 샀을 자리)');
        let nc = 0, n4 = 0, mo = 0; const by = {};
        ks.forEach(k => { const ym = ymOf(k - 1), a = cA(ym); let hit = false;
          a.forEach((e, i) => { if (!inI(e)) return; hit = true; nc++; if (i < 4) n4++; by[e.r.y] = (by[e.r.y] || 0) + 1; log(`${ym}  ${e.r.y.padEnd(6)} ${i + 1}/${a.length}위${i < 4 ? '  ← 상위 4' : ''}`); });
          if (hit) mo++; });
        log(`요약: 시험 ${ks.length}개월 중 인도 ETF가 후보였던 달 ${mo}개월(종목별 ${Object.entries(by).map(([y, n]) => y + ' ' + n).join(' · ') || '없음'}), 후보가 된 횟수 ${nc}, 그중 점수 상위 4 안 ${n4}번`);
        const ta = (sm.trades || []).filter(t => t.buyYm && IND.has(t.y)).length; log(`실제 우리 전략(점수 상위 4)이 인도 ETF를 산 거래 ${ta}건`);
      }); });
  }

  // ═════ 묶음 98: 미국 1995~2004(닷컴 거품·붕괴) — 지금 규칙·점수 방식을 옛 기간에. exp.sh가 DATA=data_1990(mk_data1990.sh), BT_START=1995로 돌림
  //   미국 종목만, 매달 그 시점 시총 근사 상위 550(오늘 주식 수 × 그때 종가) — 지금 상장 종목만 있어 생존 편향이 매우 큼(망한 종목 없음). 달러 기준(환율 없음), 첫날 체결가는 월봉 시가로 근사
  if (on(98)) {
    const S = n => `98-${n}`;
    const ruleNR = { tp: 2, grace: 2, rate: false }, mNR = mk({ ck: 'q98nr' }, ruleNR), c0 = candOf(mBase);
    const shuf = (cd, tag, sd) => ym => cd(ym).map(e => [e, hash01(tag + '|' + sd + '|' + e.r.y + '|' + ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0]);
    if (ALL.some(r => r.x[US] === 0)) log('## 98 주의: 이 자료 폴더에 미국 아닌 종목이 있음(exp.sh 묶음 98로 돌려야 data_1990을 씀)');
    add(S('기준'), '지금 규칙(점수 상위 4)', { cand: c0, rule: rule10 });
    add(S('기준'), '금리 판단 없이', { cand: candOf(mNR), rule: ruleNR });
    [1, 2, 3].forEach(sd => add(S('대조'), `대조: 후보 순위 무작위(씨앗 ${sd})`, { cand: shuf(c0, 'r98', sd), rule: rule10 }));
    posts.push(() => { safe('98 기간별', () => {
      const o4 = simOpt(rule10, {}), N98 = +process.env.R98 || 20;
      const run = cd => simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o4, cand: cd, log: true });
      const sm = run(c0), base = sm.rets.filter(x => !x.partial), RS = [];
      for (let sd = 1; sd <= N98; sd++) RS.push(run(shuf(c0, 'r98b', sd)).rets.filter(x => !x.partial));
      const U = universe(), yOf = k => Math.floor(ymOf(k) / 100);
      const iR = (sym, k) => { const o = px(sym), a = o.m.get(k), b = o.m.get(k - 1); return a > 0 && b > 0 ? a / b - 1 : null; };
      const ewR = k => { const v = []; U.members(k - 1).forEach(s => { const a = s.cl.get(k), b = s.cl.get(k - 1); if (a > 0 && b > 0) v.push(a / b - 1); }); return v.length ? mean(v) : null; };
      const segs = [[1995, 1999, '1995~99 거품'], [2000, 2002, '2000~02 붕괴'], [2003, 2004, '2003~04 회복'], [1995, 2004, '1995~2004 전체'], [2005, 2011, '2005~11'], [2012, 2026, '2012~26']];
      log(''); log(`## 98 미국 옛 기간 — 구간별 연평균(월 수익률 복리, 달러 기준·배당 없음; 무작위 = 같은 후보에서 순위만 무작위 ${N98}번; 균등 = 그 달 시총 근사 상위 550 같은 비중)`);
      log('구간             점수 상위 4    낙폭   무작위 중앙  무작위 90%  점수≥무작위  S&P500    낙폭   나스닥   종목 균등   거래(산 해 기준): 건수 · 이긴 비율 · 평균');
      const out = {};
      segs.forEach(([a, b, nm]) => {
        const pick = rs => rs.filter(x => yOf(x.k) >= a && yOf(x.k) <= b), mine = pick(base);
        if (mine.length < 12) { log(`${nm.padEnd(15)} (자료 없음: ${mine.length}개월)`); return; }
        const arr = mine.map(x => x.r), ks = mine.map(x => x.k), st = cagrOf(arr), rd = RS.map(rs => cagrOf(pick(rs).map(x => x.r))), med = pctl(rd, 0.5);
        const sp = ks.map(k => iR('^GSPC', k)), nq = ks.map(k => iR('^IXIC', k)), ew = ks.map(ewR), ok = q => q.every(v => v != null);
        const spc = ok(sp) ? cagrOf(sp) : null, nqc = ok(nq) ? cagrOf(nq) : null, ewc = ok(ew) ? cagrOf(ew) : null, spm = ok(sp) ? mddOf(sp) : null;
        const tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm && Math.floor(t.buyYm / 100) >= a && Math.floor(t.buyYm / 100) <= b).map(t => t.ret);
        out[nm] = { st, med, spc, ewc, mdd: mddOf(arr), spm };
        log(`${nm.padEnd(15)} ${pc(st).padStart(9)}  ${pc(mddOf(arr)).padStart(7)}  ${pc(med).padStart(9)}  ${pc(pctl(rd, 0.9)).padStart(9)}  ${(rd.filter(v => st >= v).length + '/' + N98).padStart(8)}  ${(spc == null ? '-' : pc(spc)).padStart(7)}  ${(spm == null ? '-' : pc(spm)).padStart(7)}  ${(nqc == null ? '-' : pc(nqc)).padStart(7)}  ${(ewc == null ? '-' : pc(ewc)).padStart(8)}   ${tr.length}건${tr.length ? ' · ' + (tr.filter(x => x > 0).length / tr.length * 100).toFixed(0) + '% · ' + pc(mean(tr)) : ''}`);
      });
      const T = out['1995~2004 전체'], C = out['2000~02 붕괴'];
      if (T) {
        const c1 = T.st > T.med, c2 = T.spc != null && T.st > T.spc, c3 = T.ewc != null && T.st > T.ewc, c4 = C && C.spm != null ? C.mdd > C.spm : null;
        log(''); log(`## 98 판정(미리 정한 기준, 1995~2004): ① 점수 상위 4 > 무작위 중앙 ${c1 ? 'O' : 'X'} · ② > S&P500 ${c2 ? 'O' : 'X'} · ③ > 종목 균등(같은 생존 편향) ${c3 ? 'O' : 'X'} · ④ 2000~02 낙폭이 S&P500보다 작음 ${c4 == null ? '-' : c4 ? 'O' : 'X'}`);
        log(`→ ${c1 && c3 ? '옛 기간에도 통함(점수 고르기·규칙 모두)' : !c1 && !c3 ? '최근 기간에 맞춘 결과일 수 있음' : '섞임'}. ①·③ 둘 다면 통함, 둘 다 아니면 맞춘 결과, 하나만이면 섞임. 생존 편향(지금 상장 종목만)이 커서 절대 수익률은 부풀려짐 — 무작위·균등과의 차이만 볼 것.`);
      }
    }); });
  }

  if (on(35) || on(36) || on(37) || on(39) || on(40) || on(41) || on(42) || on(43) || on(44) || on(45) || on(46) || on(47) || on(49) || on(62) || on(63) || on(64) || on(65) || on(66) || on(67) || on(68) || on(70) || on(72) || on(90) || on(91) || on(92) || on(93) || on(94) || on(95) || on(96) || on(99) || on(202) || on(203) || on(204) || on(211) || on(300) || on(301) || on(302) || on(303) || on(304) || on(305) || on(306) || [307, 308, 309, 310, 311, 312, 313, 314, 315, 316].some(on) || on(75) || on(76) || on(77) || on(78) || on(80)) {
    let PFX = '35'; const S = n => `${PFX}-${n}`;
    const FL = new Map();
    const flMonth = k => {                                                       // 그 달(k) 파일 → {f:Map, i:Map, pf:정렬된 외국인 비율, pfi:정렬된 합 비율}
      if (FL.has(k)) return FL.get(k);
      let v = null;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(DATA, 'krx_flow', ymOf(k) + '.json'), 'utf8'));
        if (j && j._done) { const f = new Map(Object.entries(j.f || {})), i = new Map(Object.entries(j.i || {})), rt = a => a && (a[2] + a[3]) > 0 ? a[1] / (a[2] + a[3]) : null;
          const pf = [], pfi = []; for (const [c, a] of f) { const r = rt(a); if (r != null) pf.push(r); const b = i.get(c), s2 = a[2] + a[3] + (b ? b[2] + b[3] : 0); if (s2 > 0) pfi.push((a[1] + (b ? b[1] : 0)) / s2); }
          pf.sort((x, y) => x - y); pfi.sort((x, y) => x - y); if (f.size > 200) v = { f, i, pf, pfi }; }
      } catch (e) {}
      FL.set(k, v); return v;
    };
    const code = y => (isKR(y) ? String(y).slice(0, 6) : null);
    const rowOf = (y, k, who) => { const c = code(y); if (!c) return null; const v = flMonth(k); return v ? v[who].get(c) || null : null; };
    const has = (y, k) => !!(code(y) && flMonth(k) && (rowOf(y, k, 'f') || rowOf(y, k, 'i')));
    const net = (y, k, who, n = 1) => { if (!code(y)) return null; let t = 0, ok = 0; for (let q = 0; q < n; q++) { if (!flMonth(k - q)) return null; const a = rowOf(y, k - q, who); if (a) { t += a[1]; ok++; } } return ok ? t : (has(y, k) ? 0 : null); };   // 순매수대금 합(그 투자자 거래가 없으면 0)
    const both = (y, k, n = 1) => { const a = net(y, k, 'f', n), b = net(y, k, 'i', n); return a == null && b == null ? null : (a || 0) + (b || 0); };
    const pOf = (arr, r) => { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < r) lo = mid + 1; else hi = mid; } return lo / arr.length; };
    const fRatio = (y, k) => { const a = rowOf(y, k, 'f'); return a && a[2] + a[3] > 0 ? a[1] / (a[2] + a[3]) : null; };
    const fPct = (y, k) => { const r = fRatio(y, k); return r == null ? null : pOf(flMonth(k).pf, r); };
    const fiPct = (y, k) => { const a = rowOf(y, k, 'f'), b = rowOf(y, k, 'i'); if (!a && !b) return null; const s2 = (a ? a[2] + a[3] : 0) + (b ? b[2] + b[3] : 0); return s2 > 0 ? pOf(flMonth(k).pfi, ((a ? a[1] : 0) + (b ? b[1] : 0)) / s2) : null; };
    const X = (sec, name, cand) => { add(S(sec), '10이평 · ' + name, { cand: cand(mFree), rule: rule10, o: OLD10 }); add(S(sec), '한국6·미국10 · ' + name, { cand: cand(mFree), rule: rule10, o: { exitMaFn: KR6 } }); };
    const drop = f => m => wrap(m, a => a.filter(e => { const v = f(e.r.y, e.cj); return v == null || !v; }));        // f가 참인 한국 종목을 뺌(자료 없음·미국은 그대로)
    const only = f => m => wrap(m, a => a.filter(e => { if (!isKR(e.r.y)) return true; const v = f(e.r.y, e.cj); return v == null || v; }));   // 한국 종목은 f가 참인 것만
    const mixBy = g => m => wrap(m, a => { const rk = f => { const r = new Map(); [...a].sort((x, y) => f(y) - f(x)).forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => g(e.r.y, e.cj) ?? 0.5); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
    let have = 0, total = 0; mFree.forEach(a => a.forEach(e => { if (isKR(e.r.y)) { total++; if (has(e.r.y, e.cj)) have++; } }));
    if (on(35)) {
    X('기준', '기준', m => candOf(m));
    X('A 순매도 제외', '확인 달 외국인 순매도인 한국 종목 제외', drop((y, k) => { const v = net(y, k, 'f'); return v == null ? null : v < 0; }));
    X('A 순매도 제외', '확인 달 기관 순매도인 한국 종목 제외', drop((y, k) => { const v = net(y, k, 'i'); return v == null ? null : v < 0; }));
    X('A 순매도 제외', '확인 달 외국인·기관 모두 순매도면 제외', drop((y, k) => { const a = net(y, k, 'f'), b = net(y, k, 'i'); return a == null || b == null ? null : a < 0 && b < 0; }));
    X('A 순매도 제외', '확인 달 외국인+기관 합이 순매도면 제외(개인 순매수)', drop((y, k) => { const v = both(y, k); return v == null ? null : v < 0; }));
    X('B 3개월 합', '최근 3개월 외국인 순매수 합이 마이너스면 제외', drop((y, k) => { const v = net(y, k, 'f', 3); return v == null ? null : v < 0; }));
    X('B 3개월 합', '최근 3개월 외국인+기관 합이 마이너스면 제외', drop((y, k) => { const v = both(y, k, 3); return v == null ? null : v < 0; }));
    X('C 매수 쪽만', '외국인·기관 모두 순매수인 한국 종목만', only((y, k) => { const a = net(y, k, 'f'), b = net(y, k, 'i'); return a == null || b == null ? null : a > 0 && b > 0; }));
    [0.5, 0.7].forEach(q => X('C 매수 쪽만', `외국인 매수 우위 비율이 그달 전 종목 중 상위 ${Math.round((1 - q) * 100)}%인 한국 종목만`, only((y, k) => { const p = fPct(y, k); return p == null ? null : p >= q; })));
    X('D 대조', '외국인 순매도인 한국 종목만(대조)', only((y, k) => { const v = net(y, k, 'f'); return v == null ? null : v < 0; }));
    X('D 대조', '외국인·기관 모두 순매도인 한국 종목만(대조)', only((y, k) => { const a = net(y, k, 'f'), b = net(y, k, 'i'); return a == null || b == null ? null : a < 0 && b < 0; }));
    X('E 점수와 섞기', '점수 순위와 외국인 매수 우위 순위의 평균', mixBy(fPct));
    X('E 점수와 섞기', '점수 순위와 외국인+기관 매수 우위 순위의 평균', mixBy(fiPct));
    posts.push(() => { post35('35'); post12('35-', '35 한국 수급'); });
    }
    function post35(P) {
      if (P === '35') { log(''); log(`## 35 한국 수급 — 자료 연결: 한국 후보 ${total}건 중 수급 값이 있는 것 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%)` + (have === 0 ? ' → 수급 자료가 없음: tools/learn/2k_flow.js 먼저 실행(KRX_COOKIE 필요)' : ''));
      safe('35 검산', () => {                                                    // KRX 화면과 맞춰 볼 숫자(삼성전자·SK하이닉스, 최근 두 달). 투자자 코드(외국인 9000·기관합계 7050)가 맞는지 여기서 확인
        const jo = x => (x / 1e12).toFixed(2) + '조';
        const ks = []; for (let k = END + 1; ks.length < 2 && k > END - 6; k--) if (flMonth(k)) ks.push(k);
        ks.forEach(k => ['005930', '000660'].forEach(c => { const v = flMonth(k), f = v.f.get(c), i = v.i.get(c); log(`## 35 검산 ${ymOf(k)} ${c} — 외국인 순매수 ${f ? jo(f[1]) : '-'}(매수 ${f ? jo(f[2]) : '-'}/매도 ${f ? jo(f[3]) : '-'}) · 기관합계 순매수 ${i ? jo(i[1]) : '-'}(매수 ${i ? jo(i[2]) : '-'}/매도 ${i ? jo(i[3]) : '-'})`); }));
      });
      safe('35 연결 진단', () => {
        const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; if (has(e.r.y, e.cj)) o.h++; }));
        log('## 35 연결 진단 — ' + Object.keys(byY).sort().map(Y => `${Y}: ${byY[Y].h}/${byY[Y].n}`).join(' | '));
      });
      }
      log(`## ${P} 한국 수급 — 실제 한국 거래를 확인 달(구매 전달) 수급으로 나눈 성과(전체 기간` + (P === '36' ? ', 아래에 앞·뒤 기간 나눔)' : ')'));
      log('방식                   구간                              거래 수   이긴 거래   평균 수익   중앙값');
      V.filter(v => String(v.sec).startsWith(P + '-기준')).forEach(v => safe('35 구간', () => {
        const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP);
        const by = { '자료 없음': [], '외국인 매수·기관 매수': [], '외국인 매수·기관 매도': [], '외국인 매도·기관 매수': [], '외국인 매도·기관 매도': [], '외국인 우위 상위 20%': [], '외국인 우위 20~50%': [], '외국인 우위 50~80%': [], '외국인 우위 하위 20%': [] };
        (sm.trades || []).filter(t => t.ret != null && t.buyYm && isKR(t.y)).forEach(t => {
          const k = mi(t.buyYm) - SIG; if (!has(t.y, k)) { by['자료 없음'].push(t.ret); return; }
          const a = net(t.y, k, 'f') || 0, b = net(t.y, k, 'i') || 0; by[`외국인 ${a > 0 ? '매수' : '매도'}·기관 ${b > 0 ? '매수' : '매도'}`].push(t.ret);
          const p = fPct(t.y, k); if (p != null) by[p >= 0.8 ? '외국인 우위 상위 20%' : p >= 0.5 ? '외국인 우위 20~50%' : p >= 0.2 ? '외국인 우위 50~80%' : '외국인 우위 하위 20%'].push(t.ret);
        });
        Object.entries(by).forEach(([nm, a]) => log(`${v.name.slice(0, 20).padEnd(20)} ${nm.padEnd(30)} ${String(a.length).padStart(6)}   ${a.length ? (a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5) + '%' : '    -'}   ${a.length ? pc(mean(a)).padStart(8) : '       -'}   ${a.length ? pc(pctl(a, 0.5)).padStart(7) : '      -'}`));
        if (P === '36') ['앞(~2019)', '뒤(2020~)'].forEach((pn, pi) => {         // 앞·뒤 기간으로 나눠도 같은 모양인지(구매 달 기준)
          const b2 = {}; (sm.trades || []).filter(t => t.ret != null && t.buyYm && isKR(t.y) && (t.buyYm < 202001) === (pi === 0)).forEach(t => { const k = mi(t.buyYm) - SIG; if (!has(t.y, k)) return; const a = net(t.y, k, 'f') || 0, b = net(t.y, k, 'i') || 0, nm = `${pn} 외국인 ${a > 0 ? '매수' : '매도'}·기관 ${b > 0 ? '매수' : '매도'}`; (b2[nm] || (b2[nm] = [])).push(t.ret); });
          Object.keys(b2).sort().forEach(nm => { const a = b2[nm]; log(`${v.name.slice(0, 20).padEnd(20)} ${nm.padEnd(30)} ${String(a.length).padStart(6)}   ${(a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5)}%   ${pc(mean(a)).padStart(8)}   ${pc(pctl(a, 0.5)).padStart(7)}`); });
        });
      }));
    }
    if (on(36)) {                                                              // ═════ 묶음 36: 35에서 '외국인·기관 모두 순매수' 거래가 가장 나빴던 것(이긴 거래 20%) 확인 — 같은 자료에서 찾은 구간이라 과장 가능, 앞·뒤 기간 나눔 표로 일관성 확인
      PFX = '36';
      const fN = (y, k) => net(y, k, 'f'), iN = (y, k) => net(y, k, 'i');
      const grp = (y, k) => { const a = fN(y, k), b = iN(y, k); if (a == null || b == null) return null; return a > 0 && b > 0 ? 'BB' : a <= 0 && b <= 0 ? 'SS' : a > 0 ? 'BS' : 'SB'; };   // 외국인·기관: BB 둘 다 매수, SS 둘 다 매도, BS 외국인 매수·기관 매도, SB 외국인 매도·기관 매수
      X('기준', '기준', m => candOf(m));
      X('A 둘 다 순매수 제외', '확인 달 외국인·기관 모두 순매수인 한국 종목 제외', drop((y, k) => { const g = grp(y, k); return g == null ? null : g === 'BB'; }));
      X('A 둘 다 순매수 제외', '모두 순매수·모두 순매도 둘 다 제외(엇갈린 종목만)', drop((y, k) => { const g = grp(y, k); return g == null ? null : g === 'BB' || g === 'SS'; }));
      X('B 외국인 우위 극단 제외', '외국인 매수 우위 그달 상위 20% 제외', drop((y, k) => { const p = fPct(y, k); return p == null ? null : p >= 0.8; }));
      X('B 외국인 우위 극단 제외', '외국인 매수 우위 그달 상위 20%·하위 20% 제외', drop((y, k) => { const p = fPct(y, k); return p == null ? null : p >= 0.8 || p < 0.2; }));
      const PRI = { SB: 0, BS: 1, SS: 2, BB: 3 };
      X('C 순서', '같은 점수 순 안에서 외국인 매도·기관 매수 > 외국인 매수·기관 매도 > 둘 다 매도 > 둘 다 매수 순(미국·자료 없음은 가운데)', m => wrap(m, a => a.map((e, i) => [e, i, (() => { const g = grp(e.r.y, e.cj); return g == null ? 1.5 : PRI[g]; })()]).sort((x, y) => x[2] - y[2] || x[1] - y[1]).map(x => x[0])));
      posts.push(() => { post35('36'); post12('36-', '36 수급 확인'); });
    }
    if (on(39)) {                                                              // ═════ 묶음 39: 매도 대금을 다음 달에 한꺼번에 넣지 않고 N달에 나눠 넣기(지금 규칙: 한국6·미국10 + 수급) — 입금(월 100만원)은 지금처럼 바로
      PFX = '39';
      const flowOK = drop((y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); })(mBase);
      [1, 2, 3, 4, 5, 6, 8, 10, 12].forEach(N => {
        add(S('A 지금 규칙'), N === 1 ? '한국6·미국10+수급 · 한 번에(지금)' : `한국6·미국10+수급 · 매도 대금 ${N}달에 나눠 넣기`, { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, splitN: N } });
      });
      [1, 3, 6, 12].forEach(N => {
        add(S('B 수급 규칙 없이'), N === 1 ? '한국6·미국10 · 한 번에' : `한국6·미국10 · 매도 대금 ${N}달에 나눠 넣기`, { cand: candOf(mFree), rule: rule10, o: { exitMaFn: KR6, splitN: N } });
      });
      posts.push(() => post12('39-', '39 매도 대금 나눠 넣기'));
    }
    if (on(44) || on(80)) {                                                            // ═════ 묶음 44: 규칙을 고른 적 없는 옛 기간까지 늘려 보기(DATA=data_2003, MIN_YM=200301 신호, BT_START=2005) — 규칙은 지금 그대로, 결과를 보고 고치지 않음
      PFX = on(80) ? '80' : '44'; const P = PFX;                                 // 묶음 80 = 같은 시험을 BT_START=2006(2005를 워밍업으로 뺌)으로
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      add(S('A 규칙'), '지금 규칙(한국6·미국10 + 수급)', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6 } });
      add(S('A 규칙'), '한국6·미국10(수급 없이)', { cand: candOf(mFree), rule: rule10, o: { exitMaFn: KR6 } });
      add(S('A 규칙'), '10이평 판매·수급 없이(예전 규칙)', { cand: candOf(mFree), rule: rule10, o: OLD10 });
      posts.push(() => safe('44 기간', () => {
        const mine = V.filter(v => String(v.sec).startsWith(P + '-') && v.full && v.full.yearly);
        const ys = YEARS_ALL.slice();
        const idxY = (key, Y) => { const a = idxAt(key, mi((Y - 1) * 100 + 12)), b2 = idxAt(key, mi(Y * 100 + 12)) || idxAt(key, END); return a > 0 && b2 > 0 ? b2 / a - 1 : null; };
        const IX = [['코스피', 'ks'], ['S&P500', 'sp'], ['나스닥100', 'nq']];
        log(''); log(`## ${P} 해마다 수익률(${ys[0]}~${ys[ys.length - 1]}, 월 100만원 적립 시간가중 · 지수는 TR(배당 포함) 연간 변화 — 코스피는 2009-03~ KODEX 200 TR·그 전은 가격 지수)`);
        log('연도   ' + mine.map(v => v.name.slice(0, 16).padStart(17)).join('') + IX.map(([n]) => n.padStart(10)).join(''));
        ys.forEach(Y => log(`${Y}${Y < 2012 ? '*' : ' '}  ` + mine.map(v => pc(v.full.yearly[Y] ?? NaN).padStart(17)).join('') + IX.map(([, k]) => { const r = idxY(k, Y); return (r == null ? '-' : pc(r)).padStart(10); }).join('')));
        log('(* = 규칙을 고를 때 쓴 적 없는 기간)');
        const per = [['처음 보는 기간', ys.filter(Y => Y < 2012)], ['규칙을 고른 기간', ys.filter(Y => Y >= 2012)], ['전체', ys]];
        log(''); log(`## ${P} 구간별 연평균`);
        log('구간                 ' + mine.map(v => v.name.slice(0, 16).padStart(17)).join('') + IX.map(([n]) => n.padStart(10)).join(''));
        per.forEach(([nm, Ys]) => { if (!Ys.length) return; const ixC = k => { let p = 1, n = 0; Ys.forEach(Y => { const r = idxY(k, Y); if (r != null) { p *= 1 + r; n++; } }); return n ? Math.pow(p, 1 / n) - 1 : NaN; };
          log(`${(nm + ` ${Ys[0]}~${Ys[Ys.length - 1]}`).padEnd(20)} ` + mine.map(v => pc(cagrOver(v.full.yearly, Ys)).padStart(17)).join('') + IX.map(([, k]) => pc(ixC(k)).padStart(10)).join('')); });
        log(''); log(`## ${P} 가장 나빴던 해: ` + mine.map(v => { const w = ys.map(Y => [Y, v.full.yearly[Y]]).filter(x => x[1] != null).sort((a, b) => a[1] - b[1])[0]; return `${v.name.slice(0, 16)} ${w ? w[0] + ' ' + pc(w[1]) : '-'} (낙폭 ${pc(v.full.mdd)})`; }).join(' · '));
      }));
      posts.push(() => post12(P + '-', P + (P === '80' ? ' 2006 시작(2005는 워밍업)' : ' 옛 기간 포함')));
    }
    if (on(49)) {                                                              // ═════ 묶음 49: 양도세 몫 미리 확보 — 11월 말(입금 제외)에 현금이 올해 양도세보다 적으면 모자란 만큼 미리 판다(1순위 이평 아래 유예 중, 2순위 점수 낮은 순) → 12월 말 비율 판매·12월·1월 구매 못 함 방지
      PFX = '49';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      add(S('A 12월 말 납부(예전 가정)'), '12월 말 납부 · 모자라면 비율 판매', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, taxMay: false, taxPresell: false } });
      add(S('A 12월 말 납부(예전 가정)'), '12월 말 납부 · 11월 말 모자란 만큼만 미리 판다', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, taxMay: false, taxPresell: true } });
      add(S('B 5월 납부(실제)'), '5월 납부 · 모자라면 5월 말 비율 판매', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, taxMay: true, taxPresell: false } });
      add(S('B 5월 납부(실제)'), '5월 납부 · 4월 말 모자란 만큼만 미리 판다', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, taxMay: true, taxPresell: true } });
      const V0name = {}; try { JSON.parse(require('fs').readFileSync(require('path').join(process.env.DATA || 'data', 'lists.json'), 'utf8')).forEach(x => { V0name[x.y] = x.name; }); } catch (e) { }
      posts.push(() => safe('49 세금 몫', () => {
        const mine = V.filter(v => String(v.sec).startsWith('49-') && v.full && v.full.yearly), ys = YEARS_ALL.slice();
        const per = [['처음 보는 기간', ys.filter(Y => Y < 2012)], ['2012~', ys.filter(Y => Y >= 2012)], ['전체', ys]];
        log(''); log('## 49 양도세 몫 미리 확보 — 연평균·세금 부족·미리 판 건수·구매 못 한 달');
        log('방식'.padEnd(54) + per.map(([n]) => n.padStart(14)).join('') + '  세금 부족(건/금액)  미리 판(건/금액)  구매 0건 달');
        mine.forEach(v => { const o = simOpt(v.rule, v.o || {}), sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...o, cand: v.cand, log: true });
          const LK = sm.ledger ? [...sm.ledger.keys()].sort() : []; const z = LK.filter((k, i) => i > 0 && (sm.ledger.get(k).buys || []).length === 0);
          const etfT = LK.reduce((t, k) => t + (sm.ledger.get(k).sells || []).reduce((u, x) => u + (x.etfTax || 0), 0), 0), etfAll = LK.reduce((t, k) => t + (sm.ledger.get(k).sells || []).filter(x => /\.(KS|KQ)$/.test(x.y) && /KODEX|TIGER|RISE|PLUS|ACE|SOL |HANARO|1Q /.test((V0name[x.y] || ''))).length, 0), etfN = LK.reduce((t, k) => t + (sm.ledger.get(k).sells || []).filter(x => x.etfTax > 0).length, 0);
          const ps = LK.flatMap(k => (sm.ledger.get(k).sells || []).filter(x => x.reason === 'taxPresell').map(x => k + ' ' + (x.name || x.y) + ' ' + (x.ret * 100).toFixed(0) + '%'));
          log(v.name.slice(0, 50).padEnd(54) + per.map(([, Ys]) => pc(cagrOver(v.full.yearly, Ys)).padStart(14)).join('') + `  ${String(sm.taxShortN).padStart(4)}건 ${Math.round((sm.taxShortAmt || 0) / 1e4).toLocaleString().padStart(7)}만  ${String(sm.presellN).padStart(4)}건 ${Math.round((sm.presellAmt || 0) / 1e4).toLocaleString().padStart(8)}만  ${z.length}달 (${z.join(' ')})` + `  ETF 판매 ${etfAll}건 중 매매차익세 ${etfN}건 ${Math.round(etfT / 1e4).toLocaleString()}만` + (ps.length ? '\n    미리 판 종목: ' + ps.join(' / ') : '')); });
      }));
      posts.push(() => post12('49-', '49 양도세 몫 미리 확보'));
    }
    if (on(64) || on(65) || on(94) || on(96)) {                                                    // ═════ 묶음 64(한국 재무: DART)·65(한국 공매도: KRX) — 둘 다 한국 종목 후보에만 적용, 미국·자료 없음은 중립. 기준 규칙 = 지금 규칙(한국6·미국10 + 수급)
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const F = (sec, name, cand) => add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6 } });
      const hash01 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
      const flowPass = e => { const v = isSame(e.r.y, e.cj); return v == null || !v; };                                           // 수급 규칙(같은 방향이면 제외)을 통과했나
      const filt = g => wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; const v = g(e.r.y, e.cj); return v == null || v; }));          // 수급 규칙 + g가 거짓이면 제외(null=자료 없음은 유지)
      const mixOwn = g => wrap(mBase, a0 => { const a = a0.filter(flowPass), rk = f => { const r = new Map(); [...a].sort((x, y) => f(y) - f(x)).forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => g(e.r.y, e.cj) ?? 0.5); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
      const share = (g) => { let t = 0, d = 0; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y) || !flowPass(e)) return; const v = g(e.r.y, e.cj); if (v == null) return; t++; if (!v) d++; })); return t ? d / t : 0; };   // 제외 비율(무작위 대조용)
      const randDrop = (g, seed) => { const p = share(g); return wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; if (!isKR(e.r.y) || g(e.r.y, e.cj) == null) return true; return hash01(seed + '|' + e.r.y + '|' + e.cj) >= p; })); };
      const pctOf = (arr, r) => { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < r) lo = mid + 1; else hi = mid; } return lo / arr.length; };
      if (on(64)) {
        PFX = '64';
        const DT = new Map();
        const dartRec = y => { const c = String(y).slice(0, 6); if (DT.has(c)) return DT.get(c); let v = null; try { v = JSON.parse(fs.readFileSync(path.join(DATA, 'dart', c + '.json'), 'utf8')).r.slice().sort((a, b) => (a.filed || 0) - (b.filed || 0)); } catch (e) {} DT.set(c, v); return v; };
        const dartM = (y, k) => {                                              // 신호 달 말까지 공시된 가장 최근 사업보고서 지표(한국만). 공시일 > 그 달 말이면 안 씀
          if (!isKR(y)) return null; const a = dartRec(y); if (!a || !a.length) return null; const lim = ymOf(k) * 100 + 31; let cur = null;
          for (const r of a) if (r.filed && r.filed <= lim && (!cur || r.y >= cur.y)) cur = r;
          if (!cur) return null; const prev = a.find(r => r.y === cur.y - 1 && r.filed && r.filed <= lim) || null;
          return { oi: cur.oi, ni: cur.ni, margin: cur.rev > 0 && cur.oi != null ? cur.oi / cur.rev : null, debt: cur.eq > 0 && cur.liab != null ? cur.liab / cur.eq : null, growth: prev && prev.oi > 0 && cur.oi != null ? cur.oi / prev.oi - 1 : null, y: cur.y };
        };
        let have = 0, total = 0; mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y)) { total++; if (dartM(e.r.y, e.cj)) have++; } }));
        const ok = (f) => (y, k) => { const v = dartM(y, k); if (!v) return null; const r = f(v); return r == null ? null : r; };   // f가 true면 통과
        const A1 = ok(v => v.oi == null ? null : v.oi >= 0), A2 = ok(v => v.ni == null ? null : v.ni >= 0), A3 = ok(v => v.oi == null || v.ni == null ? null : v.oi > 0 && v.ni > 0);
        const B1 = ok(v => v.debt == null ? null : v.debt <= 2), B2 = ok(v => v.debt == null ? null : v.debt <= 4);
        const ov5 = ok(v => v.margin == null ? null : v.margin >= 0.05), ov10 = ok(v => v.margin == null ? null : v.margin >= 0.10);
        const D1 = ok(v => v.growth == null ? null : v.growth > 0);
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        F('A 흑자', '영업이익 적자인 한국 종목 제외', filt(A1)); F('A 흑자', '순이익 적자인 한국 종목 제외', filt(A2)); F('A 흑자', '영업이익·순이익 둘 다 흑자인 한국 종목만', filt(A3));
        F('B 부채', '부채비율 200% 넘는 한국 종목 제외', filt(B1)); F('B 부채', '부채비율 400% 넘는 한국 종목 제외', filt(B2));
        F('C 이익률', '영업이익률 5% 미만 한국 종목 제외', filt(ov5)); F('C 이익률', '영업이익률 10% 미만 한국 종목 제외', filt(ov10));
        F('D 증가', '영업이익이 전년보다 줄어든(또는 적자 전환) 한국 종목 제외', filt(D1));
        F('E 순위', '점수 순위와 영업이익률 순위의 평균(한국만, 높을수록 좋게)', mixOwn((y, k) => { const v = dartM(y, k); return v && v.margin != null ? v.margin : null; }));
        F('F 대조', '영업이익 흑자인 한국 종목 제외(적자만 삼) — 대조', filt((y, k) => { const r = A1(y, k); return r == null ? null : !r; }));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `영업이익·순이익 흑자 기준과 같은 비율을 무작위로 제외(씨앗 ${sd})`, randDrop(A3, 'd' + sd));
        posts.push(() => { log(''); log('## 64 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고, 같은 비율 무작위 제외 대조(G)보다 뚜렷이 좋을 때만 채택. 하나라도 어긋나면 채택 안 함(결과를 보고 기준을 바꾸지 않음).'); });
        posts.push(() => { post12('64-', '64 한국 재무(DART)'); safe('64 진단', () => {
          const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; if (dartM(e.r.y, e.cj)) o.h++; }));
          log(''); log('## 64 연결 진단 — 한국 후보 중 재무 값이 연결된 비율(DART 전체 재무제표 API는 2015년 사업연도부터라 2016년 신호부터): ' + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}`).join(' · '));
          log(`## 64 한국 후보 ${total}건 중 연결 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%)` + (have === 0 ? ' → 자료 없음: DART_KEY를 넣고 node 2n_dart.js 먼저 실행' : ''));
          const base = V.find(v => String(v.sec).startsWith('64-기준')); if (!base) return;
          const sm = simulate(ym => base.cand(ym).slice(0, 4), 4, C1, { ...simOpt(base.rule, base.o || {}), cand: base.cand, log: true }, DEP), by = { '없음(자료 없음·미국)': [], '영업이익 적자': [], '이익률 0~5%': [], '이익률 5~10%': [], '이익률 10%↑': [] };
          (sm.trades || []).filter(t => t.ret != null && t.buyYm).forEach(t => { const v = dartM(t.y, mi(t.buyYm) - SIG); const key = !v || v.margin == null ? '없음(자료 없음·미국)' : v.oi < 0 ? '영업이익 적자' : v.margin < 0.05 ? '이익률 0~5%' : v.margin < 0.10 ? '이익률 5~10%' : '이익률 10%↑'; by[key].push(t.ret); });
          log(''); log('## 64 실제 거래(지금 규칙)를 구매 전달 말에 알 수 있던 영업이익률 구간으로 나눈 성과(전체 기간)'); log('구간                      거래 수   이긴 거래   평균 수익   중앙값');
          Object.entries(by).forEach(([k2, a]) => { if (!a.length) { log(k2.padEnd(24) + '      0'); return; } const sd = [...a].sort((x, y) => x - y); log(k2.padEnd(24) + String(a.length).padStart(6) + `   ${(a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5)}%   ${pc(a.reduce((t, x) => t + x, 0) / a.length).padStart(8)}   ${pc(sd[Math.floor(sd.length / 2)]).padStart(8)}`); });
        }); });
      }
      if (on(65)) {
        PFX = '65';
        const KS = new Map();
        const ksMonth = k => {                                                 // 그 달 종목별 공매도 비율(공매도 거래량÷전체 거래량). 거래량 10만 주 미만은 뺌
          if (KS.has(k)) return KS.get(k); let v = null;
          try { const j = JSON.parse(fs.readFileSync(path.join(DATA, 'krx_short', ymOf(k) + '.json'), 'utf8')), m = new Map(), arr = []; for (const [c, a] of Object.entries(j.d || {})) if (a[1] >= 1e5) { const r = a[0] / a[1]; m.set(c, r); arr.push(r); } arr.sort((x, y) => x - y); if (arr.length > 200) v = { m, arr }; } catch (e) {}
          KS.set(k, v); return v;
        };
        const ksRatio = (y, k) => { if (!isKR(y)) return null; const v = ksMonth(k); const r = v && v.m.get(String(y).slice(0, 6)); return r == null ? null : r; };
        const ksPct = (y, k) => { const r = ksRatio(y, k); return r == null ? null : pctOf(ksMonth(k).arr, r); };
        const ksChg = (y, k) => { const a = ksPct(y, k); if (a == null) return null; let t = 0, n = 0; for (let i = 1; i <= 3; i++) { const b = ksPct(y, k - i); if (b != null) { t += b; n++; } } return n ? a - t / n : null; };
        let have = 0, total = 0; mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y)) { total++; if (ksPct(e.r.y, e.cj) != null) have++; } }));
        const P = f => (y, k) => { const p = ksPct(y, k); return p == null ? null : f(p); };
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        [0.1, 0.2, 0.3].forEach(q => F('A 높은 종목 제외', `공매도 비율 상위 ${q * 100}% 한국 종목 제외`, filt(P(p => p < 1 - q))));
        [0.5, 0.7].forEach(q => F('B 낮은 종목만', `공매도 비율 하위 ${q * 100}% 안인 한국 종목만`, filt(P(p => p <= q))));
        F('C 대조', '공매도 비율 상위 20%인 한국 종목만(나머지 한국은 제외)', filt(P(p => p >= 0.8)));
        F('D 증가', '공매도 비율 순위가 최근 3개월 평균보다 0.2 넘게 올라간 한국 종목 제외', filt((y, k) => { const c = ksChg(y, k); return c == null ? null : c < 0.2; }));
        F('E 절대 비율', '월 공매도 비율이 5% 넘는 한국 종목 제외', filt((y, k) => { const r = ksRatio(y, k); return r == null ? null : r <= 0.05; }));
        F('E 절대 비율', '월 공매도 비율이 10% 넘는 한국 종목 제외', filt((y, k) => { const r = ksRatio(y, k); return r == null ? null : r <= 0.10; }));
        F('F 순위', '점수 순위와 공매도 낮은 순위의 평균', mixOwn((y, k) => { const p = ksPct(y, k); return p == null ? null : 1 - p; }));
        F('F 순위', '점수 순위와 공매도 높은 순위의 평균(대조)', mixOwn((y, k) => ksPct(y, k)));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `상위 20% 제외와 같은 비율을 무작위로 제외(씨앗 ${sd})`, randDrop(P(p => p < 0.8), 'k' + sd));
        posts.push(() => { log(''); log('## 65 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고 같은 비율 무작위 제외 대조(G)보다 뚜렷이 좋을 때만 채택. 공매도 자료는 금지 기간(2020-03~2021-05, 2023-11~2025-03)이 비어 있어 그 달은 판단에서 빠짐.'); });
        posts.push(() => { post12('65-', '65 한국 공매도(KRX)'); safe('65 진단', () => {
          const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; if (ksPct(e.r.y, e.cj) != null) o.h++; }));
          log(''); log('## 65 연결 진단 — 한국 후보 중 공매도 값이 연결된 비율: ' + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}`).join(' · '));
          log(`## 65 한국 후보 ${total}건 중 연결 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%)` + (have === 0 ? ' → 자료 없음: KRX_COOKIE를 넣고 node 2o_krx_short.js 먼저 실행' : ''));
        }); });
      }
      if (on(94)) {                                                          // ═════ 묶음 94: 한국 유상증자·CB·BW·EB 발행 결정 공시(DART 주요사항보고서, 공시일 ≤ 확인 달 말) — 한국 후보에만 적용, 미국·2016년 이전·자료 없음은 중립
        PFX = '94';
        const IS = new Map();
        const issRec = y => { const c = String(y).slice(0, 6); if (IS.has(c)) return IS.get(c); let v = null; try { v = JSON.parse(fs.readFileSync(path.join(DATA, 'dart_iss', c + '.json'), 'utf8')).e; } catch (e) {} IS.set(c, v); return v; };
        const issN = (y, k, kinds, n, pred) => {                                // 확인 달 k까지 최근 n개월 안 공시 건수. 자료 없음(파일 없음·2016년 이전)이면 null
          if (!isKR(y) || ymOf(k) < 201601) return null; const a = issRec(y); if (!a) return null; const hi = ymOf(k) * 100 + 31, lo = ymOf(k - n + 1) * 100 + 1;
          return a.filter(x => kinds.includes(x.k) && x.filed >= lo && x.filed <= hi && (!pred || pred(x))).length;
        };
        const none = (kinds, n, pred) => (y, k) => { const c = issN(y, k, kinds, n, pred); return c == null ? null : c === 0; };     // 통과(=공시 없음)면 true
        const third = x => /제3자/.test(x.m || '');
        let have = 0, total = 0, withR = 0, withC = 0; mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y)) { total++; if (issN(e.r.y, e.cj, ['R', 'C', 'B', 'X'], 12) != null) { have++; if (issN(e.r.y, e.cj, ['R'], 12)) withR++; if (issN(e.r.y, e.cj, ['C', 'B', 'X'], 12)) withC++; } } }));
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        [6, 12, 24].forEach(n => F('A 유상증자', `최근 ${n}개월 유상증자 결정 공시가 있는 한국 종목 제외`, filt(none(['R'], n))));
        F('B 제3자배정', '최근 12개월 제3자배정 유상증자가 있는 한국 종목 제외', filt(none(['R'], 12, third)));
        [6, 12, 24].forEach(n => F('C 사채', `최근 ${n}개월 CB·BW·EB 발행 결정 공시가 있는 한국 종목 제외`, filt(none(['C', 'B', 'X'], n))));
        [12, 24].forEach(n => F('D 둘 다', `최근 ${n}개월 유상증자·CB·BW·EB 중 하나라도 있는 한국 종목 제외`, filt(none(['R', 'C', 'B', 'X'], n))));
        F('E 자주', '최근 24개월 증자·사채 공시 2건 이상인 한국 종목 제외', filt((y, k) => { const c = issN(y, k, ['R', 'C', 'B', 'X'], 24); return c == null ? null : c < 2; }));
        F('F 순위', '점수 순위와 증자·사채 건수(적을수록 좋게, 12개월) 순위의 평균', mixOwn((y, k) => { const c = issN(y, k, ['R', 'C', 'B', 'X'], 12); return c == null ? null : 1 / (1 + c); }));
        F('G 반대 대조', '최근 12개월 증자·사채 공시가 있는 한국 종목만(없는 한국 종목은 제외) — 대조', filt((y, k) => { const r = none(['R', 'C', 'B', 'X'], 12)(y, k); return r == null ? null : !r; }));
        for (const sd of ['a', 'b', 'c']) F('H 무작위 제외 대조', `12개월 증자·사채 제외와 같은 비율을 무작위로 제외(씨앗 ${sd})`, randDrop(none(['R', 'C', 'B', 'X'], 12), 'i' + sd));
        posts.push(() => { log(''); log('## 94 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고, 같은 비율 무작위 제외 대조(H)와 반대 방향 대조(G)보다 뚜렷이 좋을 때만 채택. 하나라도 어긋나면 채택 안 함(결과를 보고 기준을 바꾸지 않음). 증자 공시는 2015년부터라 2016년 신호부터 적용.'); });
        posts.push(() => { post12('94-', '94 한국 유상증자·CB(DART)'); safe('94 진단', () => {
          const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0, x: 0 }); o.n++; const c = issN(e.r.y, e.cj, ['R', 'C', 'B', 'X'], 12); if (c != null) { o.h++; if (c) o.x++; } }));
          log(''); log('## 94 연결 진단 — 한국 후보 중 공시 자료가 연결된 비율(공시 있음): ' + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}(있음 ${byY[Y].x})`).join(' · '));
          log(`## 94 한국 후보 ${total}건 중 연결 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%), 최근 12개월 유상증자 ${withR}건·CB/BW/EB ${withC}건` + (have === 0 ? ' → 자료 없음: DART_KEY를 넣고 node 2q_dart_issue.js 먼저 실행' : ''));
          const base = V.find(v => String(v.sec).startsWith('94-기준')); if (!base) return;
          const sm = simulate(ym => base.cand(ym).slice(0, 4), 4, C1, { ...simOpt(base.rule, base.o || {}), cand: base.cand, log: true }, DEP), by = { '자료 없음(미국·2016년 전)': [], '공시 없음': [], '유상증자만': [], 'CB·BW·EB만': [], '둘 다': [] };
          (sm.trades || []).filter(t => t.ret != null && t.buyYm).forEach(t => { const k0 = mi(t.buyYm) - SIG, r = issN(t.y, k0, ['R'], 12), c = issN(t.y, k0, ['C', 'B', 'X'], 12); const key = r == null ? '자료 없음(미국·2016년 전)' : r && c ? '둘 다' : r ? '유상증자만' : c ? 'CB·BW·EB만' : '공시 없음'; by[key].push(t.ret); });
          log(''); log('## 94 실제 거래(지금 규칙)를 구매 전달 말까지 12개월 증자·사채 공시 유무로 나눈 성과(전체 기간)'); log('구간                      거래 수   이긴 거래   평균 수익   중앙값');
          Object.entries(by).forEach(([k2, a]) => { if (!a.length) { log(k2.padEnd(24) + '      0'); return; } const sd = [...a].sort((x, y) => x - y); log(k2.padEnd(24) + String(a.length).padStart(6) + `   ${(a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5)}%   ${pc(a.reduce((t, x) => t + x, 0) / a.length).padStart(8)}   ${pc(sd[sd.length >> 1]).padStart(8)}`); });
        }); });
      }
      if (on(96)) {                                                          // ═════ 묶음 96: 한국 지분 변동·자사주·무상증자·감자 공시(DART, 공시일 ≤ 확인 달 말) — 한국 후보에만 적용, 미국·2016년 이전·자료 없음은 중립
        PFX = '96';
        const EV = new Map(), MEMO = new Map();
        const evRec = y => { const c = String(y).slice(0, 6); if (EV.has(c)) return EV.get(c); let v = null; try { v = JSON.parse(fs.readFileSync(path.join(DATA, 'dart_ev', c + '.json'), 'utf8')).e; } catch (e) {} EV.set(c, v); return v; };
        const evIn = (y, k, kinds, n) => {                                      // 확인 달 k까지 최근 n개월 안 공시(공시일 ≤ k달 말). 자료 없음(미국·파일 없음·2016년 이전)이면 null
          if (!isKR(y) || ymOf(k) < 201601) return null; const key = y + '|' + k + '|' + kinds + '|' + n; if (MEMO.has(key)) return MEMO.get(key);
          const a = evRec(y); let v = null;
          if (a) { const hi = ymOf(k) * 100 + 31, lo = ymOf(k - n + 1) * 100 + 1; v = a.filter(x => kinds.includes(x.k) && x.f >= lo && x.f <= hi); }
          MEMO.set(key, v); return v;
        };
        const cnt = (kinds, n, pred) => (y, k) => { const a = evIn(y, k, kinds, n); return a == null ? null : a.filter(x => !pred || pred(x)).length; };
        const none = (kinds, n, pred) => (y, k) => { const c = cnt(kinds, n, pred)(y, k); return c == null ? null : c === 0; };      // 통과(=공시 없음)면 true
        const some = (kinds, n, pred) => (y, k) => { const c = cnt(kinds, n, pred)(y, k); return c == null ? null : c > 0; };
        const up = x => x.d > 0, dn = x => x.d < 0;
        const insNet = n => (y, k) => { const a = evIn(y, k, ['E'], n); return a == null ? null : a.filter(up).length - a.filter(dn).length; };      // 임원·주요주주: 증가 보고 수 − 감소 보고 수
        const first = pred => wrap(mBase, a0 => { const a = a0.filter(flowPass), hit = a.filter(e => pred(e.r.y, e.cj) === true), rest = a.filter(e => pred(e.r.y, e.cj) !== true); return hit.concat(rest); });   // 조건에 맞는 후보를 점수 순 그대로 앞에
        const badOK = (y, k) => {                                                // 나쁜 신호가 하나도 없으면 true(통과)
          if (evIn(y, k, ['E'], 12) == null) return null;
          return !(insNet(3)(y, k) < 0 || cnt(['M'], 3, dn)(y, k) > 0 || cnt(['D'], 12)(y, k) > 0 || cnt(['F'], 3)(y, k) > 0 || cnt(['C'], 12)(y, k) > 0);
        };
        const goodBad = (y, k) => {                                              // 좋은 신호 − 나쁜 신호(0~1로 바꿈, 자료 없음은 null → 순위 가운데)
          if (evIn(y, k, ['E'], 12) == null) return null; const i3 = insNet(3)(y, k);
          const s = (i3 > 0) + (cnt(['M'], 3, up)(y, k) > 0) + (cnt(['A', 'T'], 6)(y, k) > 0) - (i3 < 0) - (cnt(['M'], 3, dn)(y, k) > 0) - (cnt(['D'], 12)(y, k) > 0) - (cnt(['F'], 3)(y, k) > 0) - (cnt(['C'], 12)(y, k) > 0);
          return (s + 5) / 10;
        };
        let have = 0, total = 0; const kc = {}; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y)) return; total++; const v = evIn(e.r.y, e.cj, ['E', 'M', 'A', 'T', 'D', 'F', 'C'], 12); if (v == null) return; have++; new Set(v.map(x => x.k)).forEach(q => { kc[q] = (kc[q] || 0) + 1; }); }));
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        F('A 임원·주요주주', '최근 3개월 임원·주요주주 지분 감소 보고가 증가 보고보다 많은 한국 종목 제외', filt((y, k) => { const v = insNet(3)(y, k); return v == null ? null : v >= 0; }));
        F('A 임원·주요주주', '최근 6개월 임원·주요주주 지분 감소 보고가 증가 보고보다 많은 한국 종목 제외', filt((y, k) => { const v = insNet(6)(y, k); return v == null ? null : v >= 0; }));
        F('A 임원·주요주주', '최근 3개월 임원·주요주주 증가 보고가 더 많은 후보를 앞에', first((y, k) => { const v = insNet(3)(y, k); return v == null ? null : v > 0; }));
        F('A 임원·주요주주', '최근 3개월 임원·주요주주 증가 보고가 더 많은 한국 종목 제외(반대 대조)', filt((y, k) => { const v = insNet(3)(y, k); return v == null ? null : v <= 0; }));
        F('B 5% 대량보유', '최근 3개월 5% 이상 주주의 지분 감소 보고가 있는 한국 종목 제외', filt(none(['M'], 3, dn)));
        F('B 5% 대량보유', '최근 3개월 5% 이상 주주의 지분 증가 보고가 있는 후보를 앞에', first(some(['M'], 3, up)));
        F('B 5% 대량보유', '최근 3개월 5% 이상 주주의 지분 증가 보고가 있는 한국 종목 제외(반대 대조)', filt(none(['M'], 3, up)));
        F('C 자사주', '최근 3개월 자사주 취득 결정·신탁 계약이 있는 후보를 앞에', first(some(['A', 'T'], 3)));
        F('C 자사주', '최근 6개월 자사주 취득 결정·신탁 계약이 있는 후보를 앞에', first(some(['A', 'T'], 6)));
        F('C 자사주', '최근 12개월 자사주 처분 결정이 있는 한국 종목 제외', filt(none(['D'], 12)));
        F('C 자사주', '최근 6개월 자사주 취득 결정·신탁 계약이 있는 한국 종목 제외(반대 대조)', filt(none(['A', 'T'], 6)));
        F('D 무상증자', '최근 3개월 무상증자 결정이 있는 한국 종목 제외', filt(none(['F'], 3)));
        F('D 무상증자', '최근 12개월 무상증자 결정이 있는 한국 종목 제외', filt(none(['F'], 12)));
        F('D 무상증자', '최근 3개월 무상증자 결정이 있는 후보를 앞에(반대 대조)', first(some(['F'], 3)));
        F('E 감자', '최근 12개월 감자 결정이 있는 한국 종목 제외', filt(none(['C'], 12)));
        F('E 감자', '최근 24개월 감자 결정이 있는 한국 종목 제외', filt(none(['C'], 24)));
        F('F 합침', '나쁜 신호(임원 순감소 3개월·5% 감소 3개월·처분 12개월·무상증자 3개월·감자 12개월) 하나라도 있으면 제외', filt(badOK));
        F('F 합침', '점수 순위와 (좋은 신호 − 나쁜 신호) 순위의 평균', mixOwn(goodBad));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `나쁜 신호 제외(F)와 같은 비율을 무작위로 제외(씨앗 ${sd})`, randDrop(badOK, 'e' + sd));
        posts.push(() => { log(''); log('## 96 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고, 같은 비율 무작위 제외 대조(G)와 반대 방향 대조보다 뚜렷이 좋을 때만 채택. 하나라도 어긋나면 탈락. 결과를 보고 기준을 바꾸지 않음.'); });
        posts.push(() => { post12('96-', '96 한국 지분·자사주·무상증자·감자(DART)'); safe('96 진단', () => {
          const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; if (evIn(e.r.y, e.cj, ['E'], 12) != null) o.h++; }));
          const KN = { E: '임원·주요주주', M: '5% 대량보유', A: '자사주 취득', T: '자사주 신탁', D: '자사주 처분', F: '무상증자', C: '감자' };
          log(''); log('## 96 연결 진단 — 한국 후보 중 공시 자료가 연결된 비율: ' + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}`).join(' · '));
          log(`## 96 한국 후보 ${total}건 중 연결 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%), 최근 12개월 공시가 있는 후보 수: ` + Object.keys(KN).map(q => `${KN[q]} ${kc[q] || 0}`).join(' · ') + (have === 0 ? ' → 자료 없음: DART_KEY를 넣고 node 2t_dart_event.js 먼저 실행' : ''));
          const base = V.find(v => String(v.sec).startsWith('96-기준')); if (!base) return;
          const sm = simulate(ym => base.cand(ym).slice(0, 4), 4, C1, { ...simOpt(base.rule, base.o || {}), cand: base.cand, log: true }, DEP), tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm);
          const rows = [['자료 없음(미국·2016년 전)', (y, k) => evIn(y, k, ['E'], 12) == null], ['7종 공시 모두 없음(12개월)', (y, k) => { const a = evIn(y, k, ['E', 'M', 'A', 'T', 'D', 'F', 'C'], 12); return a != null && !a.length; }],
            ['임원·주요주주 순감소(3개월)', (y, k) => insNet(3)(y, k) < 0], ['임원·주요주주 순증가(3개월)', (y, k) => insNet(3)(y, k) > 0], ['5% 주주 감소(3개월)', (y, k) => cnt(['M'], 3, dn)(y, k) > 0], ['5% 주주 증가(3개월)', (y, k) => cnt(['M'], 3, up)(y, k) > 0],
            ['자사주 취득·신탁(6개월)', (y, k) => cnt(['A', 'T'], 6)(y, k) > 0], ['자사주 처분(12개월)', (y, k) => cnt(['D'], 12)(y, k) > 0], ['무상증자(3개월)', (y, k) => cnt(['F'], 3)(y, k) > 0], ['감자(12개월)', (y, k) => cnt(['C'], 12)(y, k) > 0], ['나쁜 신호 하나라도', (y, k) => badOK(y, k) === false]];
          log(''); log('## 96 실제 거래(지금 규칙)를 구매 전달 말까지의 공시로 나눈 성과(전체 기간, 한 거래가 여러 줄에 들어갈 수 있음)'); log('구간                          거래 수   이긴 거래   평균 수익   중앙값');
          rows.forEach(([nm, f]) => { const a = tr.filter(t => f(t.y, mi(t.buyYm) - SIG)).map(t => t.ret); if (!a.length) { log(nm.padEnd(28) + '      0'); return; } const sd = [...a].sort((x, y) => x - y);
            log(nm.padEnd(28) + String(a.length).padStart(6) + `   ${(a.filter(x => x > 0).length / a.length * 100).toFixed(0).padStart(5)}%   ${pc(mean(a)).padStart(8)}   ${pc(sd[Math.floor(sd.length / 2)]).padStart(7)}`); });
        }); });
      }
    }
    if (on(72)) {                                                              // ═════ 묶음 72: 미국 내부자 거래(SEC Form 4, 공시일 기준 = 그 달 말까지 알려진 값) — 미국 후보에만 적용, 한국·자료 없음은 중립. 기준 규칙 = 지금 규칙(한국6·미국10 + 수급)
      PFX = '72';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const F = (sec, name, cand, o) => add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6, ...(o || {}) } });
      const hash01 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
      const flowPass = e => { const v = isSame(e.r.y, e.cj); return v == null || !v; };
      const IN = new Map();
      const inMonth = ym => { if (IN.has(ym)) return IN.get(ym); let v = null; try { v = JSON.parse(fs.readFileSync(path.join(DATA, 'insider', ym + '.json'), 'utf8')); } catch (e) {} IN.set(ym, v); return v; };
      const tkOf = y => String(y).toUpperCase().replace(/[\s.]+/g, '-');
      const agg = (y, k, n) => {                                              // 확인 달 k까지 n개월 합: {b 매수 건수, bv 매수 금액, s 매도 건수, sv 매도 금액, bu 매수한 서로 다른 내부자 수(월 최대)}
        if (isKR(y)) return null; const t = tkOf(y); let b = 0, bv = 0, s = 0, sv = 0, bu = 0, any = false;
        for (let i = 0; i < n; i++) { const m = inMonth(ymOf(k - i)); if (!m) continue; any = true; const a = m.m[t]; if (a) { b += a[0]; bv += a[1]; s += a[2]; sv += a[3]; bu = Math.max(bu, a[4]); } }
        return any ? { b, bv, s, sv, bu } : null;
      };
      const PCT = new Map();                                                  // (달·창) → 그 달 미국 후보들의 '순매도 금액'(매도−매수) 정렬 목록(위치로 순위)
      const pctNS = (y, k, n) => {
        const a = agg(y, k, n); if (!a) return null; const key = k + '|' + n;
        if (!PCT.has(key)) { const arr = []; mBase.forEach(list => list.forEach(e => { if (e.cj !== k || isKR(e.r.y)) return; const z = agg(e.r.y, k, n); if (z) arr.push(z.sv - z.bv); })); arr.sort((p, q) => p - q); PCT.set(key, arr); }
        const arr = PCT.get(key); if (arr.length < 8) return null; const v = a.sv - a.bv; let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } return lo / arr.length;      // 0=내부자가 가장 많이 샀음(순매도 가장 작음), 1=가장 많이 팜
      };
      const filt = g => wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; const v = g(e.r.y, e.cj); return v == null || v; }));
      const mixOwn = g => wrap(mBase, a0 => { const a = a0.filter(flowPass), rk = f => { const r = new Map(); [...a].sort((x, y) => f(y) - f(x)).forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => g(e.r.y, e.cj) ?? 0.5); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
      const first = pred => wrap(mBase, a0 => { const a = a0.filter(flowPass), hit = a.filter(e => pred(e.r.y, e.cj) === true), rest = a.filter(e => pred(e.r.y, e.cj) !== true); return hit.concat(rest); });     // 조건에 맞는 후보를 점수 순 그대로 앞에 둠
      const share = g => { let t = 0, d = 0; mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y) || !flowPass(e)) return; const v = g(e.r.y, e.cj); if (v == null) return; t++; if (!v) d++; })); return t ? d / t : 0; };
      const randDrop = (g, seed) => { const p = share(g); return wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; if (isKR(e.r.y) || g(e.r.y, e.cj) == null) return true; return hash01(seed + '|' + e.r.y + '|' + e.cj) >= p; })); };
      let have = 0, total = 0; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y)) { total++; if (agg(e.r.y, e.cj, 3)) have++; } }));
      F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
      [[0.1, 3], [0.2, 3], [0.3, 3], [0.2, 6]].forEach(([q, n]) => F('A 순매도 상위 제외', `최근 ${n}개월 내부자 순매도(매도−매수 금액)가 미국 후보 중 상위 ${q * 100}%인 종목 제외`, filt((y, k) => { const p = pctNS(y, k, n); return p == null ? null : p < 1 - q; })));
      F('B 대조', '내부자가 가장 많이 산(순매도 하위 20%) 종목 제외 — 반대로 해 보기', filt((y, k) => { const p = pctNS(y, k, 3); return p == null ? null : p >= 0.2; }));
      F('C 순위 섞기', '점수 순위와 내부자 순매수(많이 산) 순위의 평균', mixOwn((y, k) => { const p = pctNS(y, k, 3); return p == null ? null : 1 - p; }));
      F('C 순위 섞기', '점수 순위와 내부자 순매도(많이 판) 순위의 평균(대조)', mixOwn((y, k) => pctNS(y, k, 3)));
      F('D 매수 우선', '최근 3개월 서로 다른 내부자 2명 이상이 공개시장 매수한 후보를 앞에(클러스터 매수)', first((y, k) => { const a = agg(y, k, 3); return a == null ? null : a.bu >= 2; }));
      F('D 매수 우선', '최근 3개월 공개시장 매수가 한 번이라도 있는 후보를 앞에', first((y, k) => { const a = agg(y, k, 3); return a == null ? null : a.b >= 1; }));
      F('D 매수 우선', '최근 3개월 공개시장 매수가 있는 미국 종목은 제외(대조)', filt((y, k) => { const a = agg(y, k, 3); return a == null ? null : a.b === 0; }));
      for (const sd of ['a', 'b', 'c']) F('E 무작위 제외 대조', `순매도 상위 20% 제외와 같은 비율의 미국 후보를 무작위로 제외(씨앗 ${sd})`, randDrop((y, k) => { const p = pctNS(y, k, 3); return p == null ? null : p < 0.8; }, 'k' + sd));
      // F 시장 전체 지표: 그 달 시장 전체에서 공개시장 매수가 일어난 종목 비율(=기사의 '내부자 매수 비율'과 비슷) — 지난 36개월(당시까지 알려진 값만)과 비교해 높은 달/낮은 달에 신규 매수를 쉼
      const ratio = ym => { const m = inMonth(ym); if (!m) return null; const b = m.mk[4], s = m.mk[5]; return b + s > 100 ? b / (b + s) : null; };
      const mkSig = (ym, hi) => { const r = ratio(ym); if (r == null) return null; const hist = []; let k = ym; for (let i = 1; i <= 36; i++) { k = k % 100 === 1 ? k - 89 : k - 1; const v = ratio(k); if (v != null) hist.push(v); } if (hist.length < 12) return null; hist.sort((a, b) => a - b); const med = hist[hist.length >> 1]; return hi ? r > med : r < med; };
      F('F 시장 지표', '시장 내부자 매수 비율이 지난 36개월 중간값보다 낮은 달은 신규 매수 쉼', flowOK, { buyBlock: (k, ym) => mkSig(ym, false) === true });
      F('F 시장 지표', '시장 내부자 매수 비율이 지난 36개월 중간값보다 높은 달은 신규 매수 쉼(대조)', flowOK, { buyBlock: (k, ym) => mkSig(ym, true) === true });
      posts.push(() => { log(''); log('## 72 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고 같은 비율 무작위 제외 대조(E)보다 뚜렷이 좋을 때만 채택. 결과를 보고 기준을 바꾸지 않음. 대상은 미국 후보(내부자 공시 자료가 있는 달)이고 SEC 일괄 파일은 마지막 두어 분기가 아직 없을 수 있음(그 달은 중립).'); });
      posts.push(() => { post12('72-', '72 미국 내부자 거래(SEC Form 4)'); safe('72 진단', () => {
        const byY = {}; mBase.forEach(arr => arr.forEach(e => { if (isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0, b: 0 }); o.n++; const a = agg(e.r.y, e.cj, 3); if (a) { o.h++; if (a.b > 0) o.b++; } }));
        log(''); log('## 72 연결 진단 — 미국 후보 중 내부자 자료가 연결된 비율(그중 최근 3개월 공개시장 매수가 있는 종목 수): ' + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}(매수 ${byY[Y].b})`).join(' · '));
        log(`## 72 미국 후보 ${total}건 중 연결 ${have}건(${total ? (have / total * 100).toFixed(0) : 0}%)` + (have === 0 ? ' → 자료 없음: node 2r_insider.js 먼저 실행' : ''));
      }); });
    }
    if (on(90) || on(91) || on(92) || on(93)) {                                                    // ═════ 묶음 90(신호 바꾸기: exp.sh가 SIG_MODE마다 events를 다시 만들어 돌림)·91(미국 재무 가치·자산 증가·분기 실적·주식 수)·92(본전 보호·가격 상관 분산). 기준 규칙 = 지금 규칙(한국6·미국10 + 수급)
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const flowPass = e => { const v = isSame(e.r.y, e.cj); return v == null || !v; };
      const F = (sec, name, cand, o) => add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6, ...(o || {}) } });
      if (on(90)) {                                                                       // 신호 방식: SIG_MODE = base · ens2 · ensany · hi12 · ema10 (3_build.js가 events를 그 방식으로 만든 상태에서 돌아감)
        PFX = '90'; const MODE = process.env.SIG_MODE || 'base';
        V[0].name = `A 신호 ${MODE} · 10이평 판매(기준 재계산)`; V[0].o = OLD10;
        F(`신호 ${MODE}`, `신호 ${MODE} · 지금 규칙(한국6·미국10 + 수급)`, flowOK);
        posts.push(() => { let nc = 0; mBase.forEach(a => { nc += a.length; }); log(''); log(`## 90 신호 ${MODE}: 돌파 이벤트 ${ALL.length}건 → 확인 매수 후보 ${nc}건(2배·6이평·수급 거른 뒤)`); post12('90-', '90 신호 바꾸기'); });
      }
      if (on(91) || on(92) || on(93)) {
        // 후보(확인 달 cj)의 월별 백분위: valFn(y,k)이 준 값을 그 달 미국 후보끼리 비교한 위치(0=가장 낮음, 1=가장 높음). 값 없는 종목·한국은 null(중립). 후보가 8개 미만인 달은 null
        const PCTM = new Map();
        const pctOf = (name, valFn) => (y, k) => {
          if (isKR(y)) return null; const v = valFn(y, k); if (v == null || !Number.isFinite(v)) return null;
          const key = name + '|' + k; if (!PCTM.has(key)) { const arr = []; mBase.forEach(list => list.forEach(e => { if (e.cj !== k || isKR(e.r.y)) return; const z = valFn(e.r.y, k); if (z != null && Number.isFinite(z)) arr.push(z); })); arr.sort((p, q) => p - q); PCTM.set(key, arr); }
          const arr = PCTM.get(key); if (arr.length < 8) return null; let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } return lo / arr.length;
        };
        const hash01 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
        const filt = g => wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; const v = g(e.r.y, e.cj); return v == null || v; }));
        const mixOwn = g => wrap(mBase, a0 => { const a = a0.filter(flowPass), rk = f => { const r = new Map(); [...a].sort((x, y) => f(y) - f(x)).forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => g(e.r.y, e.cj) ?? 0.5); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
        const first = pred => wrap(mBase, a0 => { const a = a0.filter(flowPass), hit = a.filter(e => pred(e.r.y, e.cj) === true), rest = a.filter(e => pred(e.r.y, e.cj) !== true); return hit.concat(rest); });
        const share = g => { let t = 0, d = 0; mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y) || !flowPass(e)) return; const v = g(e.r.y, e.cj); if (v == null) return; t++; if (!v) d++; })); return t ? d / t : 0; };
        const randDrop = (g, seed) => { const p = share(g); return wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; if (isKR(e.r.y) || g(e.r.y, e.cj) == null) return true; return hash01(seed + '|' + e.r.y + '|' + e.cj) >= p; })); };
        if (on(91) || on(93)) {
          PFX = on(91) ? '91' : '93'; const FD = require('./fund'), DAY = 86400000, Dt = x => Date.parse(x + 'T00:00:00Z'), clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
          const FC = new Map();
          const quarters = (item, cut) => {                                           // 분기 값(기간 80~100일): 그 시점에 공시된 것, 같은 기간은 그때 알던 최신 공시
            for (const tag of Object.keys(item || {})) {
              const by = new Map();
              for (const [end, val, start, filed] of item[tag] || []) { if (filed > cut || !start) continue; const d = (Dt(end) - Dt(start)) / DAY; if (d < 80 || d > 100) continue; const k2 = start + '|' + end, p = by.get(k2); if (!p || filed > p.filed) by.set(k2, { start, end, val, filed }); }
              const arr = [...by.values()].sort((a, b) => (a.end < b.end ? -1 : 1)); if (arr.length) return arr;
            }
            return [];
          };
          const nearEnd = (arr, end, days) => arr.find(x => Math.abs(Dt(x.end) - (Dt(end) - days * DAY)) <= 25 * DAY);
          const fundAt = (y, k) => {                                                  // 확인 달 k 말까지 공시된 값으로: ey 순이익/시총 · bm 순자산/시총 · ag 자산 증가율 · sur 분기 순이익 전년 대비 변화 · shr 주식 수 증가율
            const key = y + '|' + k; if (FC.has(key)) return FC.get(key);
            let r = null;
            try {
              const co = isKR(y) ? null : FD.loadCo(y);
              if (co) {
                const cut = FD.lastDay(ymOf(k)), ni = FD.asKnown(co.NI, cut, true), as = FD.asKnown(co.ASSETS, cut, false), li = FD.asKnown(co.LIAB, cut, false), sh = FD.asKnown(co.SHR, cut, true), qn = quarters(co.NI, cut);
                const o = px(y), cap = CAP.get(y), cl = o.m.get(k), capK = cap > 0 && cl > 0 && o.lastC > 0 ? cap * cl / o.lastC : null;
                const age = x => (Dt(cut) - Dt(x.end)) / DAY / 30.44;
                r = {};
                const N = ni[ni.length - 1]; if (N && age(N) <= 18 && capK) r.ey = N.val / capK;
                const A = as[as.length - 1], L = li[li.length - 1]; if (A && L && age(A) <= 9 && capK && Math.abs(Dt(A.end) - Dt(L.end)) <= 20 * DAY) r.bm = (A.val - L.val) / capK;
                if (A && age(A) <= 9) { const A0 = nearEnd(as, A.end, 365.25); if (A0 && A0.val > 0) r.ag = clip(A.val / A0.val - 1, -0.5, 3); }
                const Q = qn[qn.length - 1]; if (Q && age(Q) <= 6) { const Q0 = nearEnd(qn, Q.end, 365.25); if (Q0 && Math.abs(Q0.val) > 0) r.sur = clip((Q.val - Q0.val) / Math.abs(Q0.val), -3, 3); }
                const S1 = sh[sh.length - 1]; if (S1 && age(S1) <= 18) { const S0 = nearEnd(sh, S1.end, 365.25); if (S0 && S0.val > 0) r.shr = clip(S1.val / S0.val - 1, -0.5, 1); }
              }
            } catch (e) { r = null; }
            FC.set(key, r); return r;
          };
          // 값이 클수록 좋을 것 같은 방향으로 맞춤(자산 증가·주식 수 증가는 부호를 뒤집음)
          const IND = [['ey', '가치: 순이익÷시총(높을수록 싼 종목)', (y, k) => { const f = fundAt(y, k); return f && f.ey != null ? f.ey : null; }],
                       ['bm', '가치: 순자산÷시총(높을수록 싼 종목)', (y, k) => { const f = fundAt(y, k); return f && f.bm != null ? f.bm : null; }],
                       ['ag', '자산 증가율(낮을수록 좋다고 봄)', (y, k) => { const f = fundAt(y, k); return f && f.ag != null ? -f.ag : null; }],
                       ['sur', '분기 순이익이 1년 전 같은 분기보다 늘어난 정도(높을수록 좋음)', (y, k) => { const f = fundAt(y, k); return f && f.sur != null ? f.sur : null; }],
                       ['shr', '주식 수 증가율(낮을수록=자사주 매입 쪽이 좋다고 봄)', (y, k) => { const f = fundAt(y, k); return f && f.shr != null ? -f.shr : null; }]];
          if (on(91)) F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
          if (on(91)) IND.forEach(([nm, tx, vf]) => {
            const pc2 = pctOf(nm, vf);
            F(`${nm} ${tx}`, `${nm} 하위 20% 제외`, filt((y, k) => { const p = pc2(y, k); return p == null ? null : p >= 0.2; }));
            F(`${nm} ${tx}`, `${nm} 상위 30%를 앞에(점수 순 그대로)`, first((y, k) => { const p = pc2(y, k); return p == null ? null : p >= 0.7; }));
            F(`${nm} ${tx}`, `${nm} 점수 순위와 지표 순위의 평균`, mixOwn((y, k) => { const p = pc2(y, k); return p == null ? null : p; }));
            F(`${nm} ${tx}`, `${nm} 상위 20% 제외(반대 방향, 대조)`, filt((y, k) => { const p = pc2(y, k); return p == null ? null : p < 0.8; }));
            for (const sd of ['a', 'b']) F(`${nm} ${tx}`, `${nm} 하위 20% 제외와 같은 비율을 무작위 제외(대조, 씨앗 ${sd})`, randDrop((y, k) => { const p = pc2(y, k); return p == null ? null : p >= 0.2; }, 'f' + nm + sd));
          });
          if (on(93)) {                                                                 // 묶음 93: 묶음 91에서 좋아 보인 '상위 30%를 앞에'가 지표 때문인지(미국·자료 있는 종목을 앞에 두는 효과인지) 가르는 대조
            F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
            IND.forEach(([nm, tx, vf]) => {
              const pc2 = pctOf(nm, vf);
              F(`${nm} 대조`, `${nm} 상위 30%를 앞에(재확인)`, first((y, k) => { const p = pc2(y, k); return p == null ? null : p >= 0.7; }));
              F(`${nm} 대조`, `${nm} 하위 30%를 앞에(반대 방향)`, first((y, k) => { const p = pc2(y, k); return p == null ? null : p < 0.3; }));
              for (const sd of ['a', 'b', 'c']) F(`${nm} 대조`, `${nm} 값 있는 미국 후보 중 무작위 30%를 앞에(씨앗 ${sd})`, first((y, k) => { const p = pc2(y, k); return p == null ? null : hash01(sd + nm + '|' + y + '|' + k) < 0.3; }));
            });
            F('시장 대조', '미국 후보 전부를 앞에(점수 순 그대로)', first(y => !isKR(y)));
            F('시장 대조', '한국 후보 전부를 앞에(점수 순 그대로)', first(y => isKR(y)));
            F('시장 대조', 'SEC 재무 자료가 하나라도 있는 미국 후보를 앞에', first((y, k) => { const f = fundAt(y, k); return !!f && Object.keys(f).length > 0; }));
          }
          if (on(91)) posts.push(() => { post12('91-', '91 미국 재무 가치·자산 증가·분기 실적·주식 수'); safe('91 연결', () => {
            let total = 0; const have = { ey: 0, bm: 0, ag: 0, sur: 0, shr: 0 };
            mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y) || !flowPass(e)) return; total++; const f = fundAt(e.r.y, e.cj); if (f) Object.keys(have).forEach(k2 => { if (f[k2] != null) have[k2]++; }); }));
            log(''); log(`## 91 미국 후보 ${total}건 중 지표가 있는 건수: ` + IND.map(([nm]) => `${nm} ${have[nm]}(${total ? (have[nm] / total * 100).toFixed(0) : 0}%)`).join(' · ') + (have.shr === 0 && total ? ' → 주식 수 자료 없음: node 2d_sec.js로 다시 받기(exp.sh가 자동으로 함)' : ''));
            log('## 91 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창이 모두 좋아지고, 같은 비율을 무작위로 제외한 대조(씨앗 a·b)보다 뚜렷이 좋을 때만 채택. 결과를 보고 기준을 바꾸지 않음. 미국 후보에만 적용(한국·자료 없음은 중립), 지표는 확인 달 말까지 공시된 값만.');
          }); });
        }
        if (on(92) || on(93)) {
          PFX = on(92) ? '92' : '93';
          if (on(92)) F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
          // A 본전 보호: 매수 뒤 고점(월말 종가)이 매수가의 +X 이상까지 갔다가 다시 매수가의 +Y 이하로 내려오면 월말에 판매
          if (on(92)) [[0.3, 0], [0.5, 0], [1, 0], [0.5, 0.1], [1, 0.2]].forEach(([X0, Y0]) => F('A 본전 보호', `+${X0 * 100}%까지 올랐다가 매수가 ${Y0 ? '+' + Y0 * 100 + '%' : '본전'} 아래로 내려오면 판매`, flowOK, { exitFn: h => (h.peak > 0 && h.buyPx > 0 && h.peak >= h.buyPx * (1 + X0) && h.last <= h.buyPx * (1 + Y0) ? 'breakeven' : null) }));
          // B 가격 상관 분산: 살 때 보유 종목(이번 달에 먼저 산 것 포함)과 최근 36개월 월 수익률 상관이 임계값보다 높은 후보는 건너뛰고 다음 순위를 삼
          const corrOf = (o1, o2, k) => {
            const a = [], b = []; for (let j = k - 36; j <= k - 1; j++) { const x1 = o1.m.get(j), x0 = o1.m.get(j - 1), y1 = o2.m.get(j), y0 = o2.m.get(j - 1); if (x1 > 0 && x0 > 0 && y1 > 0 && y0 > 0) { a.push(Math.log(x1 / x0)); b.push(Math.log(y1 / y0)); } }
            if (a.length < 24) return null; const ma = a.reduce((t, v) => t + v, 0) / a.length, mb = b.reduce((t, v) => t + v, 0) / b.length; let sab = 0, saa = 0, sbb = 0;
            for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
            return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
          };
          const CC = new Map();
          const maxCorr = (r, o, k, holds) => { let mx = -1; for (const h of holds || []) { const key = r.y + '|' + h.y + '|' + k; let c = CC.get(key); if (c === undefined) { c = corrOf(o, h.px, k); CC.set(key, c); } if (c != null && c > mx) mx = c; } return mx; };
          if (on(92)) [0.8, 0.7, 0.6, 0.5].forEach(th => F('B 가격 상관 분산', `보유 종목과 36개월 월 수익률 상관이 ${th} 넘는 후보는 건너뜀`, flowOK, { skipFn: (r, o, p, k, holds) => maxCorr(r, o, k, holds) > th }));
          if (on(92)) [0.6, 0.4].forEach(th => F('B 가격 상관 분산', `(대조) 보유 종목과 상관이 ${th} 아래인 후보는 건너뜀 — 반대로 닮은 종목만`, flowOK, { skipFn: (r, o, p, k, holds) => { const c = maxCorr(r, o, k, holds); return holds.length > 0 && c > -1 && c < th; } }));
          if (on(92)) posts.push(() => post12('92-', '92 본전 보호·가격 상관 분산'));
          if (on(93)) {                                                                 // 묶음 93: 묶음 92에서 좋아 보인 '보유 종목과 가격 상관이 높은 후보 건너뛰기'가 상관 때문인지(후보가 줄어 몰아 사는 효과·시장 쏠림인지) 가르는 대조
            [0.7, 0.6, 0.5].forEach(th => F('A 상관 건너뛰기 재확인', `보유 종목과 상관이 ${th} 넘는 후보는 건너뜀(재확인)`, flowOK, { skipFn: (r, o, p, k, holds) => maxCorr(r, o, k, holds) > th }));
            [0.2, 0.4, 0.6].forEach(q => ['a', 'b', 'c'].forEach(sd => F('B 무작위 건너뛰기 대조', `후보를 ${q * 100}% 확률로 무작위로 건너뜀(씨앗 ${sd}, 상관 규칙의 건너뛰기 비율에 맞춘 대조)`, flowOK, { skipFn: (r, o, p, k) => hash01(sd + '|' + r.y + '|' + k) < q })));
            const maxCorrM = (r, o, k, holds, same) => maxCorr(r, o, k, (holds || []).filter(h => (isKR(h.y) === isKR(r.y)) === same));
            [0.6, 0.5].forEach(th => { F('C 같은 시장 vs 다른 시장', `같은 시장 보유 종목과만 상관이 ${th} 넘으면 건너뜀`, flowOK, { skipFn: (r, o, p, k, holds) => maxCorrM(r, o, k, holds, true) > th }); F('C 같은 시장 vs 다른 시장', `다른 시장 보유 종목과만 상관이 ${th} 넘으면 건너뜀`, flowOK, { skipFn: (r, o, p, k, holds) => maxCorrM(r, o, k, holds, false) > th }); });
            [0.6, 0.5].forEach(th => F('D 몰아 사기 효과 분리', `상관 ${th} 넘는 후보 건너뜀 + 남은 후보가 적어도 4개 몫으로 나눔(나머지는 현금)`, flowOK, { minDiv: 4, skipFn: (r, o, p, k, holds) => maxCorr(r, o, k, holds) > th }));
            posts.push(() => { post12('93-', '93 상관 분산·재무 앞에 대조'); log(''); log('## 93 판정 기준(미리 정함): 상관 건너뛰기는 같은 비율을 무작위로 건너뛴 대조(B)·몰아 사기를 막은 변형(D)보다 뚜렷이 좋고, 3·5년 최악 구간과 해마다 이긴 해가 기준보다 나빠지지 않을 때만 후보. 재무 지표 앞에 두기는 무작위 30%·반대 방향(하위 30%)·시장 전체 앞에 두기보다 뚜렷이 좋을 때만 후보. 결과를 보고 기준을 바꾸지 않음. 한 번 좋게 나와도 바로 채택하지 않음.'); });
          }
        }
      }
    }
    if (on(66) || on(67) || on(68)) {                                                    // ═════ 묶음 66(한국 대차잔고)·67(한국 신용잔고율) — 키움 자료(2s_kiwoom_kr.js), 확인 달 말 값만 사용, 한국 후보에만 적용·미국과 자료 없음은 중립. 기준 규칙 = 지금 규칙(한국6·미국10 + 수급)
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const F = (sec, name, cand) => add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6 } });
      const hash01 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
      const flowPass = e => { const v = isSame(e.r.y, e.cj); return v == null || !v; };
      const filt = g => wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; const v = g(e.r.y, e.cj); return v == null || v; }));
      const mixOwn = g => wrap(mBase, a0 => { const a = a0.filter(flowPass), rk = f => { const r = new Map(); [...a].sort((x, y) => f(y) - f(x)).forEach((e, i) => r.set(e, i)); return r; }; const r1 = rk(e => e.s), r2 = rk(e => g(e.r.y, e.cj) ?? 0.5); return [...a].sort((x, y) => (r1.get(x) + r2.get(x)) - (r1.get(y) + r2.get(y))); });
      const share = g => { let t = 0, d = 0; mBase.forEach(a => a.forEach(e => { if (!isKR(e.r.y) || !flowPass(e)) return; const v = g(e.r.y, e.cj); if (v == null) return; t++; if (!v) d++; })); return t ? d / t : 0; };
      const randDrop = (g, seed) => { const p = share(g); return wrap(mBase, arr => arr.filter(e => { if (!flowPass(e)) return false; if (!isKR(e.r.y) || g(e.r.y, e.cj) == null) return true; return hash01(seed + '|' + e.r.y + '|' + e.cj) >= p; })); };
      const KD = new Map();
      const rec = y => { const c = String(y).slice(0, 6); if (KD.has(c)) return KD.get(c); let v = null; try { v = JSON.parse(fs.readFileSync(path.join(DATA, 'kiwoom_kr', c + '.json'), 'utf8')); } catch (e) {} KD.set(c, v); return v; };
      const m3 = k => { let y = Math.floor(ymOf(k) / 100), m = ymOf(k) % 100 - 3; while (m < 1) { m += 12; y--; } return y * 100 + m; };
      const dbG = (y, k) => { if (!isKR(y)) return null; const r = rec(y); if (!r || !r.s) return null; const a = r.s[ymOf(k)], b = r.s[m3(k)]; if (!a || !b) return null; return b[0] > 0 ? a[0] / b[0] - 1 : (a[0] > 0 ? 9 : 0); };         // 대차잔고 수량 3개월 증가율
      const crL = (y, k) => { if (!isKR(y)) return null; const r = rec(y); const v = r && r.c && r.c[ymOf(k)]; return v ? v[1] : null; };                                          // 신용(융자)잔고율 %
      const crD = (y, k) => { if (!isKR(y)) return null; const r = rec(y); if (!r || !r.c) return null; const a = r.c[ymOf(k)], b = r.c[m3(k)]; return a && b ? a[1] - b[1] : null; };                       // 3개월 변화(%p)
      const pgR = (y, k) => { if (!isKR(y)) return null; const r = rec(y); const v = r && r.p && r.p[ymOf(k)]; return v && v[1] > 0 ? v[0] / v[1] : null; };                                          // 프로그램매매: 그달 순매수 금액 ÷ 그달 거래대금(현재가×거래량)
      const PC = new Map();
      const pctIn = (tag, f) => (y, k) => {                                    // 그 달 한국 후보들 중 f 값의 순위(0 낮음 ~ 1 높음). 후보가 20개 미만이면 null
        const v = f(y, k); if (v == null) return null; const key = tag + '|' + k;
        if (!PC.has(key)) { const arr = []; mBase.forEach(list => list.forEach(e => { if (e.cj !== k || !isKR(e.r.y)) return; const z = f(e.r.y, k); if (z != null) arr.push(z); })); arr.sort((p, q) => p - q); PC.set(key, arr); }
        const arr = PC.get(key); if (arr.length < 8) return null; let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } return lo / arr.length;
      };
      const diag = (tag, f) => { const byY = {}; let t = 0, h = 0; mBase.forEach(arr => arr.forEach(e => { if (!isKR(e.r.y)) return; const Y = Math.floor(e.r.ym / 100), o = byY[Y] || (byY[Y] = { n: 0, h: 0 }); o.n++; t++; if (f(e.r.y, e.cj) != null) { o.h++; h++; } })); log(''); log(`## ${tag} 연결 진단 — 한국 후보 ${t}건 중 값이 연결된 ${h}건(${t ? (h / t * 100).toFixed(0) : 0}%): ` + Object.keys(byY).sort().map(Y => `${Y} ${byY[Y].h}/${byY[Y].n}`).join(' · ') + (h === 0 ? ' → 자료 없음: node 2s_kiwoom_kr.js 먼저 실행' : '')); };
      const crit = n => log(`## ${n} 채택 기준(미리 정함): 연평균·해마다 이긴 해(≥10/14)·낙폭·3·5년 최악 창·상위 10거래 뺀 평균이 모두 좋아지고 같은 비율 무작위 제외 대조(G)보다 뚜렷이 좋을 때만 채택. 결과를 보고 기준을 바꾸지 않음. 자료는 키움(삼성전자 등 한국 후보의 확인 달 말 값)이고 자료 없는 후보는 중립.`);
      if (on(66)) {
        PFX = '66'; const P = pctIn('db', dbG);
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        [0.1, 0.2, 0.3].forEach(q => F('A 증가 상위 제외', `대차잔고(수량)가 최근 3개월 동안 늘어난 정도가 한국 후보 중 상위 ${q * 100}%인 종목 제외`, filt((y, k) => { const p = P(y, k); return p == null ? null : p < 1 - q; })));
        F('B 대조', '대차잔고가 가장 줄어든(증가율 하위 20%) 종목 제외 — 반대로 해 보기', filt((y, k) => { const p = P(y, k); return p == null ? null : p >= 0.2; }));
        F('C 순위 섞기', '점수 순위와 대차잔고 증가가 작은 순위의 평균', mixOwn((y, k) => { const p = P(y, k); return p == null ? null : 1 - p; }));
        F('C 순위 섞기', '점수 순위와 대차잔고 증가가 큰 순위의 평균(대조)', mixOwn(P));
        F('D 절대', '3개월 동안 대차잔고가 50% 넘게 늘어난 종목 제외', filt((y, k) => { const g = dbG(y, k); return g == null ? null : g <= 0.5; }));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `증가 상위 20% 제외와 같은 비율의 한국 후보를 무작위로 제외(씨앗 ${sd})`, randDrop((y, k) => { const p = P(y, k); return p == null ? null : p < 0.8; }, 'k' + sd));
        posts.push(() => { crit('66'); });
        posts.push(() => { post12('66-', '66 한국 대차잔고(키움)'); safe('66 진단', () => diag('66', dbG)); });
      }
      if (on(67)) {
        PFX = '67'; const PL = pctIn('crl', crL), PD = pctIn('crd', crD);
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        [0.1, 0.2, 0.3].forEach(q => F('A 신용잔고율 높은 종목 제외', `신용잔고율이 한국 후보 중 상위 ${q * 100}%인 종목 제외(빚내서 산 개인이 많은 종목)`, filt((y, k) => { const p = PL(y, k); return p == null ? null : p < 1 - q; })));
        F('B 대조', '신용잔고율이 가장 낮은(하위 20%) 종목 제외 — 반대로 해 보기', filt((y, k) => { const p = PL(y, k); return p == null ? null : p >= 0.2; }));
        F('C 증가', '신용잔고율이 최근 3개월 동안 늘어난 정도가 상위 20%인 종목 제외', filt((y, k) => { const p = PD(y, k); return p == null ? null : p < 0.8; }));
        F('D 순위 섞기', '점수 순위와 신용잔고율이 낮은 순위의 평균', mixOwn((y, k) => { const p = PL(y, k); return p == null ? null : 1 - p; }));
        F('D 순위 섞기', '점수 순위와 신용잔고율이 높은 순위의 평균(대조)', mixOwn(PL));
        F('E 절대', '신용잔고율이 3%를 넘는 종목 제외', filt((y, k) => { const v = crL(y, k); return v == null ? null : v <= 3; }));
        F('E 절대', '신용잔고율이 5%를 넘는 종목 제외', filt((y, k) => { const v = crL(y, k); return v == null ? null : v <= 5; }));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `높은 상위 20% 제외와 같은 비율의 한국 후보를 무작위로 제외(씨앗 ${sd})`, randDrop((y, k) => { const p = PL(y, k); return p == null ? null : p < 0.8; }, 'k' + sd));
        posts.push(() => { crit('67'); });
        posts.push(() => { post12('67-', '67 한국 신용잔고율(키움)'); safe('67 진단', () => diag('67', crL)); });
      }
      if (on(68)) try {
        PFX = '68'; const PG = pctIn('pg', pgR);
        F('기준', '지금 규칙(한국6·미국10 + 수급) 기준', flowOK);
        [0.1, 0.2, 0.3].forEach(q => F('A 순매수 비율 높은 종목 제외', `확인 달 프로그램 순매수 비율(순매수 금액÷거래대금)이 한국 후보 중 상위 ${q * 100}%인 종목 제외`, filt((y, k) => { const p = PG(y, k); return p == null ? null : p < 1 - q; })));
        [0.1, 0.2, 0.3].forEach(q => F('B 순매도 많은 종목 제외', `프로그램 순매수 비율이 한국 후보 중 하위 ${q * 100}%(프로그램이 가장 많이 판 종목)인 종목 제외`, filt((y, k) => { const p = PG(y, k); return p == null ? null : p >= q; })));
        F('C 순위 섞기', '점수 순위와 프로그램 순매수 비율이 높은 순위의 평균', mixOwn(PG));
        F('C 순위 섞기', '점수 순위와 프로그램 순매수 비율이 낮은 순위의 평균(대조)', mixOwn((y, k) => { const p = PG(y, k); return p == null ? null : 1 - p; }));
        F('D 절대', '프로그램 순매수가 그달 거래대금의 +3%를 넘은 종목 제외', filt((y, k) => { const v = pgR(y, k); return v == null ? null : v <= 0.03; }));
        F('D 절대', '프로그램 순매도가 그달 거래대금의 −3%를 넘은 종목 제외', filt((y, k) => { const v = pgR(y, k); return v == null ? null : v >= -0.03; }));
        for (const sd of ['a', 'b', 'c']) F('G 무작위 제외 대조', `순매수 비율 상위 20% 제외와 같은 비율의 한국 후보를 무작위로 제외(씨앗 ${sd})`, randDrop((y, k) => { const p = PG(y, k); return p == null ? null : p < 0.8; }, 'k' + sd));
        posts.push(() => { crit('68'); });
        posts.push(() => { post12('68-', '68 한국 프로그램매매(키움)'); safe('68 진단', () => diag('68', pgR)); });
      } catch (e) { log(''); log('## 68 오류: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); }
    }
    if (on(63)) {                                                              // ═════ 묶음 63: 금융소득종합과세에 다른 소득(연봉 등)이 있다고 가정 — 새 규칙(AD9_REAL=1 → 번호 163)으로, 지금 규칙(한국6·미국10+수급) 기준
      PFX = '63';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const F = (sec, name, o) => add(S(sec), name, { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, taxMay: true, taxPresell: true, ...o } });
      F('A 기준', '종합과세 안 냄(금융소득 세금 무시)', { finTax: false });
      F('A 기준', '금융소득만 있다고 가정(지금 일지 방식)', { finTax: true });
      [[0, '다른 소득 0원(같은 식 검산)'], [3000, '다른 소득 연 3,000만원'], [5000, '다른 소득 연 5,000만원'], [8800, '다른 소득 연 8,800만원'], [15000, '다른 소득 연 1.5억원'], [30000, '다른 소득 연 3억원']].forEach(([m, nm]) => F('B 다른 소득', nm, { finTax: true, finOther: m * 1e4 }));
      posts.push(() => safe('63 세금', () => {
        const mine = V.filter(v => String(v.sec).startsWith('63-') && v.full && v.full.yearly), ys = YEARS_ALL.slice();
        const per = [['2012~', ys.filter(Y => Y >= 2012)], ['전체', ys]];
        log(''); log('## 63 금융소득종합과세(다른 소득 가정별) — 연평균 · 5월에 낸 종합과세 추가분 합계 · 낸 해 수 · 최종 평가액 · 마지막 달 평가');
        log('방식'.padEnd(44) + per.map(([n]) => n.padStart(10)).join('') + '  종합과세 합계  낸 해 수   양도세 포함 세금 합계');
        mine.forEach(v => { const o = simOpt(v.rule, v.o || {}), sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...o, cand: v.cand, log: true });
          const LK = sm.ledger ? [...sm.ledger.keys()].sort() : [], yrs = LK.filter(k => (sm.ledger.get(k).finTax || 0) > 0).length;
          log(v.name.slice(0, 40).padEnd(44) + per.map(([, Ys]) => pc(cagrOver(v.full.yearly, Ys)).padStart(10)).join('') + `  ${String(Math.round((sm.finTaxTotal || 0) / 1e4).toLocaleString()).padStart(10)}만  ${String(yrs).padStart(5)}해  ${String(Math.round((sm.taxTotal || 0) / 1e4).toLocaleString()).padStart(12)}만  최종 ${Math.round((sm.val || 0) / 1e6) / 100}억`); });
      }));
      posts.push(() => post12('63-', '63 금융소득종합과세(다른 소득 가정)'));
    }
    if (on(47) || on(62)) {                                                    // ═════ 묶음 47(·62 공용 도구): 남는 현금을 채권·금 ETF에(방향 전환기 방어) — 2005~ 자료로 2008·2009부터 확인(DATA=data_2003, data_2003/etf/*.json 필요; 야후 수정종가=배당 포함)
      PFX = '47';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const E = {}; ['TLT', 'IEF', 'SHY', 'AGG', 'GLD'].forEach(n => { try { const m = {}; JSON.parse(require('fs').readFileSync(require('path').join(process.env.DATA || 'data', 'etf', n + '.json'), 'utf8')).forEach(r => { m[r[0]] = r[4]; }); E[n] = m; } catch (e) { E[n] = {}; } });
      const eAt = (n, k) => E[n][ymOf(k)];
      const eRet = (n, k) => { const a = eAt(n, k), b = eAt(n, k - 1); return a && b ? (a * fx(k)) / (b * fx(k - 1)) - 1 : null; };      // 원화 환산 월 수익률(배당 포함)
      const eMa = (n, k, L) => { let s0 = 0; for (let j = k; j > k - L; j--) { const v = eAt(n, j); if (!v) return null; s0 += v; } return s0 / L; };
      const above = (n, k) => { const a = eAt(n, k), m = eMa(n, k, 10); return a && m ? a > m : null; };                         // 월말 종가가 10이평 위인가(그 달 말까지의 값)
      const one = n => ({ cashRetFn: k => eRet(n, k) ?? 0 });
      const trend = n => ({ cashRetFn: k => (above(n, k - 1) ? eRet(n, k) ?? 0 : 0) });                                          // 10이평 위일 때만 담고 아니면 현금
      const mix = (a, b) => ({ cashRetFn: k => ((eRet(a, k) ?? 0) + (eRet(b, k) ?? 0)) / 2 });
      const mixT = (a, b) => ({ cashRetFn: k => ((above(a, k - 1) ? eRet(a, k) ?? 0 : 0) + (above(b, k - 1) ? eRet(b, k) ?? 0 : 0)) / 2 });
      const best = { cashRetFn: k => { let bn = null, bv = 0; ['IEF', 'GLD'].forEach(n => { const a = eAt(n, k - 1), b = eAt(n, k - 7); if (a && b && a / b - 1 > bv) { bv = a / b - 1; bn = n; } }); return bn ? eRet(bn, k) ?? 0 : 0; } };    // 6개월 수익이 플러스인 것 중 가장 강한 쪽
      const A = (sec, name, o) => add(S(sec), name, { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...(o || {}) } });
      if (on(47)) {
      A('A 기준', '지금 규칙(현금 그대로)');
      A('B 항상 담기', '남는 현금 → 단기국채(SHY)', one('SHY'));
      A('B 항상 담기', '남는 현금 → 중기국채(IEF)', one('IEF'));
      A('B 항상 담기', '남는 현금 → 장기국채(TLT)', one('TLT'));
      A('B 항상 담기', '남는 현금 → 종합채권(AGG)', one('AGG'));
      A('B 항상 담기', '남는 현금 → 금(GLD)', one('GLD'));
      A('B 항상 담기', '남는 현금 → 중기국채·금 절반씩', mix('IEF', 'GLD'));
      A('C 10이평 위일 때만', '중기국채(IEF) 10이평 위일 때만', trend('IEF'));
      A('C 10이평 위일 때만', '장기국채(TLT) 10이평 위일 때만', trend('TLT'));
      A('C 10이평 위일 때만', '금(GLD) 10이평 위일 때만', trend('GLD'));
      A('C 10이평 위일 때만', '중기국채·금 각각 10이평 위일 때만 절반씩', mixT('IEF', 'GLD'));
      A('D 가장 강한 쪽', '6개월 수익 플러스인 국채·금 중 가장 강한 것', best);
      posts.push(() => safe('47 기간', () => {
        const mine = V.filter(v => String(v.sec).startsWith('47-') && v.full && v.full.yearly);
        const ys = YEARS_ALL.slice();
        const per = [['처음 보는 기간 2005~2011', ys.filter(Y => Y < 2012)], ['2008~2009만', ys.filter(Y => Y === 2008 || Y === 2009)], ['2012~2026', ys.filter(Y => Y >= 2012)], ['전체 2005~2026', ys]];
        log(''); log('## 47 구간별 연평균(남는 현금을 채권·금에)');
        log('방식'.padEnd(46) + per.map(([n]) => n.padStart(20)).join(''));
        mine.forEach(v => log(v.name.slice(0, 42).padEnd(46) + per.map(([, Ys]) => pc(cagrOver(v.full.yearly, Ys)).padStart(20)).join('')));
        log(''); log('## 47 해마다(2005~2011)');
        log('방식'.padEnd(46) + ys.filter(Y => Y < 2012).map(Y => String(Y).padStart(9)).join(''));
        mine.forEach(v => log(v.name.slice(0, 42).padEnd(46) + ys.filter(Y => Y < 2012).map(Y => pc(v.full.yearly[Y] ?? NaN).padStart(9)).join('')));
      }));
      posts.push(() => post12('47-', '47 남는 현금을 채권·금에'));
      }
      if (on(62)) {                                                              // ═════ 묶음 62: 남는 현금 3층 구조(양도세 몫·다음 달 구매 돈은 현금, 자산의 일정 비율을 넘는 오래 놀린 현금만 중기국채·금에) — 2005~ 자료(DATA=data_2003)
        PFX = '62';
        const mixR = k => ((eRet('IEF', k) ?? 0) + (eRet('GLD', k) ?? 0)) / 2, gR = k => eRet('GLD', k) ?? 0, iR = k => eRet('IEF', k) ?? 0;
        const mixTR = k => ((above('IEF', k - 1) ? eRet('IEF', k) ?? 0 : 0) + (above('GLD', k - 1) ? eRet('GLD', k) ?? 0 : 0)) / 2;
        const idle = (thr, f) => ({ cashRetIdleFn: k => ({ thr, ret: f(k) }) });
        A('A 기준', '지금 규칙(현금 그대로)');
        A('B 전부 넣기(47 방식)', '남는 현금 전부 → 중기국채·금 절반씩', mix('IEF', 'GLD'));
        [0.5, 0.3, 0.2, 0.1].forEach(t => A('C 3층: 오래 놀린 현금만', `자산의 ${Math.round(t * 100)}% 넘는 현금만 → 중기국채·금 절반씩`, idle(t, mixR)));
        A('D 3층 · 다른 자산', '자산의 30% 넘는 현금만 → 금(GLD)만', idle(0.3, gR));
        A('D 3층 · 다른 자산', '자산의 30% 넘는 현금만 → 중기국채(IEF)만', idle(0.3, iR));
        A('D 3층 · 다른 자산', '자산의 30% 넘는 현금만 → 중기국채·금 각각 10이평 위일 때만', idle(0.3, mixTR));
        posts.push(() => safe('62 기간', () => {
          const mine = V.filter(v => String(v.sec).startsWith('62-') && v.full && v.full.yearly), ys = YEARS_ALL.slice();
          const per = [['처음 보는 기간 2005~2011', ys.filter(Y => Y < 2012)], ['2008~2009만', ys.filter(Y => Y === 2008 || Y === 2009)], ['2012~2026', ys.filter(Y => Y >= 2012)], ['전체 2005~2026', ys]];
          log(''); log('## 62 구간별 연평균(남는 현금 3층 구조)');
          log('방식'.padEnd(54) + per.map(([n]) => n.padStart(20)).join(''));
          mine.forEach(v => log(v.name.slice(0, 50).padEnd(54) + per.map(([, Ys]) => pc(cagrOver(v.full.yearly, Ys)).padStart(20)).join('')));
          log(''); log('## 62 해마다(2005~2011)');
          log('방식'.padEnd(54) + ys.filter(Y => Y < 2012).map(Y => String(Y).padStart(9)).join(''));
          mine.forEach(v => log(v.name.slice(0, 50).padEnd(54) + ys.filter(Y => Y < 2012).map(Y => pc(v.full.yearly[Y] ?? NaN).padStart(9)).join('')));
        }));
        posts.push(() => post12('62-', '62 남는 현금 3층 구조'));
      }
    }
    if (on(46)) {                                                              // ═════ 묶음 46: 처음 보는 기간(2005~2011)에서 금리 규칙·유예 길이·익절·판매 이평을 다시 확인(DATA=data_2003 필요). 지금 규칙 한국6·미국10+수급 기준
      PFX = '46';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const mkR = (g, rt, mo, tp) => ({ tp: tp === undefined ? 2 : tp, grace: g, rate: rt, ...(rt ? { rateFn: chg('dgs10', mo || 6) } : {}), rateName: rt ? `국채10년 ${mo || 6}개월` : '금리 없음' });
      const KRn = n => (h, k) => maAtN(h.px, k, isKR(h.y) ? n : 10);
      const VV = (sec, name, rule, o = {}) => { const m = mk({ ck: 'p46' + sec + name }, rule); add(S(sec), name, { cand: drop(isSame)(m), rule, o: { exitMaFn: KR6, ...o } }); };
      VV('A 기준', '지금 규칙', mkR(2, true));
      VV('B 금리 규칙', '금리 판단 없음', mkR(2, false));
      [3, 9, 12].forEach(mo => VV('B 금리 규칙', `금리 ${mo}개월 기준`, mkR(2, true, mo)));
      [1, 3, 4].forEach(g => VV('C 유예 달 수', `유예 ${g === 1 ? '없음(즉시)' : g + '달'}(금리 판단 포함)`, mkR(g, true)));
      [1, 2, 3].forEach(g => VV('C 유예 달 수', `유예 ${g === 1 ? '없음(즉시)' : g + '달'}(금리 판단 없음)`, mkR(g, false)));
      [[0, '익절 없음'], [3, '익절 3배']].forEach(([tp, nm]) => VV('D 익절', nm, mkR(2, true, 6, tp)));
      [5, 7, 8].forEach(n => VV('E 한국 판매 이평', `한국 ${n}이평 · 미국 10이평`, mkR(2, true), { exitMaFn: KRn(n) }));
      posts.push(() => safe('46 기간', () => {
        const mine = V.filter(v => String(v.sec).startsWith('46-') && v.full && v.full.yearly);
        const ys = YEARS_ALL.slice();
        const per = [['처음 보는 기간 2005~2011', ys.filter(Y => Y < 2012)], ['2008~2009만', ys.filter(Y => Y === 2008 || Y === 2009)], ['2012~2026', ys.filter(Y => Y >= 2012)], ['전체 2005~2026', ys]];
        log(''); log('## 46 구간별 연평균(처음 보는 기간에서 규칙 요소 다시 확인)');
        log('방식'.padEnd(44) + per.map(([n]) => n.padStart(20)).join(''));
        mine.forEach(v => log(v.name.slice(0, 40).padEnd(44) + per.map(([, Ys]) => pc(cagrOver(v.full.yearly, Ys)).padStart(20)).join('')));
        log(''); log('## 46 해마다(2005~2011)');
        log('방식'.padEnd(44) + ys.filter(Y => Y < 2012).map(Y => String(Y).padStart(9)).join(''));
        mine.forEach(v => log(v.name.slice(0, 40).padEnd(44) + ys.filter(Y => Y < 2012).map(Y => pc(v.full.yearly[Y] ?? NaN).padStart(9)).join('')));
      }));
      posts.push(() => post12('46-', '46 처음 보는 기간 재확인'));
    }
    if (on(45)) {                                                              // ═════ 묶음 45: 남는 현금을 지수에 두기 — 규칙을 고른 적 없는 2005~2011 포함(DATA=data_2003 필요). 특히 2008·2009에서 어떻게 되는지
      PFX = '45';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);
      const cashIx = (key) => ({ cashRetFn: k => { const us = key === 'sp' || key === 'nq'; const a = idxAt(key, k), b = idxAt(key, k - 1); return a && b ? (a * (us ? fx(k) : 1)) / (b * (us ? fx(k - 1) : 1)) - 1 : 0; } });
      const cashMix = { cashRetFn: k => { const f = key => { const us = key === 'sp'; const a = idxAt(key, k), b = idxAt(key, k - 1); return a && b ? (a * (us ? fx(k) : 1)) / (b * (us ? fx(k - 1) : 1)) - 1 : 0; }; return (f('sp') + f('ks')) / 2; } };
      add(S('A 규칙'), '지금 규칙(현금은 그대로 둠)', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6 } });
      add(S('B 남는 현금'), '남는 현금 → S&P500', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...cashIx('sp') } });
      add(S('B 남는 현금'), '남는 현금 → 나스닥100', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...cashIx('nq') } });
      add(S('B 남는 현금'), '남는 현금 → 코스피', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...cashIx('ks') } });
      add(S('B 남는 현금'), '남는 현금 → S&P500·코스피 절반씩', { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...cashMix } });
      posts.push(() => safe('45 기간', () => {
        const mine = V.filter(v => String(v.sec).startsWith('45-') && v.full && v.full.yearly);
        const ys = YEARS_ALL.slice();
        const idxY = (key, Y) => { const a = idxAt(key, mi((Y - 1) * 100 + 12)), b2 = idxAt(key, mi(Y * 100 + 12)) || idxAt(key, END); return a > 0 && b2 > 0 ? b2 / a - 1 : null; };
        const IX = [['코스피', 'ks'], ['S&P500', 'sp'], ['나스닥100', 'nq']];
        log(''); log(`## 45 해마다 수익률(${ys[0]}~${ys[ys.length - 1]}, 시간가중, 지수는 TR(배당 포함))`);
        log('연도   ' + mine.map(v => v.name.slice(0, 16).padStart(17)).join('') + IX.map(([n]) => n.padStart(10)).join(''));
        ys.forEach(Y => log(`${Y}${Y < 2012 ? '*' : ' '}  ` + mine.map(v => pc(v.full.yearly[Y] ?? NaN).padStart(17)).join('') + IX.map(([, k]) => { const r = idxY(k, Y); return (r == null ? '-' : pc(r)).padStart(10); }).join('')));
        log('(* = 규칙을 고를 때 쓴 적 없는 기간)');
        const per = [['처음 보는 기간', ys.filter(Y => Y < 2012)], ['2008~2009만', ys.filter(Y => Y === 2008 || Y === 2009)], ['규칙을 고른 기간', ys.filter(Y => Y >= 2012)], ['전체', ys]];
        log(''); log('## 45 구간별 연평균');
        log('구간                 ' + mine.map(v => v.name.slice(0, 16).padStart(17)).join('') + IX.map(([n]) => n.padStart(10)).join(''));
        per.forEach(([nm, Ys]) => { if (!Ys.length) return; const ixC = k => { let p = 1, n = 0; Ys.forEach(Y => { const r = idxY(k, Y); if (r != null) { p *= 1 + r; n++; } }); return n ? Math.pow(p, 1 / n) - 1 : NaN; };
          log(`${(nm + ` ${Ys[0]}~${Ys[Ys.length - 1]}`).padEnd(20)} ` + mine.map(v => pc(cagrOver(v.full.yearly, Ys)).padStart(17)).join('') + IX.map(([, k]) => pc(ixC(k)).padStart(10)).join('')); });
      }));
      posts.push(() => post12('45-', '45 남는 현금 지수 투자'));
    }
    if (on(75) || on(76) || on(77) || on(78)) {                                                  // ═════ 묶음 75(76은 같은 준비를 쓰는 후속 시험): 지수를 '다른 종목처럼' 봄 — 후보가 없는 달엔 지수를 후보 한 종목으로 넣어 사고, 판매는 종목과 똑같은 규칙(이평 아래 유예 2달·금리 상승 즉시·익절 2배)으로만 함(후보가 나와도 지수를 따로 팔지 않음) — 2005~ 자료(DATA=data_2003 필요)
      PFX = on(78) ? '78' : on(77) ? '77' : on(76) ? '76' : '75';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase);                                      // 지금 규칙의 후보(수급 거름 포함)
      // 지수를 가짜 종목으로 등록: 월말 종가 = bench.json(TR, 미국 지수는 달러), 첫날 가격 ≈ 전달 말 종가(지수 첫날 종가 자료가 없어서 근사), 월 고저 = 전달·이번 달 말 종가 범위
      const mkIdx = (key, y, us) => {
        const o = px(y), d = BENCH[key] || {}, ks2 = Object.keys(d).sort(), fd = [];
        ks2.forEach((ym, i) => { const v = d[ym], prev = i ? d[ks2[i - 1]] : v, k = mi(+ym); o.m.set(k, v); o.op.set(k, prev); o.hi.set(k, Math.max(v, prev)); o.lo.set(k, Math.min(v, prev)); o.lastK = k; o.lastC = v; fd.push([+ym, prev, prev]); });
        try { fs.mkdirSync(path.join(DATA, 'first'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'first', y + '.json'), JSON.stringify(fd)); } catch (e) {}
        const x0 = new Array(F.length).fill(0); x0[US] = us ? 1 : 0; x0[ETF] = 1;                // 지수 ETF: 미국 지수 = 미국 상장(양도세 22%), 코스피 = 국내 주식형 ETF(매매차익 비과세)
        return ym => ({ r: { y, x: x0, ym: +ym }, s: 0, cj: mi(+ym) });
      };
      const IX = [['S&P500', 'sp', 'IDX_SP', true], ['나스닥100', 'nq', 'IDX_NQ', true], ['코스피', 'ks', 'IDX_KS.KS', false]].map(([nm, key, y, us]) => ({ nm, key, mkc: mkIdx(key, y, us) }));
      // 지수는 사는 순간 매수 조건(이평 위 + 5>10>20 정배열)을 못 채웠을 수 있음 → 처음 채울 때까지는 판매 규칙을 안 쓰고(보유만), 채운 뒤부터 종목과 같은 판매 규칙(한국 6·미국 10이평·유예·금리·익절)을 적용
      const exitIdx = (h, k) => {
        if (!/^IDX_/.test(h.y)) return KR6(h, k);
        if (!h.armedIdx) { const a = h.last, m5 = maAtN(h.px, k, 5), m10 = maAtN(h.px, k, 10), m20 = maAtN(h.px, k, 20); if (a && m5 && m10 && m20 && a > m10 && m5 > m10 && m10 > m20) h.armedIdx = true; }
        return h.armedIdx ? KR6(h, k) : null;
      };
      const LMA = key => (key === 'ks' ? 6 : 10);
      const aboveMa = (key, ym) => { const k = mi(+ym), a = idxAt(key, k), m = idxMa(key, k, LMA(key)); return !!(a && m && a > m); };
      const useIdx = (ix, mode) => ym => { const l = flowOK(ym), n = l.length; if (mode === 'A' && n === 0) return [ix.mkc(ym)]; if (mode === 'T' && n === 0 && aboveMa(ix.key, ym)) return [ix.mkc(ym)]; if (mode === 'B' && n < 4) return l.concat([ix.mkc(ym)]); return l; };
      if (on(75)) add(S('A 규칙'), '지금 규칙(후보 없는 달은 현금)', { cand: flowOK, rule: rule10, o: { exitMaFn: exitIdx } });
      if (on(75)) IX.forEach(ix => add(S('B 후보 0개인 달'), `${ix.nm}을 한 종목처럼 삼(후보 0개인 달)`, { cand: useIdx(ix, 'A'), rule: rule10, o: { exitMaFn: exitIdx } }));
      if (on(75)) IX.forEach(ix => add(S('C 후보 0개 + 지수 이평 위'), `${ix.nm}(후보 0개인 달, 지수가 판매 이평 위일 때만)`, { cand: useIdx(ix, 'T'), rule: rule10, o: { exitMaFn: exitIdx } }));
      if (on(75)) IX.forEach(ix => add(S('D 빈 자리 채우기'), `${ix.nm}(후보가 4개 미만이면 빈 자리에 한 종목으로)`, { cand: useIdx(ix, 'B'), rule: rule10, o: { exitMaFn: exitIdx } }));
      if (on(75)) posts.push(() => safe('75 지수 구매', () => {
        log(''); log('## 75 지수를 산 달(후보 0개인 달 기준 신호 달 → 다음 달 첫날 구매, 지수는 첫날 가격을 전달 말 종가로 근사)');
        const noC = []; for (let k = mi(200501); k <= END; k++) { const ym = ymOf(k); if (((flowOK(ym) || []).length) === 0) noC.push(ym); }
        log(`후보가 0개인 신호 달 ${noC.length}개: ` + noC.join(' '));
        const few = []; for (let k = mi(200501); k <= END; k++) { const ym = ymOf(k), n = (flowOK(ym) || []).length; if (n < 4) few.push(ym + '(' + n + ')'); }
        log(`후보가 4개 미만인 신호 달 ${few.length}개: ` + few.join(' '));
        log('지수 이평 위(후보 0개인 달): ' + noC.map(ym => ym + (aboveMa('sp', ym) ? '·S&P위' : '·S&P아래') + (aboveMa('nq', ym) ? '·나스닥위' : '·나스닥아래') + (aboveMa('ks', ym) ? '·코스피위' : '·코스피아래')).join(' / '));
      }));
      if (on(75)) posts.push(() => post12('75-', '75 후보 없는 달 지수를 종목처럼'));
      if (on(76)) {                                                            // ═════ 묶음 76: 후보 0개인 달 지수 보유 — ① 환율을 고정해 환율 효과 분리 ② 지수를 파는 시점을 단순하게(고정 보유 기간·종목 후보가 나오면 판매·종목 규칙 처음부터) ③ 지수 거래 하나하나(사고판 달·지수 가격 수익·실제 원화 수익)
        //   금리 상승 즉시 판매·익절 2배 트레일은 지수에도 그대로 적용됨(rule10). 환율 고정(fxFlat)은 시작 시점 환율로 모든 미국 종목(지수 포함)을 계산 → 같은 줄의 '지금 규칙(현금)'과도 같은 조건으로 비교.
        const notIdx = h => !/^IDX_/.test(h.y);
        const exitNoMa = (h, k) => (notIdx(h) ? KR6(h, k) : null);                // 지수는 이평으로 팔지 않음(아래 exitFn으로만 판매)
        const IXs = IX.filter(ix => ix.key !== 'sp');                              // 나스닥100·코스피만(S&P500은 나스닥과 비슷해 뺌)
        const V76 = [];                                                            // 지수 거래를 뽑아 볼 변형 이름
        const A76 = (sec, name, ix, o, tag) => { add(S(sec), name, { cand: ix ? useIdx(ix, 'A') : flowOK, rule: rule10, o: { exitMaFn: exitIdx, ...o } }); if (tag) V76.push(name); };
        A76('A 기준', '지금 규칙(후보 없는 달은 현금)', null, {});
        IX.forEach(ix => A76('A 기준', `${ix.nm}(지금 방식: 지수가 종목 규칙을 채운 뒤부터 같은 규칙으로 판매)`, ix, {}, true));
        A76('B 환율 고정', '지금 규칙(현금) · 환율 고정', null, { fxFlat: true });
        IX.forEach(ix => A76('B 환율 고정', `${ix.nm} · 환율 고정(시작 시점 환율로)`, ix, { fxFlat: true }, ix.key !== 'ks'));
        IXs.forEach(ix => [6, 12, 24].forEach(T => A76('C 고정 보유', `${ix.nm} · ${T}개월 보유 뒤 판매(이평 판매 없음)`, ix, { exitMaFn: exitNoMa, exitFn: (h, k) => (!notIdx(h) && k - h.buyK >= T ? 'idxT' : null) }, T === 12)));
        IXs.forEach(ix => [1, 4].forEach(n => A76('D 후보가 나오면', `${ix.nm} · 종목 후보가 ${n}개 이상 나오는 달 말에 판매`, ix, { exitMaFn: exitNoMa, exitFn: (h, k, cx) => (!notIdx(h) && (cx.cands || []).filter(c => notIdx({ y: c.r.y })).length >= n ? 'idxC' : null) }, n === 1)));
        IXs.forEach(ix => A76('E 종목 규칙 처음부터', `${ix.nm} · 처음부터 종목과 같은 판매 규칙(이평 아래면 유예 2달 뒤 판매)`, ix, { exitMaFn: KR6 }, true));
        posts.push(() => post12('76-', '76 후보 없는 달 지수 보유 — 환율·판매 시점'));
        posts.push(() => safe('76 지수 거래', () => {
          log(''); log('## 76 지수 거래 하나하나 — 사고판 달(신호 달 다음 달 첫날 구매)·지수 가격 수익(미국 지수는 달러 기준)·실제 원화 수익(수수료·환율·세금 반영)');
          V.filter(v => V76.includes(v.name)).forEach(v => safe('76 거래', () => {
            const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP);
            const ts = (sm.trades || []).filter(t => /^IDX_/.test(t.y));
            log(`[${v.name}] 지수 거래 ${ts.length}건`);
            ts.forEach(t => log(`  ${String(t.y).replace('IDX_', '').padEnd(6)} ${t.buyYm}→${t.sellYm}  지수 ${pc(t.sellPx / t.buyPx - 1)}  원화 수익 ${pc(t.ret)}  (${t.reason})`));
          }));
        }));
      }
      if (on(77)) {                                                            // ═════ 묶음 77: 지수 보유 이득이 어디서 나왔나 — 연도별 수익률 차이·누적, 현금 방식과 거래가 어떻게 달라졌나(전체 거래 목록은 data_2003/b77_trades_*.txt 파일로도 저장)
        const NM = { c: '현금(지금 규칙)', n: '나스닥100 지금 방식', k: '코스피 지금 방식', cf: '현금 · 환율 고정', nf: '나스닥100 · 환율 고정' };
        const A77 = (name, ix, o) => add(S('A'), name, { cand: ix ? useIdx(ix, 'A') : flowOK, rule: rule10, o: { exitMaFn: exitIdx, ...o } });
        A77(NM.c, null, {}); A77(NM.n, IX[1], {}); A77(NM.k, IX[2], {}); A77(NM.cf, null, { fxFlat: true }); A77(NM.nf, IX[1], { fxFlat: true });
        const get = nm => V.find(v => v.name === nm);
        posts.push(() => safe('77 연도별', () => {
          const vs = [NM.c, NM.n, NM.k, NM.cf, NM.nf].map(get); if (vs.some(v => !v || !v.full || !v.full.yearly)) { log('## 77 연도별: 결과 없음'); return; }
          const yrs = YEARS_ALL.filter(y => y >= 2005), cum = [1, 1, 1, 1, 1], pp = x => ((x * 100 >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%p').padStart(8);
          log(''); log('## 77 연도별 수익률(월 100만원 적립 시뮬) — 같은 해 현금 대비 차이(%p) · 누적 배수(그 해까지)');
          log('해        현금    나스닥   코스피 | 나스닥-현금 코스피-현금 | 누적: 현금  나스닥  코스피 | 환율고정: 현금   나스닥 (나스닥-현금)');
          yrs.forEach(y => { const r = vs.map(v => v.full.yearly[y] ?? 0); r.forEach((x, i) => { cum[i] *= 1 + x; });
            log(`${String(y).padEnd(6)} ${pc(r[0]).padStart(8)} ${pc(r[1]).padStart(8)} ${pc(r[2]).padStart(8)} | ${pp(r[1] - r[0])} ${pp(r[2] - r[0])} | ${cum[0].toFixed(2).padStart(10)} ${cum[1].toFixed(2).padStart(6)} ${cum[2].toFixed(2).padStart(6)} | ${pc(r[3]).padStart(8)} ${pc(r[4]).padStart(8)} ${pp(r[4] - r[3])}`); });
          log(`연평균: 현금 ${pc(vs[0].full.cagr)} · 나스닥 ${pc(vs[1].full.cagr)} · 코스피 ${pc(vs[2].full.cagr)} · 환율 고정 현금 ${pc(vs[3].full.cagr)} · 환율 고정 나스닥 ${pc(vs[4].full.cagr)}`);
        }));
        posts.push(() => safe('77 거래', () => {
          const run = v => (simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP).trades || []).filter(t => t.buyYm);
          const T = {}; [NM.c, NM.n, NM.k].forEach(nm => { const v = get(nm); T[nm] = v ? run(v).sort((a, b) => (+a.buyYm) - (+b.buyYm) || String(a.y).localeCompare(String(b.y))) : []; });
          const key = t => t.y + '|' + t.buyYm, fT = t => `${String(t.y).replace('IDX_', '[지수] ').padEnd(12)} ${t.buyYm}→${t.sellYm}  ${pc(t.ret).padStart(8)}  (${t.reason})`;
          log(''); log('## 77 거래 비교 — 현금 방식에는 없고 지수 방식에만 있는 거래, 그 반대(후보 없는 달 지수를 들고 있느라 달라진 거래 포함)');
          [[NM.n, NM.c], [NM.k, NM.c]].forEach(([a, b]) => {
            const sa = new Set(T[a].map(key)), sb = new Set(T[b].map(key)), onlyA = T[a].filter(t => !sb.has(key(t))), onlyB = T[b].filter(t => !sa.has(key(t)));
            log(`### ${a}: 거래 ${T[a].length}건 vs ${b}: ${T[b].length}건 — ${a}에만 ${onlyA.length}건 · ${b}에만 ${onlyB.length}건`);
            log(`  [${a}에만 있는 거래]`); onlyA.slice(0, 40).forEach(t => log('   ' + fT(t))); if (onlyA.length > 40) log(`   … 외 ${onlyA.length - 40}건`);
            log(`  [${b}에만 있는 거래]`); onlyB.slice(0, 40).forEach(t => log('   ' + fT(t))); if (onlyB.length > 40) log(`   … 외 ${onlyB.length - 40}건`);
          });
          [NM.c, NM.n, NM.k].forEach(nm => { try { fs.writeFileSync(path.join(DATA, 'b77_trades_' + nm.replace(/[^가-힣A-Za-z0-9]/g, '_') + '.txt'), T[nm].map(fT).join('\n') + '\n'); } catch (e) {} });
          log('(전체 거래 목록은 data_2003 폴더의 b77_trades_*.txt 파일에 저장함)');
        }));
      }
      if (on(78)) {                                                            // ═════ 묶음 78: 지수 거래 월별 점검 — 구매 달부터 판매 달까지 달마다 지수 종가·이평·정배열·'종목 규칙 적용 시작(armed)'·판매 이평 아래 여부·금리 상승 여부(첫 거래가 2개월 만에 팔린 이유 확인용)
        IX.forEach(ix => add(S('A'), ix.nm + ' 지금 방식', { cand: useIdx(ix, 'A'), rule: rule10, o: { exitMaFn: exitIdx } }));
        posts.push(() => safe('78 월별', () => {
          log(''); log('## 78 지수 거래 월별 점검 — 구매 달부터 판매 달까지(armed = 지수가 10이평 위·5>10>20 정배열을 처음 채운 달부터 종목과 같은 판매 규칙 적용; 판매 이평은 코스피 6·미국 10)');
          IX.forEach(ix => safe('78 ' + ix.nm, () => {
            const v = V.find(x => x.name === ix.nm + ' 지금 방식'); if (!v) return;
            const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, DEP);
            (sm.trades || []).filter(t => /^IDX_/.test(t.y)).forEach(t => {
              log(`[${ix.nm}] 구매 ${t.buyYm} → 판매 ${t.sellYm} (${t.reason}) · 지수 ${pc(t.sellPx / t.buyPx - 1)}`);
              log('  달       종가      MA5      MA6     MA10     MA20  정배열 10위 판매이평위 금리상승  비고');
              let armed = false; const sk = mi(+t.sellYm), sellN = ix.key === 'ks' ? 6 : 10;
              for (let k = mi(+t.buyYm); k <= sk; k++) {
                const a = idxAt(ix.key, k), m5 = idxMa(ix.key, k, 5), m6 = idxMa(ix.key, k, 6), m10 = idxMa(ix.key, k, 10), m20 = idxMa(ix.key, k, 20), ms = sellN === 6 ? m6 : m10;
                const al = !!(a && m5 && m10 && m20 && a > m10 && m5 > m10 && m10 > m20), up10 = !!(a && m10 && a > m10), upS = !!(a && ms && a > ms), rt = rateJ(k);
                const note = [!armed && al ? '← 매수 조건 처음 충족(armed)' : '', k === sk ? '← 판매' : ''].filter(Boolean).join(' ');
                if (al) armed = true;
                const f = x => (x == null ? '-' : x.toFixed(1)).padStart(8);
                log(`  ${ymOf(k)} ${f(a)} ${f(m5)} ${f(m6)} ${f(m10)} ${f(m20)}   ${al ? 'O' : '-'}     ${up10 ? 'O' : '-'}     ${upS ? 'O' : '-'}       ${rt === true ? '상승' : rt === false ? '아님' : '?'}   ${note}`);
              }
            });
          }));
        }));
      }
    }
    if (on(43)) {                                                              // ═════ 묶음 43: 점수 강화 — ① 수급 지표를 점수 모델에 넣기(한국만, 돌파 달 값) ② 정답을 '손실 피하기'로 바꿔 학습 (모두 지금 규칙: 한국6·미국10 + 수급 거르기)
      PFX = '43';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const LN = v => Math.max(-1, Math.min(1, v));
      const turnK = (y, k) => { const o = px(y); if (!o) return null; const v = o.vol.get(k), p = o.m.get(k); return v > 0 && p > 0 ? v * p : null; };      // 그달 거래대금 근사(월 거래량 × 종가)
      const flowX = r => { const b0 = r.x; if (!isKR(r.y)) return b0.concat([0, 0, 0, 0, 0]); const k = mi(r.ym); if (!has(r.y, k)) return b0.concat([0, 0, 0, 0, 0]);
        const f = net(r.y, k, 'f') || 0, i = net(r.y, k, 'i') || 0, T = turnK(r.y, k);
        return b0.concat([T ? LN(f / T * 10) : 0, T ? LN(i / T * 10) : 0, f > 0 && i > 0 ? 1 : 0, f < 0 && i < 0 ? 1 : 0, 1]); };       // 외국인·기관 순매수 ÷ 거래대금(×10, ±1로 자름), 둘 다 매수, 둘 다 매도, 수급 자료 있음
      const nX = (ALL[0] && ALL[0].x.length) || F.length, xCols = [nX, nX + 1, nX + 2, nX + 3, nX + 4];
      const L20 = Math.log(0.8), L10 = Math.log(0.9);
      const tgt = f => ({ fitFn: (Z, t, ym, lam) => fitRidge(Z, t.map(f), lam) });
      const V43 = [];
      const alt = (sec, name, opts, ck) => {
        let pm; if (opts) { const m2 = rescore(opts), old = scored[kA]; scored[kA] = m2; try { pm = mk({ ck: 'q43' + ck }); } finally { scored[kA] = old; } } else pm = mBase;
        const cand = drop(isSame)(pm); add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6 }, t43: 1 }); V43.push({ name, cand });
      };
      alt('기준', '지금 점수(기준)', null, 'b0');
      alt('기준', '지금 점수 다시 학습(같은 방식, 확인용)', {}, 'b1');
      alt('1 수급 지표', '+ 수급 지표 5개(외국인·기관 순매수 비율, 둘 다 매수/매도, 자료 있음)', { xFn: flowX, extraCols: xCols }, 'f1');
      alt('2 손실 피하기 정답', '정답 = −20% 이하로 끝나면 −1, 아니면 0(손실 확률을 낮게)', tgt(t => (t <= L20 ? -1 : 0)), 'l20');
      alt('2 손실 피하기 정답', '정답 = −10% 이하로 끝나면 −1, 아니면 0', tgt(t => (t <= L10 ? -1 : 0)), 'l10');
      alt('2 손실 피하기 정답', '정답 = 손실만(이익은 0으로 자름)', tgt(t => Math.min(t, 0)), 'dn');
      alt('2 손실 피하기 정답', '정답 = 이익은 절반만 반영(손실을 더 크게 봄)', tgt(t => (t > 0 ? t * 0.5 : t)), 'half');
      alt('1+2', '+ 수급 지표 · 정답 −20% 이하 −1', { xFn: flowX, extraCols: xCols, ...tgt(t => (t <= L20 ? -1 : 0)) }, 'fl20');
      alt('1+2', '+ 수급 지표 · 정답 이익 절반', { xFn: flowX, extraCols: xCols, ...tgt(t => (t > 0 ? t * 0.5 : t)) }, 'fhalf');
      posts.push(() => { post12('43-', '43 점수 강화');
        safe('43 거래 위험', () => {
          log(''); log('## 43 점수 강화 — 실제 거래(점수 상위 4)의 큰 손실·대박 비율과 상위 10종목 뺀 평균');
          log('방식                                                    거래 수  큰 손실(−20%↓)  대박(+100%↑)  평균     중앙값   상위 10거래 뺀 평균');
          for (const v of V43) { const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(rule10, { exitMaFn: KR6 }), cand: v.cand, log: true }, DEP), r = (sm.trades || []).filter(t => t.ret != null).map(t => t.ret).sort((a, b) => b - a), n = r.length;
            log(`${v.name.slice(0, 54).padEnd(54)} ${String(n).padStart(6)}  ${(r.filter(x => x <= -0.2).length / n * 100).toFixed(1).padStart(10)}%  ${(r.filter(x => x >= 1).length / n * 100).toFixed(1).padStart(9)}%  ${pc(mean(r)).padStart(7)}  ${pc(r[Math.floor(n / 2)]).padStart(7)}  ${pc(mean(r.slice(10))).padStart(10)}`); }
        });
      });
    }
    if (on(202) || on(203) || on(204) || on(211)) {                              // ═════ 옛 환경 변수 시험 4개를 지금 규칙(한국6·미국10 + 수급 거르기, 새 규칙: 배당·양도세 5월 납부, exp.sh가 AD9_REAL=1로 돌림)으로 다시: 202 지수 필터·보유 상한(옛 2번), 203 익절 기준(옛 3번), 204 손실 종목 미리 팔기(옛 4번), 211 배당 반영(옛 11번)
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cB = drop(isSame)(mBase), oB = { exitMaFn: KR6 };
      const A = (sec, name, extra = {}, rule = rule10) => add(S(sec), name, { cand: cB, rule, o: { ...oB, ...(extra.o || {}) }, ...(extra.cand ? { cand: extra.cand } : {}) });
      if (on(202)) {
        PFX = '시험2';
        const pk = key => (BENCH[key + 'P'] ? key + 'P' : key);
        const up = (key, ym, L) => { const k = mi(ym); const a = (BENCH[pk(key)] || {})[ymOf(k)]; let t = 0; for (let j = k; j > k - L; j--) { const v = (BENCH[pk(key)] || {})[ymOf(j)]; if (!(v > 0)) return true; t += v; } return !(a > 0) || a > t / L; };   // 자료가 없으면 쉬지 않음
        const keyOf = y => (isKR(y) ? 'ks' : 'sp');
        const filt = (mode, L) => ym => cB(ym).filter(e => mode === 'mkt' ? up(keyOf(e.r.y), ym, L) : mode === 'ks' ? up('ks', ym, L) : mode === 'sp' ? up('sp', ym, L) : (up('ks', ym, L) || up('sp', ym, L)));
        A('기준', '지금: 필터·상한 없음');
        [6, 10, 12].forEach(L => A('지수 필터(신규 매수만 쉼)', `종목 시장 지수(한국=코스피, 미국=S&P500)가 ${L}개월 이평 아래면 쉼`, { cand: filt('mkt', L) }));
        A('지수 필터(신규 매수만 쉼)', 'S&P500이 10개월 이평 아래면 전부 쉼', { cand: filt('sp', 10) });
        A('지수 필터(신규 매수만 쉼)', '코스피가 10개월 이평 아래면 전부 쉼', { cand: filt('ks', 10) });
        A('지수 필터(신규 매수만 쉼)', '코스피·S&P500 둘 다 10개월 이평 아래일 때만 쉼', { cand: filt('both', 10) });
        [6, 8, 10, 12, 16, 20].forEach(h => A('총 보유 종목 상한', `보유 ${h}종목까지만`, { o: { maxHold: h } }));
        posts.push(() => post12('시험2-', '시험 2 지수 필터·총 보유 상한'));
      }
      if (on(203)) {
        PFX = '시험3';
        [[2, '지금: 익절 2배 트레일'], [1.5, '익절 1.5배 트레일'], [2.5, '익절 2.5배 트레일'], [3, '익절 3배 트레일'], [4, '익절 4배 트레일'], [0, '익절 없음(10이평 이탈·금리만)']].forEach(([tp, nm]) => {
          const rule = { ...rule10, tp }; const m = mk({}, rule); A('익절 기준', nm, { cand: drop(isSame)(m) }, rule);
        });
        posts.push(() => post12('시험3-', '시험 3 익절 기준'));
      }
      if (on(204)) {
        PFX = '시험4';
        A('기준', '지금: 손실 종목 미리 팔지 않음');
        A('세금 줄이기(이익이 공제 넘을 때만)', '11월 말: 손실 난 미국 종목을 세금이 0이 될 때까지 판매', { o: { tlh: { months: [11] } } });
        A('세금 줄이기(이익이 공제 넘을 때만)', '12월 말(결제가 1월이라 다음 해 몫)', { o: { tlh: { months: [12] } } });
        A('세금 줄이기(이익이 공제 넘을 때만)', '11월 말 + 12월 말', { o: { tlh: { months: [11, 12] } } });
        A('세금 줄이기(이익이 공제 넘을 때만)', '10월 말', { o: { tlh: { months: [10] } } });
        A('대조(이익과 상관없이 손실 종목 전부)', '11월 말 손실 난 미국 종목 모두 판매', { o: { tlh: { months: [11], always: true } } });
        A('대조(이익과 상관없이 손실 종목 전부)', '12월 말 손실 난 미국 종목 모두 판매', { o: { tlh: { months: [12], always: true } } });
        A('손실 20%·30% 이상만 매달 정리', '미국만 손실 20% 이상(이익 상관없이)', { o: { tlh: { months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], always: true, minLoss: 0.2 } } });
        A('손실 20%·30% 이상만 매달 정리', '한국+미국 손실 20% 이상(이익 상관없이)', { o: { tlh: { months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], always: true, minLoss: 0.2, all: true } } });
        posts.push(() => {
          post12('시험4-', '시험 4 손실 종목 미리 팔기');
          safe('204 세금', () => { log(''); log('## 시험 4 변형별 낸 양도세 합계 · 손실 종목 미리 판 건수 (전체 기간, 월 100만원)');
            V.filter(v => String(v.sec).startsWith('시험4-')).forEach(v => { const sm = simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand }, DEP); log(`${v.name.slice(0, 44).padEnd(44)} | 양도세 합계 ${Math.round(sm.taxTotal).toLocaleString().padStart(12)}원 | 손실 종목 판매 ${String(sm.tlhN).padStart(3)}건`); }); });
        });
      }
      if (on(211)) {
        PFX = '시험11';
        A('배당 반영', '배당 없음(가격만)', { o: { divFn: null } });
        A('배당 반영', '배당 세후(미국 15%·한국 15.4%), 구매 달 제외', { o: { divFn: divOf, divTaxUS: 0.15, divTaxKR: 0.154, divSkipBuy: true } });
        A('배당 반영', '배당 세후, 구매 달 포함(지금 새 규칙)', { o: { divFn: divOf, divTaxUS: 0.15, divTaxKR: 0.154 } });
        A('배당 반영', '배당 세전(위쪽 한계), 구매 달 포함', { o: { divFn: divOf, divTaxUS: 0, divTaxKR: 0 } });
        posts.push(() => post12('시험11-', '시험 11 배당 반영'));
      }
    }
    if (on(300) || on(301)) {                                                    // ═════ 시험 104(코드 300)·105(코드 301): 점수 순위 효과가 거르기 단계에 가려졌나 — 104: 거르기 단계별(옛 규칙 → +한국6·미국10 판매 → +수급 거르기) 무작위 순위 대조 · 105: 후보 수 분포와 후보 5개 이상인 달만(상위 4 vs 5~8위 vs 무작위)
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cFlow = drop(isSame)(mBase), cOld = candOf(mk({ off: 'x2,k6,flow' })), N3 = +process.env.R104 || 60;
      const STG = [['S0 옛 규칙(10이평 판매·거르기 없음)', cOld, OLD10], ['S1 + 한국6·미국10 판매', cOld, { exitMaFn: KR6 }], ['S2 + 2배·6이평·수급 거르기(지금 규칙)', cFlow, { exitMaFn: KR6 }]];
      const segs = [['전체', YEARS_ALL], ['2012~16', YEARS_ALL.filter(y => y <= 2016)], ['2017~21', YEARS_ALL.filter(y => y >= 2017 && y <= 2021)], ['2022~25', YEARS_ALL.filter(y => y >= 2022 && y <= 2025)]];
      if (on(300)) {
        PFX = '시험104';
        STG.forEach(([nm, cd, o]) => add(S('거르기 단계'), nm + ' · 점수 순', { cand: cd, rule: rule10, o }));
        posts.push(() => {
          post12('시험104-', '시험 104 점수 순위 효과 — 거르기 단계별 무작위 순위 대조');
          safe('104 분포', () => {
            log(''); log(`## 시험 104 거르기 단계별 무작위 순위 ${N3}번 vs 점수 순(같은 후보·같은 규칙·연평균; 무작위 = 후보 순위만 섞음)`);
            log('단계                              구간      점수 순   무작위 최소  10%   중앙   90%  최대   무작위 중 점수 순 이상   점수 순 − 중앙   낙폭(점수 순 / 무작위 중앙)');
            STG.forEach(([nm, cd, o]) => {
              const o3 = simOpt(rule10, o), run = c2 => summ(simulate(ym => c2(ym).slice(0, 4), 4, C1, { ...o3, cand: c2 }, DEP)), base = run(cd), R = [];
              for (let sd = 1; sd <= N3; sd++) R.push(run(ym => [...cd(ym)].map(e => [e, hash01('rk104|' + sd + '|' + e.r.y + '|' + e.r.ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0])));
              segs.forEach(([sn, ys], i) => {
                const b = cagrOver(base.yearly, ys), a = R.map(r => cagrOver(r.yearly, ys)), ge = a.filter(x => x >= b).length, med = pctl(a, 0.5);
                log(`${nm.padEnd(34).slice(0, 34)} ${sn.padEnd(8)} ${pc(b).padStart(7)}   ${pc(Math.min(...a)).padStart(7)} ${pc(pctl(a, 0.1)).padStart(7)} ${pc(med).padStart(7)} ${pc(pctl(a, 0.9)).padStart(7)} ${pc(Math.max(...a)).padStart(7)}   ${String(ge).padStart(3)}/${N3}번            ${((b - med) * 100 >= 0 ? '+' : '') + ((b - med) * 100).toFixed(1)}%p` + (i === 0 ? `   ${pc(base.mdd)} / ${pc(pctl(R.map(r => r.mdd), 0.5))}` : ''));
              });
            });
          });
        });
      }
      if (on(301)) {
        PFX = '시험105';
        const M5 = +process.env.R105M || 12;                                               // 순위 구간(1~4·5~8·9~12위)을 모두 비교하려고 후보가 M5개 이상인 달만(그 밖의 달은 현금) — 같은 달 집합·모두 '못 사면 다음 순위 채우기' 허용으로 공정하게
        const cnt = ym => (cFlow(ym) || []).length, yms = [...new Set([...mBase.keys()])].filter(ym => Math.floor(ym / 100) >= 2012 && Math.floor(ym / 100) <= 2025).sort();
        const gM = ym => (cFlow(ym).length >= M5 ? cFlow(ym) : []);
        const rot = k => ym => { const a = gM(ym); return [...a.slice(k), ...a.slice(0, k)]; };      // k번째 순위부터 4개를 사고, 못 사면 그 뒤 순위로 채움(앞 순위는 맨 뒤)
        const rev = ym => [...gM(ym)].reverse();
        const V5 = [['1~4위(점수 순)', rot(0)], ['5~8위', rot(4)], ['9~12위', rot(8)], ['꼴찌 4(점수 거꾸로)', rev]];
        V5.forEach(([nm, cd]) => add(S(`후보 ${M5}개 이상인 달만`), nm, { cand: cd, rule: rule10, o: { exitMaFn: KR6 } }));
        posts.push(() => {
          post12('시험105-', `시험 105 후보 ${M5}개 이상인 달만 — 순위 구간별(1~4·5~8·9~12·꼴찌) 성과`);
          safe('105 후보 수', () => {
            const H = { '0개': 0, '1~3개': 0, '4개': 0, '5~8개': 0, '9~11개': 0, '12개 이상': 0 }; yms.forEach(ym => { const n = cnt(ym); H[n === 0 ? '0개' : n <= 3 ? '1~3개' : n === 4 ? '4개' : n <= 8 ? '5~8개' : n <= 11 ? '9~11개' : '12개 이상']++; });
            log(''); log(`## 시험 105 후보 수 분포(지금 규칙, 2012~2025 신호 달 ${yms.length}개) — 후보가 4개 이하인 달은 순위가 바뀌어도 사는 종목이 같음`);
            log(Object.entries(H).map(([k, v]) => `${k} ${v}달(${(v / yms.length * 100).toFixed(0)}%)`).join(' · '));
            const N5 = +process.env.R104 || 60, o3 = simOpt(rule10, { exitMaFn: KR6 }), run = cd => summ(simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o3, cand: cd }, DEP)), R = [];
            for (let sd = 1; sd <= N5; sd++) R.push(run(ym => [...gM(ym)].map(e => [e, hash01('rk105|' + sd + '|' + e.r.y + '|' + e.r.ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0])));
            const res = V5.map(([nm, cd]) => [nm, run(cd)]);
            log(''); log(`## 시험 105 후보 ${M5}개 이상인 달에서만 산 포트폴리오(그 밖의 달은 현금, 모두 못 사면 다음 순위 채우기) 연평균 — 무작위 ${N5}번 포함`);
            log('구간      ' + V5.map(([nm]) => nm.padEnd(14).slice(0, 14)).join(' ') + '   무작위 중앙(10%~90%)       1~4위가 무작위 중 이상');
            segs.forEach(([sn, ys]) => { const a = R.map(r => cagrOver(r.yearly, ys)), b = cagrOver(res[0][1].yearly, ys); log(`${sn.padEnd(8)}  ` + res.map(([, r]) => pc(cagrOver(r.yearly, ys)).padStart(8).padEnd(15)).join('') + `${pc(pctl(a, 0.5)).padStart(7)} (${pc(pctl(a, 0.1))}~${pc(pctl(a, 0.9))})   ${a.filter(x => x >= b).length}/${N5}번`); });
            log('낙폭: ' + res.map(([nm, r]) => `${nm} ${pc(r.mdd)}`).join(' · ') + ` · 무작위 중앙 ${pc(pctl(R.map(r => r.mdd), 0.5))}`);
          });
        });
      }
    }
    if (on(303)) {                                                             // ═════ 시험 107(코드 303): 무작위 순위 대조 숫자를 하나로 — 시험 100(씨앗 rk99: 중앙 +27.5%·낙폭 −27.7%)과 시험 104 S2(rk104: +26.0%·−28.9%)는 같은 후보·같은 규칙인데 씨앗만 달라 60번 중앙값이 흔들렸음 → 두 묶음을 같은 씨앗으로 다시 만들고 새 씨앗(rk107)을 더해 모두 N번(기본 600, R107)의 분포로 한 숫자를 정함
      PFX = '시험107';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cB = drop(isSame)(mBase), N7 = Math.max(120, +process.env.R107 || 600), o7 = simOpt(rule10, { exitMaFn: KR6 });
      add(S('기준'), '지금 규칙(점수 순)', { cand: cB, rule: rule10, o: { exitMaFn: KR6 } });
      posts.push(() => safe('107 분포', () => {
        const run = cd => summ(simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o7, cand: cd }, DEP));
        const shuf = tag => ym => [...cB(ym)].map(e => [e, hash01(tag + '|' + e.r.y + '|' + e.r.ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0]);   // 시험 100·104와 같은 섞기(같은 씨앗이면 같은 순서)
        const base = run(cB), B = [], t0 = Date.now();
        const grp = (nm, tag, a, b) => { const R = []; for (let sd = a; sd <= b; sd++) R.push(run(shuf(tag + '|' + sd))); B.push({ nm, R }); };
        grp('시험 100 씨앗(rk99) 1~60', 'rk99', 1, 60); grp('시험 104 씨앗(rk104) 1~60', 'rk104', 1, 60);
        for (let a = 1; a <= N7 - 120; a += 60) { const b = Math.min(N7 - 120, a + 59); grp(`새 씨앗(rk107) ${a}~${b}`, 'rk107', a, b); }
        const ALL = B.flatMap(g => g.R), N = ALL.length, med = a => pctl(a, 0.5), sg = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%p', pr = (k, n) => `${k}/${n}번(${(k / n * 100).toFixed(0)}%)`;
        const ci = a => { const s = [...a].sort((x, y) => x - y), n = s.length, h = 1.96 * Math.sqrt(n) / 2; return [s[Math.max(0, Math.floor(n / 2 - h) - 1)], s[Math.min(n - 1, Math.ceil(n / 2 + h) - 1)]]; };   // 중앙값 95% 범위(순서 통계)
        const segs = [['전체', YEARS_ALL], ['2012~16', YEARS_ALL.filter(y => y <= 2016)], ['2017~21', YEARS_ALL.filter(y => y >= 2017 && y <= 2021)], ['2022~25', YEARS_ALL.filter(y => y >= 2022 && y <= 2025)]];
        const bA = cagrOver(base.yearly, YEARS_ALL);
        log(''); log(`## 시험 107 ① 60번 묶음마다 무작위 중앙(같은 후보·같은 규칙·같은 자료, 씨앗만 다름) — 사이트 숫자가 카드마다 달랐던 까닭 · 점수 순 연평균 ${pc(bA)} · 낙폭 ${pc(base.mdd)}`);
        log('묶음                          연평균 중앙   낙폭 중앙   무작위 중 점수 순 이상');
        const BM = B.map(g => { const a = g.R.map(r => cagrOver(r.yearly, YEARS_ALL)), d = g.R.map(r => r.mdd), m = med(a), md = med(d); log(`${g.nm.padEnd(28)} ${pc(m).padStart(9)}   ${pc(md).padStart(9)}   ${String(a.filter(x => x >= bA).length).padStart(3)}/${g.R.length}번`); return { m, md }; });
        const rg = k => { const v = BM.map(x => x[k]), lo = Math.min(...v), hi = Math.max(...v); return `${pc(lo)} ~ ${pc(hi)}(폭 ${((hi - lo) * 100).toFixed(1)}%p)`; };
        log(`60번 묶음 ${B.length}개의 중앙값 흔들림: 연평균 ${rg('m')} · 낙폭 ${rg('md')}`);
        log('사이트에 적혀 있던 값: 시험 100 연평균 중앙 +27.5%·낙폭 중앙 −27.7%·35/60번, 시험 104 S2 +26.0%·−28.9%·21/60번 → 위 첫 두 줄이 같으면 같은 자료로 다시 만든 것(다르면 그 사이 자료가 바뀐 것, 그래도 아래 숫자는 이번 한 번의 같은 자료 기준)');
        log(''); log(`## 시험 107 ② 무작위 순위 ${N}번(위 묶음 모두) vs 점수 순 — 연평균(월 수익률 복리) · 중앙 95% 범위 = 무작위를 다시 뽑아도 중앙값이 들어올 범위`);
        log('구간        점수 순   무작위 최소  10%   중앙   90%  최대   중앙 95% 범위        무작위 중 점수 순 이상   점수 순 − 중앙');
        const res = segs.map(([nm, ys]) => {
          const b = cagrOver(base.yearly, ys), a = ALL.map(r => cagrOver(r.yearly, ys)), ge = a.filter(x => x >= b).length, m = med(a), [lo, hi] = ci(a);
          log(`${nm.padEnd(9)} ${pc(b).padStart(7)}   ${pc(Math.min(...a)).padStart(7)} ${pc(pctl(a, 0.1)).padStart(7)} ${pc(m).padStart(7)} ${pc(pctl(a, 0.9)).padStart(7)} ${pc(Math.max(...a)).padStart(7)}   ${(pc(lo) + ' ~ ' + pc(hi)).padEnd(18)}   ${pr(ge, N).padStart(14)}     ${sg(b - m)}`);
          return { nm, b, m, ge, a };
        });
        const dd = ALL.map(r => r.mdd), [dlo, dhi] = ci(dd), dge = dd.filter(x => x >= base.mdd).length;
        log(`낙폭: 점수 순 ${pc(base.mdd)} · 무작위 중앙 ${pc(med(dd))}(10% ${pc(pctl(dd, 0.1))} · 90% ${pc(pctl(dd, 0.9))} · 중앙 95% 범위 ${pc(dlo)} ~ ${pc(dhi)}) · 무작위 중 낙폭이 점수 순만큼 작거나 더 작은 것 ${pr(dge, N)}`);
        const yrs = YEARS_ALL.filter(y => y <= 2025), wy = yrs.filter(y => (base.yearly[y] ?? 0) > med(ALL.map(r => r.yearly[y] ?? 0))).length;
        log(`해마다 점수 순이 무작위 중앙보다 높았던 해: ${wy}/${yrs.length}년`);
        const all = res[0], up = res.slice(1).filter(x => x.b > x.m).length, fr = all.ge / N, fd = dge / N;
        log(''); log('## 시험 107 판정(시험 100과 같은 미리 정한 기준): 연평균 — 전체에서 무작위 중 점수 순 이상이 10% 이하 + 세 구간 중 2구간 이상에서 점수 순 > 무작위 중앙이면 "점수 순위가 무작위보다 낫다", 전체 10~30% 이하이거나 구간 1개만이면 "약함", 30% 초과면 "무작위와 구분 안 됨" · 낙폭 — 무작위 중 점수 순만큼 작은 것이 10% 이하면 "낙폭을 줄인다", 30% 이하면 "약함"');
        log(`연평균: 전체 ${pr(all.ge, N)} · 구간 ${up}/3 → ` + (fr <= 0.1 && up >= 2 ? '점수 순위가 무작위보다 낫다' : fr <= 0.3 ? '약함(무작위보다 낫다고 단정 못 함)' : '무작위와 구분 안 됨') + ` · 낙폭: ${pr(dge, N)} → ` + (fd <= 0.1 ? '점수 순위가 낙폭을 줄인다' : fd <= 0.3 ? '약함' : '무작위와 구분 안 됨'));
        log(''); log(`## 시험 107 사이트에 쓸 숫자(무작위 ${N}번 하나로, 카드·첫 화면 모두 이 숫자): 연평균 점수 순 ${pc(all.b)} vs 무작위 중앙 ${pc(all.m)}(10~90% ${pc(pctl(all.a, 0.1))}~${pc(pctl(all.a, 0.9))}) · 무작위 중 점수 순 이상 ${pr(all.ge, N)} · 낙폭 점수 순 ${pc(base.mdd)} vs 무작위 중앙 ${pc(med(dd))} · 무작위 ${N}번에 ${((Date.now() - t0) / 60000).toFixed(1)}분`);
      }));
    }
    if (on(302)) {                                                             // ═════ 시험 106(코드 302): 시장을 이긴다고 알려진 자산배분·지수 단위 전략(60/40·올웨더·영구·듀얼 모멘텀·자산군 로테이션·역변동성·변동성 타깃·지수 이평 타이밍)을 우리 전략과 같은 기간(2005~)·같은 원화 환산·배당 포함으로 비교 (DATA=data_2003, etf/*.json 필요)
      PFX = '시험106';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      add(S('A 우리 전략'), '지금 규칙(한국6·미국10 + 수급, 비용·세금 반영)', { cand: drop(isSame)(mBase), rule: rule10, o: { exitMaFn: KR6 } });
      const E = {}; ['TLT', 'IEF', 'SHY', 'AGG', 'GLD'].forEach(n => { try { const m = {}; JSON.parse(require('fs').readFileSync(require('path').join(process.env.DATA || 'data', 'etf', n + '.json'), 'utf8')).forEach(r => { m[r[0]] = r[4]; }); E[n] = m; } catch (e) { E[n] = {}; } });
      const P = (a, k) => { const ym = ymOf(k), v = E[a] ? E[a][ym] : (BENCH[a] || {})[ym]; return v ? (a === 'ks' ? v : v * fx(k)) : null; };       // 원화 환산 월말 가격(배당 포함)
      const R = (a, k) => { const x = P(a, k), y = P(a, k - 1); return x && y ? x / y - 1 : null; };
      const M = (a, k, L) => { const x = P(a, k - 1), y = P(a, k - 1 - L); return x && y ? x / y - 1 : null; };                            // k-1 말까지의 L개월 수익률
      const K0 = mi(+process.env.R106S || 200501); let K1 = K0; while (R('sp', K1 + 1) != null && R('ks', K1 + 1) != null) K1++;
      const sdOf = (a, k, L) => { const r = []; for (let j = 1; j <= L; j++) { const v = R(a, k - j); if (v == null) return null; r.push(v); } const m = r.reduce((x, y) => x + y, 0) / L; return Math.sqrt(r.reduce((x, y) => x + (y - m) * (y - m), 0) / (L - 1)); };
      const above = (a, k, L) => { let t = 0; for (let j = 1; j <= L; j++) { const v = P(a, k - j); if (!v) return null; t += v; } return P(a, k - 1) > t / L; };
      let DY = {}; try { DY = JSON.parse(fs.readFileSync(path.join(DATA, 'etf', '_div.json'), 'utf8')); } catch (e) {}
      const CS = BENCH.costs, FEE = a => !CS ? 0 : a === 'ks' ? CS.kr.commission : CS.us.commission + CS.us.fx_spread, dvAt = (a, k) => !CS ? 0 : ((E[a] ? DY[a] : BENCH[a + 'D']) || {})[ymOf(k)] * (a === 'ks' ? 1 : fx(k) / fx(k - 1)) || 0;
      const yOf = k => Math.floor(ymOf(k) / 100), plus = (o, y, v) => { o[y] = (o[y] || 0) + v; };
      // 비중 w대로 맞춰 사고팖(전달 말, usG = 미국 차익을 그해에 모음). 사고파는 비용을 뺀 뒤 비중대로 → 남은 현금
      const rebal = (pos, w, tot, y, usG) => { const all = [...new Set([...Object.keys(pos), ...Object.keys(w)])], use = tot - all.reduce((c, a) => c + Math.abs(tot * (w[a] || 0) - (pos[a] ? pos[a].v : 0)) * FEE(a), 0);
        all.forEach(a => { const p = pos[a] || (pos[a] = { v: 0, c: 0 }), t = use * (w[a] || 0); if (t < p.v) { const sold = p.v - t, c = p.c * sold / p.v; if (a !== 'ks') plus(usG, y, sold * (1 - FEE(a)) - c); p.c -= c; } else p.c += (t - p.v) * (1 + FEE(a)); p.v = t; });
        return use * (1 - Object.values(w).reduce((x, y2) => x + y2, 0)); };
      // 전략 하나를 진짜 계좌로: 매달 같은 입금 · 수수료·환전 · 배당세 떼고 다시 삼 · 이듬해 5월 양도세(미국 상장 ETF 차익 250만원 공제 22%)와 종합과세 → {m 달마다 수익률, y 해마다}
      const netRun = wf => { const pos = {}, usG = {}, F = {}, W = {}, m = [], y = {}; let net = 0;
        for (let k = K0; k <= K1; k++) { const tot = net + DEP, Y = yOf(k); net = rebal(pos, wf(k) || {}, tot, usTaxYear(ymOf(k - 1)), usG);
          Object.keys(pos).forEach(a => { const p = pos[a], got = p.v * dvAt(a, k), tax = got * (a === 'ks' ? 0.154 : 0.15); plus(F, Y, got); plus(W, Y, tax); p.v = p.v * (1 + (R(a, k) ?? 0)) - tax; p.c += got - tax; net += p.v; });
          if (CS && ymOf(k) % 100 === 5) net -= CS.us.cg_tax_rate * Math.max(0, (usG[Y - 1] || 0) - CS.us.cg_exemption_krw) + finExtra(F[Y - 1] || 0, W[Y - 1] || 0, CS.kr);
          m.push(net / tot - 1); y[Y] = (y[Y] || 1) * (net / tot); }
        Object.keys(y).forEach(Y => { y[Y] -= 1; }); return { m, y }; };
      const top = (U, L, n, k, safe) => { const m = U.map(a => [a, M(a, k, L)]).filter(x => x[1] != null).sort((x, y) => y[1] - x[1]).slice(0, n), cash = M(safe, k, L) ?? 0, w = {}; m.forEach(([a, v]) => { const t = v > cash ? a : safe; w[t] = (w[t] || 0) + 1 / n; }); return w; };
      const keller = (U, k, n, safe) => { const m = U.map(a => [a, [1, 3, 6, 12].map(L => M(a, k, L))]).filter(x => x[1].every(v => v != null)).map(([a, r]) => [a, (12 * r[0] + 4 * r[1] + 2 * r[2] + r[3]) / 19]).sort((x, y) => y[1] - x[1]).slice(0, n), w = {}; m.forEach(([a, v]) => { const t = v > 0 ? a : safe; w[t] = (w[t] || 0) + 1 / n; }); return w; };
      const dual = (L, k) => { const a = M('sp', k, L), b = M('ks', k, L), c = M('SHY', k, L) ?? 0; if (a == null || b == null) return {}; return Math.max(a, b) > c ? { [a >= b ? 'sp' : 'ks']: 1 } : { AGG: 1 }; };
      const U5 = ['sp', 'ks', 'TLT', 'IEF', 'GLD'], U6 = ['sp', 'nq', 'ks', 'TLT', 'IEF', 'GLD'];
      const ST = [
        ['보유 · 코스피(배당 포함)', () => ({ ks: 1 })], ['보유 · S&P500(원화·배당 포함)', () => ({ sp: 1 })], ['보유 · 나스닥100(원화)', () => ({ nq: 1 })],
        ['60/40 · S&P500 60 + 중기국채 40(월 재조정)', k => ({ sp: .6, IEF: .4 })],
        ['한국·미국 반반 · 코스피 50 + S&P500 50', k => ({ ks: .5, sp: .5 })],
        ['올웨더 근사 · S&P 30 + 장기국채 40 + 중기국채 15 + 금 15', k => ({ sp: .3, TLT: .4, IEF: .15, GLD: .15 })],
        ['영구 포트폴리오 · S&P·장기국채·금·단기국채 각 25', k => ({ sp: .25, TLT: .25, GLD: .25, SHY: .25 })],
        ['지수 이평 타이밍 · S&P500 10이평 위면 보유, 아래면 중기국채', k => (above('sp', k, 10) === false ? { IEF: 1 } : { sp: 1 })],
        ['지수 이평 타이밍 · S&P500 10이평 위면 보유, 아래면 현금', k => (above('sp', k, 10) === false ? {} : { sp: 1 })],
        ['지수 이평 타이밍 · 코스피 10이평 위면 보유, 아래면 중기국채', k => (above('ks', k, 10) === false ? { IEF: 1 } : { ks: 1 })],
        ['듀얼 모멘텀(Antonacci) · 12개월, S&P와 코스피 중 강한 쪽, 단기국채보다 약하면 종합채권', k => dual(12, k)],
        ['듀얼 모멘텀 · 6개월', k => dual(6, k)],
        ['자산군 로테이션 · 5개 자산 12개월 상위 1, 약하면 단기국채', k => (top(U5, 12, 1, k, 'SHY'))],
        ['자산군 로테이션 · 상위 2', k => (top(U5, 12, 2, k, 'SHY'))],
        ['자산군 로테이션 · 상위 3', k => (top(U5, 12, 3, k, 'SHY'))],
        ['자산군 로테이션 · 상위 2, 6개월', k => (top(U5, 6, 2, k, 'SHY'))],
        ['자산군 로테이션 · 나스닥 포함 6개 자산 상위 2', k => (top(U6, 12, 2, k, 'SHY'))],
        ['가속 모멘텀(Keller) · 1·3·6·12개월 가중, 상위 2', k => (keller(U5, k, 2, 'SHY'))],
        ['역변동성 가중 · S&P·코스피·장기국채·금(12개월 변동성)', k => { const w = {}; let t = 0; ['sp', 'ks', 'TLT', 'GLD'].forEach(a => { const v = sdOf(a, k, 12); if (v) { w[a] = 1 / v; t += 1 / v; } }); Object.keys(w).forEach(a => { w[a] /= t; }); return w; }],
        ['변동성 타깃 · S&P500을 연 10% 변동성에 맞춰 보유(나머지 단기국채)', k => { const v = sdOf('sp', k, 12); const x = v ? Math.min(1, 0.10 / (v * Math.sqrt(12))) : 1; return { sp: x, SHY: 1 - x }; }],
      ];
      const OUT = ST.map(([nm, f]) => ({ nm, ...netRun(f) }));
      posts.push(() => {
        post12('시험106-', '시험 106 우리 전략(비교 기준)');
        safe('106 비교', () => {
          const ys = YEARS_ALL.slice(), per = [['전체', ys], ['2005~2011', ys.filter(Y => Y < 2012)], ['2012~', ys.filter(Y => Y >= 2012)], ['2022~', ys.filter(Y => Y >= 2022)]];
          const me = V.find(v => String(v.sec).startsWith('시험106-A') && v.full && v.full.yearly);
          log(''); log(`## 시험 106 자산배분·지수 전략 대조(${ymOf(K0)}~${ymOf(K1)}, 원화, 월 재조정, 우리 전략과 같이 수수료·환전·배당세·양도세·종합과세를 뺌${CS ? '' : ' — 비용 자료 없음, 비용 0'})`);
          log('방식'.padEnd(72) + per.map(([n]) => n.padStart(11)).join('') + '     낙폭  최악 해');
          const mddOfM = a => { let idx = 1, pk = 1, dd = 0; a.forEach(x => { idx *= 1 + x; pk = Math.max(pk, idx); dd = Math.min(dd, idx / pk - 1); }); return dd; };
          const row = (nm, yr, mdd) => { const ws = ys.filter(Y => yr[Y] != null).sort((a, b) => yr[a] - yr[b])[0]; log(nm.slice(0, 68).padEnd(72) + per.map(([, Ys]) => pc(cagrOver(yr, Ys.filter(Y => yr[Y] != null))).padStart(11)).join('') + pc(mdd).padStart(9) + (ws ? `  ${ws} ${pc(yr[ws])}` : '')); };
          if (me) row('우리 전략: 지금 규칙', me.full.yearly, me.full.mdd ?? NaN);
          OUT.forEach(o => row(o.nm, o.y, mddOfM(o.m)));
          const best = OUT.map(o => [o.nm, cagrOver(o.y, ys.filter(Y => o.y[Y] != null))]).sort((a, b) => b[1] - a[1])[0];
          log(''); log(`가장 높은 대조 전략: ${best[0]} ${pc(best[1])}${me ? ` · 우리 전략 ${pc(cagrOver(me.full.yearly, ys))}` : ''}`);
        });
      });
    }
    if (on(304)) {                                                             // ═════ 시험 108(코드 304): 미국 종목 판매를 월말보다 1·2거래일 앞당기기 — 월말 판단·체결이 한국 첫날 구매 자금보다 늦을 때를 가정(옵션 usEarly=n: 미국 보유 종목의 월별 종가를 월말 n거래일 전 종가로 바꿔 판단·가격 모두 그날 값, 일봉 필요)
      PFX = '시험108';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cB = drop(isSame)(mBase);
      [['A 기준', '지금 규칙(월말 종가에 판매)', 0], ['B 미국 판매 앞당김', '미국 종목만 월말 1거래일 전 종가로 판단·판매', 1], ['B 미국 판매 앞당김', '미국 종목만 월말 2거래일 전 종가로 판단·판매', 2], ['B 미국 판매 앞당김', '미국 종목만 월말 3거래일 전 종가로 판단·판매', 3]].forEach(([sec, nm, n]) => add(S(sec), nm, { cand: cB, rule: rule10, o: { exitMaFn: KR6, ...(n ? { usEarly: n } : {}) } }));
      posts.push(() => {
        post12('시험108-', '시험 108 미국 판매 앞당기기');
        safe('107 요약', () => {
          const ys = YEARS_ALL.slice(), a = V.find(v => String(v.sec).startsWith('시험108-A') && v.full && v.full.yearly);
          log(''); log('## 시험 108 미국 판매 앞당기기 — 기준 대비 연평균 차이(전체·구간) · 일봉이 없는 종목은 월말 종가 그대로 쓰므로 일봉 받기가 덜 됐으면 차이가 작게 나옴');
          V.filter(v => String(v.sec).startsWith('시험108-') && v.full && v.full.yearly).forEach(v => log(v.name.slice(0, 44).padEnd(48) + [['전체', ys], ['2012~16', ys.filter(Y => Y >= 2012 && Y <= 2016)], ['2017~21', ys.filter(Y => Y >= 2017 && Y <= 2021)], ['2022~', ys.filter(Y => Y >= 2022)]].map(([n, Ys]) => `${n} ${pc(cagrOver(v.full.yearly, Ys))}${a && v !== a ? `(${((cagrOver(v.full.yearly, Ys) - cagrOver(a.full.yearly, Ys)) * 100).toFixed(1)}%p)` : ''}`).join(' · ')));
        });
      });
    }
    if (on(305)) {                                                             // ═════ 시험 109(코드 305): 일 단위 수급 — 외국인·기관 20일 중 N일 순매수 · 5일 연속 순매수 · 5일 순매수대금 ÷ 60일 평균 거래대금(수급 강도) · 수급 규모 작은 종목 제외 (data/flow_daily/<코드>.json.gz, 2o_flow_daily.js가 받음; 자료 없는 한국 종목은 그대로 둠)
      PFX = '시험109';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cB = drop(isSame)(mBase);
      const FD = new Map();
      const fdOf = c => { if (FD.has(c)) return FD.get(c); let D = null; try { D = JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(DATA, 'flow_daily', c + '.json.gz'))).toString()); if (!D.d.length) D = null; else { D.month = new Map(); D.d.forEach((dd, i) => { const kk = mi(Math.floor(dd / 100)), m = D.month.get(kk); if (m) m[1] = i + 1; else D.month.set(kk, [i, i + 1]); }); } } catch (e) { D = null; } FD.set(c, D); return D; };
      const FC = new Map();
      const feat = (y, k) => {                                                  // 확인 달(k) 마지막 거래일까지의 일 단위 수급 지표
        const key = y + '|' + k; if (FC.has(key)) return FC.get(key);
        let out = null; const c = code(y), D = c ? fdOf(c) : null, rg = D ? D.month.get(k) : null;
        if (rg && rg[1] >= 60) { const e = rg[1]; let nf = 0, ni = 0, s5 = 0, f5 = true, i5 = true, tv = 0;
          for (let t = e - 20; t < e; t++) { if (D.f[t] > 0) nf++; if (D.i[t] > 0) ni++; }
          for (let t = e - 5; t < e; t++) { s5 += (D.f[t] + D.i[t]) * D.c[t]; if (!(D.f[t] > 0)) f5 = false; if (!(D.i[t] > 0)) i5 = false; }
          for (let t = e - 60; t < e; t++) tv += D.c[t] * D.v[t]; tv /= 60;
          out = { nf, ni, f5, i5, inten: tv > 0 ? s5 / (5 * tv) : null }; }
        FC.set(key, out); return out;
      };
      let nHave = 0, nKr = 0; const inten = [];
      mBase.forEach(a => a.forEach(e => { if (isKR(e.r.y)) { nKr++; const f = feat(e.r.y, e.cj); if (f) { nHave++; if (f.inten != null) inten.push(f.inten); } } }));
      inten.sort((x, y) => x - y); const med = inten.length ? inten[Math.floor(inten.length / 2)] : 0, p30 = inten.length ? inten[Math.floor(inten.length * 0.3)] : 0;
      log(''); log(`## 시험 109 일 단위 수급 자료 — 한국 후보 ${nKr}건 중 일별 수급이 있는 것 ${nHave}건(${nKr ? (nHave / nKr * 100).toFixed(0) : 0}%) · 5일 순매수 ÷ 거래대금 강도 중앙값 ${(med * 100).toFixed(2)}% · 하위 30% 경계 ${(p30 * 100).toFixed(2)}%`);
      const cBm = { get: cB };                                                   // wrap은 m.get(ym)만 부르므로 이미 거른 후보 함수를 그대로 이어서 거를 수 있게 감쌈
      const K = (sec, name, g) => add(S(sec), name, { cand: g(cBm), rule: rule10, o: { exitMaFn: KR6 } });
      add(S('A 기준'), '지금 규칙(월 수급 엇갈릴 때만)', { cand: cB, rule: rule10, o: { exitMaFn: KR6 } });
      [8, 10, 12, 14].forEach(n => K('B 20일 중 N일 순매수', `외국인 20일 중 ${n}일 이상 순매수인 한국 종목만`, only((y, k) => { const f = feat(y, k); return f ? f.nf >= n : null; })));
      [8, 10, 12, 14].forEach(n => K('B 20일 중 N일 순매수', `기관 20일 중 ${n}일 이상 순매수인 한국 종목만`, only((y, k) => { const f = feat(y, k); return f ? f.ni >= n : null; })));
      [12, 14].forEach(n => K('B 20일 중 N일 순매수', `외국인·기관 중 하나라도 20일 중 ${n}일 이상 순매수인 한국 종목만`, only((y, k) => { const f = feat(y, k); return f ? Math.max(f.nf, f.ni) >= n : null; })));
      K('C 5일 연속 순매수', '외국인 5일 연속 순매수인 한국 종목만', only((y, k) => { const f = feat(y, k); return f ? f.f5 : null; }));
      K('C 5일 연속 순매수', '기관 5일 연속 순매수인 한국 종목만', only((y, k) => { const f = feat(y, k); return f ? f.i5 : null; }));
      K('C 5일 연속 순매수', '외국인·기관 중 하나라도 5일 연속 순매수인 한국 종목만', only((y, k) => { const f = feat(y, k); return f ? (f.f5 || f.i5) : null; }));
      K('D 5일 수급 강도(거래대금 대비)', '강도가 후보 중앙값 이상인 한국 종목만', only((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten >= med : null; }));
      K('D 5일 수급 강도(거래대금 대비)', '강도가 하위 30%(수급 규모 작음)인 한국 종목 제외', drop((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten < p30 : null; }));
      K('D 5일 수급 강도(거래대금 대비)', '5일 순매수가 순매도(강도 < 0)인 한국 종목 제외', drop((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten < 0 : null; }));
      K('D 5일 수급 강도(거래대금 대비)', '강도가 3% 넘는 한국 종목만(뚜렷한 순매수)', only((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten > 0.03 : null; }));
      K('E 순위 섞기', '점수 순위와 20일 순매수 일수(외국인+기관) 순위의 평균', mixBy((y, k) => { const f = feat(y, k); return f ? (f.nf + f.ni) / 40 : null; }));
      K('E 순위 섞기', '점수 순위와 5일 수급 강도 순위의 평균', mixBy((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten : null; }));
      K('F 대조(반대)', '외국인 20일 중 8일 이하만 순매수한 한국 종목만(대조)', only((y, k) => { const f = feat(y, k); return f ? f.nf <= 8 : null; }));
      K('F 대조(반대)', '5일 수급 강도가 상위 절반이면 제외(대조)', drop((y, k) => { const f = feat(y, k); return f && f.inten != null ? f.inten >= med : null; }));
      posts.push(() => { post12('시험109-', '시험 109 일 단위 수급'); });
    }
    const lossT = { ...c, isKR, KR6, rule10, mBase, pc, BENCH, atrK, sicG };                                                    // 시험 110~119가 쓰는 것
    if (on(306)) {                                                             // ═════ 시험 110(코드 306): 한 종목을 새로 살 때 금액을 그때 자산(현금 + 보유 주식)의 30·25·20·15%까지로 막기(simulate의 buyCap) — 넘는 돈은 현금으로 남겨 다음 달에 씀, 한 달 4종목까지는 그대로
      // 까닭(2026-12-24 사용자): 2008-12에 현금이 70%인데 후보가 2개뿐이라 한 종목에 36%씩 들어갔고, 그 뒤 최대 낙폭이 −32% → −46%. 목적은 수익이 아니라 크게 잃는 것을 줄이는 것
      // '지금 방식' = 사이트 장부(7_backtest.js 매매일지)와 같은 규칙·같은 시작(exp.sh run306이 BT_START_YM=200502) → 결과에 장부와 같은지도 찍음
      const S1 = require('./exp_loss').site(lossT), { pad, dash, dd, ddYm, pp } = S1, med = a => pctl(a, 0.5), ddOf = (sm, a, b, from) => S1.ddOf(sm.rets, a, b, from);      // 시험 111~119와 같이 쓰는 틀
      const CAPS = [0, 0.3, 0.25, 0.2, 0.15], nm = c => (c ? `자산의 ${Math.round(c * 100)}%까지` : '지금 방식(한도 없음)'), run = (cap, keep, more) => S1.run({ ...(cap ? { buyCap: cap } : {}), ...more }, keep);
      const R = [];
      posts.push(() => safe('시험 110 계산', () => CAPS.forEach(c => { const sm = run(c, null, { log: true }), L = [...sm.ledger]; R.push({ c, sm, s: summ(sm), L, n: L.reduce((t, [, m]) => t + m.buys.length, 0) }); })));
      posts.push(() => safe('시험 110 자세히', () => {
        const A = R[0], N = +process.env.R110 || 20, ys = YEARS_ALL.filter(y => y <= 2025), asset = m => m.cash + m.holdVal + m.buys.reduce((t, b) => t + b.fee, 0);
        log(''); log(`## 시험 110 자세히 — 차이가 2008년 12월 한 번에서만 나오는지`);
        CAPS.slice(1).forEach(c => { const h = A.L.map(([ym, m]) => [ym, m.buys.filter(b => b.amt > c * asset(m)).length]).filter(x => x[1]); log(`지금 방식에서 ${Math.round(c * 100)}%를 넘는 구매: ${A.n}번 중 ${h.reduce((t, x) => t + x[1], 0)}번${h.length ? ' — ' + h.slice(0, 12).map(([ym, q]) => `${dash(ym)} ${q}번`).join(' · ') + (h.length > 12 ? ' …' : '') : ''}`); });
        log(pad('방식', 24) + pad('2008-12에 산 몫(남은 현금)', 32) + pad('2010년부터 최대 낙폭', 24) + pad('연평균 ~2011', 14) + pad('2012~19', 10) + pad('2020~', 10) + '지금보다 높은 해·낮은 해');
        R.forEach(x => { const m = x.sm.ledger.get(200812), seg = (a, b) => { const q = YEARS_ALL.filter(y => y >= a && y <= b); return q.length ? pc(cagrOver(x.s.yearly, q)) : '-'; }, df = ys.map(y => (x.s.yearly[y] ?? 0) - (A.s.yearly[y] ?? 0));
          log(pad(nm(x.c), 24) + pad(m ? (m.buys.map(b => Math.round(b.amt / asset(m) * 100) + '%').join('·') || '안 삼') + `(${Math.round(m.cash / asset(m) * 100)}%)` : '-', 32) + pad(ddYm(ddOf(x.sm, 201001, 999912, 201001)), 24) + pad(seg(0, 2011), 14) + pad(seg(2012, 2019), 10) + pad(seg(2020, 9999), 10) + (x.c ? `${df.filter(v => v > 0.001).length}·${df.filter(v => v < -0.001).length}` : '-')); });
        const H = CAPS.map(() => []); for (let b = 1; b <= N; b++) CAPS.forEach((c, i) => H[i].push(summ(run(c, e => hash01(e.r.y + '|' + b) < 0.5))));
        log(`종목을 무작위로 절반만 남기고 ${N}번 다시(지금 방식과 같은 절반끼리 견줌, 가운데 값)`);
        CAPS.forEach((c, i) => { if (!c) return; const a = H[i].map((s, j) => s.cagr - H[0][j].cagr), d = H[i].map((s, j) => s.mdd - H[0][j].mdd); log(pad(nm(c), 24) + `연평균 ${pp(med(a))} · 최대 낙폭 ${pp(med(d))} · 최대 낙폭이 1%p 넘게 줄어든 것 ${d.filter(v => v > 0.01).length}번, 커진 것 ${d.filter(v => v < -0.01).length}번`); });
      }));
      posts.push(() => safe('시험 110 결과', () => {
        const A = R[0], last = A.L[A.L.length - 1][0];
        log(''); log(`## 시험 110 결과 — 한 종목을 새로 살 때 금액 한도 (${dash(A.L[0][0])}~${dash(last)}, 월 100만원, 비용·세금·배당 반영)`);
        log(pad('방식', 24) + pad('연평균 수익률', 16) + pad('최대 낙폭(달)', 20) + pad('2008년 낙폭', 14) + pad('2009년까지', 14) + '산 횟수');
        R.forEach(x => log(pad(nm(x.c), 24) + pad(pc(x.s.cagr), 16) + pad(ddYm(ddOf(x.sm, 0, 999912)), 20) + pad(dd(ddOf(x.sm, 200801, 200812)), 14) + pad(dd(ddOf(x.sm, 200801, 200912)), 14) + x.n));
        log('낙폭 = 그때까지의 최고점보다 가장 많이 내려간 값. 2008년 12월에 산 것의 손실은 2009년 2월에 났으므로 2009년까지 본 값도 같이 적음. 한도는 금액만 줄여서 산 횟수는 거의 같은 것이 정상');
        log(S1.check(A.L));
      }));
    }
    [307, 308, 309, 310, 311, 312, 313, 314, 315].filter(on).forEach(q => posts.push(() => require('./exp_loss').loss(lossT, q, safe)));      // ═════ 시험 111~119(코드 307~315): 크게 잃는 것 줄이기 — 규칙 목록·판정 기준은 exp_loss.js
    if (on(316)) posts.push(() => safe('시험 120', () => require('./exp_miss').run(lossT)));      // ═════ 시험 120(코드 316): LOC를 놓친 미국 종목을 다시 살지, 다시 뽑은 1위로 바꿀지 — exp_miss.js
    if (on(99)) {                                                              // ═════ 묶음 99: 무작위 순위 대조 — 같은 후보에서 순위만 무작위로 섞은 N번(기본 60)과 점수 순을 견줌(묶음 95의 3씨앗은 ±5%p 흔들려 판정 못 함) · 규칙은 지금 그대로(한국6·미국10 + 수급)
      PFX = '99';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const cB = drop(isSame)(mBase), N99 = +process.env.R99 || 60, o99 = simOpt(rule10, { exitMaFn: KR6 });
      add(S('기준'), '지금 규칙(점수 순)', { cand: cB, rule: rule10, o: { exitMaFn: KR6 } });
      add(S('대조'), '점수 거꾸로(낮은 순)', { cand: ym => [...cB(ym)].reverse(), rule: rule10, o: { exitMaFn: KR6 } });
      posts.push(() => {
        post12('99-', '99 무작위 순위 대조(점수 순 vs 순위만 무작위)');
        safe('99 분포', () => {
          const run = cd => summ(simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o99, cand: cd })), base = run(cB), R = [];
          for (let sd = 1; sd <= N99; sd++) { const cd = ym => [...cB(ym)].map(e => [e, hash01('rk99|' + sd + '|' + e.r.y + '|' + e.r.ym)]).sort((x, y) => x[1] - y[1]).map(x => x[0]); R.push(run(cd)); }
          const segs = [['전체', YEARS_ALL], ['2012~16', YEARS_ALL.filter(y => y <= 2016)], ['2017~21', YEARS_ALL.filter(y => y >= 2017 && y <= 2021)], ['2022~25', YEARS_ALL.filter(y => y >= 2022 && y <= 2025)]];
          log(''); log(`## 99 무작위 순위 ${N99}번 vs 점수 순(같은 후보·같은 규칙·월 수익률 복리 연평균; 무작위 = 후보 순위만 섞음)`);
          log('구간        점수 순   무작위 최소  10%   중앙   90%  최대   무작위 중 점수 순 이상   점수 순 − 중앙');
          const res = segs.map(([nm, ys]) => {
            const b = cagrOver(base.yearly, ys), a = R.map(r => cagrOver(r.yearly, ys)), ge = a.filter(x => x >= b).length, med = pctl(a, 0.5);
            log(`${nm.padEnd(9)} ${pc(b).padStart(7)}   ${pc(Math.min(...a)).padStart(7)} ${pc(pctl(a, 0.1)).padStart(7)} ${pc(med).padStart(7)} ${pc(pctl(a, 0.9)).padStart(7)} ${pc(Math.max(...a)).padStart(7)}   ${String(ge).padStart(3)}/${N99}번            ${((b - med) * 100 >= 0 ? '+' : '') + ((b - med) * 100).toFixed(1)}%p`);
            return { nm, b, med, ge };
          });
          const dd = R.map(r => r.mdd); log(`낙폭: 점수 순 ${pc(base.mdd)} · 무작위 중앙 ${pc(pctl(dd, 0.5))} (10% ${pc(pctl(dd, 0.1))} · 90% ${pc(pctl(dd, 0.9))})`);
          const wy = YEARS_ALL.filter(y => y <= 2025).filter(y => (base.yearly[y] ?? 0) > pctl(R.map(r => r.yearly[y] ?? 0), 0.5)).length;
          log(`해마다 점수 순이 무작위 중앙보다 높았던 해: ${wy}/${YEARS_ALL.filter(y => y <= 2025).length}년`);
          const all = res[0], up = res.slice(1).filter(x => x.b > x.med).length, fr = all.ge / N99;
          log(''); log(`## 99 판정(미리 정한 기준): 전체에서 무작위 중 점수 순 이상이 10% 이하 + 세 구간 중 2구간 이상에서 점수 순 > 무작위 중앙 → "점수 순위가 무작위보다 낫다", 전체 10~30% 이하이거나 구간 1개만이면 "약함", 30% 초과면 "무작위와 구분 안 됨"`);
          log(`전체 ${all.ge}/${N99}번(${(fr * 100).toFixed(0)}%) · 구간 ${up}/3 → ` + (fr <= 0.1 && up >= 2 ? '점수 순위가 무작위보다 낫다' : fr <= 0.3 ? '약함(무작위보다 낫다고 단정 못 함)' : '무작위와 구분 안 됨'));
        });
      });
    }
    if (on(95)) {                                                              // ═════ 묶음 95: 점수 고정 — 어느 해 말까지 자료로 한 번만 학습하고 그 뒤로는 다시 학습하지 않으면?(지금은 해마다 그 전까지 자료로 다시 학습) · 규칙은 지금 그대로(한국6·미국10 + 수급 거르기)
      PFX = '95';
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const TF = trainFiltered(null), V95 = [], M95 = [], W95 = {}, FZS = [2012, 2015, 2018, 2021];
      const alt = (sec, name, m2, ck) => {
        let pm; if (m2) { const old = scored[kA]; scored[kA] = m2; try { pm = mk({ ck: 'q95' + ck }); } finally { scored[kA] = old; } } else pm = mBase;
        const cand = drop(isSame)(pm); add(S(sec), name, { cand, rule: rule10, o: { exitMaFn: KR6 } }); V95.push({ name, cand }); return cand;
      };
      const mW = rescore({ keep: W95 });
      const cBase = alt('기준', '지금: 해마다 그 전까지 자료로 다시 학습', null, 'b0');
      alt('기준', '지금 방식 다시 계산(확인용 — 기준과 같아야 함)', mW, 'b1');
      M95.push({ name: '해마다 학습(지금)', m: mW, FZ: 0 });
      FZS.forEach(FZ => {
        const m2 = rescore({ trainFn: Y => TF(Math.min(Y, FZ)) });                // FZ년 1월 1일에 알던 정답으로 학습한 모델을 그 뒤 해에도 그대로 씀(그 전 해는 지금과 같음)
        alt('A 고정', `${FZ - 1}년 말까지 자료로 한 번 학습 → 그 뒤 고정`, m2, 'fz' + FZ); M95.push({ name: `${FZ - 1}년 말 고정`, m: m2, FZ });
      });
      [1, 2, 3].forEach(sd => add(S('대조'), `대조: 후보 순위 무작위(씨앗 ${sd})`, { cand: ym => [...cBase(ym)].sort((x, y) => hash01('rk95|' + sd + '|' + x.r.y + x.r.ym) - hash01('rk95|' + sd + '|' + y.r.y + y.r.ym)), rule: rule10, o: { exitMaFn: KR6 } }));
      posts.push(() => { post12('95-', '95 점수 고정');
        const rk = a => { const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array(a.length); for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let q = i; q <= j; q++) r[idx[q][1]] = (i + j) / 2; i = j + 1; } return r; };
        const corr = (a, b) => { const ma = mean(a), mb = mean(b); let s = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sa > 0 && sb > 0 ? s / Math.sqrt(sa * sb) : null; };
        safe('95 IC', () => {
          M95.forEach(o => { o.by = {}; o.m.forEach((a, ym) => { const v = a.filter(e => Number.isFinite(e.r.t)); if (v.length < 10) return; const c = corr(rk(v.map(e => e.s)), rk(v.map(e => e.r.t))); if (c == null) return; const Y = Math.floor(ym / 100); (o.by[Y] = o.by[Y] || []).push(c); }); });
          const yrs = [...new Set(M95.flatMap(o => Object.keys(o.by).map(Number)))].filter(Y => Y >= 2012).sort((a, b) => a - b);
          log(''); log('## 95 점수 고정 — 해마다 월별 순위상관(IC: 그달 모든 돌파 신호의 점수 순위 vs 실제 정답 순위, 그해 평균; 0 = 점수가 쓸모없음, 2026은 아직 안 끝난 거래가 많아 참고만)');
          log('연도    ' + M95.map(o => o.name.padStart(14)).join(''));
          yrs.forEach(Y => log(String(Y).padEnd(7) + ' ' + M95.map(o => (o.by[Y] ? mean(o.by[Y]).toFixed(3) : '-').padStart(14)).join('')));
          [[2012, 2016], [2017, 2021], [2022, 2026]].forEach(([a, b]) => log(`${a}~${String(b).slice(2)} ` + M95.map(o => { const v = yrs.filter(Y => Y >= a && Y <= b && o.by[Y]).flatMap(Y => o.by[Y]); return (v.length ? mean(v).toFixed(3) : '-').padStart(14); }).join('')));
        });
        safe('95 가중치', () => {
          const vec = Y => { const o = W95[Y]; if (!o) return null; const v = new Map(); o.P.forEach((p, i) => v.set(p.j, o.w[i + 1])); return v; };
          const cos = (a, b) => { let s = 0, sa = 0, sb = 0; new Set([...a.keys(), ...b.keys()]).forEach(k => { const x = a.get(k) || 0, y = b.get(k) || 0; s += x * y; sa += x * x; sb += y * y; }); return sa > 0 && sb > 0 ? s / Math.sqrt(sa * sb) : null; };
          const ys = Object.keys(W95).map(Number).sort((a, b) => a - b), v0 = vec(2012);
          log(''); log('## 95 해마다 다시 학습한 가중치가 2011년 말 모델과 얼마나 비슷한가(코사인 유사도: 1 = 같음, 0 = 무관) · 바로 앞 해와 비교');
          ys.forEach((Y, i) => { const v = vec(Y), c0 = v0 ? cos(v, v0) : null, c1 = i ? cos(v, vec(ys[i - 1])) : null; log(`${Y}  2011년 말 모델과 ${c0 == null ? '-' : c0.toFixed(2)} · 앞 해와 ${c1 == null ? '-' : c1.toFixed(2)}`); });
          const top = Y => { const v = vec(Y); return v ? [...v.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6).map(([j, w]) => `${F[j] || j}${w > 0 ? '+' : '−'}`).join(' ') : '-'; };
          [ys[0], 2012, 2018, ys[ys.length - 1]].filter((Y, i, a) => Y != null && a.indexOf(Y) === i).forEach(Y => log(`${Y} 모델에서 가중치가 큰 지표 6개(+ 클수록 높은 점수, − 작을수록): ${top(Y)}`));
        });
        safe('95 판정', () => {
          const mine = V.filter(v => String(v.sec).startsWith('95-') && v.full), b = mine.find(v => v.name.startsWith('지금: 해마다')), rnd = mine.filter(v => v.name.startsWith('대조:'));
          if (!b) return;
          const seg = (v, a) => cagrOver(v.full.yearly, YEARS_ALL.filter(y => y >= a));
          const runSet = v => new Set((simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...simOpt(rule10, { exitMaFn: KR6 }), cand: v.cand, log: true }, DEP).trades || []).map(t => t.y + '|' + t.buyYm));
          const sb = runSet(b), rAvg = mean(rnd.map(v => v.full.cagr));
          log(''); log('## 95 판정(미리 정한 기준): 고정 모델이 ① 고정하고 5년 넘게 지난 해에도 IC 양수 ② 연평균이 무작위 순위 3개 평균보다 높음 ③ 해마다 학습(지금)보다 3%p 넘게 낮지 않음 → 셋 다 맞으면 "점수 효과가 오래 감(다시 학습 없이도 비슷)", ③만 틀리면 "다시 학습이 도움", ①·② 틀리면 "점수 효과가 시간이 지나면 사라짐"');
          log(`무작위 순위 3개 평균 ${pc(rAvg)} · 해마다 학습(지금) ${pc(b.full.cagr)}(2017~ ${pc(seg(b, 2017))})`);
          FZS.forEach(FZ => {
            const v = mine.find(x => x.name.startsWith(`${FZ - 1}년 말까지`)), o = M95.find(x => x.FZ === FZ); if (!v || !o) return;
            const lateY = Object.keys(o.by || {}).map(Number).filter(Y => Y >= FZ + 5 && Y < 2026), ic = lateY.length >= 2 ? mean(lateY.flatMap(Y => o.by[Y])) : null;      // 2026은 아직 안 끝난 거래가 많아 뺌, 2년 이상 있을 때만
            const c1 = ic == null ? null : ic > 0, c2 = v.full.cagr > rAvg, c3 = v.full.cagr - b.full.cagr > -0.03, sv = runSet(v), same = [...sv].filter(k => sb.has(k)).length;
            const verdict = !(b.full.cagr > rAvg) ? '지금 점수도 무작위보다 낫지 않아 판단 못 함' : c1 === false || !c2 ? '점수 효과가 시간이 지나면 사라짐' : !c3 ? '다시 학습이 도움' : c1 == null ? '(5년 넘은 해가 2년 미만이라 ① 판단 못 함)' : '점수 효과가 오래 감';
            log(`${v.name.padEnd(30)} 연평균 ${pc(v.full.cagr)}(지금 대비 ${(v.full.cagr - b.full.cagr >= 0 ? '+' : '') + ((v.full.cagr - b.full.cagr) * 100).toFixed(1)}%p, 고정 뒤 ${pc(seg(v, FZ))} vs 지금 ${pc(seg(b, FZ))}) · ① IC(${FZ + 5}~2025) ${ic == null ? '-' : ic.toFixed(3)} ${c1 == null ? '-' : c1 ? 'O' : 'X'} · ② ${c2 ? 'O' : 'X'} · ③ ${c3 ? 'O' : 'X'} · 지금과 같은 거래 ${same}/${sv.size} → ${verdict}`);
          });
        });
      });
    }
    if (on(42)) {                                                              // ═════ 묶음 42: 주 수 제한 없이(소수점 주) 점수 상위 4를 늘 같은 금액으로 — 지금은 정수 주라 비싼 종목은 1주도 못 사서 다음 순위로 넘어감
      PFX = '42';
      const flowOK = drop((y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); })(mBase);
      const X42 = (nm, o, dep) => add(S('A 주 수'), nm, { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...o }, ...(dep ? { dep } : {}) });
      X42('지금: 정수 주 · 못 사면 다음 순위(월 100만원)', {});
      X42('소수점 주: 점수 상위 4를 늘 같은 금액으로(월 100만원)', { lotSize: false, lotAll: false });
      X42('소수점 주 · 다음 순위로 채우기 없음(상위 4만, 월 100만원)', { lotSize: false, lotAll: false, fill: false });
      X42('참고: 정수 주 · 월 1000만원', {}, 1e7);
      X42('참고: 소수점 주 · 월 1000만원', { lotSize: false, lotAll: false }, 1e7);
      posts.push(() => post12('42-', '42 주 수 제한 없이'));
    }
    if (on(70)) {                                                              // ═════ 묶음 70: 체결 시점(다음 달 첫날 vs 같은 날 = 말일 종가)과 남는 돈 채우기(점수 순서대로 1주씩 더) — 사용자 성격: "막날 종가에 끝내고, 애매하게 못 사거나 돈이 남는 것도 싫다"
      PFX = '70';
      const flowOK = drop((y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); })(mBase);
      const X70 = (nm, o, dep) => add(S('A 체결·채우기'), nm, { cand: flowOK, rule: rule10, o: { exitMaFn: KR6, ...o }, ...(dep ? { dep } : {}) });
      X70('기준: 다음 달 첫날 종가에 사기(예전 장부 방식)', { firstDay: true, fdKeep: true });
      X70('같은 날 체결 ← 지금 장부 방식', { firstDay: false });
      X70('같은 날 + 남는 돈 채우기(점수 순서로 1주씩)', { firstDay: false, topUp: true });
      X70('같은 날 + 남는 돈 채우기(한 종목 이번 구매의 35% 이하)', { firstDay: false, topUp: 0.35 });
      X70('첫날에 사기 + 남는 돈 채우기', { firstDay: true, fdKeep: true, topUp: true });
      X70('참고: 같은 날 · 월 1000만원', { firstDay: false }, 1e7);
      X70('참고: 같은 날 + 남는 돈 채우기 · 월 1000만원', { firstDay: false, topUp: true }, 1e7);
      posts.push(() => post12('70-', '70 체결 시점·남는 돈 채우기'));
    }
    if (on(40) || on(41)) {                                                    // ═════ 묶음 40: 후보 전 종목에 100만원씩(점수·4종목 제한 없이) vs 지금(점수 상위 4) — 거래마다 100만원 기준 누적·연평균(IRR)
      PFX = on(41) ? '41' : '40'; const B41 = on(41);
      const isSame = (y, k) => { if (!has(y, k)) return null; const a = net(y, k, 'f'), b = net(y, k, 'i'); return (a > 0 && b > 0) || (a < 0 && b < 0); };
      const flowOK = drop(isSame)(mBase), allC = candOf(mFree);
      const V40 = [
        ['지금 규칙 · 점수 상위 4(기준, 장부와 같은 방식)', flowOK, { exitMaFn: KR6 }, false],
        ['지금 규칙 · 후보 전부 100만원씩(한국6·미국10+수급)', flowOK, { exitMaFn: KR6 }, true],
      ];
      if (!B41) V40.push(['후보 전부 100만원씩 · 수급 규칙 없이(한국6·미국10)', allC, { exitMaFn: KR6 }, true], ['후보 전부 100만원씩 · 10이평 판매·수급 없이', allC, OLD10, true]);
      if (B41) {                                                               // 묶음 41: 점수 하위를 빼고 나머지 후보 전부 100만원씩(점수는 손실 피하기에 일한다는 묶음 40 결과 확인)
        const byRank = q => ym => { const a = [...flowOK(ym)].sort((x, y) => y.s - x.s); return a.slice(0, Math.ceil(a.length * (1 - q))); };
        const allS = []; for (const [ym] of mBase) for (const e of flowOK(ym)) allS.push(e.s); allS.sort((a, b) => a - b);
        const byAbs = q => { const th = allS[Math.floor(allS.length * q)]; return ym => flowOK(ym).filter(e => e.s >= th); };
        [0.1, 0.2, 0.3, 0.5, 0.7].forEach(q => V40.push([`그달 후보 중 점수 하위 ${q * 100}% 빼고 전부 100만원씩`, byRank(q), { exitMaFn: KR6 }, true]));
        [0.2, 0.3, 0.5].forEach(q => V40.push([`전체 기간 점수 분포 하위 ${q * 100}% 빼고 전부 100만원씩`, byAbs(q), { exitMaFn: KR6 }, true]));
        [1, 2, 3, 4, 5].forEach(sd => V40.push([`대조: 매달 후보 중 무작위 4개(씨앗 ${sd}, 장부와 같은 방식)`, ym => [...flowOK(ym)].sort((x, y) => hash01(x.r.y + '|' + ym + '|' + sd) - hash01(y.r.y + '|' + ym + '|' + sd)), { exitMaFn: KR6 }, false]));
        V40.push(['대조: 매달 점수 하위 4개(장부와 같은 방식)', ym => [...flowOK(ym)].sort((x, y) => x.s - y.s), { exitMaFn: KR6 }, false]);
        V40.push(['대조: 그달 후보 중 점수 상위 50% 빼고(하위만) 전부 100만원씩', ym => { const a = [...flowOK(ym)].sort((x, y) => x.s - y.s); return a.slice(0, Math.ceil(a.length * 0.5)); }, { exitMaFn: KR6 }, true]);
      }
      posts.push(() => safe('40 전 종목', () => {
        const irr = fl => { let lo = -0.9, hi = 1; const npv = r => { let t = 0; for (const [k, v] of fl) t += v / Math.pow(1 + r, k); return t; }; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (npv(m) > 0) lo = m; else hi = m; } return Math.pow(1 + lo, 12) - 1; };
        log(''); log('## ' + PFX + ' 후보 전 종목 100만원씩 — 거래마다 100만원(비용·한국 거래세 포함, 미국 양도세는 해마다 250만원 공제 후 22%를 다음 해 5월에, 세후 배당·환율 포함, 비교 지수도 같은 조건), 아직 보유 중인 종목은 마지막 달 종가로 평가');
        log('방식                                                     거래 수  보유중  이긴 거래  평균    중앙값   누적(투입 대비)  연평균(IRR)  동시 보유 최대  투입 합계 | 같은 날짜에 지수로: 누적  연평균  지수보다 나은 거래');
        const RES40 = [];
        const wonR = (y, b, e, r) => isKR(y) ? r : (1 + r) * fx(e) / fx(b) - 1;                                    // 미국 종목의 달러 수익률 → 원화
        const divR = (y, b, e, p) => { let t = 0; for (let k = b + 1; k <= e; k++) t += (divOf(y, k) || 0) * (isKR(y) ? 0.846 : 0.85 * fx(k) / fx(b)); return p > 0 ? t / p : 0; };      // 산 다음 달부터 받은 세후 배당 ÷ 산 값(원화)
        const capTax = rs => { const Y = {}; rs.filter(x => x.us && !x.open).forEach(x => { Y[x.Y] = (Y[x.Y] || 0) + x.g * 1e6; }); return Object.entries(Y).map(([y, g]) => [+y, Math.max(0, g - 2.5e6) * 0.22]); };      // 해마다 미국 양도세(12월 매매일에 판 것은 다음 해 몫), 내는 달은 그다음 해 5월
        for (const [nm, cand, o, all] of V40) {
          const opt = { ...simOpt(rule10, o), cand, log: true };
          if (all) opt.perFixed = 1e6;
          const sm = all ? simulate(ym => cand(ym), 100000, C1, opt, 0) : simulate(ym => cand(ym).slice(0, 4), 4, C1, opt, DEP);
          const tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm && t.sellYm);
          const last = sm.snapshots ? [...sm.snapshots.keys()].sort().pop() : null, open = last ? sm.snapshots.get(last) : [];
          const rows = tr.map(t => ({ y: t.y, b: mi(t.buyYm), s: mi(t.sellYm), r: wonR(t.y, mi(t.buyYm), mi(t.sellYm), t.ret), dv: divR(t.y, mi(t.buyYm), mi(t.sellYm), t.buyPx), us: !isKR(t.y), Y: usTaxYear(t.sellYm) }))
            .concat((open || []).filter(h => h.buyPx > 0 && h.curPx > 0).map(h => ({ y: h.y, b: mi(h.buyYm), s: mi(+last) + 1, r: wonR(h.y, mi(h.buyYm), mi(+last), h.curPx / h.buyPx - 1), dv: divR(h.y, mi(h.buyYm), mi(+last), h.buyPx), us: !isKR(h.y), Y: Math.floor(+last / 100), open: 1 })));
          RES40.push({ nm, all, rows, fd: !!opt.firstDay });
          rows.forEach(x => { x.g = x.r; x.r += x.dv; });                        // g = 사고판 차익(양도세는 여기에만), r = 배당까지
          const fl = new Map(), k0 = Math.min(...rows.map(x => x.b)), addF = (k, v) => fl.set(k - k0, (fl.get(k - k0) || 0) + v);
          rows.forEach(x => { addF(x.b, -1e6); addF(x.s, 1e6 * (1 + x.r)); });
          let tax = 0; for (const [Y, tx] of capTax(rows)) { tax += tx; addF(Y * 12 + 17, -tx); }
          const rs = rows.map(x => x.r).sort((a, b) => a - b), n = rs.length, inv = n * 1e6, prof = rs.reduce((a, b) => a + b, 0) * 1e6 - tax;
          let maxC = 0; const ev = []; rows.forEach(x => { ev.push([x.b, 1], [x.s, -1]); }); ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let c = 0; ev.forEach(e => { c += e[1]; maxC = Math.max(maxC, c); });
          const ixT = x => ixTrade(BENCH, x.us ? 'sp' : 'ks', ymOf(x.b - SIG), ymOf(x.open ? x.s - 1 : x.s), ym => fx(mi(+ym)), x.open ? 0 : null), ixR = x => { const T = ixT(x); return T ? T.gain + T.div : null; };      // 같은 때 사서 같은 때 판 지수(아직 안 판 것은 우리처럼 평가금)
          const ixRows = rows.map(x => { const T = ixT(x); return { ...x, g: T ? T.gain : 0, ir: T ? T.gain + T.div : null }; }).filter(x => x.ir != null);
          const fl2 = new Map(), addI = (k, v) => fl2.set(k - k0, (fl2.get(k - k0) || 0) + v); ixRows.forEach(x => { addI(x.b, -1e6); addI(x.s, 1e6 * (1 + x.ir)); }); for (const [Y, tx] of capTax(ixRows)) addI(Y * 12 + 17, -tx);
          const ixProf = ixRows.reduce((a, x) => a + x.ir, 0) / ixRows.length, beat = ixRows.filter(x => x.r > x.ir).length / ixRows.length;
          log(`${nm.slice(0, 54).padEnd(54)} ${String(tr.length).padStart(6)}  ${String(n - tr.length).padStart(5)}  ${(rs.filter(x => x > 0).length / n * 100).toFixed(0).padStart(7)}%  ${pc(rs.reduce((a, b) => a + b, 0) / n).padStart(7)}  ${pc(rs[Math.floor(n / 2)]).padStart(7)}  ${pc(prof / inv).padStart(12)}  ${pc(irr([...fl])).padStart(10)}  ${String(maxC).padStart(10)}종목  ${(inv / 1e8).toFixed(2)}억 | ${pc(ixProf).padStart(7)}  ${pc(irr([...fl2])).padStart(7)}  ${(beat * 100).toFixed(0)}%`);
          { const big = rows.filter(x => x.r >= 1).length, loss = rows.filter(x => x.r <= -0.2).length; log(`   큰 손실(−20% 이하) ${(loss / n * 100).toFixed(1)}% · 대박(+100% 이상) ${(big / n * 100).toFixed(1)}% · 지수 대비 연 ${((irr([...fl]) - irr([...fl2])) * 100).toFixed(1)}%p`); }
          if (all && !B41) { const byY = {}; rows.forEach(x => { const Y = Math.floor((x.s - 1) / 12); const o = byY[Y] || (byY[Y] = { n: 0, r: 0, ir: 0 }); o.n++; o.r += x.r; const q = ixR(x); o.ir += q == null ? 0 : q; });
            log('   매도 연도별 거래당 평균(전략 / 지수): ' + Object.keys(byY).sort().map(Y => `${Y} ${(byY[Y].r / byY[Y].n * 100).toFixed(0)}/${(byY[Y].ir / byY[Y].n * 100).toFixed(0)}%(${byY[Y].n})`).join(' · '));
            { const bg = {}; rows.forEach(x => { const Y = Math.floor((x.s - 1) / 12); const o = bg[Y] || (bg[Y] = { n: 0, b50: 0, b100: 0, rest: [] }); o.n++; if (x.r >= 1) o.b100++; if (x.r >= 0.5) o.b50++; else o.rest.push(x.r); });
              log('   매도 연도별 대박(+50%↑/+100%↑ 거래 수) · 대박 뺀 거래 평균: ' + Object.keys(bg).sort().map(Y => `${Y} ${bg[Y].b50}/${bg[Y].b100} · ${bg[Y].rest.length ? (bg[Y].rest.reduce((a, b) => a + b, 0) / bg[Y].rest.length * 100).toFixed(0) : '-'}%`).join(' | '));
              const yrs = Object.keys(bg); log(`   +100% 거래가 있었던 해 ${yrs.filter(Y => bg[Y].b100 > 0).length}/${yrs.length}년 · +50% 거래가 있었던 해 ${yrs.filter(Y => bg[Y].b50 > 0).length}/${yrs.length}년`); }
            const srt = rows.map(x => x.r).sort((a, b) => b - a), tot = srt.reduce((a, b) => a + b, 0); log(`   상위 10% 거래가 이익 합계에서 차지하는 몫 ${(srt.slice(0, Math.ceil(srt.length / 10)).reduce((a, b) => a + b, 0) / tot * 100).toFixed(0)}% · 상위 10종목 빼면 거래당 평균 ${pc((tot - srt.slice(0, 10).reduce((a, b) => a + b, 0)) / (srt.length - 10))}`); }
        }
        if (!B41) safe('40 놓친 대박', () => {                                          // ① 점수가 놓친 대박: 후보 전부(지금 규칙)의 +100% 거래 중 상위 4가 같은 종목을 같은 달에 산 비율 ② 규칙이 놓친 대박: 한 해 2배 넘게 오른 종목(돌파 신호가 있던 종목) 중 그해 +50% 넘게 잡은 비율
          const top = RES40[0], allR = RES40[1]; if (!top || !allR) return;
          const key = x => x.y + '|' + x.b, topSet = new Set(top.rows.map(key));
          const big = allR.rows.filter(x => x.r >= 1), got = big.filter(x => topSet.has(key(x)));
          log(''); log(`## 40 놓친 대박 ① 점수: 후보 전부(지금 규칙)의 +100% 넘은 거래 ${big.length}건 중 점수 상위 4가 산 것 ${got.length}건(${big.length ? (got.length / big.length * 100).toFixed(0) : 0}%) → 놓친 비율 ${big.length ? ((1 - got.length / big.length) * 100).toFixed(0) : 0}%`);
          if (big.length) log('   놓친 +100% 거래 수익 상위: ' + big.filter(x => !topSet.has(key(x))).sort((a, b) => b.r - a.r).slice(0, 8).map(x => `${CO_NAME.get(x.y) || x.y} ${ymOf(x.b)} ${pc(x.r)}`).join(', '));
          const nAll = new Map(), nTop = new Map(); allR.rows.forEach(x => nAll.set(x.b, (nAll.get(x.b) || 0) + 1)); top.rows.forEach(x => { if (allR.rows.some(z => key(z) === key(x))) nTop.set(x.b, (nTop.get(x.b) || 0) + 1); });
          const expHit = arr => arr.reduce((a, x) => a + Math.min(1, (nTop.get(x.b) || 0) / (nAll.get(x.b) || 1)), 0);      // 그달 후보 중 상위 4가 산 비율 = 무작위로 같은 수를 샀다면 그 거래를 잡았을 확률
          [['+100%', 1], ['+50%', 0.5], ['손실 −20% 이하', -9]].forEach(([nmT, th]) => { const arr = th > -9 ? allR.rows.filter(x => x.r >= th) : allR.rows.filter(x => x.r <= -0.2); const g = arr.filter(x => topSet.has(key(x))).length, e = expHit(arr);
            log(`   ${nmT} 거래 ${arr.length}건: 상위 4가 잡은 것 ${g}건 vs 무작위로 같은 수를 샀다면 기대 ${e.toFixed(1)}건 → ${e > 0 ? (g / e).toFixed(2) : '-'}배` + (th === -9 ? ' (1배보다 작을수록 손실을 잘 피함)' : ' (1배보다 클수록 대박을 잘 고름)')); });
          const b50 = allR.rows.filter(x => x.r >= 0.5), g50 = b50.filter(x => topSet.has(key(x)));
          log(`   +50% 넘은 거래 ${b50.length}건 중 상위 4가 산 것 ${g50.length}건(${b50.length ? (g50.length / b50.length * 100).toFixed(0) : 0}%) · 참고: 후보 전체 거래 중 상위 4가 산 비율 ${(top.rows.filter(x => allR.rows.some(z => key(z) === key(x))).length / allR.rows.length * 100).toFixed(0)}%`);
          const ys = new Set(); scored[kA].forEach(a => a.forEach(e => ys.add(e.r.y)));
          const Ys = YEARS_ALL.filter(Y => Y >= 2012 && Y < 2026); let nb = 0, ca = 0, ct = 0; const missed = [];
          for (const y of ys) { const o = px(y); if (!o) continue; for (const Y of Ys) { const a = o.m.get(mi((Y - 1) * 100 + 12)), b2 = o.m.get(mi(Y * 100 + 12)); if (!(a > 0 && b2 > 0) || b2 / a < 2) continue; nb++;
            const hit = R => R.rows.some(x => x.y === y && x.r >= 0.5 && x.b <= mi(Y * 100 + 12) && x.s >= mi(Y * 100 + 1)); const h1 = hit(allR), h2 = hit(top); if (h1) ca++; if (h2) ct++; if (!h1) missed.push(`${CO_NAME.get(y) || y} ${Y} ×${(b2 / a).toFixed(1)}`); } }
          log(`## 40 놓친 대박 ② 규칙: 한 해(12월→12월) 2배 넘게 오른 종목-연도 ${nb}개(돌파 신호가 있던 종목, 2012~2025) 중 그해 +50% 넘는 거래로 잡은 것 — 후보 전부 ${ca}개(${nb ? (ca / nb * 100).toFixed(0) : 0}%) · 점수 상위 4 ${ct}개(${nb ? (ct / nb * 100).toFixed(0) : 0}%)`);
          log('   후보 전부도 놓친 예: ' + missed.slice(0, 12).join(', ') + (missed.length > 12 ? ` 외 ${missed.length - 12}개` : ''));
          log('   ※ ②의 종목은 그 시점 시총 상위 범위 밖이었던 해도 섞여 있어(지금 목록 기준) 놓친 비율이 실제보다 크게 나올 수 있음');
        });
        if (B41) {                                                             // 후보 개수별 성과(2026-12-06 사용자: 후보가 0~4개일 때뿐 아니라 5개 이상일 때도, 개수에 따라 수익이 다른지)
          const BK = [[1, 1, '1개'], [2, 2, '2개'], [3, 3, '3개'], [4, 4, '4개'], [5, 6, '5~6개'], [7, 9, '7~9개'], [10, 15, '10~15개'], [16, 999, '16개 이상']];
          const bkOf = n => BK.find(b => n >= b[0] && n <= b[1]);
          const nOf = (R, b) => flowOK(ymOf(R.fd ? b - 1 : b)).length;
          const stat = a => { const n = a.length; if (!n) return '거래 없음'; const sr = a.map(x => x.r).sort((x, y) => x - y); return `${String(n).padStart(5)}건  평균 ${pc(sr.reduce((x, y) => x + y, 0) / n).padStart(7)}  중앙값 ${pc(sr[Math.floor(n / 2)]).padStart(7)}  승률 ${(sr.filter(x => x > 0).length / n * 100).toFixed(0).padStart(3)}%  대박(+100%↑) ${(sr.filter(x => x >= 1).length / n * 100).toFixed(1).padStart(4)}%  손실(−20%↓) ${(sr.filter(x => x <= -0.2).length / n * 100).toFixed(1).padStart(4)}%`; };
          const mc = {}; for (const [ym] of mBase) { const n = flowOK(ym).length; if (n > 0) { const b = bkOf(n); mc[b[2]] = (mc[b[2]] || 0) + 1; } }
          log(''); log('## 41 후보 개수별 성과 — 그달 후보(수급 규칙 통과) 개수로 거래를 나눔. 후보가 0개인 달은 거래 없음(현금 보유)');
          log('달 수(개수별): ' + BK.map(b => `${b[2]} ${mc[b[2]] || 0}달`).join(' · '));
          for (const R of RES40.slice(0, 2)) {
            log(''); log(`### ${R.nm}`);
            for (const bk of BK) log(`  후보 ${bk[2].padEnd(7)} ${stat(R.rows.filter(x => { const n = nOf(R, x.b); return n >= bk[0] && n <= bk[1]; }))}`);
          }
          const allR = RES40[1];
          if (allR) {
            log(''); log('### 같은 후보 개수 안에서 점수 순위별(후보 전부 100만원씩 거래): 점수 상위 4 vs 5위 이하');
            for (const bk of BK.filter(b => b[1] >= 5)) {
              const rk = x => { const l = [...flowOK(ymOf(allR.fd ? x.b - 1 : x.b))].sort((a, b) => b.s - a.s); return l.findIndex(e => e.r.y === x.y); };
              const g = allR.rows.filter(x => { const n = nOf(allR, x.b); return n >= bk[0] && n <= bk[1]; }).map(x => ({ ...x, rk: rk(x) })).filter(x => x.rk >= 0);
              log(`  후보 ${bk[2].padEnd(7)} 점수 상위 4: ${stat(g.filter(x => x.rk < 4))}`); log(`  ${' '.repeat(11)} 5위 이하:   ${stat(g.filter(x => x.rk >= 4))}`);
            }
          }
          log('※ 거래 수가 적은 칸(수십 건 이하)은 대박 몇 건에 평균이 크게 흔들려 우연과 구분하기 어려움. 개수 구간 사이 차이는 같은 시기 시장 상황(큰 반등기에 후보가 몰리는 등)과 섞여 있음');
        }
        log('※ 누적 = (번 돈 합계 − 미국 양도세) ÷ 투입 합계(거래 수 × 100만원), 재투자 없음. 연평균 = 각 거래의 사고판 달 현금흐름으로 계산한 IRR. 지수 대조 = 같은 거래를 같은 달에 코스피(한국)·S&P500(미국) 가격 지수로 했을 때(비용·세금 없음, 배당 미포함).');
      }));
    }
    if (on(37)) {                                                              // ═════ 묶음 37: 36의 '엇갈린 종목만'(외국인·기관이 같은 방향이면 제외)이 튼튼한지 — 문턱·기간 이웃, 큰 수익 종목 빼기, 같은 비율 무작위 제외 대조
      PFX = '37';
      const rI = (y, k, who, n) => { let t = 0, d = 0; for (let q = 0; q < n; q++) { const a = rowOf(y, k - q, who); if (a) { t += a[1]; d += a[2] + a[3]; } } return d > 0 ? t / d : 0; };     // n개월 매수 우위 비율(거래 없으면 0)
      const same = (t, n = 1) => (y, k) => { if (!has(y, k)) return null; const a = rI(y, k, 'f', n), b = rI(y, k, 'i', n); return (a > t && b > t) || (a < -t && b < -t); };   // 외국인·기관이 같은 방향(문턱 t 넘게)
      const two = (name, cand, o = {}) => { add(S(o.sec || '기준'), '10이평 · ' + name, { cand, rule: rule10, o: OLD10, ...(o.tag || {}) }); add(S(o.sec || '기준'), '한국6·미국10 · ' + name, { cand, rule: rule10, o: { exitMaFn: KR6 }, ...(o.tag ? { ...o.tag, k6: 1 } : {}) }); };
      two('기준', candOf(mFree));
      [0, 0.01, 0.02, 0.05, 0.1].forEach(t => two(`같은 방향(둘 다 매수 우위 비율 ±${t * 100}% 넘게)이면 제외 · 1개월`, drop(same(t))(mFree), { sec: 'A 문턱' }));
      [2, 3].forEach(n => two(`같은 방향이면 제외 · 최근 ${n}개월 합`, drop(same(0, n))(mFree), { sec: 'B 기간' }));
      // C 큰 수익 종목 빼기(규칙마다 기준 거래 수익 상위 K종목을 후보에서 뺀 뒤 기준 vs 엇갈린 종목만)
      [['10이평', OLD10], ['한국6·미국10', { exitMaFn: KR6 }]].forEach(([rn, eo]) => {
        const base = candOf(mFree), tr = simulate(ym => base(ym).slice(0, 4), 4, C1, { ...simOpt(rule10, eo), cand: base, log: true }, DEP).trades.filter(t => t.ret != null && t.y);
        const seen = new Set(), tops = []; tr.slice().sort((a, b) => b.ret - a.ret).forEach(t => { if (!seen.has(t.y)) { seen.add(t.y); tops.push(t.y); } });
        posts.push(() => { log(''); log(`## 37-C ${rn} 기준 거래 수익 상위 종목: ` + tops.slice(0, 10).join(', ')); });
        [0, 3, 5, 10].forEach(K => { const ex = new Set(tops.slice(0, K)), f = c => ym => c(ym).filter(e => !ex.has(e.r.y)), tg = K ? `수익 상위 ${K}종목 뺌` : '전체 종목';
          add(S('C 큰 수익 종목 빼기'), `${rn} · ${tg} · 기준`, { cand: f(base), rule: rule10, o: eo, cK: K, cR: rn, cKind: 'b' });
          add(S('C 큰 수익 종목 빼기'), `${rn} · ${tg} · 엇갈린 종목만`, { cand: f(drop(same(0))(mFree)), rule: rule10, o: eo, cK: K, cR: rn, cKind: 'x' }); });
      });
      // D 대조: 같은 비율의 한국 후보를 무작위로 빼면?(빼는 것 자체의 효과인지 확인) — 씨앗 5개
      let nK = 0, nX = 0; mFree.forEach(a => a.forEach(e => { if (isKR(e.r.y) && has(e.r.y, e.cj)) { nK++; if (same(0)(e.r.y, e.cj)) nX++; } }));
      const frac = nK ? nX / nK : 0;
      posts.push(() => { log(''); log(`## 37-D 같은 방향(제외 대상) 비율: 수급 있는 한국 후보 ${nK}건 중 ${nX}건(${(frac * 100).toFixed(0)}%) → 같은 비율로 무작위 제외`); });
      [1, 2, 3, 4, 5].forEach(sd => two(`무작위로 한국 후보 ${(frac * 100).toFixed(0)}% 제외(씨앗 ${sd})`, drop((y, k) => has(y, k) ? hash01(y + '|' + k + '|r' + sd) < frac : null)(mFree), { sec: 'D 무작위 대조', tag: { rnd: 1 } }));
      posts.push(() => { post12('37-', '37 엇갈린 종목 튼튼한가');
        safe('37 요약', () => {
          log(''); log('## 37-C 큰 수익 종목을 빼도 엇갈린 종목만의 이득이 남는가 (연평균 · 기준 대비)');
          ['10이평', '한국6·미국10'].forEach(rn => log(rn + ': ' + [0, 3, 5, 10].map(K => { const b = V.find(v => v.cR === rn && v.cK === K && v.cKind === 'b'), x = V.find(v => v.cR === rn && v.cK === K && v.cKind === 'x'); return b && x ? `${K ? K + '종목 뺌' : '전체'} 기준 ${pc(b.full.cagr)} → ${pc(x.full.cagr)} (${((x.full.cagr - b.full.cagr) * 100 >= 0 ? '+' : '') + ((x.full.cagr - b.full.cagr) * 100).toFixed(1)}%p)` : '-'; }).join(' · ')));
          const rs = V.filter(v => v.rnd && v.full); ['10이평', '한국6·미국10'].forEach(rn => { const a = rs.filter(v => v.name.startsWith(rn + ' ')).map(v => v.full.cagr); if (a.length) log(`## 37-D ${rn} 무작위 제외 ${a.length}번: 평균 ${pc(mean(a))} · 최소 ${pc(Math.min(...a))} · 최대 ${pc(Math.max(...a))}`); });
        });
      });
    }
  }

  // ═════ 묶음 79: 시험 시작 효과 확인 — 2005-01 후보 0개가 시장 때문인지(지수는 이평 위·정배열이었음) 점수 모델에 학습 자료가 없어서인지. 달마다 돌파 이벤트 수·점수 있는 수·확인 후보 수를 찍음(진단만, 변형 없음)
  if (on(79)) {
    posts.push(() => safe('79 시작 효과', () => {
      const sc = new Set(); scored[kA].forEach(list => list.forEach(e => sc.add(e.r)));
      const ev = ALL.map(r => ({ y: Math.floor(r.ym / 100), ym: r.ym, has: sc.has(r) }));
      log(''); log('## 79 연도별 돌파 이벤트와 점수 — 점수는 걸어가며 학습(그 전 연도로 학습, 학습 자료 500건 미만이면 그 해는 점수 없음)');
      log('연도   돌파 이벤트   점수 있음   점수 없음   점수 있는 비율');
      const ys = [...new Set(ev.map(e => e.y))].sort((a, b) => a - b).filter(y => y <= 2008);
      ys.forEach(y => { const a = ev.filter(e => e.y === y), h = a.filter(e => e.has).length; log(`${y}  ${String(a.length).padStart(10)}  ${String(h).padStart(9)}  ${String(a.length - h).padStart(9)}  ${a.length ? (h / a.length * 100).toFixed(0).padStart(8) + '%' : '       -'}`); });
      log(''); log('## 79 달별(2004-09~2005-12) — 돌파 이벤트 수 · 그중 점수 있는 수 · 그 달의 확인 매수 후보 수(점수 순, 수급 거름 전)');
      log('달       돌파 이벤트   점수 있음   점수 없음   확인 후보');
      for (let k = mi(200409); k <= mi(200512); k++) {
        const ym = ymOf(k), a = ev.filter(e => e.ym === +ym), h = a.filter(e => e.has).length, n = (candOf(mFree)(ym) || []).length;
        log(`${ym}  ${String(a.length).padStart(10)}  ${String(h).padStart(9)}  ${String(a.length - h).padStart(9)}  ${String(n).padStart(8)}${k === mi(200501) ? '   ← 후보 0개였던 달' : ''}`);
      }
      log(''); log(`## 79 판정: 2004년 돌파 이벤트 ${ev.filter(e => e.y === 2004).length}건 중 점수 있는 것 ${ev.filter(e => e.y === 2004 && e.has).length}건` + (ev.filter(e => e.y === 2004 && e.has).length === 0 && ev.some(e => e.y === 2004) ? ' → 2004년 돌파는 전부 점수가 없어 2005-01 확인 후보가 될 수 없음(시험 시작 효과 확인)' : ' → 점수 있는 2004년 돌파가 있음: 다른 원인 확인 필요'));
    }));
  }

  if (on(82)) {                                                                // ═════ 묶음 82: 시장이 강한 달(후보가 많은 달)에 점수 말고 지수보다 센 종목을 고르는 방법 (2026-12-07 사용자 요청)
    // 강한 달 = 확인 달에 S&P500(미국 후보가 대부분)이 10개월 이평 위. 많은 달 = 그달 후보 10개 이상.
    const S = n => `82-${n}`, oK = { exitMaFn: KR6 }, FEATS = ['gap', 'below', 'high24', 'c_ma60', 'upwick', 'prev_fail', 'ret12', 'idx_ret12', 'volat12', 'ret3', 'slope1'];
    const idxMa = (key, k) => { let t = 0, n = 0; for (let q = 0; q < 10; q++) { const v = idxAt(key, k - q); if (v > 0) { t += v; n++; } } return n === 10 ? t / 10 : null; };
    const strongAt = (y, k) => { const key = isKR(y) ? 'ks' : 'sp', v = idxAt(key, k), ma = idxMa(key, k); return v > 0 && ma ? v > ma : null; };
    const strongM = k => strongAt('X', k) === true;                              // 월 단위 강함(S&P500 기준)
    const xv = (r, n) => { const v = r.x[X[n]]; return v == null || !isFinite(v) ? null : v; };
    const key = e => e.r.y + '|' + e.sym, hot = (a, ym, minN) => a.length >= minN && a.length > 0 && strongM(a[0].cj);
    const rerank = (minN, cmp) => wrap(mBase, (a, ym) => (hot(a, ym, minN) ? [...a].sort(cmp(a)) : a));
    add(S('기준'), 'A2 지금 규칙(점수 순, 한국6·미국10)', { cand: candOf(mBase), o: oK });
    [1, 2, 3].forEach(sd => add(S('대조'), `대조: 강한 달·후보 10개 이상이면 무작위 순(씨앗 ${sd})`, { cand: rerank(10, a => (x, y) => hash01(x.r.y + '|' + x.cj + '|' + sd) - hash01(y.r.y + '|' + y.cj + '|' + sd)), o: oK }));
    add(S('대조'), '대조: 강한 달·후보 10개 이상이면 점수 낮은 순', { cand: rerank(10, a => (x, y) => x.s - y.s), o: oK });
    FEATS.forEach(f => [1, -1].forEach(d => {
      const val = e => { const v = xv(e.r, f); return v == null ? null : v * d; };
      const byF = a => (x, y) => { const p = val(x), q = val(y); return (q == null ? -1e9 : q) - (p == null ? -1e9 : p); };
      add(S('지표 순'), `강한 달·10개↑ · ${f} ${d > 0 ? '큰' : '작은'} 순`, { cand: rerank(10, byF), o: oK });
      const blend = a => { const rk = (g) => { const idx = [...a].sort((x, y) => g(y) - g(x)), m = new Map(); idx.forEach((e, i) => m.set(e, i)); return m; }; const r0 = rk(e => e.s), r1 = rk(e => { const v = val(e); return v == null ? -1e9 : v; }); return (x, y) => (r0.get(x) + r1.get(x)) - (r0.get(y) + r1.get(y)); };
      add(S('점수+지표'), `강한 달·10개↑ · 점수와 ${f} ${d > 0 ? '큰' : '작은'} 순위 평균`, { cand: rerank(10, blend), o: oK });
    }));
    const mapOf = m2 => { const mp = new Map(); m2.forEach(a => a.forEach(x => mp.set(x.r.y + '|' + x.r.ym, x.s))); return mp; };
    const sigStrong = r => strongAt(r.y, mi(r.ym)) === true;
    let MS = null, MP = null;
    try { MS = mapOf(rescore({ trainFn: Y => trainFiltered(null)(Y).filter(sigStrong) })); } catch (e) { log('(82 강한 달 전용 학습 오류: ' + String((e && e.message) || e).slice(0, 80) + ')'); }      // 강한 달 신호만으로 학습한 점수
    try { MP = mapOf(rescore({ splitBy: r => (sigStrong(r) ? 1 : 0) })); } catch (e) { log('(82 강한/약한 따로 학습 오류: ' + String((e && e.message) || e).slice(0, 80) + ')'); }      // 강한/약한 신호 따로 학습한 점수
    const byMap = (mp, minN) => wrap(mBase, (a, ym) => (hot(a, ym, minN) ? [...a].sort((x, y) => (mp.get(key(y)) ?? y.s) - (mp.get(key(x)) ?? x.s)) : a));
    if (MS) { add(S('모델'), '강한 달 신호만으로 학습한 점수 · 강한 달(후보 수 상관없이)', { cand: byMap(MS, 1), o: oK }); add(S('모델'), '강한 달 신호만으로 학습한 점수 · 강한 달·후보 10개 이상', { cand: byMap(MS, 10), o: oK }); }
    if (MP) { add(S('모델'), '강한/약한 따로 학습한 점수 · 강한 달·후보 10개 이상', { cand: byMap(MP, 10), o: oK }); add(S('모델'), '강한/약한 따로 학습한 점수 · 모든 달', { cand: wrap(mBase, a => [...a].sort((x, y) => (MP.get(key(y)) ?? y.s) - (MP.get(key(x)) ?? x.s))), o: oK }); }
    posts.push(() => post12('82-', '82 강한 달에 지수보다 센 종목 고르기'));
    posts.push(() => safe('82 지표별', () => {                                  // 후보 전부 100만원씩 사서 그달 안 순위(상위 25% vs 하위 25%)별로 지수 대비 초과를 비교
      const opt = { ...simOpt(rule10, oK), cand: candOf(mBase), log: true, perFixed: 1e6 }, fd = !!opt.firstDay;
      const sm = simulate(ym => candOf(mBase)(ym), 100000, C1, opt, 0), tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm && t.sellYm);
      const rows = [];
      for (const t of tr) {
        const b = mi(t.buyYm), s0 = mi(t.sellYm), ym = ymOf(fd ? b - 1 : b), a = candOf(mBase)(ym), e = a.find(z => z.r.y === t.y); if (!e) continue;
        const key2 = isKR(t.y) ? 'ks' : 'sp', p0 = idxAt(key2, b - 1), p1 = idxAt(key2, s0); if (!(p0 > 0 && p1 > 0)) continue;
        rows.push({ e, a, ym, ret: t.ret, ex: t.ret - (p1 / p0 - 1), hot: a.length >= 10 && strongM(a[0].cj) });
      }
      const grp = (nm2, pick) => {
        log(''); log(`## 82 지표별 — ${nm2} (후보 전부 100만원씩, 그달 후보 안 순위로 상위 25% vs 하위 25%, 지수 대비 초과 = 거래 수익 − 같은 기간 지수)`);
        const R = rows.filter(pick); log(`거래 ${R.length}건 · 평균 수익 ${pc(R.reduce((a, r) => a + r.ret, 0) / (R.length || 1))} · 평균 초과 ${pc(R.reduce((a, r) => a + r.ex, 0) / (R.length || 1))}`);
        log('지표               상위25% 거래  평균 수익  평균 초과   하위25% 거래  평균 수익  평균 초과   초과 차이(상위−하위)');
        const out = [];
        for (const f of FEATS) {
          const top = [], bot = [];
          const byA = new Map(); R.forEach(r => { (byA.get(r.ym) || byA.set(r.ym, []).get(r.ym)).push(r); });
          byA.forEach(list => { const a = list[0].a.filter(e => xv(e.r, f) != null); if (a.length < 8) return; const rk = new Map(); [...a].sort((x, y) => xv(x.r, f) - xv(y.r, f)).forEach((e, i) => rk.set(e, i / (a.length - 1))); list.forEach(r => { const q = rk.get(r.e); if (q == null) return; if (q >= 0.75) top.push(r); else if (q <= 0.25) bot.push(r); }); });
          const m = (arr, k) => arr.length ? arr.reduce((a, r) => a + r[k], 0) / arr.length : NaN;
          out.push({ f, nt: top.length, rt: m(top, 'ret'), et: m(top, 'ex'), nb: bot.length, rb: m(bot, 'ret'), eb: m(bot, 'ex') });
        }
        out.sort((x, y) => Math.abs(y.et - y.eb) - Math.abs(x.et - x.eb)).forEach(o => log(`${o.f.padEnd(16)} ${String(o.nt).padStart(8)}  ${pc(o.rt).padStart(9)}  ${pc(o.et).padStart(9)}   ${String(o.nb).padStart(9)}  ${pc(o.rb).padStart(9)}  ${pc(o.eb).padStart(9)}   ${pc(o.et - o.eb).padStart(10)}`));
      };
      grp('강한 달 · 후보 10개 이상', r => r.hot); grp('그 밖의 달(약한 달 또는 후보 10개 미만)', r => !r.hot);
      log('※ 상위·하위 25%는 같은 달 후보 안에서의 순위(후보 8개 미만인 달은 뺌). 초과 차이가 크고 두 구간(강한 달/그 밖)에서 방향이 같을 때만 의미가 있음. 위 시뮬레이션 표(82-)에서 앞쪽·뒤쪽 모두 기준보다 나은지도 함께 봐야 함.');
    }));
  }

  if (on(83)) {                                                                // ═════ 묶음 83: 후보 추적 — 특정 종목이 특정 달 후보에서 왜 빠졌는지 단계별로 확인(2026-12-07 신풍제약 2020-03). 환경 변수 TRACE="종목:YYYYMM,..." 로 바꿀 수 있음
    posts.push(() => safe('83 후보 추적', () => {
      const FL = require('./flow').load(DATA), items = (process.env.TRACE || '019170.KS:202003,019170.KS:202004').split(',').map(x => x.trim()).filter(Boolean);
      log(''); log('## 83 후보 추적 — 이벤트(종목 범위·월봉) → 점수 → 후보 풀(확인 매수 조건) → 수급 규칙 순서로 어디서 빠지는지');
      items.forEach(item => {
        const [y, ymS] = item.split(':'), ym = +ymS, k = mi(ym), code = y.slice(0, 6), kr = /\.(KS|KQ)$/.test(y);
        log(''); log(`### ${y} · 확인 달 ${ym}`);
        const ev = ALL.filter(r => r.y === y && mi(r.ym) >= k - 24 && mi(r.ym) <= k).map(r => r.ym);
        log(`  1. 돌파 이벤트(최근 24개월): ${ev.length ? [...new Set(ev)].join(' ') : '없음 → 종목 범위(시총 근사 상위)·월봉 단계에서 이미 빠짐'}`);
        const sc = []; scored[kA].forEach(a => a.forEach(e => { if (e.r.y === y && mi(e.r.ym) >= k - 24 && mi(e.r.ym) <= k) sc.push(`${e.r.ym}(점수 ${(+e.s).toFixed(4)})`); }));
        log(`  2. 점수가 있는 이벤트: ${sc.length ? sc.join(' ') : '없음 → 학습 자료 부족 등으로 점수가 안 매겨짐'}`);
        const pool0 = candOf(mFree)(ym), me = pool0.find(e => e.r.y === y);
        log(`  3. 후보 풀(돌파 후 +10%·정배열 처음 충족, 수급 거르기 전) ${ym}: ${me ? `있음(돌파 ${me.sym}, 점수 ${(+me.s).toFixed(4)}, 후보 ${pool0.length}개 중 ${pool0.indexOf(me) + 1}위)` : `없음(그달 후보 ${pool0.length}개 중 이 종목 없음)`}`);
        if (kr) {
          [k - 1, k, k + 1].forEach(q => { const m = ymOf(q), pr = FL.pair(code, m), sm = FL.same(code, m); log(`  4. 수급 ${m}: 자료 ${FL.src(m) || '없음'} · ${pr ? `외국인 ${Math.round(pr[0] / 1e6)}백만 · 기관 ${Math.round(pr[1] / 1e6)}백만` : '이 종목 값 없음'} → ${sm === true ? '같은 방향(제외됨)' : sm === false ? '엇갈림(통과)' : '판단 불가(그대로 삼)'}`); });
        } else log('  4. 수급 규칙: 한국 종목만 적용(해당 없음)');
      });
      log(''); log('※ 판정: 1에서 없음 = 종목 범위 문제(시총 근사 순위·자료), 2에서 없음 = 점수 문제, 3에서 없음 = 확인 매수 조건 문제, 4가 제외됨 = 수급 규칙으로 빠짐. 장부(일지)와 같은 규칙이지만 후보 풀은 시험용 계산이라 장부와 미세하게 다를 수 있음.');
    }));
  }

  if (posts.length) AD8.ad9post = () => posts.forEach(f => f());


  function post11() {                                                          // 11 묶음: 해마다 기준을 이긴 횟수·3구간 연평균
    const base = V[0], yrs = YEARS_ALL.filter(y => y < 2026), n = yrs.length;
    log(''); log(`## 11 일관성 점검 — 해마다 기준(A)보다 높았던 해 수(${yrs[0]}~${yrs[n - 1]} ${n}년, 2026은 진행 중이라 뺌) · 3구간 연평균`);
    log('방식                                                         이긴 해   2012~16   2017~21   2022~26   전체    낙폭');
    const seg = (v, a, b) => pc(cagrOver(v.full.yearly, YEARS_ALL.filter(y => y >= a && y <= b)));
    V.forEach(v => { if (!v.full || !v.full.yearly) return; const w = yrs.filter(y => (v.full.yearly[y] ?? 0) > (base.full.yearly[y] ?? 0)).length;
      log(`${v.name.slice(0, 50).padEnd(50)} ${String(v === base ? '-' : w + '/' + n).padStart(7)}  ${seg(v, 2012, 2016).padStart(8)}  ${seg(v, 2017, 2021).padStart(8)}  ${seg(v, 2022, 2026).padStart(8)}  ${pc(v.full.cagr).padStart(7)}  ${pc(v.full.mdd).padStart(7)}`); });
  }


  function post12(prefix = '12-', title = '12 판매 기준 이평 파고들기') {                                                          // 12 묶음: 거래 통계(횟수·보유 기간·승률) · 해마다 이긴 해 · 3구간 · 3·5년 창 분포
    const mine = V.filter((v, i) => i === 0 || String(v.sec).startsWith(prefix)), base = V[0], yrs = YEARS_ALL.filter(y => y < 2026), n = yrs.length;
    const runLog = v => simulate(ym => v.cand(ym).slice(0, 4), 4, v.C || C1, { ...simOpt(v.rule, v.o || {}), cand: v.cand, log: true }, v.dep != null ? v.dep : DEP);
    log(''); log(`## ${title} — 거래 통계 (전체 기간, 월 100만원)`);
    log('방식                                                       거래 수  평균 보유(월)  이긴 거래  평균 수익  중앙값    연평균');
    const stats = [];
    mine.forEach(v => { safe('12 통계', () => {
      const sm = runLog(v), tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm && t.sellYm);
      const hold = tr.map(t => mi(t.sellYm) - mi(t.buyYm)), rets = tr.map(t => t.ret), arr = sm.rets.filter(x => !x.partial).map(x => x.r);
      stats.push({ v, arr });
      log(`${v.name.slice(0, 50).padEnd(50)} ${String(tr.length).padStart(7)}  ${mean(hold).toFixed(1).padStart(11)}  ${(rets.filter(x => x > 0).length / rets.length * 100).toFixed(0).padStart(7)}%  ${pc(mean(rets)).padStart(8)}  ${pc(pctl(rets, 0.5)).padStart(7)}  ${pc(cagrOf(arr)).padStart(7)}`);
    }); });
    log(''); log(`## ${title} 해마다 기준(A)보다 높았던 해 수(${yrs[0]}~${yrs[n - 1]} ${n}년) · 3구간 연평균`);
    log('방식                                                         이긴 해   2012~16   2017~21   2022~26   전체    낙폭');
    const seg = (v, a, b) => pc(cagrOver(v.full.yearly, YEARS_ALL.filter(y => y >= a && y <= b)));
    mine.forEach(v => { if (!v.full || !v.full.yearly) return; const w = yrs.filter(y => (v.full.yearly[y] ?? 0) > (base.full.yearly[y] ?? 0)).length;
      log(`${v.name.slice(0, 50).padEnd(50)} ${String(v === base ? '-' : w + '/' + n).padStart(7)}  ${seg(v, 2012, 2016).padStart(8)}  ${seg(v, 2017, 2021).padStart(8)}  ${seg(v, 2022, 2026).padStart(8)}  ${pc(v.full.cagr).padStart(7)}  ${pc(v.full.mdd).padStart(7)}`); });
    log(''); log(`## ${title} 어느 달에 시작해도? — 3·5년 창 연평균(최소 · 10% · 중앙, 월 수익률 창 기준; 기준 + 연평균 높은 8개)`);
    const pickW = prefix === '13-' ? [stats[0], ...stats.filter(x => /^한국 [567]이평 · 미국 10이평$|^5이평 · 12묶음|^한국 5이평\(미국 10이평\) \+ 남는 현금 S&P500$/.test(x.v.name))] : prefix === '12-' ? stats.filter(x => x.v === base || /^판매 기준 (3|5|7|9)이평|^5이평 · 유예 2달\+금리$|^5이평 \+ 남는 현금/.test(x.v.name)).slice(0, 8) : [stats[0], ...stats.slice(1).sort((a, b) => (b.v.full.cagr || -9) - (a.v.full.cagr || -9)).slice(0, 8)].filter(Boolean);
    pickW.forEach(({ v, arr }) => {
      [36, 60].forEach(L => { const a = []; for (let i = 0; i + L <= arr.length; i++) a.push(cagrOf(arr.slice(i, i + L))); if (a.length) log(`${v.name.slice(0, 42).padEnd(42)} ${L / 12}년 창 ${a.length}개: 최소 ${pc(Math.min(...a))} · 10% ${pc(pctl(a, 0.1))} · 중앙 ${pc(pctl(a, 0.5))} · 0% 미만 ${(a.filter(x => x < 0).length / a.length * 100).toFixed(0)}%`); });
    });
  }

  // ─────────────── 묶음 9·2 보고용 도구
  const baseSim = (extra = {}) => { const v = V[0], o = simOpt(v.rule, v.o || {}); return simulate(ym => v.cand(ym).slice(0, 4), 4, C1, { ...o, cand: v.cand, log: true, ...extra }); };
  const twr = a => a.reduce((p, x) => p * (1 + x), 1);
  const cagrOf = a => Math.pow(twr(a), 12 / a.length) - 1;
  const mddOf = a => { let idx = 1, pk = 1, dd = 0; a.forEach(x => { idx *= 1 + x; pk = Math.max(pk, idx); dd = Math.min(dd, idx / pk - 1); }); return dd; };
  const underwater = a => { let idx = 1, pk = 1, cur = 0, mx = 0; a.forEach(x => { idx *= 1 + x; if (idx >= pk) { pk = idx; cur = 0; } else { cur++; mx = Math.max(mx, cur); } }); return mx; };
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const distLine = (nm, a, f) => log(`${nm.padEnd(38)} 최소 ${f(Math.min(...a))} · 10% ${f(pctl(a, 0.1))} · 중앙 ${f(pctl(a, 0.5))} · 90% ${f(pctl(a, 0.9))} · 최대 ${f(Math.max(...a))}`);
  const safe = (nm, f) => { try { f(); } catch (e) { log(`(${nm} 오류: ${String((e && e.message) || e).slice(0, 80)})`); } };

  function post9() {
    const sm = baseSim(), rets = sm.rets.filter(x => !x.partial), arr = rets.map(x => x.r);
    log(''); log(`## 9 검증 — 기준 규칙의 월 수익률 ${arr.length}개월(전체 연평균 ${pc(cagrOf(arr))}, 최대 낙폭 ${pc(mddOf(arr))}, 최장 물속 ${underwater(arr)}개월)`);
    safe('94·95 시작 시점·기간별 분포', () => {
      log('[94·95] 어느 달에 시작해도 N년 뒤 연평균은? (기준 규칙의 월 수익률을 N년 창으로 잘라 본 분포, 시작 달만 다름)');
      [36, 60, 120].forEach(L => { const a = []; for (let i = 0; i + L <= arr.length; i++) a.push(cagrOf(arr.slice(i, i + L))); if (a.length) { distLine(`${L / 12}년 창(${a.length}개)`, a, pc); log(`${''.padEnd(38)} 연평균이 0% 미만인 창 ${(a.filter(x => x < 0).length / a.length * 100).toFixed(0)}% · 10% 미만 ${(a.filter(x => x < 0.1).length / a.length * 100).toFixed(0)}%`); } });
    });
    safe('97 순서 섞기', () => {
      const R = rng(7), res = [], uw = [];
      for (let t = 0; t < 10000; t++) { const b = [...arr]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } res.push(mddOf(b)); uw.push(underwater(b)); }
      log(`[97] 월 수익 순서를 1만 번 섞으면: 최대 낙폭 중앙 ${pc(pctl(res, 0.5))} · 최악 10% ${pc(pctl(res, 0.1))} · 최악 1% ${pc(pctl(res, 0.01))} / 최장 물속 중앙 ${pctl(uw, 0.5)}개월 · 90% ${pctl(uw, 0.9)}개월 · 실제 ${pc(mddOf(arr))} · ${underwater(arr)}개월`);
    });
    safe('98 신뢰구간', () => {
      const R = rng(11), res = [], B = 12, nb = Math.ceil(arr.length / B);
      for (let t = 0; t < 5000; t++) { const b = []; for (let q = 0; q < nb; q++) { const s0 = Math.floor(R() * (arr.length - B + 1)); for (let i = 0; i < B; i++) b.push(arr[s0 + i]); } res.push(cagrOf(b.slice(0, arr.length))); }
      log(`[98] 12개월 덩어리로 다시 뽑은 연평균(5천 번): 5% ${pc(pctl(res, 0.05))} · 중앙 ${pc(pctl(res, 0.5))} · 95% ${pc(pctl(res, 0.95))} (실제 ${pc(cagrOf(arr))})`);
    });
    safe('99~101 시장 상태별', () => {
      const grp = (nm, test) => { const a = rets.filter(x => test(x.k) === true).map(x => x.r), b = rets.filter(x => test(x.k) === false).map(x => x.r);
        const f = x => x.length ? `${x.length}개월 · 월평균 ${pc(mean(x))} · 연환산 ${pc(Math.pow(1 + mean(x), 12) - 1)} · 이긴 달 ${(x.filter(v => v > 0).length / x.length * 100).toFixed(0)}%` : '없음';
        log(`${nm.padEnd(40)} 참: ${f(a)} | 거짓: ${f(b)}`); };
      log('[99] 시장 상태(앞달 말 기준)별 월 수익:');
      grp('S&P500이 10이평 위', k => { const v = idxBelow('sp', k - 1); return v == null ? null : !v; });
      grp('코스피가 10이평 위', k => { const v = idxBelow('ks', k - 1); return v == null ? null : !v; });
      grp('S&P500 12개월 수익률 > 0', k => { const a = idxAt('sp', k - 1), b = idxAt('sp', k - 13); return a && b ? a > b : null; });
      grp('S&P500 12개월 수익률 > +15%', k => { const a = idxAt('sp', k - 1), b = idxAt('sp', k - 13); return a && b ? a / b - 1 > 0.15 : null; });
      log('[100] 금리 상태별:'); grp('국채10년 금리 오르는 중', k => rateJ(k - 1));
      log('[101] 환율 상태별:'); grp('원화 약세(12개월 환율 상승)', k => { const a = fx(k - 1), b = fx(k - 13); return a && b ? a > b : null; });
    });
    safe('102 앞뒤 경계', () => {
      const yearly = {}; rets.forEach(x => { const Y = Math.floor(ymOf(x.k) / 100); yearly[Y] = (yearly[Y] || 1) * (1 + x.r); }); Object.keys(yearly).forEach(y => { yearly[y] -= 1; });
      log('[102] 앞·뒤 구간 경계를 바꿔 본 연평균(기준 규칙):');
      [2017, 2019, 2021].forEach(B => log(`  ~${B}년 ${pc(cagrOver(yearly, YEARS_ALL.filter(y => y <= B)))}  |  ${B + 1}년~ ${pc(cagrOver(yearly, YEARS_ALL.filter(y => y > B)))}`));
    });
    safe('103 상위 거래 몫', () => {
      const led = sm.ledger, byY = {};
      led.forEach((m, ym) => (m.sells || []).forEach(s => { const Y = Math.floor(ym / 100), p = s.amt - s.basis; (byY[Y] = byY[Y] || []).push(p); }));
      log('[103] 연도별 실현 이익에서 상위 3거래가 차지하는 몫(이익 낸 거래들 합 대비, 제거가 아니라 몫만):');
      Object.keys(byY).sort().forEach(Y => { const g = byY[Y].filter(x => x > 0).sort((a, b) => b - a), tot = g.reduce((a, b) => a + b, 0); if (tot > 0) log(`  ${Y}  이익 거래 ${g.length}건 · 상위 3거래 몫 ${(g.slice(0, 3).reduce((a, b) => a + b, 0) / tot * 100).toFixed(0)}%`); });
      const all = Object.values(byY).flat().filter(x => x > 0).sort((a, b) => b - a), T = all.reduce((a, b) => a + b, 0);
      log(`  전체  이익 거래 ${all.length}건 · 상위 3거래 ${(all.slice(0, 3).reduce((a, b) => a + b, 0) / T * 100).toFixed(0)}% · 상위 10거래 ${(all.slice(0, 10).reduce((a, b) => a + b, 0) / T * 100).toFixed(0)}% · 상위 10%(${Math.ceil(all.length / 10)}건) ${(all.slice(0, Math.ceil(all.length / 10)).reduce((a, b) => a + b, 0) / T * 100).toFixed(0)}%`);
    });
    safe('104 회복 기간', () => {
      const eq = []; let idx = 1; arr.forEach(x => { idx *= 1 + x; eq.push(idx); });
      let worst = 0, ws = 0, we = 0, pkI = 0;
      eq.forEach((v, i) => { if (v >= eq[pkI]) pkI = i; const dd = v / eq[pkI] - 1; if (dd < worst) { worst = dd; ws = pkI; we = i; } });
      let rec = null; for (let i = we; i < eq.length; i++) if (eq[i] >= eq[ws]) { rec = i - ws; break; }
      log(`[104] 최대 낙폭 ${pc(worst)}: 고점 뒤 ${we - ws}개월에 바닥, 고점 회복까지 ${rec == null ? '아직 못 함' : rec + '개월(고점 기준)'}`);
    });
    safe('96 점수 재학습 흔들림', () => {
      const res = [];
      for (let sd = 1; sd <= 10; sd++) {
        const m2 = rescore({ subsample: { seed: sd, frac: 0.85 } }), old = scored[kA]; scored[kA] = m2; let pm; try { pm = mk({ ck: 'jit' + sd }); } finally { scored[kA] = old; }
        const o = simOpt(rule10, {}), cd = candOf(pm); res.push(summ(simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o, cand: cd })).cagr);
      }
      log(`[96] 점수를 학습 자료 85%만 무작위로 써서 10번 다시 학습(같은 규칙): 연평균 최소 ${pc(Math.min(...res))} · 중앙 ${pc(pctl(res, 0.5))} · 최대 ${pc(Math.max(...res))} · 표준편차 ${pc(sdOf(res))} (기준 ${pc(cagrOf(arr))})`);
    });
    safe('25 무작위 순위', () => {
      const res = [], o = simOpt(rule10, {});
      for (let sd = 1; sd <= 100; sd++) {
        const cd = ym => { const a = [...(mBase.get(ym) || [])]; return a.map(e => [e, hash01(e.r.y + '|' + ym + '|' + sd)]).sort((x, y) => x[1] - y[1]).map(x => x[0]); };
        res.push(summ(simulate(ym => cd(ym).slice(0, 4), 4, C1, { ...o, cand: cd })).cagr);
      }
      const better = res.filter(x => x >= cagrOf(arr)).length;
      log(`[25] 같은 후보에서 순위를 무작위로 100번 섞은 연평균: 최소 ${pc(Math.min(...res))} · 10% ${pc(pctl(res, 0.1))} · 중앙 ${pc(pctl(res, 0.5))} · 90% ${pc(pctl(res, 0.9))} · 최대 ${pc(Math.max(...res))} / 점수 순(기준) ${pc(cagrOf(arr))} → 무작위 중 기준 이상 ${better}/100번`);
    });
  }

  function post10(U, members) {
    const sm = baseSim(), rets = sm.rets.filter(x => !x.partial), arr = rets.map(x => x.r), ks = rets.map(x => x.k);
    log(''); log(`## 10 다른 전략과 비교 — 기준 규칙 연평균 ${pc(cagrOf(arr))} · 낙폭 ${pc(mddOf(arr))} (같은 달 구간 ${ymOf(ks[0])}~${ymOf(ks[ks.length - 1])}, 모두 월 수익률 복리 기준)`);
    const line = (nm, a) => log(`${nm.padEnd(46)} 연평균 ${pc(cagrOf(a)).padStart(7)} · 낙폭 ${pc(mddOf(a)).padStart(7)}`);
    safe('107 지수 이평 타이밍', () => {
      [['ks', '코스피', 0.001], ['sp', 'S&P500(원화 환산)', 0.0035], ['nq', '나스닥100(원화 환산)', 0.0035]].forEach(([key, nm, cost]) => {
        const rk = k => { const a = idxAt(key, k), b = idxAt(key, k - 1); return a && b ? (key === 'ks' ? a / b : (a * fx(k)) / (b * fx(k - 1))) - 1 : 0; };
        const bh = ks.map(rk); line(`${nm} 그냥 보유`, bh);
        let pos = false; const tm = ks.map(k => { const want = idxBelow(key, k - 1) === false; let r = want ? rk(k) : 0; if (want !== pos) { r -= cost; pos = want; } return r; });
        line(`${nm}: 10이평 위면 보유·아래면 현금`, tm);
      });
    });
    safe('109 전략+지수 50:50', () => {
      const sp = ks.map(k => { const a = idxAt('sp', k), b = idxAt('sp', k - 1); return a && b ? (a * fx(k)) / (b * fx(k - 1)) - 1 : 0; });
      line('전략 50% + S&P500(원화) 50% (매월 재조정)', arr.map((x, i) => 0.5 * x + 0.5 * sp[i]));
      const kp = ks.map(k => { const a = idxAt('ks', k), b = idxAt('ks', k - 1); return a && b ? a / b - 1 : 0; });
      line('전략 50% + 코스피 50% (매월 재조정)', arr.map((x, i) => 0.5 * x + 0.5 * kp[i]));
    });
    safe('110 범위 전체 동일 비중', () => {
      const a = ks.map(k => { const m = members(k - 1), r = []; for (const s of m) { const c1 = s.cl.get(k), c0 = s.cl.get(k - 1); if (c1 > 0 && c0 > 0) r.push(c1 / c0 - 1); } return r.length ? mean(r) : 0; });
      line('시총 상위 범위 전체 종목 동일 비중(비용 없음, 생존 편향 포함)', a);
    });
    safe('111 같은 기간 무작위 종목', () => {
      const tr = (sm.trades || []).filter(t => t.ret != null && t.buyYm && t.sellYm), R = rng(5), strat = [];
      const sims = [];
      for (let it = 0; it < 200; it++) {
        const v = [];
        tr.forEach(t => {
          const kb = mi(t.buyYm), ksl = mi(t.sellYm), m = members(kb - SIG); if (!m.length) return;
          for (let q = 0; q < 8; q++) { const s = m[Math.floor(R() * m.length)], a = s.cl.get(kb), b = s.cl.get(ksl); if (a > 0 && b > 0) { v.push(b / a - 1); break; } }
        });
        sims.push(mean(v));
      }
      tr.forEach(t => { const a = t.buyPx, b = t.sellPx; if (a > 0 && b > 0) strat.push(b / a - 1); });
      log(`[111] 같은 거래 수(${tr.length})·같은 보유 기간에 무작위 종목을 샀다면 평균 거래 수익(총수익, 비용 제외) 중앙 ${pc(pctl(sims, 0.5))} (10%~90% ${pc(pctl(sims, 0.1))}~${pc(pctl(sims, 0.9))}) / 전략 거래 평균 ${pc(mean(strat))}, 중앙값 ${pc(pctl(strat, 0.5))}`);
    });
  }
}

// 그 시점 시총 상위 범위(3_build.js UNIVERSE=cap과 같은 방식: 그 달 종가 × 오늘 주식 수 근사, 코스피 330·코스닥 220·미국 550) — 10번 묶음의 단순 전략용
let UNI = null;
// 그달 시총 상위 종목 범위(코스피 330·코스닥 220·미국 550)
function universe() {
  if (UNI) return UNI;
  const ctxRaw = module.exports._ctx;
  const { fs, path, DATA, RAW, mi } = ctxRaw;
  const list = JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'), 'utf8')), CAPN = { KOSPI: 330, KOSDAQ: 220, US: 550 };
  const syms = [], byKey = new Map();
  for (const s of list) {
    if (!(s.cap > 0)) continue;
    let arr; try { arr = JSON.parse(fs.readFileSync(path.join(RAW, s.y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json'))); } catch (e) { continue; }
    const cl = new Map(); let last = 0; arr.forEach(b => { if (b[4] > 0) { cl.set(mi(b[0]), b[4]); last = b[4]; } });
    if (!last) continue;
    const grp = s.mk === 'US' ? 'US' : s.mk, o = { y: s.y, grp, cap: s.cap, cl, last, etf: s.type === 'etf' };
    syms.push(o);
    cl.forEach((cv, k) => { const key = k + '|' + grp; (byKey.get(key) || byKey.set(key, []).get(key)).push(s.cap * cv / last); });
  }
  const th = new Map(); byKey.forEach((a, key) => { const N = CAPN[key.split('|')[1]]; if (N) { a.sort((x, y) => y - x); th.set(key, a[Math.min(N, a.length) - 1]); } });
  UNI = { syms, th, members: k => syms.filter(s => { const cv = s.cl.get(k), t = th.get(k + '|' + s.grp); return cv > 0 && t !== undefined && s.cap * cv / s.last >= t; }) };
  return UNI;
}

module.exports = { build: (c, which) => { module.exports._ctx = c; return build(c, which); } };
