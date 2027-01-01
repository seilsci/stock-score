// 매매 시점(2027-01-01 사용자 확정 1~9번, 규칙은 notes/13): 한국 그달 마지막 거래일 D에 그달 매매를 끝냄 — 미국은 D 아침 06:00(KST)에 끝난 종가로 확정해 D 밤 LOC, 한국은 D 15:20(그날 종가로 어림)
// 맡은 일: ① 달마다의 D와 그날 환율 받기(calendar) ② 미국 일봉 → 달마다의 확정가·체결 밤 종가(eomRows) ③ 월봉에 얹어 확정가·실제 종가·LOC 체결가·평가가를 내줌(usPx)
// 사고파는 밤(2027-01-01 사용자 "팔고 바로 사는게 불가능하잖아", "응 이 차례대로"): 그달 미국을 판 것이 있으면 첫째 밤에는 팔기만 하고, 모두 팔린 다음 밤부터 직전 종가 +5%로 삼. 판 것이 없으면 첫째 밤부터(buyFrom)
// 쓰는 곳: 2c_firstday.js·2e_rates.js(①②) · 7_backtest.js·strat.js·8_bars.js(③, 셋이 같은 값을 쓰게 여기 한 곳에만) · 시험 node tools/test/timing_test.js
// 자료: data/eom/_cal.json {YYYYMM: [D(YYYYMMDD), D의 원/달러]} · data/eom/<종목>.json [[YYYYMM, 달 마지막 종가, 확정가, [D 밤부터 10거래일 종가]], …]
// TIMING=old 이거나 달력이 없는 자료 폴더(옛 기간·다른 나라 일부)면 ON = false → 옛 시점(월말 종가·다음 달 첫날) 그대로
const { fs, path, DATA, getJSON } = require('./common');
const DIR = path.join(DATA, 'eom'), CAL = path.join(DIR, '_cal.json');
const fileOf = y => path.join(DIR, y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json');
const isUS = y => /^[A-Z0-9\-]+$/.test(y);                              // 점이 없는 미국 종목만(.KS·.T 같은 다른 시장과 ^지수는 빼고)
const LOC = 0.05, NIGHTS = 5, KEEP = NIGHTS * 2;                         // LOC 한도(살 때 +5%, 팔 때 −5%) · 체결을 기다리는 밤 수 · 받아 두는 밤 수(다 팔린 뒤에 사기 시작하므로 파는 밤 + 사는 밤)
const mi = ym => Math.floor(ym / 100) * 12 + ym % 100;
const lastYm = (t = new Date()) => { const k = t.getFullYear() * 12 + t.getMonth(); return Math.floor((k - 1) / 12) * 100 + (k - 1) % 12 + 1; };   // 끝난 마지막 달

// ---------- 받기 ----------
// 야후 일봉 답 → [[YYYYMMDD, 종가], …](그 시장의 날짜)
function days(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0]; if (!r || !r.timestamp) return [];
  const off = (r.meta.gmtoffset || 0) * 1000, c = r.indicators.quote[0].close, out = [];
  r.timestamp.forEach((t, i) => { if (c[i] > 0) out.push([+new Date(t * 1000 + off).toISOString().slice(0, 10).replace(/-/g, ''), c[i]]); });
  return out;
}
const dayUrl = (y, p1) => `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?period1=${p1}&period2=${Math.floor(Date.now() / 1000) + 86400}&interval=1d`;
// 날짜 순서 줄에서 d 이전(포함) 마지막 값
function upTo(L, d) { let v = null; for (const x of L) { if (x[0] > d) break; v = x[1]; } return v; }
// 달력: 달마다 한국 마지막 거래일 D와 그날 환율. 끝난 마지막 달까지 있으면 받아 둔 것을 씀
async function calendar() {
  try { const o = JSON.parse(fs.readFileSync(CAL)); if (o[lastYm()]) return o; } catch (e) {}
  const [ks, kx, fx] = await Promise.all(['^KS11', '005930.KS', 'KRW=X'].map(y => getJSON(dayUrl(y, 946684800)))), K = days(ks), F = days(fx), o = {}, end = lastYm();
  for (const [d] of K.concat(days(kx))) { const ym = Math.floor(d / 100); if (ym <= end && !(o[ym] && o[ym][0] >= d)) o[ym] = [d]; }      // 지수 일봉은 가끔 하루가 빠짐 → 삼성전자 일봉과 합쳐 가장 늦은 날
  for (const ym in o) { const v = F.length && F[0][0] <= o[ym][0] ? upTo(F, o[ym][0]) : null; if (v) o[ym].push(Math.round(v * 100) / 100); }
  if (!o[end]) throw new Error('한국 거래일 달력에 ' + end + '이 없음');
  fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(CAL, JSON.stringify(o)); return o;
}
// 미국 종목 일봉 답 → 달마다 [YYYYMM, 달 마지막 종가, 확정가(D 전날까지의 마지막 종가), D 밤부터 10거래일 종가]
function eomRows(j, cal) {
  const L = days(j), out = [], at = d => { let a = 0, b = L.length; while (a < b) { const m = (a + b) >> 1; if (L[m][0] < d) a = m + 1; else b = m; } return a; };   // d 이상인 첫 줄
  for (const ym of Object.keys(cal).map(Number).sort((a, b) => a - b)) {
    const i = at(cal[ym][0]), e = at((ym + 1) * 100) - 1;   // (ym+1)*100은 12월이면 13월 자리라 그해 안의 모든 날보다 큼
    if (i < 1 || e < 0 || Math.floor(L[e][0] / 100) !== ym || Math.floor(L[i - 1][0] / 100) !== ym) continue;
    out.push([ym, L[e][1], L[i - 1][1], L.slice(i, i + KEEP).map(x => x[1])]);
  }
  return out;
}
// 이 종목의 eom 파일을 새로 받아야 하나: 없거나, 끝난 달이 빠졌거나, 체결 밤이 다 안 찼을 때 받은 것(자료 없음 표시 []와 20일 안에 받은 것은 둠)
function stale(y) {
  if (!isUS(y)) return false; const f = fileOf(y); if (!fs.existsSync(f)) return true;
  const age = (Date.now() - fs.statSync(f).mtimeMs) / 864e5; let a = []; try { a = JSON.parse(fs.readFileSync(f)); } catch (e) { return true; }
  const z = a[a.length - 1]; if (!z) return false;
  return z[0] < lastYm() ? age > 20 : z[3].length < KEEP && age > 1;
}
function saveRows(y, j, cal) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(fileOf(y), JSON.stringify(eomRows(j, cal))); }

