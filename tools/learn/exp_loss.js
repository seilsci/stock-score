'use strict';
// exp_loss.js — 크게 잃는 것을 줄이는 시험 111~119(코드 307~315)와, 시험 110도 같이 쓰는 '사이트 장부와 같은 규칙' 틀
// ROLE : ad9.js가 부름. site(T) = 사이트 장부(7_backtest.js 매매일지)와 같은 규칙으로 돌리기·낙폭·글자 맞추기, loss(T, 코드, safe) = 시험 하나(조건 목록 → 돌리기 → 표·판정 → loss_<코드>.json)
// RULES: 규칙은 그달 월말까지 아는 값만 씀 · 사이트와 매매 규칙은 안 바꿈(시험만) · 판정 기준 PASS는 결과를 보기 전에 정한 것이라 결과를 보고 고치지 않음(notes/15) · 묶음마다 반대·무작위 대조를 같이 돌려 우연히 통과하는 비율을 봄
// FLOW : 지금 방식 → 조건마다 simulate(첫 1년은 지금 방식 그대로) → 표 → 기준을 넘은 것만 종목 절반 되풀이 → json / 118 = json을 모아 앞에서 고르고 뒤에서 확인·합치기 / 119 = 통과한 규칙을 옛 미국 자료(1995~)로
// 규칙 하나 = { id, nm, 자리… }. 자리(모두 선택): keep(k,st) 현금으로 남길 비율 · cap(e) 그 종목 한도(원) · mul(r,k,st) 몫의 배수 · ok(r,k,holds,st) 살지 · slots(k,list,st) 종목 수 · block(k,st) 그달 쉼 · exit(h,k,x) 판매 까닭
//   · grace(h,k,ctx) 유예 달 수 · after(k,a) 남은 돈 쓰기 · cand(list,k) 후보 순서 · ret(k) 노는 현금의 그달 수익률 · post(rets) 월 수익률에 덧셈 · sleeves [규칙…] 통장 나누기 · o simulate 선택지 그대로 · mk(씨앗) 무작위 · need() 자료가 있는지 · ctl 대조
//   st.L = 이번 달 계좌, st.H = 월 → 계좌(7_backtest.js simulate의 opt.live 설명)

const crypto = require('crypto');
const TEST = {
  307: [111, '큰돈이 한꺼번에 들어가는 달 줄이기'], 308: [112, '잃을 돈을 먼저 정해 살 금액 맞추기'], 309: [113, '위험할 때만 판매를 조이기'], 310: [114, '계좌가 잃고 있을 때 줄이기'],
  311: [115, '시장 경보가 켜지면 줄이기'], 312: [116, '손실을 막는 짝(인버스·채권·금·통장 나누기)'], 313: [117, '위험이 낮은 종목 고르기'], 314: [118, '통과한 규칙 모아 고르기·합치기'], 315: [119, '옛 미국 자료(닷컴 붕괴 포함)로 다시'],
};
const PASS = { dd: 0.03, d10: 0.01, cagr: 0.015, half: 0.7, mix: 0.02 };      // ① 최대 낙폭 3%p 이상 줄어듦 ② 2010년부터의 낙폭이 1%p 넘게 커지지 않음 ③ 연평균 손해 1.5%p 이내 ④ 종목 절반 되풀이의 70% 이상에서 낙폭이 줄어듦 ⑤ 같은 연평균이 되게 현금만 섞은 것보다 낙폭이 2%p 이상 작음

