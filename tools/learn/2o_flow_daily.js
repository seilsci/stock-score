// 한국 일별 수급(외국인·기관 순매수 수량)·종가·거래량 받기(백테스트 전용) → data/flow_daily/<종목코드>.json.gz  {d:[YYYYMMDD,...], f:[외국인 순매수 수량], i:[기관 순매수 수량], c:[종가], v:[거래량]} (날짜 오름차순)
//   출처 = 네이버 증권 m.stock.naver.com/api/stock/<코드>/trend (로그인·키 없음, 한 번에 60거래일, bizdate 앞 날짜부터 거꾸로). 종목 목록 = data/events.csv의 한국 종목(.KS·.KQ).
//   이미 받은 종목은 건너뜀(25일 넘은 파일은 새로 받음, 이어받기). FLOW_FROM=YYYYMMDD(기본 20101201) 이후만, NV_CONC=동시 요청 수(기본 8), FLOW_MAX=숫자로 앞에서 몇 개만. 전체 약 30~60분.
//   일 단위 수급 시험(묶음 304)이 씀: 20일 중 N일 순매수, 5일 연속 순매수, 5일 순매수대금 ÷ 평균 거래대금.
const zlib = require('zlib');
const { fs, path, DATA, pool, sleep } = require('./common');
const DIR = path.join(DATA, 'flow_daily'); fs.mkdirSync(DIR, { recursive: true });
const num = s => +String(s == null ? '' : s).replace(/[,+%\s]/g, '') || 0;
const FROM = +process.env.FLOW_FROM || 20101201;
const ymd = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
(async () => {
  const lines = fs.readFileSync(path.join(DATA, 'events.csv'), 'utf8').split('\n'), h = lines[0].split(','), iy = h.indexOf('y');
  const codes = [...new Set(lines.slice(1).map(l => l.split(',')[iy]).filter(y => /\.(KS|KQ)$/.test(y || '')).map(y => y.slice(0, 6)))];
  const file = c => path.join(DIR, c + '.json.gz');
  let skip = 0, got = 0, fail = 0, empty = 0;
  const todo = codes.filter(c => { const f = file(c); if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 25 * 86400000) { skip++; return false; } return true; }).slice(0, +process.env.FLOW_MAX || Infinity);
  console.log(`일별 수급 받기: 한국 ${codes.length}종목 · 받을 것 ${todo.length} · 이미 있음 ${skip}`);
  const tomorrow = new Date(Date.now() + 86400000);
  await pool(todo, +process.env.NV_CONC || 8, async code => {
    const rows = new Map(); let cursor = ymd(tomorrow), ok = true;
    for (let page = 0; page < 120; page++) {
      let a = null;
      for (let t = 0; t < 4 && a === null; t++) {
        try {
          const r = await fetch(`https://m.stock.naver.com/api/stock/${code}/trend?pageSize=60&bizdate=${cursor}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
          if (r.status === 429 || r.status >= 500) { await sleep(2000 * (t + 1)); continue; }
          if (!r.ok) { a = []; break; }
          a = await r.json(); if (!Array.isArray(a)) a = [];
        } catch (e) { await sleep(1000 * (t + 1)); }
      }
      if (a === null) { ok = false; break; }
      if (!a.length) break;
      a.forEach(x => { const d = +x.bizdate; if (d >= FROM && num(x.closePrice) > 0) rows.set(d, [num(x.foreignerPureBuyQuant), num(x.organPureBuyQuant), num(x.closePrice), num(x.accumulatedTradingVolume)]); });
      const oldest = +a[a.length - 1].bizdate;
      if (oldest <= FROM || a.length < 60 || oldest >= cursor) break;
      cursor = oldest;
    }
    if (!ok) { fail++; return; }
    if (!rows.size) { empty++; return; }
    const ds = [...rows.keys()].sort((x, y) => x - y), D = { d: ds, f: ds.map(d => rows.get(d)[0]), i: ds.map(d => rows.get(d)[1]), c: ds.map(d => rows.get(d)[2]), v: ds.map(d => rows.get(d)[3]) };
    fs.writeFileSync(file(code), zlib.gzipSync(JSON.stringify(D))); got++;
  }, '일별 수급');
  console.log(`일별 수급: 받음 ${got} · 자료 없음 ${empty} · 실패 ${fail}(다음 실행 때 다시 받음) · 건너뜀 ${skip}`);
})();