// ---------- 셈 ----------
// LOC가 체결되는 밤의 번호(0부터): 밤마다 종가가 전날 종가의 한도 안이면 그 밤, 아니면 그 종가를 새 기준으로 다음 밤에. 살 때 끝까지 안 되면 −1(취소), 팔 때는 마지막 밤
function locNight(ref, nights, side) {
  for (let i = 0; i < nights.length; i++) { const c = nights[i]; if (side === 'buy' ? c <= ref * (1 + LOC) : c >= ref * (1 - LOC)) return i; ref = c; }
  return side === 'buy' ? -1 : nights.length - 1;
}
// LOC 체결가(살 때 끝까지 안 되면 null)
function locFill(ref, nights, side) { const i = locNight(ref, nights, side); return i < 0 ? null : nights[i]; }
// s번째 밤(0 = D 밤)부터 살 때 → {ref 한도를 정하는 직전 종가, px 체결가(null = 끝내 안 됨)}. o = usPx의 답, k = 달 번호. 그 밤이 아직 안 왔으면 직전 종가에 산 것으로 봄
function buyFrom(o, k, s) {
  const n = o.nt.get(k) || [], ref = s ? n[Math.min(s, n.length) - 1] || o.m.get(k) : o.m.get(k), N = n.slice(s, s + NIGHTS);
  return { ref, px: N.length ? locFill(ref, N, 'buy') : ref };
}
let cal = null; try { cal = JSON.parse(fs.readFileSync(CAL)); } catch (e) {}
const ON = !!cal && process.env.TIMING !== 'old';
const fxD = new Map(); if (ON) for (const ym in cal) if (cal[ym][1]) fxD.set(mi(+ym), cal[ym][1]);   // 달 번호 → D의 환율
// 월봉 종가 raw(Map: 달 번호 → 종가)에 새 시점을 얹음 → {m 확정가(판단), a 실제 달 종가(지난달 이평), buy·sell LOC 체결가, sn 다 팔린 밤의 번호(0 = D 밤), mk D 밤 종가(평가), nt 밤마다 종가}. 미국이 아니거나 자료가 없으면 null
// 일봉과 월봉의 조정 방식이 달라도 되게 비율로만 씀
function usPx(y, raw) {
  if (!ON || !isUS(y)) return null; let L; try { L = JSON.parse(fs.readFileSync(fileOf(y))); } catch (e) { return null; } if (!L.length) return null;
  const o = { m: new Map(raw), a: raw, buy: new Map(), sell: new Map(), sn: new Map(), mk: new Map(), nt: new Map() };
  for (const [ym, c, conf, nights] of L) {
    const k = mi(ym), q = raw.get(k) / c; if (!(q > 0)) continue;
    o.m.set(k, conf * q); if (!nights.length) continue;
    const N = nights.slice(0, NIGHTS), b = locFill(conf, N, 'buy'), i = locNight(conf, N, 'sell'); o.buy.set(k, b === null ? null : b * q); o.sell.set(k, N[i] * q); o.sn.set(k, i); o.mk.set(k, nights[0] * q); o.nt.set(k, nights.map(v => v * q));
  }
  return o;
}
// 이동평균에 쓰는 달 종가: 판단하는 달(k)은 확정가, 지난달들은 실제 달 종가
const closeAt = (o, j, k) => j === k || !o.a ? o.m.get(j) : o.a.get(j);
module.exports = { ON, DIR, LOC, NIGHTS, isUS, days, dayUrl, calendar, eomRows, stale, saveRows, locFill, buyFrom, usPx, closeAt, fxD };
