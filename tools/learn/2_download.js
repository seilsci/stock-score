// 1단계-2: 야후 월봉(최대 기간) 받기 → data/raw/*.json  (이미 받은 건 건너뜀: 끊겨도 다시 돌리면 이어서)
const { fs, path, DATA, RAW, getJSON, pool, yahooMonthly, gapBad } = require('./common');
const list = JSON.parse(fs.readFileSync(path.join(DATA, 'lists.json')));
const IDX = ['^KS11', '^KQ11', '^GSPC', '^IXIC'];   // 코스피·코스닥·S&P500·나스닥 지수
let XI = []; try { XI = Object.values(JSON.parse(fs.readFileSync(path.join(DATA, 'idx.json'), 'utf8'))); } catch (e) {}      // 해외 시장 지수(묶음 97, data/intl/idx.json)
const items = [...new Set(IDX.concat(XI))].map(y => ({ y })).concat(list);
const file = y => path.join(RAW, y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json');
let ok = 0, skip = 0, none = 0, fail = 0, gap = 0, refreshed = 0;
// 이미 받은 파일도 '마지막 달이 아직 덜 끝난 값'일 수 있다(예: 11/27에 받은 11월 봉은 11/30 종가가 빠져 있음).
// 마지막 봉이 지난달 이후이고 파일이 20시간보다 오래됐으면 다시 받는다. 받기에 실패하면 옛 파일을 그대로 둔다.
const now = new Date(), prevYM = (now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear()) * 100 + (now.getUTCMonth() === 0 ? 12 : now.getUTCMonth());
// 받아 둔 월봉을 다시 받아야 하는지(20시간이 지났고 지난달 것이 없으면)
function stale(f) {
  if (process.env.ONLY_NEW) return false;      // 시험 103처럼 몇 종목만 더 받을 때: 받아 둔 것은 그대로(다시 받으면 뒤 시험만 다른 자료로 돎)
  try {
    if (Date.now() - fs.statSync(f).mtimeMs < 20 * 3600e3) return false;
    const a = JSON.parse(fs.readFileSync(f, 'utf8'));
    return Array.isArray(a) && a.length > 0 && a[a.length - 1][0] >= prevYM;
  } catch (e) { return false; }
}
const P2 = Math.floor(Date.now() / 1000) + 86400;      // 오늘까지(DL_P1: 시작 시각 초, 기본 2000-01-01 = 946684800; 묶음 98은 1985년부터). 기간을 직접 정해야 야후가 월봉으로 줌(range=max는 오래된 종목을 3개월 간격으로 줌)
(async () => {
  await pool(items, +process.env.CONC || 6, async s => {
    const f = file(s.y);
    const had = fs.existsSync(f), again = had && stale(f);
    if (had && !again) { skip++; return; }
    try {
      const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s.y)}?period1=${process.env.DL_P1 || 946684800}&period2=${P2}&interval=1mo`);
      const m = yahooMonthly(j);
      if (again && !(m && m.length)) { fail++; return; }                            // 다시 받기 실패: 옛 파일 유지
      if (m && gapBad(m) > 0.1) { if (again) { fail++; return; } gap++; fs.writeFileSync(f, '[]'); return; }      // 월 간격이 아니면 쓰지 않음(빈 파일로 표시)
      fs.writeFileSync(f, JSON.stringify(m || []));
      if (again) refreshed++;
      m && m.length ? ok++ : none++;
    } catch (e) { fail++; }
  }, '월봉');
  console.log(`월봉: 새로 ${ok} (그중 마지막 달 갱신 ${refreshed}), 이미 있음 ${skip}, 데이터 없음 ${none}, 실패 ${fail}, 월 간격 이상이라 제외 ${gap}` + (fail ? ' → 다시 실행하면 실패한 것만 받음' : ''));
})();
