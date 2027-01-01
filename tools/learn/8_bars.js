// 매매일지 차트용 월봉: trades.json에 나온 종목만 종가를 모아 bars.json으로 저장
//   data/raw2에 있으면 그걸 쓰고, 없으면 야후에서 받음(period1=2000&interval=1mo)
//   형식: { "_s": 6, "종목키": [ym, 시가, 고가, 저가, 종가, 거래량, ym, ...] }  (월 순서대로, _s = 한 달당 값 개수 6. 5(거래량 없음)·2(종가만, [ym, 종가, ...])는 옛 형식. 옛 형식은 _s 없이 [ym, 종가, ...] 2개씩)
//   새 매매 시점이면 미국 종목은 "종목키*": [ym, 확정, 구매, 판매, 평가, 밤, ...]도(그달 종가에 견준 비율 − 1을 천만 배한 정수, 구매 null = LOC가 끝내 안 됨, 밤 = 다 팔리는 밤의 번호(0 = 매매일 밤), timing.js) — 시작 시점 바꾸기가 같은 값으로 사고팔게
//   단독 실행:  node tools/learn/8_bars.js     (7_backtest.js 끝에서도 자동 실행)
const { fs, path, DATA, RAW, getJSON, pool, yahooMonthly } = require('./common'), TM = require('./timing');
const file = y => path.join(RAW, y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json');
const j = JSON.parse(fs.readFileSync(path.join(DATA, 'trades.json')));
const keys = new Set(j.trades.map(t => t.y));
Object.values(j.snapshots).forEach(h => h.forEach(x => keys.add(x.y)));
try { Object.values(JSON.parse(fs.readFileSync(path.join(DATA, 'ledger.json'))).months).forEach(m => (m.cands || []).forEach(c => keys.add(c.y))); } catch (e) {}   // 장부의 후보 종목(못 사면 대체하는 종목)도 월봉이 있어야 시작 시점 재계산이 됨
const out = { _s: 6 };
let local = 0, net = 0, miss = 0;
const sig = v => +(+v).toPrecision(9);
// 2003년 이전 월봉은 쓰지 않음(장부가 2005-02부터라 10이평·차트에 2004-01부터면 충분, 파일 크기). 예전에는 2006-01부터였으나(신호가 2008-12 이후이던 때) 2005~2006-01 거래의 차트가 비어서 2004-01로 넓힘(2026-12-07)
// 미국 종목의 달마다 확정·구매·판매·평가 값과 팔리는 밤(위 형식)
function timingRow(y, m) {
  const raw = new Map(m.map(x => [Math.floor(x[0] / 100) * 12 + x[0] % 100, x[4]])), o = TM.usPx(y, raw), rel = (v, c) => v === null ? null : Math.round((v / c - 1) * 1e7); if (!o) return null;
  return m.filter(x => x[0] >= 200412).flatMap(x => { const k = Math.floor(x[0] / 100) * 12 + x[0] % 100; return o.mk.has(k) ? [x[0], ...[o.m, o.buy, o.sell, o.mk].map(z => rel(z.get(k), x[4])), o.sn.get(k)] : []; });
}
const sig5 = v => +(+v).toPrecision(5);        // 시가·고가·저가는 차트에 그리기만 해서 5자리면 충분(파일 크기)        // 9자리: 매매일지 "시작 시점 바꾸기"가 가격으로 현금·수량을 다시 계산하므로 반올림 오차가 거의 없게

(async () => {
  await pool([...keys], +process.env.CONC || 6, async y => {
    let m = null;
    try { m = JSON.parse(fs.readFileSync(file(y))); } catch (e) {}
    if (m && m.length) local++;
    if (!m || !m.length) {
      try {
        const P2 = Math.floor(Date.now() / 1000) + 86400;
        m = yahooMonthly(await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?period1=946684800&period2=${P2}&interval=1mo`));
        if (m && m.length) net++;
      } catch (e) { m = null; }
    }
    if (!m || !m.length) { miss++; return; }
    out[y] = m.filter(x => x[0] >= 200301).flatMap(x => [x[0], sig5(x[1] || x[4]), sig5(Math.max(x[2] || 0, x[1] || 0, x[4])), sig5(Math.min(x[3] || Infinity, x[1] || Infinity, x[4])), sig(x[4]), Math.round(+(+x[5] || 0).toPrecision(3))]);
    const t = timingRow(y, m); if (t && t.length) out[y + '*'] = t;
  }, '차트 월봉');
  fs.writeFileSync(path.join(DATA, 'bars.json'), JSON.stringify(out));
  console.log(`\n차트 월봉: 종목 ${keys.size}개 중 저장 ${Object.keys(out).filter(y => !/[*]$|^_s$/.test(y)).length} (raw2 ${local}, 새로 받음 ${net}, 없음 ${miss}) → ${path.join(DATA, 'bars.json')}`);
})();