// ── 월 수익률 목록 rets = [{ k, r, partial }] 셈
const monthsOf = rets => rets.reduce((t, x) => t + (x.partial ? Math.min(1, new Date().getDate() / 30) : 1), 0);      // 진행 중인 달은 날짜만큼만(7_backtest.js summ과 같게)
const cagr = rets => (rets.length ? Math.pow(rets.reduce((p, x) => p * (1 + x.r), 1), 12 / monthsOf(rets)) - 1 : 0);
const mddOf = rets => { let x = 1, pk = 1, d = 0; for (const a of rets) { x *= 1 + a.r; pk = Math.max(pk, x); d = Math.min(d, x / pk - 1); } return d; };
const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// ═════ 사이트 장부와 같은 규칙으로 돌리는 틀(시험 110~119)
function site(T) {
  const { simulate, simOpt, C1, DEP, ymOf, px, ma10, maAtN, isKR, KR6, rule10, mBase, hash01, DATA, pc, fs, path } = T;
  const FLOW = require('./flow').load(DATA), memo = f => { const M = new Map(); return ym => { let v = M.get(ym); if (v === undefined) M.set(ym, v = f(ym)); return v; }; };
  const cand = memo(ym => (mBase.get(ym) || []).filter(e => {                  // 장부와 같은 거르기: 확인 달 종가가 이미 10이평의 2배 이상 · 한국은 6이평 아래 · 한국은 외국인·기관이 같은 방향
    const o = px(e.r.y), p = o.m.get(e.cj), m10 = ma10(o, e.cj);
    return !(m10 && p >= 2 * m10) && !(isKR(e.r.y) && (p < maAtN(o, e.cj, 6) || FLOW.same(e.r.y.slice(0, 6), ym) === true));
  }));
  const S = {
    cand, now: cand,                                                          // now = 지금 도는 시뮬레이션이 보는 후보(절반만 남긴 되풀이면 그 절반)
    half: b => e => hash01(e.r.y + '|' + b) < 0.5,
    run: (opts = {}, keep, dep = DEP) => {                                      // keep: 남길 후보, opts.candMap(list, ym): 후보 순서 바꾸기
      const a = keep ? memo(ym => cand(ym).filter(keep)) : cand, c = opts.candMap ? memo(ym => opts.candMap(a(ym), ym)) : a; S.now = a;
      return simulate(ym => c(ym).slice(0, 4), 4, C1, { ...simOpt(rule10, { exitMaFn: KR6, firstDay: false }), ...opts, cand: c }, dep);
    },
    ddOf: (rets, a, b, from = 0) => {                                           // a~b달 가운데 최고점보다 가장 많이 내려간 값과 그 달(from: 최고점을 그 달부터 다시 셈). 자료가 없는 기간이면 null
      let idx = 1, pk = 1, out = null;
      for (const { k, r } of rets) { const ym = ymOf(k); if (ym < from) continue; idx *= 1 + r; pk = Math.max(pk, idx); const v = idx / pk - 1; if (ym >= a && ym <= b && (!out || v < out.v)) out = { v, ym }; }
      return out;
    },
    pad: (t, n) => t + ' '.repeat(Math.max(1, n - [...t].reduce((q, ch) => q + (ch >= '가' && ch <= '힣' ? 2 : 1), 0))),
    dash: ym => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}`,
    dd: x => (x ? pc(x.v) : '-'), ddYm: x => (x ? `${pc(x.v)}(${S.dash(x.ym)})` : '-'), pp: x => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%p',
    check: L => {                                                             // L = [[ym, 장부]…]가 사이트 장부(result/ledger.json)와 같은지 한 줄. 고정 구매(pins.json, 실제로 산 종목)를 쓰는 달부터는 규칙과 달라 견주지 않음
      const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'result', 'ledger.json'), 'utf8')).months, pin = Math.min(...Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, 'pins.json'), 'utf8'))).map(Number));
      const both = L.filter(([ym]) => J[ym] && ym < pin), bad = both.find(([ym, m]) => Math.round(m.cash) !== J[ym].cash || Math.round(m.holdVal) !== J[ym].holdVal), end = both[both.length - 1], tot = m => m.cash + m.holdVal;
      return '지금 방식이 사이트 장부와 같은지: ' + (!both.length ? '견줄 달이 없음' : !bad ? `${both.length}달 모두 같음` : `${S.dash(bad[0])}부터 다름(${S.dash(end[0])} 자산 차이 ${pc(tot(end[1]) / tot(J[end[0]]) - 1)})`);
    },
  };
  return S;
}

// ═════ 시험 111~119
function loss(T, code, safe) {
  const { C1, DEP, mi, ymOf, px, fx, maAtN, isKR, KR6, hash01, MACRO, BENCH, atrK, sicG, pc, log, fs, path, DATA } = T;
  const [no, title] = TEST[code], S = site(T), { pad, dash, pp } = S, R = +process.env.RLOSS || 20, OLD = code === 315;
  const DIR = process.env.LOSS_DIR || (OLD ? path.join(__dirname, 'data') : DATA), fileOf = c => path.join(DIR, `loss_${c}.json`);      // 119는 자료 폴더가 data_1990이라 앞 시험의 결과는 data에서 읽음
  const REV = crypto.createHash('md5').update(fs.readFileSync(__filename, 'utf8').replace(/\r/g, '')).digest('hex').slice(0, 8);          // 이 파일이 바뀐 뒤의 옛 결과를 섞지 않게
  const num = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v), kOf = r => mi(r.ym);

  // ── 자료: 시세·지수·환율·거시(모두 k달 월말에 아는 값)
  const cl = (y, k) => px(y).m.get(k), ret1 = (y, k) => { const a = cl(y, k), b = cl(y, k - 1); return a > 0 && b > 0 ? a / b - 1 : null; };
  const cache = f => { const M = new Map(); return (y, k) => { const q = y + '|' + k; let v = M.get(q); if (v === undefined) M.set(q, v = f(y, k)); return v; }; };
  const ix = cache((key, k) => (BENCH[key] || {})[ymOf(k)] || cl({ ks: '^KS11', sp: '^GSPC', nq: '^IXIC' }[key.slice(0, 2)], k) || null);
  const ixMa = cache((key, k0) => { const [k, n] = String(k0).split('/').map(Number); let s = 0; for (let j = 0; j < n; j++) { const v = ix(key, k - j); if (!v) return null; s += v; } return s / n; });
  const ixUnder = (key, k, n) => { const a = ix(key, k), m = ixMa(key, `${k}/${n}`); return !!(a && m && a < m); };                     // 지수가 n이평 아래
  const ixRet = (key, k, n = 1) => { const a = ix(key, k), b = ix(key, k - n); return a && b ? a / b - 1 : null; };
  const ixHigh = cache((key, k) => { let h = 0; for (let j = 0; j < 12; j++) h = Math.max(h, ix(key, k - j) || 0); return h ? ix(key, k) / h - 1 : null; });      // 지난 12달 월말 최고점 대비
  const mk = y => (isKR(y) ? 'ks' : 'sp'), hasKR = T.ALL.some(r => isKR(r.y)), MKT = hasKR ? ['ks', 'sp'] : ['sp'];
  const macro = (f, k) => num((MACRO[ymOf(k)] || {})[f]), macroUp = (f, k) => { const a = []; for (let j = 0; j < 12; j++) { const v = macro(f, k - j); if (v == null) return false; a.push(v); } return a[0] > avg(a) + 1e-9; };      // 지난 12달 평균보다 큼
  const rfY = k => { const v = hasKR ? macro('kr_rate', k) : macro('ff', k); return v == null ? 0 : Math.max(0, v - 0.3) / 100 * 0.846; };      // 노는 현금 이자(연): 그때 단기금리 − 0.3%p, 세금 15.4%를 뺀 것. 지금 방식에도 똑같이 붙임
  const rfM = k => rfY(k) / 12;

  // ── 종목 위험 재기
  const line = cache((y, k) => maAtN(px(y), k, isKR(y) ? 6 : 10));             // 판매선(한국 6이평·미국 10이평)
  const dist = cache((y, k) => { const p = cl(y, k), m = line(y, k); return p > 0 && m > 0 ? Math.max(0.01, 1 - m / p) : null; });      // 판매선까지 내려가면 잃는 비율
  const atrP = cache((y, k) => { const p = cl(y, k), a = atrK(px(y), k); return p > 0 && a > 0 ? a / p : null; });
  const worst = cache((y, k) => { let w = 0, n = 0; for (let j = 0; j < 36; j++) { const r = ret1(y, k - j); if (r != null) { w = Math.min(w, r); n++; } } return n >= 24 ? -w : null; });      // 지난 3년 가장 나쁜 달(양수)
  const dd24 = cache((y, k) => { let pk = 0, d = 0, n = 0; for (let j = 23; j >= 0; j--) { const v = cl(y, k - j); if (!(v > 0)) continue; n++; pk = Math.max(pk, v); d = Math.max(d, 1 - v / pk); } return n >= 18 ? d : null; });      // 지난 2년 최대 낙폭(양수)
  const dbeta = cache((y, k) => { let sxy = 0, sxx = 0, n = 0; for (let j = 0; j < 36; j++) { const a = ret1(y, k - j), b = ixRet(mk(y), k - j); if (a == null || !(b < 0)) continue; sxy += a * b; sxx += b * b; n++; } return n >= 8 ? sxy / sxx : null; });      // 지수가 내린 달만 본 민감도

  // ── 계좌 상태
  const valK = (h, k) => h.sh * h.last * (h.us ? fx(k) : 1), under = (h, k) => { const m = line(h.y, k); return !!(m && h.last < m); };
  const back = (st, k, n) => { const a = []; for (let j = 0; j < n; j++) { const x = st.H.get(k - j); if (!x) break; a.push(x); } return a; };      // 이번 달부터 거꾸로 n달
  const over = (st, B) => (st.L.cash > B && st.L.cash > 0 ? 1 - Math.max(0, B) / st.L.cash : 0);      // 이번 달 새로 쓰는 돈을 B원까지로 막을 때 남길 비율
  const top4 = (k, holds) => S.now(ymOf(k)).filter(e => !holds.some(h => h.y === e.r.y)).slice(0, 4);
  const lastSells = (st, k, n) => { const a = []; for (let j = 0; a.length < n; j++) { const x = st.H.get(k - j); if (!x) break; a.push(...x.sells); } return a.length >= n ? a.slice(0, n) : null; };
  const ytd = (st, k) => { const d = st.H.get(k - ((k - 1) % 12 + 1)); return d ? st.H.get(k).eq / d.eq - 1 : 0; };                     // 올해 들어 k달까지(작년 12월 말 대비)
  const spill = (k, a) => {                                                    // 남은 돈(자산의 3% 넘을 때)을 이미 가진 종목 가운데 판매선 위에 있는 것에 고르게
    if (a.cash() < 0.03 * a.st.L.asset) return; const hs = a.holds.filter(h => h.buyK !== k && !under(h, k)); let n = hs.length; for (const h of hs) { a.more(h, a.cash() / n); n--; }
  };

  // ── 규칙(하나 또는 여럿) → simulate 선택지. 첫 1년(돈을 모으기 시작하는 때)은 지금 방식 그대로
  let K0 = 0;
  const optsOf = hs => {
    const o = { live: true, cashRateFn: rfY }, on = k => k >= K0, put = (name, slot, f) => { const a = hs.map(h => h[slot]).filter(Boolean); if (a.length) o[name] = f(a); };
    put('cashKeepFn', 'keep', a => (k, st) => (on(k) ? Math.max(0, ...a.map(f => f(k, st) || 0)) : 0));
    put('capFn', 'cap', a => (r, q, p, k, st, holds) => { if (!on(k)) return undefined; const v = Math.min(...a.map(f => f({ r, k, st, holds }))); return v === Infinity ? undefined : Math.max(0, v); });
    put('mulFn', 'mul', a => (r, k, st) => { if (!on(k)) return undefined; const v = Math.min(...a.map(f => f(r, k, st))); return v < 1 ? v : undefined; });
    put('candOk', 'ok', a => (r, q, p, k, holds, st) => !on(k) || a.every(f => f(r, k, holds, st)));
    put('nFn', 'slots', a => (ym, list, st) => (on(mi(ym)) ? Math.max(...a.map(f => f(mi(ym), list, st))) : 4));
    put('buyBlock', 'block', a => (k, ym, st) => on(k) && a.some(f => f(k, st)));
    put('exitFn', 'exit', a => (h, k, x) => { if (on(k)) for (const f of a) { const q = f(h, k, x); if (q) return q; if (h.sh <= 0) return null; } return null; });
    put('graceN2', 'grace', a => (h, k, c) => { const v = on(k) ? a.map(f => f(h, k, c)).filter(q => q !== undefined) : []; return v.length ? Math.min(...v) : undefined; });
    put('afterBuy', 'after', a => (k, z) => { if (on(k)) a.forEach(f => f(k, z)); });
    put('candMap', 'cand', a => (list, ym) => (on(mi(ym)) ? a.reduce((l, f) => f(l, mi(ym)), list) : list));
    put('cashRetFn', 'ret', a => k => (on(k) ? a.reduce((t, f) => t + f(k), 0) : 0));
    if (o.cashRetFn) o.cashRateFn = k => (o.cashRetFn(k) ? 0 : rfY(k));          // 다른 데 넣어 둔 달엔 이자를 안 붙임
    hs.forEach(h => Object.assign(o, h.o || {}));
    return o;
  };
  const join = (sims, dep) => {                                                // 통장 여러 개를 합친 월 수익률(통장마다 같은 돈을 넣고 서로 옮기지 않음)
    const V = sims.map(() => dep); return sims[0].rets.map((x, i) => { const t0 = V.reduce((s, v) => s + v, 0); let t1 = 0; sims.forEach((s, j) => { V[j] *= 1 + s.rets[i].r; t1 += V[j]; V[j] += dep; }); return { ...x, r: t1 / t0 - 1 }; });
  };
  const exec = (v, keep) => {
    const hs = (v.all || [v]), sl = hs.map(h => h.sleeves).find(Boolean), dep = DEP / (sl ? sl.length : 1);
    let nb = 0, big = 0, cs = 0, cn = 0; const sims = (sl || [null]).map(x => { const s = S.run(optsOf(x ? [...hs, x] : hs), keep, dep); s.live.forEach(L => { nb += L.nb; big += L.sells.filter(q => q <= -0.2).length; if (L.asset > 0) { cs += L.left / L.asset; cn++; } }); return { rets: s.rets }; });
    let rets = sl ? join(sims, dep) : sims[0].rets; hs.forEach(h => { if (h.post) rets = h.post(rets); });
    return { rets, nb, big, cash: cs / Math.max(1, cn) };
  };

  // ── 재기·판정
  let BASE = null, EPS = [];
  const measure = rets => {
    let x = 1, pk = 1, uw = 0; const eq = [], m = { cagr: cagr(rets), mdd: 0, ym: 0, d08: 0, uw: 0, w12: 0 };
    rets.forEach(({ k, r }, i) => { x *= 1 + r; eq.push(x); if (x >= pk) { pk = x; uw = 0; } else m.uw = Math.max(m.uw, ++uw); const d = x / pk - 1, ym = ymOf(k); if (d < m.mdd) { m.mdd = d; m.ym = ym; } if (ym >= 200801 && ym <= 200812) m.d08 = Math.min(m.d08, d); if (i >= 12) m.w12 = Math.min(m.w12, x / eq[i - 12] - 1); });
    m.d10 = mddOf(rets.filter(a => ymOf(a.k) >= 201001)); return m;
  };
  const episodes = rets => { const out = []; let x = 1, pk = 1, a = 0, d = 0; const end = b => { if (a && d <= -0.08) out.push({ a, b, d }); a = 0; d = 0; }; rets.forEach(({ k, r }) => { x *= 1 + r; if (x >= pk) { end(k); pk = x; } else { if (!a) a = k; d = Math.min(d, x / pk - 1); } }); if (rets.length) end(rets[rets.length - 1].k); return out; };      // 지금 방식이 8% 넘게 내려갔던 구간들
  const epDiff = rets => EPS.map(e => mddOf(rets.filter(x => x.k >= e.a && x.k <= e.b)) - e.d);
  const mixDD = target => {                                                    // 지금 방식에 현금을 늘 같은 비율로 섞어 연평균을 target으로 낮췄을 때의 최대 낙폭
    if (target >= BASE.m.cagr) return BASE.m.mdd; let lo = 0, hi = 1; const at = w => BASE.rets.map(x => ({ ...x, r: w * x.r + (1 - w) * rfM(x.k) }));
    for (let i = 0; i < 30; i++) { const w = (lo + hi) / 2; if (cagr(at(w)) > target) hi = w; else lo = w; } return mddOf(at(hi));
  };
  const judge = m => { const f = []; if (m.mdd - BASE.m.mdd < PASS.dd) f.push('①'); if (m.d10 - BASE.m.d10 < -PASS.d10) f.push('②'); if (m.cagr - BASE.m.cagr < -PASS.cagr) f.push('③'); if (m.mix < PASS.mix) f.push('⑤'); return f; };
  const rowOf = (v, x) => { const m = { ...measure(x.rets), nb: x.nb, big: x.big, cash: x.cash }; m.mix = m.mdd - mixDD(m.cagr); const e = epDiff(x.rets); m.less = e.filter(q => q > 0.005).length; m.more = e.filter(q => q < -0.005).length; return { v, id: v.id, nm: v.nm, ctl: !!v.ctl, m, fail: judge(m), rets: x.rets }; };
  const HB = new Map(), halfBase = b => { if (!HB.has(b)) HB.set(b, measure(exec({}, S.half(b)).rets)); return HB.get(b); };
  const halfTest = v => { const d = [], c = []; for (let b = 1; b <= R; b++) { const a = halfBase(b), m = measure(exec(v, S.half(b)).rets); d.push(m.mdd - a.mdd); c.push(m.cagr - a.cagr); } return { n: d.filter(q => q > 0.001).length, d: median(d), c: median(c) }; };
  const runRow = v => {
    if (v.need && !v.need()) return { v, id: v.id, nm: v.nm, ctl: !!v.ctl, skip: true };
    if (!v.seeds) return rowOf(v, exec(v));
    const rs = Array.from({ length: v.seeds }, (_, i) => rowOf(v, exec({ ...v, ...v.mk(i + 1) }))), m = {}; Object.keys(rs[0].m).forEach(q => { m[q] = median(rs.map(r => r.m[q])); });      // 무작위 대조: 여러 번의 가운데 값, 통과 수는 하나씩 셈
    return { v, id: v.id, nm: `${v.nm} ×${v.seeds}`, ctl: true, m, fail: judge(m), rets: rs[0].rets, lucky: rs.filter(r => !r.fail.length).length, tries: v.seeds };
  };
  const HEAD = pad('규칙', 74) + pad('연평균', 9) + pad('차이', 9) + pad('최대 낙폭(달)', 18) + pad('차이', 9) + pad('2008년', 9) + pad('2010~', 9) + pad('나쁜 12달', 11) + pad('물린 달', 9) + pad('덜·더 잃음', 12) + pad('−20%↓', 8) + pad('현금', 7) + pad('산 횟수', 9) + pad('⑤현금 섞기보다', 16) + '못 넘은 기준';
  const show = r => {
    if (r.skip) return log(pad((r.ctl ? '(대조) ' : '') + r.nm, 74) + '자료가 없어 건너뜀'); const m = r.m, b = BASE.m, base = r.id === 'BASE';
    log(pad((r.ctl ? '(대조) ' : '') + r.nm, 74) + pad(pc(m.cagr), 9) + pad(base ? '-' : pp(m.cagr - b.cagr), 9) + pad(`${pc(m.mdd)}(${m.ym ? dash(m.ym) : '-'})`, 18) + pad(base ? '-' : pp(m.mdd - b.mdd), 9) + pad(pc(m.d08), 9) + pad(pc(m.d10), 9) + pad(pc(m.w12), 11) + pad(String(m.uw), 9) + pad(base ? '-' : `${m.less}·${m.more}`, 12) + pad(String(m.big), 8) + pad(Math.round(m.cash * 100) + '%', 7) + pad(String(m.nb), 9) + pad(base ? '-' : pp(m.mix), 16) + (base ? '' : r.fail.length ? r.fail.join('') : '①②③⑤ 넘음'));
  };
  const halves = rows => {                                                     // ①②③⑤를 넘은 것만 종목 절반 되풀이(④)로 마지막 확인
    const q = rows.filter(r => !r.skip && !r.ctl && !r.fail.length).sort((a, b) => b.m.mix - a.m.mix); if (!q.length) { log('①②③⑤를 모두 넘은 규칙 없음'); return; }
    log(`①②③⑤를 넘은 ${q.length}개 — 종목을 무작위로 절반만 남기고 ${R}번 다시(같은 절반의 지금 방식과 견줌, 가운데 값)`);
    q.forEach(r => { r.half = halfTest(r.v); r.ok = r.half.n >= PASS.half * R; log('  ' + pad(r.nm, 72) + pad(`낙폭이 줄어든 것 ${r.half.n}/${R}번`, 28) + pad(`낙폭 ${pp(r.half.d)}`, 16) + pad(`연평균 ${pp(r.half.c)}`, 18) + (r.ok ? '④ 넘음 → 통과' : '④ 못 넘음')); });
  };
  const save = rows => fs.writeFileSync(fileOf(code), JSON.stringify({ rev: REV, code, made: new Date().toISOString(), base: BASE.rets.map(x => [x.k, +x.r.toFixed(7), x.partial ? 1 : 0]), rows: rows.filter(r => !r.skip).map(r => ({ id: r.id, nm: r.nm, ctl: r.ctl, ok: !!r.ok, fail: r.fail, half: r.half, lucky: r.lucky, tries: r.tries, m: r.m, all: r.v.all ? r.v.all.map(a => a.id) : undefined, rets: r.rets.map(x => +x.r.toFixed(7)) })) }));
  const report = (rows, note) => {
    const ctl = rows.filter(r => r.ctl && !r.skip), real = rows.filter(r => !r.ctl && !r.skip), ok = real.filter(r => r.ok), luck = ctl.reduce((t, r) => t + (r.tries ? r.lucky : !r.fail.length ? 1 : 0), 0), tries = ctl.reduce((t, r) => t + (r.tries || 1), 0);
    log(`시험 ${no} 정리: 규칙 ${real.length}개 가운데 통과 ${ok.length}개${ok.length ? ' — ' + ok.map(r => r.nm).join(' / ') : ''}${tries ? ` · 대조(반대·무작위)가 ①②③⑤를 넘은 것 ${luck}/${tries}번` : ''}${note ? ' · ' + note : ''}`);
  };
  const intro = () => {
    BASE = null; const b = exec({}); BASE = { rets: b.rets, m: measure(b.rets) }; EPS = episodes(b.rets); K0 = b.rets[0].k - 1 + 12;
    const r = rowOf({ id: 'BASE', nm: '지금 방식' }, b);
    log(''); log(`## 시험 ${no} 결과 — ${title} (${dash(ymOf(b.rets[0].k - 1))}~${dash(ymOf(b.rets[b.rets.length - 1].k - 1))}, 월 ${DEP / 1e4}만원, 비용·세금·배당과 노는 현금 이자까지, 새 규칙은 ${dash(ymOf(K0))}부터)`);
    return r;
  };

  // ═════ 조건 목록
  const FAM = {
    // ── 111: 판 돈이 한꺼번에 몇 종목에 다시 들어간 달(2008-09·12, 2009-06, 2020-03 …)을 여러 방법으로 누그러뜨림
    307: () => {
      const spend = x => ({ keep: (k, st) => over(st, x * st.L.asset) }), bigSale = (st, k, q, n) => back(st, k, n).some(a => a.sold > q * a.asset), rest = (q, n) => ({ block: (k, st) => bigSale(st, k, q, n) });
      const many = (q, n) => ({ slots: (k, l, st) => (st.L.cash > q * st.L.asset ? n : 4) }), fit = x => ({ slots: (k, l, st) => Math.max(4, Math.min(12, Math.ceil(st.L.cash / (x * st.L.asset)))) });
      const vsAvg = x => ({ cap: ({ st, holds }) => (holds.length >= 5 ? x * st.L.hv / holds.length : 0.2 * st.L.asset) }), upTo = x => ({ cap: ({ st }) => x * st.L.asset });
      const lossWait = n => ({ keep: (k, st) => Math.min(1, back(st, k, n).reduce((t, a) => t + a.soldLoss, 0) / Math.max(1, st.L.cash)) });
      const split = (q, n) => ({ keep: (k, st) => Math.min(1, back(st, k, n).reduce((t, a, j) => t + (a.sold > q * a.asset ? a.sold * (1 - (j + 1) / n) : 0), 0) / Math.max(1, st.L.cash)) });
      const calm = k => MKT.every(m => !ixUnder(m, k, 5)), untilCalm = { block: (k, st) => { for (let j = 0; j < 6; j++) { const a = st.H.get(k - j); if (a && a.sold > 0.3 * a.asset) { for (let t = k - j; t <= k; t++) if (calm(t)) return false; return true; } } return false; } };
      const pR3 = () => { const a = [...BASE.live.values()]; return a.filter((x, i) => [0, 1, 2].some(j => a[i - j] && a[i - j].sold > 0.3 * a[i - j].asset)).length / a.length; };
      return [
        ...[0.15, 0.2, 0.25, 0.35, 0.5].map(x => ({ id: 'T' + x * 100, nm: `한 달에 새로 사는 돈을 모두 합쳐 자산의 ${x * 100}%까지`, ...spend(x) })),
        ...[1.5, 2, 3, 5].map(x => ({ id: 'M' + x, nm: `새로 사는 한 종목은 지금 보유 한 종목 평균의 ${x}배까지`, ...vsAvg(x) })),
        ...[[0.3, 6], [0.3, 8], [0.3, 12], [0.2, 8]].map(([q, n]) => ({ id: `N${n}-${q * 100}`, nm: `현금이 자산의 ${q * 100}%를 넘는 달만 ${n}종목까지 나눠 삼`, ...many(q, n) })),
        ...[0.05, 0.08, 0.1].map(x => ({ id: 'F' + x * 100, nm: `한 종목이 자산의 ${x * 100}%쯤 되게 종목 수를 늘림(최대 12)`, ...fit(x) })),
        { id: 'F8C', nm: '종목 수를 늘리고(8%씩, 최대 12) 그래도 한 종목은 10%까지', ...fit(0.08), ...upTo(0.1) },
        ...[0.5, 0.75, 1].map(x => ({ id: 'Q' + x * 100, nm: `최근 석 달 새로 산 돈의 합을 자산의 ${x * 100}%까지`, keep: (k, st) => over(st, x * st.L.asset - back(st, k, 3).slice(1).reduce((t, a) => t + a.bought, 0)) })),
        ...[1, 2, 3].map(n => ({ id: 'D' + n, nm: `손실로 판 돈만 ${n}달 늦게 씀`, ...lossWait(n) })),
        ...[1, 2, 3].map(n => ({ id: 'R' + n, nm: `자산의 30% 넘게 판 달부터 ${n}달은 새로 안 삼`, ...rest(0.3, n) })),
        { id: 'R1L', nm: '자산의 20% 넘게 판 달에는 새로 안 삼', ...rest(0.2, 1) },
        { id: 'RH3', nm: '자산의 30% 넘게 판 달부터 3달은 돈의 절반만 씀', keep: (k, st) => (bigSale(st, k, 0.3, 3) ? 0.5 : 0) },
        { id: 'RC', nm: '자산의 30% 넘게 판 뒤 지수가 모두 5이평 위로 올 때까지 쉼(최대 6달)', ...untilCalm },
        ...[2, 3, 6].map(n => ({ id: 'S' + n, nm: `자산의 20% 넘게 판 달의 돈만 ${n}달에 나눠 씀`, ...split(0.2, n) })),
        ...[0.1, 0.15, 0.2].map(x => ({ id: 'P' + x * 100, nm: `한 종목은 자산의 ${x * 100}%까지, 넘는 돈은 이미 가진 종목(판매선 위)에 고르게`, ...upTo(x), after: spill })),
        { id: 'PM2', nm: '한 종목은 보유 평균의 2배까지, 넘는 돈은 이미 가진 종목에 고르게', ...vsAvg(2), after: spill },
        { id: 'PS', nm: '자산의 30% 넘게 판 달은 새 종목 대신 이미 가진 종목에 고르게', cap: ({ st }) => (st.L.sold > 0.3 * st.L.asset ? 0 : Infinity), after: (k, a) => { if (a.st.L.sold > 0.3 * a.st.L.asset) spill(k, a); } },
        { id: 'XR', nm: '3달 쉼과 같은 만큼의 달을 아무 때나 쉼', ctl: true, seeds: 5, mk: sd => { const p = pR3(); return { block: k => hash01(`rest|${sd}|${Math.floor(k / 3)}`) < p }; } },
        { id: 'XN', nm: '거꾸로 — 현금이 적은 달에 8종목, 많은 달은 4종목', ctl: true, slots: (k, l, st) => (st.L.cash > 0.3 * st.L.asset ? 4 : 8) },
      ];
    },
    // ── 112: 살 금액을 '이만큼 내려가면 자산의 몇 %를 잃나'로 정함
    308: () => {
      const byRisk = (f, x) => ({ cap: ({ r, k, st }) => { const d = f(r.y, k); return d > 0 ? x * st.L.asset / d : Infinity; } });
      const heat = (st, k) => st.L.holds.reduce((t, h) => { const m = line(h.y, k); return t + (m ? valK(h, k) * Math.max(0, 1 - m / h.last) : 0); }, 0), heatC = (st, k) => st.L.holds.reduce((t, h) => { const m = line(h.y, k); return t + (m ? Math.max(0, h.basis - valK(h, k) * m / h.last) : 0); }, 0);
      const room = (x, f) => ({ keep: (k, st) => { const d = avg(top4(k, st.L.holds).map(e => dist(e.r.y, k)).filter(q => q > 0)) || 0.1; return over(st, (x * st.L.asset - f(st, k)) / d); } });
      const even = up => ({ cap: ({ r, k, st, holds }) => { const g = y => { const d = dist(y, k) || 0.1; return up ? 1 / d : d; }, a = top4(k, holds).reduce((t, e) => t + g(e.r.y), 0); return a > 0 ? st.L.cash * g(r.y) / a : Infinity; } });
      return [
        ...[0.3, 0.5, 1, 1.5, 2, 3].map(x => ({ id: 'L' + x, nm: `판매선까지 내려가도 한 종목에서 자산의 ${x}%까지만 잃게`, ...byRisk(dist, x / 100) })),
        ...[1, 2, 3, 5].map(x => ({ id: 'A' + x, nm: `월 변동폭(ATR)의 2배만큼 내려가도 한 종목에서 자산의 ${x}%까지만`, ...byRisk((y, k) => { const a = atrP(y, k); return a ? 2 * a : null; }, x / 100) })),
        ...[0.5, 1, 2, 3].map(x => ({ id: 'W' + x, nm: `지난 3년 가장 나쁜 달이 또 와도 한 종목에서 자산의 ${x}%까지만`, ...byRisk(worst, x / 100) })),
        ...[1, 2].map(x => ({ id: 'G' + x, nm: `지난 2년 최대 낙폭이 또 와도 한 종목에서 자산의 ${x}%까지만`, ...byRisk(dd24, x / 100) })),
        ...[10, 12.5, 15, 20].map(x => ({ id: 'H' + x, nm: `보유 모두가 판매선까지 내려갈 때 잃는 돈의 합을 자산의 ${x}%까지`, ...room(x / 100, heat) })),
        ...[3, 4, 5, 6].map(x => ({ id: 'C' + x, nm: `보유 모두가 판매선까지 내려갈 때 산 값보다 잃는 돈을 자산의 ${x}%까지`, ...room(x / 100, heatC) })),
        { id: 'E', nm: '네 종목이 판매선까지 내려갈 때 잃는 돈이 서로 같게 나눔', ...even(true) },
        { id: 'XE', nm: '거꾸로 — 판매선이 먼 종목에 더 많이', ctl: true, ...even(false) },
        ...[4.5, 9].map(x => ({ id: 'XF' + x, nm: `위험을 안 보고 모든 종목을 똑같이 자산의 ${x}%까지`, ctl: true, cap: ({ st }) => x / 100 * st.L.asset })),
      ];
    },
    // ── 113: 평소 판매 규칙은 그대로, 위험한 종목·위험한 때만 더 빨리
    309: () => {
      const share = (h, k, st) => valK(h, k) / st.L.asset, sick = (st, k) => st.L.items.filter(x => { const m = line(x.h.y, k); return m && x.p < m; }).reduce((t, x) => t + x.v, 0) / st.L.asset;
      const gain = (h, k) => valK(h, k) / h.basis - 1, age = (h, k) => k - h.buyK, sig = h => { const e = S.cand(ymOf(h.buyK)).find(q => q.r.y === h.y); return e ? kOf(e.r) : null; };
      const early = n => ({ exit: (h, k) => (age(h, k) === n && gain(h, k) < 0 ? `산 뒤 ${n}달` : null) }), stop = (n, x) => ({ exit: (h, k) => (age(h, k) >= 1 && age(h, k) <= n && gain(h, k) <= -x ? '초기 손절' : null) });
      const giveBack = (g, b) => ({ exit: (h, k) => { const t = h.peak / h.buyPx - 1, c = h.last / h.buyPx - 1; return t >= g && c <= t * (1 - b) ? '이익 반납' : null; } });
      return [
        ...[15, 20, 30].map(x => ({ id: 'G' + x, nm: `자산의 ${x}%를 넘는 종목만 유예 없이 판매`, grace: (h, k, c) => (share(h, k, c.st) > x / 100 ? 1 : undefined) })),
        ...[15, 20].map(x => ({ id: 'B' + x, nm: `자산의 ${x}%를 넘는 종목은 5이평 아래로 가면 바로 판매`, exit: (h, k, z) => { const m = maAtN(h.px, k, 5); return share(h, k, z.st) > x / 100 && m && h.last < m ? '큰 종목 5이평' : null; } })),
        { id: 'GL', nm: '산 값이 자산의 5%를 넘는데 손실인 종목만 유예 없이 판매', grace: (h, k, c) => (h.basis > 0.05 * c.st.L.asset && gain(h, k) < 0 ? 1 : undefined) },
        ...[10, 15, 20].map(x => ({ id: 'S' + x, nm: `판매선 아래에 있는 종목이 모두 합쳐 자산의 ${x}%를 넘으면 유예 없이 판매`, grace: (h, k, c) => (sick(c.st, k) > x / 100 ? 1 : undefined) })),
        { id: 'WG', nm: '지수가 10이평 아래일 때 산 종목만 유예 없이 판매', grace: h => (ixUnder(mk(h.y), h.buyK, 10) ? 1 : undefined) },
        { id: 'WC', nm: '지수가 10이평 아래일 때 산 종목은 산 값 아래로 가면 바로 판매', exit: (h, k) => (age(h, k) >= 1 && ixUnder(mk(h.y), h.buyK, 10) && gain(h, k) < 0 ? '약한 장 매수' : null) },
        { id: 'WM', nm: '지수가 10이평 아래인 달은 짧은 이평(한국 4·미국 7) 아래도 바로 판매', exit: (h, k) => { const m = ixUnder(mk(h.y), k, 10) ? maAtN(h.px, k, isKR(h.y) ? 4 : 7) : null; return m && h.last < m ? '약한 장 짧은 이평' : null; } },
        { id: 'GD', nm: '유예 중인데 그달 지수가 5% 넘게 내리면 유예 끝', grace: (h, k) => (ixRet(mk(h.y), k) <= -0.05 ? 1 : undefined) },
        ...[1, 2, 3].map(n => ({ id: 'E' + n, nm: `산 뒤 ${n}달째 월말에 산 값보다 아래면 판매`, ...early(n) })),
        ...[[3, 10], [3, 15], [3, 20], [6, 15]].map(([n, x]) => ({ id: `X${n}-${x}`, nm: `산 뒤 ${n}달 안에만 −${x}%면 판매`, ...stop(n, x / 100) })),
        ...[[30, 2, 1 / 2], [30, 3, 2 / 3], [50, 2, 1 / 2], [50, 3, 2 / 3]].map(([g, q, b]) => ({ id: `R${g}-${q}`, nm: `이익이 +${g}% 넘게 났던 종목이 그 이익의 ${q === 2 ? '절반' : '2/3'}을 돌려주면 판매`, ...giveBack(g / 100, b) })),
        { id: 'LB', nm: '돌파한 달의 저가 아래로 마감하면 판매', exit: (h, k) => { const s = sig(h), lo = s && h.px.lo.get(s); return lo && age(h, k) >= 1 && h.last < lo ? '돌파 달 저가' : null; } },
        { id: 'LC', nm: '산 달의 저가 아래로 마감하면 판매', exit: (h, k) => { const lo = h.px.lo.get(h.buyK); return lo && age(h, k) >= 1 && h.last < lo ? '산 달 저가' : null; } },
        ...[[0.5, '절반 판매(한 번)'], [1, '판매']].map(([fr, t]) => ({ id: 'V' + fr, nm: `월 변동폭(ATR)이 산 때의 2배로 커지면 ${t}`, exit: (h, k, x) => { const a = atrP(h.y, k), b = atrP(h.y, h.buyK); if (h._v || !(a && b && a >= 2 * b)) return null; if (fr === 1) return '변동 2배'; h._v = 1; x.part(fr, '변동 2배'); return null; } })),
        { id: 'XG', nm: '거꾸로 — 자산의 3% 아래인 작은 종목만 유예 없이', ctl: true, grace: (h, k, c) => (share(h, k, c.st) < 0.03 ? 1 : undefined) },
        { id: 'XR', nm: '아무 종목이나 5개 가운데 1개를 유예 없이', ctl: true, seeds: 5, mk: sd => ({ grace: h => (hash01(`g|${sd}|${h.y}|${h.buyK}`) < 0.2 ? 1 : undefined) }) },
      ];
    },
    // ── 114: 시장이 아니라 내 계좌가 잃고 있는지로 판단
    310: () => {
      const peakOf = (st, k, n) => Math.max(...back(st, k, n).map(a => a.eq));
      const floorT = (fl, m, n) => (st, k) => Math.max(0, Math.min(1, m * (1 - fl * peakOf(st, k, n) / st.L.eq)));      // 바닥(지난 최고의 fl배)까지 남은 폭의 m배만 주식으로
      const tipp = (fl, m, n, sell) => { const t = floorT(fl, m, n); return { keep: (k, st) => over(st, t(st, k) * st.L.asset - st.L.hv), ...(sell ? { exit: (h, k, x) => { const L = x.st.L, q = t(x.st, k); if (L.hv > (q + 0.05) * L.asset) x.part(1 - q * L.asset / L.hv, '바닥 지키기'); return null; } } : {}) }; };
      const yearBad = (st, k, x) => { for (let t = k - (k - 1) % 12; t <= k; t++) if (ytd({ H: st.H }, t) <= -x) return true; return false; };
      const lossy = (st, k, n, p) => { const a = lastSells(st, k, n); return !!(a && a.filter(q => q < 0).length >= p * n); }, dd = (x, f) => (k, st) => (st.L.dd < -x ? f : 0);
      const reserve = (x, y) => ({ keep: (k, st) => { const c = Math.max(1, st.L.cash); if (st.L.dd <= -y) return 0; if (st.L.dd > -0.05) return Math.min(1, x * st.L.asset / c); const p = st.H.get(k - 1); return Math.min(1, (p ? p.left : 0) / c); } });
      const pDH = () => { const a = [...BASE.live.values()]; return a.filter(x => x.dd < -0.1).length / a.length; };
      return [
        ...[[70, 10 / 3, 24], [75, 4, 24], [80, 5, 24], [70, 10 / 3, 999]].map(([f, m, n]) => ({ id: `P${f}-${n}`, nm: `최고 자산(${n === 24 ? '최근 2년' : '처음부터'})의 ${f}%를 바닥으로 두고 가까워질수록 주식을 줄임`, ...tipp(f / 100, m, n, true) })),
        ...[[70, 10 / 3], [75, 4]].map(([f, m]) => ({ id: `PN${f}`, nm: `최고 자산(최근 2년)의 ${f}% 바닥 — 팔지는 않고 새로 사는 돈만 줄임`, ...tipp(f / 100, m, 24, false) })),
        ...[5, 10].map(x => ({ id: 'Y' + x, nm: `올해 들어 −${x}%가 되면 그해 말까지 새로 안 삼`, block: (k, st) => yearBad(st, k, x / 100) })),
        { id: 'Y10S', nm: '올해 들어 −10%가 되면 손실 종목을 팔고 그해 말까지 새로 안 삼', block: (k, st) => yearBad(st, k, 0.1), exit: (h, k, x) => (yearBad(x.st, k, 0.1) && valK(h, k) < h.basis ? '올해 손실 한도' : null) },
        ...[[8, 1], [8, 2], [5, 1]].map(([x, n]) => ({ id: `M${x}-${n}`, nm: `한 달에 −${x}% 넘게 잃으면 ${n === 1 ? '그달은' : '그달과 다음 달은'} 새로 안 삼`, block: (k, st) => back(st, k, n).some(a => a.r <= -x / 100) })),
        ...[70, 80].map(p => ({ id: `L${p}`, nm: `최근에 판 10건 가운데 ${p / 10}건 이상이 손실이면 새로 사는 돈 절반`, keep: (k, st) => (lossy(st, k, 10, p / 100) ? 0.5 : 0) })),
        { id: 'L80X', nm: '최근에 판 10건 가운데 8건 이상이 손실이면 새로 안 삼', block: (k, st) => lossy(st, k, 10, 0.8) },
        ...[2, 3].map(n => ({ id: `C${n}`, nm: `${n}달 이어서 잃으면 새로 사는 돈 절반`, keep: (k, st) => { const a = back(st, k, n); return a.length === n && a.every(q => q.r < 0) ? 0.5 : 0; } })),
        ...[10, 15].map(x => ({ id: `DL${x}`, nm: `계좌가 최고점보다 ${x}% 넘게 내려가 있으면 손실 종목만 판매`, exit: (h, k, z) => (z.st.L.dd < -x / 100 && valK(h, k) < h.basis ? '낙폭 손실 정리' : null) })),
        ...[10, 15].map(x => ({ id: `DG${x}`, nm: `계좌가 최고점보다 ${x}% 넘게 내려가 있으면 유예 없이 판매`, grace: (h, k, c) => (c.st.L.dd < -x / 100 ? 1 : undefined) })),
        ...[10, 15].map(x => ({ id: `DH${x}`, nm: `계좌가 최고점보다 ${x}% 넘게 내려가 있으면 새로 사는 돈 절반`, keep: dd(x / 100, 0.5) })),
        ...[[10, 10], [10, 15], [20, 15]].map(([x, y]) => ({ id: `RV${x}-${y}`, nm: `최고점 근처에서 현금 ${x}%를 모아 두고 −${y}%보다 내려가면 풀어서 삼`, ...reserve(x / 100, y / 100) })),
        { id: 'XG', nm: '거꾸로 — 지난 12달 +30% 넘게 벌었으면 새로 사는 돈 절반', ctl: true, keep: (k, st) => (st.ret12 > 0.3 ? 0.5 : 0) },
        { id: 'XR', nm: '−10% 절반과 같은 만큼의 달을 아무 때나 절반', ctl: true, seeds: 5, mk: sd => { const p = pDH(); return { keep: k => (hash01(`half|${sd}|${Math.floor(k / 6)}`) < p ? 0.5 : 0) }; } },
      ];
    },
    // ── 115: 시장 경보. 쉼 = 경보인 시장의 종목은 안 사고 그 몫은 현금으로, 절반 = 그 종목은 절반만, 정리 = 쉼 + 그 시장의 손실 종목도 판매
    311: () => {
      const has = f => () => macro(f, K0 + 24) != null, krw = n => k => fx(k) / fx(k - n) - 1, fxAvg = k => { const a = []; for (let j = 0; j < 36; j++) { const v = fx(k - j); if (v > 10) a.push(v); } return a.length >= 24 ? avg(a) : null; };
      const sickN = (st, k) => { const a = st.L.items; return a.length ? a.filter(x => { const m = line(x.h.y, k); return m && x.p < m; }).length / a.length : 0; };
      const pair = (st, k) => {                                                 // 보유 종목끼리 지난 12달 월 수익률의 평균 상관(같은 비중으로 묶은 것의 분산으로 셈)
        const rs = st.L.items.map(x => { const a = []; for (let j = 0; j < 12; j++) { const r = ret1(x.h.y, k - j); if (r == null) return null; a.push(r); } return a; }).filter(Boolean), n = rs.length; if (n < 5) return 0;
        const vr = a => { const m = avg(a); return avg(a.map(x => (x - m) ** 2)); }, av = avg(rs.map(vr)), vp = vr(Array.from({ length: 12 }, (_, j) => avg(rs.map(a => a[j])))); return (vp - av / n) / (av - av / n);
      };
      const replay = (st, k) => { let w = 0; for (let j = 0; j < 36; j++) { let s = 0, q = 0; st.L.items.forEach(x => { const r = ret1(x.h.y, k - j); if (r != null) { s += x.v * r; q += x.v; } }); if (q > 0.5 * st.L.hv) w = Math.min(w, s / q); } return -w; };      // 지금 보유 그대로 지난 3년을 다시 지났다면 가장 나쁜 달
      const luck = cache((_, k) => { const a = []; for (let j = 3; j <= 8; j++) S.cand(ymOf(k - j)).slice(0, 4).forEach(e => { const p = cl(e.r.y, k - j), q = cl(e.r.y, k - j + 3); if (p > 0 && q > 0) a.push(q / p - 1); }); return a.length >= 8 ? avg(a) : 0; });      // 3~8달 전 상위 후보들의 석 달 뒤 평균 수익(모두 이미 지난 값)
      const flags = (k, y) => { const m = mk(y); return [ixUnder(m, k, 10), ixHigh(m, k) <= -0.1, macro('vix', k) >= 25, macroUp('unrate', k), krw(3)(k) >= 0.05, macroUp('hy', k)].filter(Boolean).length; };
      const A = [
        ['U', '실업률이 1년 평균보다 높음', k => macroUp('unrate', k), has('unrate')], ['UT', '실업률이 1년 평균보다 높고 지수가 10이평 아래', (k, st, y) => macroUp('unrate', k) && ixUnder(mk(y), k, 10), has('unrate')],
        ...[10, 15, 20].map(x => ['H' + x, `지수가 1년 최고점보다 ${x}% 넘게 내려옴`, (k, st, y) => ixHigh(mk(y), k) <= -x / 100]),
        ['J1', '지수가 한 달에 8% 넘게 내린 달', (k, st, y) => ixRet(mk(y), k) <= -0.08], ['J3', '지수가 한 달에 8% 넘게 내린 뒤 석 달', (k, st, y) => [0, 1, 2].some(j => ixRet(mk(y), k - j) <= -0.08)],
        ...[5, 8].map(x => ['K' + x, `원/달러가 석 달에 ${x}% 넘게 오름`, k => krw(3)(k) >= x / 100, () => hasKR]), ['KA', '원/달러가 3년 평균보다 10% 넘게 높음(미국 종목만)', (k, st, y) => { const a = fxAvg(k); return !isKR(y) && !!a && fx(k) > 1.1 * a; }, () => hasKR],
        ...[20, 30].map(x => ['S' + x, `보유 종목의 ${x}% 넘게 판매선 아래`, (k, st) => sickN(st, k) > x / 100]), ['C', '보유 종목이 한꺼번에 움직임(평균 상관 0.3 넘음)', (k, st) => pair(st, k) > 0.3],
        ...[15, 20].map(x => ['V' + x, `지금 보유로 지난 3년을 지났다면 한 달 −${x}% 넘는 달이 있음`, (k, st) => replay(st, k) >= x / 100]),
        ['B0', '요즘 후보들의 석 달 뒤 수익이 평균 마이너스', k => luck('', k) < 0], ['B3', '요즘 후보들의 석 달 뒤 수익이 평균 −3% 아래', k => luck('', k) < -0.03],
        ...[3, 4].map(n => ['F' + n, `경보 6개(이평·고점·VIX·실업률·환율·회사채) 가운데 ${n}개 넘게 켜짐`, (k, st, y) => flags(k, y) >= n, has('vix')]), ['HT', '회사채 금리차가 1년 평균보다 크고 지수가 10이평 아래', (k, st, y) => macroUp('hy', k) && ixUnder(mk(y), k, 10), has('hy')],
      ];
      const rest = al => { const free = (k, st) => top4(k, st.L.holds).filter(e => !al(k, st, e.r.y)).length; return { ok: (r, k, hs, st) => !al(k, st, r.y), slots: (k, l, st) => Math.max(1, free(k, st)), keep: (k, st) => { const n = top4(k, st.L.holds).length; return n ? 1 - free(k, st) / n : 0; } }; }, half = al => ({ mul: (r, k, st) => (al(k, st, r.y) ? 0.5 : 1) });
      const clear = al => ({ ...rest(al), exit: (h, k, x) => (al(k, x.st, h.y) && valK(h, k) < h.basis ? '경보 손실 정리' : null) }), rnd = sd => k => hash01(`al|${sd}|${Math.floor(k / 4)}`) < 0.2;
      const Q = Object.fromEntries(A.map(a => [a[0], a]));
      return [
        ...A.flatMap(([id, nm, al, need]) => [{ id: id + '-쉼', nm: `${nm} → 쉼`, need, ...rest(al) }, { id: id + '-절반', nm: `${nm} → 절반`, need, ...half(al) }]),
        ...['UT', 'H15', 'S20', 'F3'].map(q => ({ id: q + '-정리', nm: `${Q[q][1]} → 정리`, need: Q[q][3], ...clear(Q[q][2]) })),
        { id: 'XH', nm: '거꾸로 — 지수가 1년 최고점보다 10% 넘게 내려오지 않은 달에 절반', ctl: true, ...half((k, st, y) => !(ixHigh(mk(y), k) <= -0.1)) },
        { id: 'XR', nm: '다섯 달 가운데 한 달꼴로 아무 때나 쉼', ctl: true, seeds: 5, mk: sd => rest(rnd(sd)) }, { id: 'XRH', nm: '다섯 달 가운데 한 달꼴로 아무 때나 절반', ctl: true, seeds: 5, mk: sd => half(rnd(sd)) },
      ];
    },
    // ── 116: 내릴 때 버티는 것을 같이 들거나 통장을 나눔
    312: () => {
      const E = new Map(), etf = s => { if (!E.has(s)) { let m = null; for (const d of [DATA, path.join(__dirname, 'data_2003')]) { try { m = new Map(JSON.parse(fs.readFileSync(path.join(d, 'etf', s + '.json'), 'utf8')).map(r => [mi(r[0]), r[4]])); break; } catch (e) {} } E.set(s, m); } return E.get(s); };
      const has = (...ss) => () => ss.every(s => etf(s) && etf(s).get(K0 - 12) > 0), won = f => k => { const a = f(k), b = f(k - 1); return a > 0 && b > 0 ? a * fx(k) / (b * fx(k - 1)) - 1 : rfM(k); };      // 원화로 본 달 수익률, 값이 없는 달은 현금 이자
      const taxed = f => { const M = new Map(); return k => { if (!M.has(k)) { const k0 = k - (k - 1) % 12; let g = 1; for (let t = k0; t < k; t++) g *= 1 + f(t); const a = f(k), y = g * (1 + a) - 1; M.set(k, (k - 1) % 12 === 11 && y > 0 ? (1 + y * 0.846) / g - 1 : a); } return M.get(k); }; };      // 해마다 12월에 그해 이익의 15.4%를 세금으로 뺌
      const R1 = Object.fromEntries(['TLT', 'IEF', 'SHY', 'AGG', 'GLD'].map(s => [s, taxed(won(k => (etf(s) ? etf(s).get(k) : null)))])), sp = won(k => ix('sp', k));
      const weak = { ma: k => MKT.filter(m => ixUnder(m, k, 10)), dd: k => MKT.filter(m => ixHigh(m, k) <= -0.15), ut: k => (macroUp('unrate', k) ? MKT.filter(m => ixUnder(m, k, 10)) : []) };
      const inv1 = cache((m, k) => {                                              // 지수 인버스(하루 −1배)를 한 달 든 수익률: 1/(1+지수) × 변동 손실 + 이자 − 보수, 이익엔 세금 15.4%
        const key = BENCH[m + 'P'] ? m + 'P' : m, r = ixRet(key, k); if (r == null) return 0; const a = []; for (let j = 0; j < 12; j++) { const q = ixRet(key, k - j); if (q != null) a.push(q); } const mu = avg(a), v = avg(a.map(q => (q - mu) ** 2)), x = Math.exp(-v) / (1 + r) - 1 + rfM(k) / 0.846 - 0.0005; return x > 0 ? x * 0.846 : x;
      });
      const inv = w => k => { const a = w(k - 1); return a.length ? avg(a.map(m => inv1(m, k))) : 0; };                                        // 지난달 말 신호로 이번 달에 듦
      const hold = (w, x) => ({ ret: inv(w), ...(x ? { keep: k => (w(k).length ? x : 0) } : {}) });
      const beside = (w, x, all) => ({ post: rets => { let on0 = 0; return rets.map(a => { const on = a.k >= K0 && (all || w(a.k - 1).length) ? 1 : 0, r = on ? (w(a.k - 1).length ? inv(w)(a.k) : avg(MKT.map(m => inv1(m, a.k)))) : 0, c = 0.005 * x * Math.abs(on - on0); on0 = on; return { ...a, r: (1 - x * on) * a.r + x * on * r - c }; }); } });      // 자산의 x를 떼어 인버스로(드나들 때 0.5%)
      const mix = parts => ({ post: rets => rets.map(a => { if (a.k < K0) return a; const w = parts.reduce((t, p) => t + p[1], 0), o = parts.reduce((t, [f, x]) => t + x * f(a.k), 0); return { ...a, r: (1 - w) * a.r + o - 0.005 * parts.reduce((t, [f, x]) => t + x * (1 - x) * Math.abs(f(a.k) - a.r), 0) }; }) });      // 달마다 비율을 다시 맞춤(옮긴 돈의 0.5%를 비용으로)
      const trend = taxed(k => (ixUnder('sp', k - 1, 10) ? R1.IEF(k) : sp(k))), best = taxed(k => { const q = [[sp, ix('sp', k - 1) / ix('sp', k - 13)], ...['TLT', 'GLD'].map(s => { const m = etf(s); return [R1[s], m && m.get(k - 13) > 0 ? m.get(k - 1) / m.get(k - 13) : 0]; })].sort((a, b) => b[1] - a[1])[0]; return q[0](k); });
      const ex = (a, b) => (h, k) => maAtN(h.px, k, isKR(h.y) ? a : b), rf = k => rfM(k), F = (id, nm, parts, need) => ({ id, nm, need, ...mix(parts) });
      return [
        { id: 'I0', nm: '지수가 10이평 아래인 달, 노는 현금만 인버스로', ...hold(weak.ma, 0) }, { id: 'I50', nm: '지수가 10이평 아래인 달, 새로 살 돈의 절반을 인버스로', ...hold(weak.ma, 0.5) }, { id: 'I100', nm: '지수가 10이평 아래인 달, 새로 살 돈을 모두 인버스로', ...hold(weak.ma, 1) },
        { id: 'J50', nm: '지수가 1년 최고점 −15% 아래인 달, 새로 살 돈의 절반을 인버스로', ...hold(weak.dd, 0.5) }, { id: 'J100', nm: '지수가 1년 최고점 −15% 아래인 달, 새로 살 돈을 모두 인버스로', ...hold(weak.dd, 1) },
        ...[10, 20, 30].map(x => ({ id: 'O' + x, nm: `지수가 10이평 아래인 달, 자산의 ${x}%를 인버스로`, ...beside(weak.ma, x / 100) })), { id: 'OD20', nm: '지수가 1년 최고점 −15% 아래인 달, 자산의 20%를 인버스로', ...beside(weak.dd, 0.2) }, { id: 'OU20', nm: '실업률이 오르고 지수가 10이평 아래인 달, 자산의 20%를 인버스로', need: () => macro('unrate', K0 + 24) != null, ...beside(weak.ut, 0.2) },
        ...[['SHY', '미국 단기채'], ['IEF', '미국 중기채'], ['TLT', '미국 장기채'], ['AGG', '미국 종합채'], ['GLD', '금']].map(([s, t]) => F(s + '20', `자산의 20%는 늘 ${t}(${s})`, [[R1[s], 0.2]], has(s))),
        F('GLD30', '자산의 30%는 늘 금(GLD)', [[R1.GLD, 0.3]], has('GLD')), F('IEF30', '자산의 30%는 늘 미국 중기채(IEF)', [[R1.IEF, 0.3]], has('IEF')), F('GI', '자산의 10%는 금, 10%는 미국 중기채', [[R1.GLD, 0.1], [R1.IEF, 0.1]], has('GLD', 'IEF')), F('GS', '자산의 15%는 금, 15%는 미국 단기채', [[R1.GLD, 0.15], [R1.SHY, 0.15]], has('GLD', 'SHY')),
        F('GT', '자산의 10%씩 금·장기채·단기채', [[R1.GLD, 0.1], [R1.TLT, 0.1], [R1.SHY, 0.1]], has('GLD', 'TLT', 'SHY')),
        ...[20, 30, 40].map(x => F('AT' + x, `자산의 ${x}%는 따로: S&P500이 10이평 위면 S&P500, 아니면 중기채`, [[trend, x / 100]], has('IEF'))), F('AB30', '자산의 30%는 따로: S&P500·장기채·금 가운데 1년 수익이 가장 좋은 것', [[best, 0.3]], has('TLT', 'GLD')),
        { id: 'S1', nm: '통장 셋: 판매 이평을 한국 5·6·7, 미국 8·10·12로 다르게', sleeves: [{ o: { exitMaFn: ex(5, 8) } }, {}, { o: { exitMaFn: ex(7, 12) } }] }, { id: 'S2', nm: '통장 셋: 유예를 1·2·3달로 다르게', sleeves: [1, 2, 3].map(g => ({ o: { grace: g } })) },
        { id: 'S3', nm: '통장 둘: 점수 1~4위와 5~8위를 따로', sleeves: [{}, { cand: l => l.slice(4) }] }, { id: 'S4', nm: '통장 셋: 석 달에 한 번씩 번갈아 삼', sleeves: [0, 1, 2].map(i => ({ block: k => k % 3 !== i })) },
        { id: 'S5', nm: '통장 셋: 판매 이평과 유예를 모두 다르게(빠름·보통·느림)', sleeves: [{ o: { exitMaFn: ex(5, 8), grace: 1 } }, {}, { o: { exitMaFn: ex(7, 12), grace: 3 } }] },
        { ...F('XC', '현금만 20%(비교용)', [[rf, 0.2]]), ctl: true }, { id: 'XO', nm: '지수와 상관없이 늘 자산의 20%를 인버스로', ctl: true, ...beside(weak.ma, 0.2, true) },
      ];
    },
    // ── 117: 점수는 그대로 두고, 상위 안에서 잃을 위험이 낮은 종목을 고름
    313: () => {
      const pick = (n, f, dir = 1) => ({ cand: (l, k) => { const a = l.slice(0, n).map(e => [e, f(e.r.y, k)]); a.sort((x, y) => (x[1] == null ? 1e9 : dir * x[1]) - (y[1] == null ? 1e9 : dir * y[1])); return [...a.map(x => x[0]), ...l.slice(n)]; } });
      const drop = (f, x) => ({ cand: (l, k) => l.filter(e => { const v = f(e.r.y, k); return v == null || v <= x; }) }), secOf = (hs, k, g) => hs.reduce((t, h) => t + (sicG(h.y) === g ? valK(h, k) : 0), 0);
      const DEF = new Set(['20', '21', '28', '49', '54', '80']), M = [['dist', '판매선까지 거리', dist], ['dbeta', '하락장 민감도(하방 베타)', dbeta], ['worst', '지난 3년 가장 나쁜 달', worst], ['dd24', '지난 2년 최대 낙폭', dd24]], hasSic = () => S.cand(ymOf(K0)).concat(S.cand(ymOf(K0 + 1)), S.cand(ymOf(K0 + 2))).some(e => sicG(e.r.y));
      return [
        ...[6, 8].flatMap(n => M.map(([id, t, f]) => ({ id: `K${n}-${id}`, nm: `점수 상위 ${n}개 안에서 ${t}가 작은 4개`, ...pick(n, f) }))),
        ...[[worst, 'worst', '지난 3년에 한 달 −', 0.2], [worst, 'worst', '지난 3년에 한 달 −', 0.3], [dd24, 'dd24', '지난 2년에 −', 0.3], [dd24, 'dd24', '지난 2년에 −', 0.4]].map(([f, id, t, x]) => ({ id: `D-${id}${x * 100}`, nm: `${t}${x * 100}%보다 크게 빠진 적 있는 종목 제외`, ...drop(f, x) })),
        ...[1.5, 2].map(x => ({ id: 'D-dbeta' + x, nm: `하락장 민감도(하방 베타)가 ${x}를 넘는 종목 제외`, ...drop(dbeta, x) })),
        ...[20, 30].map(x => ({ id: 'SC' + x, nm: `한 업종(미국)이 이미 자산의 ${x}%를 넘으면 그 업종은 더 안 삼`, need: hasSic, ok: (r, k, hs, st) => { const g = sicG(r.y); return !g || secOf(hs, k, g) <= x / 100 * st.L.asset; } })),
        { id: 'SL', nm: '최근 석 달 안에 손실로 판 업종(미국)은 안 삼', need: hasSic, ok: (r, k, hs, st) => { const g = sicG(r.y); return !g || !back(st, k, 3).some(a => a.items.some(x => sicG(x.h.y) === g && x.v < x.h.basis0 && !hs.includes(x.h))); } },
        { id: 'DF', nm: 'S&P500이 10이평 아래면 방어 업종(식품·제약·전기가스·유통·의료)과 한국 종목 먼저', need: hasSic, cand: (l, k) => (ixUnder('sp', k, 10) ? [...l.filter(e => isKR(e.r.y) || DEF.has(sicG(e.r.y))), ...l.filter(e => !isKR(e.r.y) && !DEF.has(sicG(e.r.y)))] : l) },
        { id: 'NQ', nm: '코스피가 10이평 아래면 코스닥 종목은 안 삼', need: () => hasKR, cand: (l, k) => (ixUnder('ks', k, 10) ? l.filter(e => !/\.KQ$/.test(e.r.y)) : l) },
        { id: 'HB', nm: '보유 전체의 하방 베타가 1을 넘으면 하방 베타 1 넘는 종목은 안 삼', ok: (r, k, hs) => { const b = dbeta(r.y, k); if (b == null || b <= 1) return true; let s = 0, w = 0; hs.forEach(h => { const q = dbeta(h.y, k), v = valK(h, k); if (q != null) { s += q * v; w += v; } }); return !(w > 0 && s / w > 1); } },
        ...[M[0], M[2]].map(([id, t, f]) => ({ id: 'XK8-' + id, nm: `거꾸로 — 상위 8개 안에서 ${t}가 큰 4개`, ctl: true, ...pick(8, f, -1) })),
        { id: 'XR', nm: '점수 상위 8개 안에서 아무 4개', ctl: true, seeds: 5, mk: sd => pick(8, (y, k) => hash01(`p|${sd}|${y}|${k}`)) },
      ];
    },
  };

  // ── 111~117: 목록대로 돌려 표·되풀이·저장
  const family = () => {
    const b = intro(); BASE.live = S.run({ ...optsOf([]) }).live;
    log('지금 방식 확인: ' + S.check([...S.run({ log: true }).ledger].map(x => x)) + '(이 줄만 현금 이자 없이 견줌)');
    log(HEAD); show(b); const rows = FAM[code]().map(v => { const r = runRow(v); show(r); return r; });
    halves(rows); save(rows); report(rows);
  };
  // ── 118: 앞 시험들의 결과를 모아 ① 앞 절반에서 고른 것이 뒤에서도 되는지 ② 통과한 것끼리 합치면 더 나은지
  const load = c => { try { const j = JSON.parse(fs.readFileSync(fileOf(c), 'utf8')); return j.rev === REV ? j : null; } catch (e) { return null; } };
  const FAMS = [307, 308, 309, 310, 311, 312, 313], ruleOf = (c, id) => (FAM[c]().find(v => v.id === id) || null);
  const gather = () => {
    const got = FAMS.map(c => [c, load(c)]), miss = got.filter(x => !x[1]).map(x => TEST[x[0]][0]);
    if (miss.length) log(`※ 결과가 없는 시험: ${miss.join('·')}(이번 묶음에서 같이 돌려야 함) — 있는 것만으로 봄`);
    return got.filter(x => x[1]).flatMap(([c, j]) => j.rows.map(r => ({ ...r, c, no: TEST[c][0], rs: j.base.map((b, i) => ({ k: b[0], r: r.rets[i], partial: !!b[2] })) })));
  };
  const combine = () => {
    const b = intro(), all = gather(), real = all.filter(r => !r.ctl), ok = real.filter(r => r.ok), ctl = all.filter(r => r.ctl); BASE.live = S.run({ ...optsOf([]) }).live;
    log(`앞 시험 ${new Set(all.map(r => r.no)).size}개의 규칙 ${real.length}개 가운데 통과 ${ok.length}개 · 대조가 ①②③⑤를 넘은 것 ${ctl.reduce((t, r) => t + (r.tries ? r.lucky : !r.fail.length ? 1 : 0), 0)}/${ctl.reduce((t, r) => t + (r.tries || 1), 0)}번`);
    safe('118 앞뒤 확인', () => {                                                  // 앞(~2015)만 보고 골랐다면 뒤(2016~)에서도 나았나
      const cut = rs => [rs.filter(x => ymOf(x.k) < 201601), rs.filter(x => ymOf(x.k) >= 201601)], [bf, bb] = cut(BASE.rets), q = real.map(r => { const [f, g] = cut(r.rs); return { r, fd: mddOf(f) - mddOf(bf), fc: cagr(f) - cagr(bf), bd: mddOf(g) - mddOf(bb), bc: cagr(g) - cagr(bb) }; });
      const pick = q.filter(x => x.fd >= PASS.dd && x.fc >= -PASS.cagr).sort((x, y) => y.fd - x.fd), say = (t, a) => log(pad(t, 46) + (a.length ? `${pad(a.length + '개', 8)}뒤에서 낙폭이 줄어든 것 ${a.filter(x => x.bd > 0.001).length}개 · 커진 것 ${a.filter(x => x.bd < -0.001).length}개 · 낙폭 차이 가운데 ${pp(median(a.map(x => x.bd)))} · 연평균 차이 가운데 ${pp(median(a.map(x => x.bc)))}` : '없음'));
      log(`앞(~2015-12)만 보고 고르면 뒤(2016-01~, 지금 방식 연평균 ${pc(cagr(bb))}·낙폭 ${pc(mddOf(bb))})에서도 나은지`); say('  앞에서 ①③을 넘은 규칙', pick); say('  그 가운데 앞에서 낙폭이 가장 많이 준 10개', pick.slice(0, 10)); say('  모든 규칙', q);
    });
    const best = [...(ok.length ? ok : real.filter(r => !r.fail.includes('③')))].sort((x, y) => y.m.mix - x.m.mix), one = []; best.forEach(r => { if (!one.some(x => x.c === r.c)) one.push(r); });      // 시험마다 가장 좋은 것 하나씩, 모자라면 다음 것
    best.forEach(r => { if (one.length < 6 && !one.includes(r)) one.push(r); }); if (!ok.length) log('통과한 규칙이 없어, 연평균 손해가 작은 것 가운데 현금 섞기보다 나은 것부터 합쳐 봄(참고용)');
    log('합칠 재료: ' + (one.map(r => `${r.no} ${r.nm}`).join(' / ') || '없음'));
    const mk2 = rs => { const all2 = rs.map(r => ({ ...ruleOf(r.c, r.id), id: `${r.no}:${r.id}` })); return { id: all2.map(v => v.id).join('+'), nm: rs.map(r => `${r.no} ${r.id}`).join(' + '), all: all2 }; }, C = [];
    for (let i = 0; i < one.length; i++) for (let j = i + 1; j < one.length; j++) C.push([one[i], one[j]]); const t4 = one.slice(0, 4); for (let i = 0; i < t4.length; i++) if (t4.length > 2) C.push(t4.filter((_, j) => j !== i)); if (t4.length === 4) C.push(t4);
    log(HEAD); show(b); const single = one.map(r => ({ ...mk2([r]), nm: `${r.no} ${r.nm}` })), rows = [...single, ...C.filter((a, i) => C.findIndex(q => q.length === a.length && q.every(x => a.includes(x))) === i).map(mk2)].map(v => { const r = runRow(v); show(r); return r; });
    halves(rows); save(rows); report(rows, '합친 이름의 숫자는 시험 번호, 그 뒤는 규칙 기호(위 재료 순서)');
  };
  // ── 119: 통과한 규칙(하나짜리·합친 것)을 옛 미국 자료로. 지수·거시·종목 규칙은 그대로, 한국·환율·ETF 규칙은 자료가 없어 뺌
  const old = () => {
    const b = intro(), rows = []; BASE.live = S.run({ ...optsOf([]) }).live;
    if (hasKR) log('※ 이 자료 폴더에 한국 종목이 있음(exp.sh 묶음 315로 돌려야 data_1990을 씀)');
    const singles = gather().filter(r => !r.ctl), comb = load(314), want = [...singles.filter(r => r.ok), ...singles.filter(r => !r.ok && !r.fail.includes('③')).sort((x, y) => y.m.mix - x.m.mix).slice(0, 12)], V = want.map(r => ({ ...ruleOf(r.c, r.id), nm: `${r.no} ${r.nm}${r.ok ? '' : ' (통과 못 함)'}`, was: r }));
    if (comb) comb.rows.filter(r => r.ok && r.all && r.all.length > 1).sort((x, y) => y.m.mix - x.m.mix).slice(0, 8).forEach(r => V.push({ id: r.id, nm: '합침 ' + r.nm, was: r, all: r.all.map(q => { const [t, id] = [q.slice(0, q.indexOf(':')), q.slice(q.indexOf(':') + 1)]; return ruleOf(FAMS.find(c => String(TEST[c][0]) === t), id); }) }));
    if (!V.length) { log('앞 시험의 결과(loss_307~314.json)가 없어 견줄 규칙이 없음'); return; }
    const seg = (rs, a, z) => rs.filter(x => ymOf(x.k) >= a && ymOf(x.k) <= z), P = [[199501, 200412, '1995~2004'], [200001, 200212, '2000~02'], [200501, 201112, '2005~11'], [201201, 999912, '2012~']];
    log('구간마다 연평균 / 최대 낙폭(그 구간 안에서). 달러 기준, 지금 상장된 종목만이라 연평균은 부풀려져 있음 — 지금 방식과의 차이만 볼 것'); log(pad('규칙', 84) + pad('전체', 18) + P.map(p => pad(p[2], 18)).join('') + '낙폭이 줄어든 구간');
    const cells = rs => [rs, ...P.map(p => seg(rs, p[0], p[1]))].map(a => [cagr(a), mddOf(a)]), B = cells(b.rets); log(pad('지금 방식', 84) + B.map(c => pad(`${pc(c[0])}/${pc(c[1])}`, 18)).join('') + '-');
    let good = 0; V.forEach(v => { if (!v.id || (v.need && !v.need()) || (v.all || []).some(a => !a || (a.need && !a.need()))) { log(pad(v.nm, 84) + '자료가 없어 건너뜀'); return; } const r = runRow(v), c = cells(r.rets), n = c.slice(1).filter((q, i) => q[1] - B[i + 1][1] > 0.005).length, w = c.slice(1).filter((q, i) => q[1] - B[i + 1][1] < -0.005).length, ok = c[0][1] - B[0][1] > 0.02 && w <= 1; r.old = ok; if (ok && v.was.ok) good++; rows.push(r); log(pad(v.nm, 84) + c.map(q => pad(`${pc(q[0])}/${pc(q[1])}`, 18)).join('') + `${n}개(커진 것 ${w}개)${ok ? ' — 옛 자료에서도 줄어듦' : ''}`); });
    log(`시험 119 정리: 앞에서 통과한 규칙 ${V.filter(v => v.was.ok).length}개 가운데 옛 미국 자료에서도 최대 낙폭이 2%p 넘게 줄고 커진 구간이 1개 이하인 것 ${good}개`);
  };
  safe(`시험 ${no}`, OLD ? old : code === 314 ? combine : family);
}
module.exports = { site, loss, TEST };
