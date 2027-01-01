// 공통: 받기·저장·월봉 정리
const fs = require('fs'), path = require('path');
const DATA = process.env.DATA || path.join(__dirname, 'data');
// 월봉 저장 폴더: raw2 (옛 raw 폴더는 야후가 3개월 간격으로 준 오류 자료라 쓰지 않음)
const RAW = path.join(DATA, 'raw2');
fs.mkdirSync(RAW, { recursive: true });
const UA = { 'User-Agent': 'Mozilla/5.0' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 주소 하나를 JSON으로. 없으면(404) null, 너무 잦다고 하면(429) 쉬었다 다시
async function getJSON(url, tries = 4) {
  let err;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (r.status === 429) { await sleep(5000 * (k + 1)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { err = e; await sleep(1000 * (k + 1)); }
  }
  throw err || new Error('429 too many');
}

// 전체 진행률: run.sh가 넘겨준 T0(시작 시각), 이 단계의 구간 PFROM~PTO(%)
const T0 = +process.env.T0 * 1000 || Date.now();
const hhmm = t => new Date(t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
// 진행 줄: 전체에서 몇 %, 지금 시각, 100% 예상 시각
function progress(label, frac) {
  const from = +process.env.PFROM || 0, to = +process.env.PTO || 100;
  const p = from + (to - from) * Math.min(1, frac), el = Date.now() - T0;
  const eta = p > 0.5 ? hhmm(T0 + el * 100 / p) : '계산 중';
  process.stdout.write(`\r${label} 진행중 · ${p.toFixed(1)}% 완료 · 경과 ${Math.round(el / 60000)}분 · 100% 예상 ${eta}     `);
}

// 동시에 n개씩 돌리기
async function pool(items, n, fn, label) {
  let i = 0, done = 0;
  async function worker() {
    while (i < items.length) {
      const k = i++;
      try { await fn(items[k], k); } catch (e) { /* 기록은 fn 안에서 */ }
      done++;
      if (label && (done % 20 === 0 || done === items.length)) progress(label, done / items.length);
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
  if (label) process.stdout.write('\n');
}

// 야후 월봉 → [[YYYYMM,시가,고가,저가,종가,거래량],...]  (월봉 + '오늘 하루치' 점 합치기)
function yahooMonthly(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !r.timestamp) return null;
  const off = (r.meta.gmtoffset || 0) + 6 * 3600, q = r.indicators.quote[0];
  const by = new Map();
  r.timestamp.forEach((t, i) => {
    const c = q.close[i];
    if (c == null) return;
    const d = new Date((t + off) * 1000);
    const ym = d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
    const o = q.open[i] || null, h = q.high[i] || null, l = q.low[i] || null, v = q.volume[i] || 0;
    const p = by.get(ym);
    by.set(ym, p ? [ym, p[1] || o, Math.max(p[2] || 0, h || 0) || null,
                    Math.min(p[3] || Infinity, l || Infinity) === Infinity ? null : Math.min(p[3] || Infinity, l || Infinity),
                    c, Math.max(p[5], v)]
                 : [ym, o, h, l, c, v]);
  });
  return [...by.values()].sort((a, b) => a[0] - b[0]).map(x => {
    const c = x[4], o = x[1] || c;
    return [x[0], o, Math.max(x[2] || 0, o, c), Math.min(x[3] || Infinity, o, c), c, x[5]];
  });
}

// 월 간격이 1개월인지 검사(2003년 이후 구간): 1개월이 아닌 간격 비율
function gapBad(m) {
  const mi = ym => Math.floor(ym / 100) * 12 + ym % 100; let n = 0, bad = 0;
  for (let i = 1; i < m.length; i++) if (m[i][0] >= 200301) { n++; if (mi(m[i][0]) - mi(m[i - 1][0]) !== 1) bad++; }
  return n ? bad / n : 0;
}
// 화면과 같이 쓰는 셈(tools/pages/local.js의 //@이름 구역) → {함수 이름: 함수}. 같은 셈을 두 벌 두지 않으려고
function pagePart(name, fns) {
  const s = fs.readFileSync(path.join(__dirname, '..', 'pages', 'local.js'), 'utf8'), i = s.indexOf('//@' + name + ' '), j = s.indexOf('\n//@', i);
  return new Function(s.slice(i, j < 0 ? undefined : j) + '\nreturn {' + fns.join(',') + '};')();
}
// 그달 배당 ÷ 전달 말 값 {YYYYMM: 비율}: 야후의 실제 배당과 월말 종가(분할을 맞춘 값끼리)
async function divYield(y, from) {
  const c = (await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?period1=946684800&period2=${Math.floor(Date.now() / 1000) + 86400}&interval=1mo&events=div`)).chart.result[0], ymAt = ts => { const d = new Date(ts * 1000 + 9 * 3600e3); return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; };
  const px = {}, o = {}; c.timestamp.forEach((ts, i) => { px[ymAt(ts)] = c.indicators.quote[0].close[i]; });
  Object.values((c.events || {}).dividends || {}).forEach(d => { const m = ymAt(d.date), b = px[m % 100 === 1 ? m - 89 : m - 1]; if (m >= from && b > 0) o[m] = +((o[m] || 0) + d.amount / b).toPrecision(8); });
  return o;
}
module.exports = { pagePart, divYield, gapBad, fs, path, DATA, RAW, getJSON, pool, sleep, yahooMonthly, progress };
