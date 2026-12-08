// 2·3단계: 과거 매수 신호 전부 찾기 + 정답(12개월 유지) + 후보 지표 → data/events.csv
const { fs, path, DATA, RAW, progress } = require('./common');
const list = JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json'))).filter(x => !(process.env.NO_US_ETF === '1' && x.mk === 'US' && x.type === 'etf'));      // NO_US_ETF=1: 미국 ETF를 뺀 events(시험 61: 미국 ETF 넣기/빼기 비교)
const load = y => { try { return JSON.parse(fs.readFileSync(path.join(RAW, y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json'))); } catch (e) { return null; } };
const now = new Date(), CUR = now.getFullYear() * 100 + now.getMonth() + 1;   // 이번 달(진행 중)
const HOLD = 12;
const ENTRY = process.env.ENTRY || 'cross';                            // 신규 매수 후보 방식: cross(돌파, 기본) · above(이평 위) · aligned(이평 위 + 5>10>20 정배열)
const MAN = +process.env.MA_N || 10;                                    // 이동평균 길이(달). 기본 10. 신호·정답·지표가 모두 이 길이의 이평 기준
// 신호 방식 시험(exp.sh 묶음 90, SIG_MODE): base = 10이평 돌파(지금) · ens2 = 5·7·10·15이평 중 2개 이상이 같은 달 돌파 · ensany = 그중 하나라도 돌파 · hi12 = 12개월 신고가 돌파(종가가 직전 12개월 종가 최고를 처음 넘음) · ema10 = 10이평을 EMA로
const SIGMODE = process.env.SIG_MODE || 'base';
const MK = [3, 6, 9, 12, 18, 24, 36, 48, 60, 72, 96, 120];
// 학습 시작: 버냉키 첫 양적완화(QE1, 2008-11-25 발표) 이후 신호만. 이전 시장은 성격이 다름
const MIN_YM = +process.env.MIN_YM || 200812;

// 지수: 월 → {위, 기울기, 12개월 수익}
function indexInfo(y) {
  const b = load(y) || [], c = b.map(x => x[4]), out = new Map();
  for (let i = 12; i < b.length; i++) {
    const ma = avg(c, i - MAN + 1, i), ma3 = avg(c, i - 12, i - 3);
    out.set(b[i][0], { above: c[i] > ma ? 1 : 0, slope: ma / ma3 - 1, ret12: c[i] / c[i - 12] - 1 });
  }
  return out;
}
function avg(a, s, e) { let t = 0; for (let k = s; k <= e; k++) t += a[k]; return t / (e - s + 1); }
const IDX = { KOSPI: indexInfo('^KS11'), KOSDAQ: indexInfo('^KQ11'), US: indexInfo('^GSPC') };
try { const xi = JSON.parse(fs.readFileSync(path.join(DATA, 'idx.json'))); for (const [k, y] of Object.entries(xi)) if (!IDX[k]) IDX[k] = indexInfo(y); } catch (e) {}      // 해외 시장(묶음 97, data/intl/idx.json): 시장 → 지수 기호

// 거시 지표(2b_macro.js가 만든 data/macro.json, 없으면 빈 값)
let MACRO = {}; try { MACRO = JSON.parse(fs.readFileSync(path.join(DATA, 'macro.json'))); } catch (e) {}
const MF = ['cpi_yoy', 'unrate', 'unrate_chg12', 'ff', 'ff_chg12', 'y10', 'y10_chg12', 't10y2y', 'krw_chg12', 'usd_chg12', 'vix', 'hy'];
const F0 = ['gap', 'slope1', 'slope3', 'cross24', 'below', 'above24', 'c_ma12', 'ma10_ma24', 'vol', 'vol3',
           'body', 'upwick', 'lowwick', 'range', 'ret1', 'ret3', 'ret12', 'high24', 'dd36', 'volat12',
           'idx_above', 'idx_slope', 'idx_ret12', 'us', 'etf',
           // 2차 추가 지표
           'turn', 'up6', 'slope6', 'c_ma60', 'hi12_break', 'vol_max36', 'prev_fail', 'ma_up6', 'close_pos', 'gap_prev'];
const F = F0.concat(MF.map(k => 'm_' + k));
// 그 시점 거래대금 순위 기준 종목 범위: 매달 시장별(한국·미국)로 거래대금(turn, 직전 12개월 평균 거래량×종가) 상위 N개만 인정. 0이면 끄고 목록 전체.
//   현재 시총으로 고른 목록 대신 "그때 거래가 활발했던 종목"을 쓰기 위한 것(LIQ_KR·LIQ_US 환경변수, run.sh 기본 500)
const LIQ = { KR: +process.env.LIQ_KR || 0, US: +process.env.LIQ_US || 0 };
const TH = new Map();                                                     // 'ym|KR' → 그 달 N번째 turn 값(이보다 작으면 제외)
if (LIQ.KR || LIQ.US) {
  const byKey = new Map(); let np = 0;
  for (const s of list) {
    if (++np % 200 === 0) progress('거래대금 순위', np / list.length);
    const b0 = load(s.y); if (!b0) continue;
    const b = b0.filter(x => x[4] > 0), vv = b.map(x => x[5]), g = s.mk === 'US' ? 'US' : 'KR';
    for (let i = 13; i < b.length; i++) {
      if (!b[i][5]) continue;
      const t = Math.log10(avg(vv, i - 12, i - 1) * b[i][4] + 1), key = b[i][0] + '|' + g;
      (byKey.get(key) || byKey.set(key, []).get(key)).push(t);
    }
  }
  for (const [key, a] of byKey) { const N = LIQ[key.split('|')[1]]; if (N) { a.sort((x, y) => y - x); TH.set(key, a[Math.min(N, a.length) - 1]); } }
  process.stdout.write('\n');
}
// 그 시점 시가총액 순위 기준 종목 범위(UNIVERSE=cap): 그때의 시총 ≈ 그 달 종가 × 오늘 주식 수 (= 오늘 시총 × 그 달 종가 ÷ 마지막 종가; 액면분할은 야후 종가가 이미 반영).
//   매달 코스피 CAP_KOSPI·코스닥 CAP_KOSDAQ·미국 CAP_US개(기본 330·220·550, 사이트와 같은 개수; 2026-12-07 전체 +10%로 변경, 이전 300·200·500)의 상위만 인정.
//   한계: 증자·감자·자사주 소각으로 주식 수가 달라진 건 반영 못 함(유상증자를 많이 한 종목은 과거 시총이 과대 계산됨). 오늘 상장 종목만 있는 생존 편향도 그대로.
const CAPN = { KOSPI: +process.env.CAP_KOSPI || 330, KOSDAQ: +process.env.CAP_KOSDAQ || 220, US: +process.env.CAP_US || 550 };
const FORCE = new Set((process.env.FORCE_SYMS || '').split(',').filter(Boolean));      // 시총 순위 문턱을 건너뛰고 넣을 종목(묶음 71: 인도 ETF 강제 포함)
const capGroup = s => s.mk === 'US' ? 'US' : s.mk;
const capAt = (s, c, cLast) => s.cap > 0 && cLast > 0 ? s.cap * c / cLast : 0;
const CAPTH = new Map();
if (process.env.UNIVERSE === 'cap') {
  const byKey = new Map(); let np = 0;
  for (const s of list) {
    if (++np % 200 === 0) progress('시총 순위', np / list.length);
    const b0 = load(s.y); if (!b0 || !(s.cap > 0)) continue;
    const b = b0.filter(x => x[4] > 0); if (!b.length) continue;
    const cLast = b[b.length - 1][4];
    for (let i = 0; i < b.length; i++) { const key = b[i][0] + '|' + capGroup(s); (byKey.get(key) || byKey.set(key, []).get(key)).push(capAt(s, b[i][4], cLast)); }
  }
  for (const [key, a] of byKey) { const N = CAPN[key.split('|')[1]]; if (N) { a.sort((x, y) => y - x); CAPTH.set(key, a[Math.min(N, a.length) - 1]); } }
  if (process.env.TRACE_CAP) {                                       // 종목 범위 경계 확인(2026-12-07 신풍제약 2020-03): 그 종목의 달별 근사 시총이 상위 N위 문턱 대비 얼마나 여유가 있는지 → data/cap_trace.txt (CAP_TRACE_ONLY=1이면 events를 안 만들고 끝)
    const T = [], from = +process.env.TRACE_FROM || 201801, to = +process.env.TRACE_TO || 202012;
    try { T.push(`lists.json 받은 시각: ${fs.statSync(path.join(DATA, 'lists.json')).mtime.toISOString()}`); } catch (e) { }
    for (const code of process.env.TRACE_CAP.split(',').map(x => x.trim()).filter(Boolean)) {
      const s = list.find(x => x.y === code), b0 = s && load(s.y); if (!s || !b0) { T.push(`${code}: lists.json 또는 월봉에 없음`); continue; }
      const b = b0.filter(x => x[4] > 0), cLast = b[b.length - 1][4], g = capGroup(s), N = CAPN[g];
      T.push(''); T.push(`${code} ${s.name} · ${g} · 오늘 시총(네이버) ${s.cap} · 마지막 종가 ${cLast} (월봉 마지막 달 ${b[b.length - 1][0]}) · 내재 주식 수 ${(s.cap / cLast).toFixed(0)} · 상위 ${N}위까지 인정`);
      T.push('달        근사 시총           문턱(' + N + '위) 시총   여유(문턱 대비)  순위/전체   범위 안?');
      for (const x of b) { if (x[0] < from || x[0] > to) continue; const arr = byKey.get(x[0] + '|' + g); if (!arr) continue; const cv = capAt(s, x[4], cLast), th = CAPTH.get(x[0] + '|' + g), rank = arr.filter(v => v > cv).length + 1;
        T.push(`${x[0]}  ${cv.toExponential(3).padStart(12)}  ${th !== undefined ? th.toExponential(3).padStart(12) : '-'.padStart(12)}  ${th ? ((cv / th - 1) * 100).toFixed(1).padStart(8) + '%' : ''}      ${String(rank).padStart(4)}/${arr.length}   ${cv >= th ? '안' : '밖'}`); }
    }
    fs.writeFileSync(path.join(DATA, 'cap_trace.txt'), T.join('\n') + '\n');
    if (process.env.CAP_TRACE_ONLY === '1') { console.log(T.join('\n')); process.exit(0); }
  }
  process.stdout.write('\n');
}
let nCapSkip = 0;
let nLiqSkip = 0;
const rows = [];
let nEv = 0, ns = 0;
for (const s of list) {
  if (++ns % 100 === 0) progress('신호·지표 만들기', ns / list.length);
  let b = load(s.y);
  if (!b || b.length < 30) continue;
  b = b.filter(x => x[4] > 0);
  const c = b.map(x => x[4]), n = b.length;
  const ma = c.map((_, i) => i >= MAN - 1 ? avg(c, i - MAN + 1, i) : null);
  const above = c.map((x, i) => ma[i] == null ? null : x > ma[i]);
  let ensM = null, ema = null;
  if (SIGMODE === 'ens2' || SIGMODE === 'ensany') ensM = [5, 7, 10, 15].map(L => c.map((_, i) => i >= L - 1 ? avg(c, i - L + 1, i) : null));
  if (SIGMODE === 'ema10') { ema = c.map(() => null); const al = 2 / (MAN + 1); let e = null; for (let i = MAN - 1; i < n; i++) { e = e === null ? avg(c, 0, i) : e + al * (c[i] - e); ema[i] = e; } }
  const sigCross = i => {
    if (SIGMODE === 'ens2' || SIGMODE === 'ensany') { let k = 0; for (const m of ensM) if (m[i - 1] != null && m[i] != null && c[i - 1] <= m[i - 1] && c[i] > m[i]) k++; return SIGMODE === 'ens2' ? k >= 2 : k >= 1; }
    if (SIGMODE === 'hi12') { let h = 0, h0 = 0; for (let j = i - 12; j < i; j++) h = Math.max(h, c[j]); for (let j = i - 13; j < i - 1; j++) h0 = Math.max(h0, c[j]); return c[i] > h && c[i - 1] <= h0; }
    if (SIGMODE === 'ema10') return ema[i - 1] != null && ema[i] != null && c[i - 1] <= ema[i - 1] && c[i] > ema[i];
    return c[i - 1] <= ma[i - 1] && c[i] > ma[i];
  };
  for (let i = 25; i < n; i++) {
    if (b[i][0] < MIN_YM) continue;
    // 매수 신호: 기본 = 돌파(전달 종가 ≤ 이평, 이번 달 종가 > 이평). ENTRY=above → 이평 위에 있기만 하면 후보(돌파 아님), ENTRY=aligned → 이평 위 + 5>10>20이평 정배열
    if (ENTRY === 'above' || ENTRY === 'aligned') {
      if (!(c[i] > ma[i])) continue;
      if (ENTRY === 'aligned') { if (i < 20) continue; const m5 = avg(c, i - 4, i), m10 = avg(c, i - 9, i), m20 = avg(c, i - 19, i); if (!(m5 > m10 && m10 > m20)) continue; }
    } else if (!sigCross(i)) continue;
    const [ym, o, h, l, , v] = b[i];
    if (!v) continue;                                                  // 거래 없는 달 제외
    // 정답: 다음 12개월 월말 종가가 모두 10이평 위 (이번 달은 아직 안 끝났으니 제외)
    let label = '', hold = 0, exitRet = '', jx = -1;
    let lastDone = n - 1; if (b[n - 1][0] >= CUR) lastDone = n - 2;
    for (let j = i + 1; j <= lastDone; j++) { if (above[j]) hold++; else { exitRet = c[j] / c[i] - 1; jx = j; break; } }
    if (i + HOLD <= lastDone) label = hold >= HOLD ? 1 : 0;
    else if (exitRet !== '') label = 0;                                // 12개월 전에 이미 깨짐
    // 수익 목표: 매도 신호 달 종가에 판 수익. 아직 보유 중이면 12개월 이상 된 것만 지금까지 수익으로
    let tgt = '';
    if (exitRet !== '') tgt = Math.log(1 + exitRet);
    else if (lastDone - i >= HOLD) { exitRet = c[lastDone] / c[i] - 1; tgt = Math.log(1 + exitRet); }
    // 검증용: 매도까지 몇 달 걸렸나(exitoff), k개월 시점의 수익(매도했으면 매도 수익) — 그 시점에 이미 알 수 있던 값만으로 학습하려고
    const mi = ym => Math.floor(ym / 100) * 12 + ym % 100;
    const exitoff = jx >= 0 ? mi(b[jx][0]) - mi(ym) : '';
    const mk = MK.map(k => {
      if (exitoff !== '' && exitoff <= k) return +Math.log(1 + (c[jx] / c[i] - 1)).toFixed(4);
      const pj = i + k;
      if (pj > lastDone || mi(b[pj][0]) - mi(ym) !== k) return '';
      return +Math.log(c[pj] / c[i]).toFixed(4);
    });
    // 지표
    let cross = 0, ab = 0, below = 0;
    for (let k = i - 24; k < i; k++) { if (above[k] !== above[k - 1]) cross++; if (above[k]) ab++; }
    for (let k = i - 1; k >= 0 && above[k] === false; k--) below++;
    const vAvg = avg(b.map(x => x[5]), i - 12, i - 1) || 1;
    const v3 = avg(b.map(x => x[5]), i - 2, i), v12 = avg(b.map(x => x[5]), i - 14, i - 3) || 1;
    const hi24 = Math.max(...b.slice(i - 24, i).map(x => x[2])), hi36 = Math.max(...b.slice(Math.max(0, i - 36), i).map(x => x[2]));
    const lr = []; for (let k = i - 11; k <= i; k++) lr.push(Math.log(c[k] / c[k - 1]));
    const m = avg(lr, 0, 11), volat = Math.sqrt(lr.reduce((t, x) => t + (x - m) ** 2, 0) / 12);
    const ma12 = avg(c, i - 11, i), ma24 = avg(c, i - 23, i);
    const ix = (IDX[s.mk === 'US' ? 'US' : s.mk] || new Map()).get(ym) || { above: '', slope: '', ret12: '' };
    const hl = h - l || 1;
    const f = {
      gap: c[i] / ma[i] - 1, slope1: ma[i] / ma[i - 1] - 1, slope3: ma[i] / ma[i - 3] - 1,
      cross24: cross, below, above24: ab / 24, c_ma12: c[i] / ma12 - 1, ma10_ma24: ma[i] / ma24 - 1,
      vol: Math.log((v + 1) / (vAvg + 1)), vol3: Math.log((v3 + 1) / (v12 + 1)),
      body: (c[i] - o) / o, upwick: (h - Math.max(o, c[i])) / hl, lowwick: (Math.min(o, c[i]) - l) / hl, range: hl / o,
      ret1: c[i] / c[i - 1] - 1, ret3: c[i] / c[i - 3] - 1, ret12: c[i] / c[i - 12] - 1,
      high24: c[i] / hi24 - 1, dd36: c[i] / hi36 - 1, volat12: volat,
      idx_above: ix.above, idx_slope: ix.slope, idx_ret12: ix.ret12,
      us: s.mk === 'US' ? 1 : 0, etf: s.type === 'stock' ? 0 : 1
    };
    // 2차 추가 지표
    const vv = b.map(x => x[5]);
    f.turn = Math.log10(avg(vv, i - 12, i - 1) * c[i] + 1);                  // 거래대금 크기(종목 규모 대신)
    { const th = TH.get(ym + '|' + (s.mk === 'US' ? 'US' : 'KR')); if (th !== undefined && f.turn < th) { nLiqSkip++; continue; } }   // 그달 거래대금 순위 밖
    if (process.env.UNIVERSE === 'cap' && !FORCE.has(s.y)) { const th = CAPTH.get(ym + '|' + capGroup(s)), cv = capAt(s, c[i], c[n - 1]); if (th === undefined || !(cv >= th)) { nCapSkip++; continue; } }   // 그달 시총 순위 밖(또는 시총 정보 없음)
    let up = 0; for (let k = i - 5; k <= i; k++) if (c[k] > c[k - 1]) up++; f.up6 = up;
    f.slope6 = ma[i] / ma[i - 6] - 1;
    f.c_ma60 = i >= 59 ? c[i] / avg(c, i - 59, i) - 1 : '';
    f.hi12_break = c[i] >= Math.max(...b.slice(i - 12, i).map(x => x[2])) ? 1 : 0;   // 12개월 신고가
    f.vol_max36 = v / (Math.max(...vv.slice(Math.max(0, i - 36), i)) || 1);
    let pf = 0;                                                              // 최근 36개월 돌파 실패(3개월 안에 깨짐) 횟수
    for (let k = Math.max(11, i - 36); k < i - 1; k++)
      if (c[k - 1] <= ma[k - 1] && c[k] > ma[k]) { for (let j = k + 1; j <= Math.min(k + 3, i - 1); j++) if (!above[j]) { pf++; break; } }
    f.prev_fail = pf;
    let mu = 0; for (let k = i - 5; k <= i; k++) if (ma[k] > ma[k - 1]) mu++; f.ma_up6 = mu;
    f.close_pos = (c[i] - l) / hl;
    f.gap_prev = c[i - 1] / ma[i - 1] - 1;
    const mm = MACRO[ym] || {};
    MF.forEach(k => { f['m_' + k] = mm[k] === undefined ? '' : mm[k]; });
    rows.push([s.y, ym, label, hold, exitRet === '' ? '' : exitRet.toFixed(4), tgt === '' ? '' : tgt.toFixed(4), exitoff].concat(mk).concat(F.map(k => f[k] === '' ? '' : +(+f[k]).toFixed(5))).join(','));
    nEv++;
  }
}
fs.writeFileSync(path.join(DATA, 'events.csv'), ['y,ym,label,hold,exitret,tgt,exitoff,' + MK.map(k => 'mk' + k).join(',') + ',' + F.join(',')].concat(rows).join('\n'));
const T = rows.map(r => r.split(',')).filter(p => p[5] !== ''), win = T.filter(p => +p[5] > 0);
progress('신호·지표 만들기', 1);
if (process.env.UNIVERSE === 'cap') console.log(`\n시총 기준 범위(그 달 종가 × 오늘 주식 수 근사): 코스피 ${CAPN.KOSPI}·코스닥 ${CAPN.KOSDAQ}·미국 ${CAPN.US} (매달), 순위 밖이라 뺀 신호 ${nCapSkip}건`);
if (LIQ.KR || LIQ.US) console.log(`\n거래대금 기준 범위: 한국 상위 ${LIQ.KR || '전체'}·미국 상위 ${LIQ.US || '전체'} (매달), 순위 밖이라 뺀 신호 ${nLiqSkip}건`);
console.log(`\n매수 신호 ${nEv}건 (수익 확정 ${T.length}건, 그중 수익 ${win.length}건 = ${(win.length / T.length * 100).toFixed(1)}%)`);
