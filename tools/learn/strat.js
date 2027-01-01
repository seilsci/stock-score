// 3단계: "정답"을 실제 판매 규칙으로 계산한 수익으로 바꾸기 위한 도구 (7_backtest.js가 씀)
//  events.csv의 정답(tgt)은 "처음 10이평 아래로 내려갈 때까지의 수익"이라 실제 판매 규칙(2배 트레일·한국 6이평/미국 10이평 유예 2달·국채10년)과 다름.
//  여기서는 신호마다 실제 규칙으로 팔았다면의 수익을 월봉(+첫날 가격)으로 다시 계산한다. 학습에 쓰는 정보는 data.js trainSetL이 시점별로 거름.
//  규칙(opt): tp(익절 배수, 0이면 없음) · grace(유예 달 수) · rate(금리 상승 중이면 유예 없이 즉시) · entry('fd': 다음 달 첫날 종가, 'me': 신호 달 월말 종가)
//  시뮬레이션(7_backtest.js simulate)의 판매 순서와 같게: 월말마다 ① tpTrail ② 유예(한국 6이평·미국 10이평 아래 연속 grace달, 금리 상승 중이면 1달)
const { fs, path, DATA, RAW } = require('./common'), TM = require('./timing');
const MK = [3, 6, 9, 12, 18, 24, 36, 48, 60, 72, 96, 120];
const mi = ym => Math.floor(ym / 100) * 12 + ym % 100, ymOf = k => Math.floor((k - 1) / 12) * 100 + (k - 1) % 12 + 1;
const key = y => y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json';
const PX = new Map(), FDM = new Map();
// 종목의 월말 종가 {m, …}(새 시점이면 확정가·체결가까지, timing.js). 한 번 읽은 것은 다시 씀
function monthly(y) {
  let m = PX.get(y); if (m) return m;
  m = new Map(); try { JSON.parse(fs.readFileSync(path.join(RAW, key(y)))).forEach(b => { if (b[4] > 0) m.set(mi(b[0]), b[4]); }); } catch (e) {}
  const o = TM.usPx(y, m) || { m }; PX.set(y, o); return o;
}
// 종목의 그달 첫 거래일 종가
function firstDay(y, k) {
  let m = FDM.get(y);
  if (!m) { m = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'first', key(y)))).forEach(b => { if (b[2] > 0) m.set(mi(b[0]), b[2]); }); } catch (e) {} FDM.set(y, m); }
  return m.get(k);
}
let MACRO = {}; try { MACRO = JSON.parse(fs.readFileSync(path.join(DATA, 'macro.json'))); } catch (e) {}
// 지금 금리 규칙(2026-11-25 채택): 미국 국채 10년(새 시점이면 한국 마지막 거래일 아침까지의 값)이 6개월 전 달말보다 높으면 true. 모르면 null. 백테스트(7_backtest.js)의 장부·시험도 이것을 씀
let RATES = null; try { RATES = JSON.parse(fs.readFileSync(path.join(DATA, 'rates.json'))); } catch (e) { console.log('※ data/rates.json 없음(2e_rates.js): 금리 판단을 예전 규칙(기준금리 12개월 변화)으로 대신함'); }
const dgsAt = k => { const r = RATES[ymOf(k)] || {}; return TM.ON && r.dgs10d != null ? r.dgs10d : r.dgs10; };
// 금리가 오르는 중인가(true면 유예 없이 판매)
function rateUp(k) {
  if (!RATES) { const m = MACRO[ymOf(k)]; return m && m.ff_chg12 != null ? m.ff_chg12 > 0 : null; }
  const a = dgsAt(k), b = (RATES[ymOf(k - 6)] || {}).dgs10; return a != null && b != null ? a > b : null;
}
const MAN = +process.env.MA_N || 10;                                  // 이동평균 길이(달), 3_build.js와 같게
const maN = (o, k, n) => { let s = 0; for (let j = k; j > k - n; j--) { const p = TM.closeAt(o, j, k); if (p === undefined) return null; s += p; } return s / n; };
const ma10 = (o, k) => maN(o, k, MAN), sellMa = (o, k, y) => maN(o, k, /\.(KS|KQ)$/.test(y) ? 6 : 10);      // 익절 트레일은 10이평 · 판매 기준은 한국 6·미국 10이평(2026-11-27 채택)

// 신호 하나의 결과: { t: 판 수익 log(1+r) | null(아직 보유·자료 끝), exoff: 신호 달부터 판 달까지 달 수 | null, mk: [k달 시점 수익(판 뒤엔 판 수익)], px0: 진입가 } 또는 null(진입가 없음)
function label(y, ym, opt, END) {
  const o = monthly(y), i0 = mi(ym);
  const real = o.a || o.m, sellAt = (j, p) => (o.sell && o.sell.get(j)) || p;      // 그달 실제 종가 · 판 값(미국은 LOC 체결가)
  const p0 = opt.entry === 'fd' && !TM.ON ? firstDay(y, i0 + 1) : (o.buy && o.buy.get(i0)) || real.get(i0);      // 새 시점은 신호가 난 달의 체결가(미국 LOC, 한국 그날 종가)
  if (!(p0 > 0)) return null;
  let exoff = null, t = null, trig = false, cnt = 0;
  for (let j = i0 + 1; j <= END; j++) {
    const p = o.m.get(j); if (p === undefined) break;                   // 거래 자료가 끊기면 더 모름
    const ma = ma10(o, j), ms = sellMa(o, j, y);
    if (ma && ms) {
      if (opt.tp) {
        if (p >= opt.tp * ma) trig = true;
        else if (trig) { exoff = j - i0; t = Math.log(sellAt(j, p) / p0); break; }
      }
      if (opt.grace) {
        if (p < ms) {
          cnt++;
          const n = (opt.rate && rateUp(j) === true) ? 1 : opt.grace;
          if (cnt >= n) { exoff = j - i0; t = Math.log(sellAt(j, p) / p0); break; }
        } else cnt = 0;
      } else if (p < ms) { exoff = j - i0; t = Math.log(sellAt(j, p) / p0); break; }   // 유예 없음: 판매 기준 이평 아래면 바로
    }
  }
  const mk = MK.map(K => {
    if (exoff !== null && exoff <= K) return t;
    const p = real.get(i0 + K); return i0 + K <= END && p > 0 ? Math.log(p / p0) : null;
  });
  return { t, exoff, mk, p0 };
}
module.exports = { RATES, dgsAt, rateUp, label, MK, mi, ymOf };
