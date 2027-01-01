// 주식 서버(apps-script/)로 돌려 볼 일들 — same_result.js가 옛·새 서버에 똑같이 시켜 비교(시세·목록·금리·수급·배당·메일 모두 가짜, 바깥으로 나가는 요청 없음)
// 월봉은 씨앗 번호로 만든 가짜 흐름. PICK = 신호가 고루 나오게 고른 번호(매수·매도·유예·위·아래 × 확인·근접·익절 도달·하락, 상장 1~30달짜리, 2003년부터 있는 것)
const NOW = Date.UTC(2026, 11, 22, 8, 10), MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;   // 시계 고정 2026-12-22 17:10 KST
const PICK = {
  KOSPI: [20, 29, 53, 106, 4432, 44, 86, 116, 94, 569, 2, 7, 9, 23, 46, 11, 22, 33, 110, 121, 132, 143, 5, 10, 30, 9001, 9002, 9003, 9009, 31, 62, 69, 2339, 3, 12, 14, 9000, 55, 66, 77, 88, 99],
  KOSDAQ: [109, 228, 137, 139, 1389, 16, 18, 61, 64, 9004, 9012, 127, 147, 163, 172, 19, 34, 4511, 253],
  US: [52, 87, 174, 229, 281, 159, 167, 179, 2459, 1810, 25, 26, 27, 352, 363, 341, 374, 385, 396, 78, 91, 125, 9005, 9007, 9015, 9018, 178, 217, 252, 348, 160, 199, 203, 32, 35, 38, 276]
};
const rnd = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r2 = x => Math.round(x * 100) / 100, won = n => String(n).replace(/\B(?=(\d{3})+$)/g, ','), ymOf = i => Math.floor(i / 12) * 100 + i % 12 + 1, LAST = 2026 * 12 + 11;
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 5000; };
// 씨앗 → 월봉 [{ym, o, h, l, c, v}](끝 = 2026-12)
const LEN = [1, 2, 9, 10, 11, 12, 24, 25, 26, 30], BARS = new Map();
function bars(seed) {
  if (BARS.has(seed)) return BARS.get(seed);
  const R = rnd(seed), n = seed === hash('SH08') || seed === hash('0099Z0.KS') ? 8 : seed === hash('SH01') ? 1 : seed % 23 === 0 ? 288 : seed % 11 === 0 ? LEN[seed % 10] : 48 + seed % 40, out = []; let p = 5 + R() * 90000, drift = 0;
  for (let i = 0; i < n; i++) {
    if (R() < 0.14) drift = [-0.07, -0.02, 0.01, 0.05, 0.14][Math.floor(R() * 5)];
    if (seed >= 9000 && i > n - 9) drift = i === n - 1 ? (seed % 3 ? 0.2 : -0.35) : 0.3;   // 9000번대 = 끝에 2배 넘게 오른 것(익절 도달·하락)
    const o = p * (1 + (R() - 0.5) * 0.04), c = Math.max(1, o * (1 + drift + (R() - 0.5) * 0.16)), h = Math.max(o, c) * (1 + R() * 0.05), l = Math.min(o, c) * (1 - R() * 0.05);
    out.push({ ym: ymOf(LAST - n + 1 + i), o: r2(o), h: r2(h), l: r2(l), c: r2(c), v: R() < 0.03 ? 0 : Math.round(1e5 * (0.3 + R() * 3)) }); p = c;
  }
  BARS.set(seed, out); return out;
}
const kr6 = n => String(n).padStart(6, '0'), abc = n => String(n).split('').map(d => 'ABCDEFGHIJ'[d]).join(''), SEED = {}, KQ = new Set(PICK.KOSDAQ.map(kr6));
PICK.KOSPI.concat(PICK.KOSDAQ).forEach(n => { SEED[kr6(n)] = n; }); PICK.US.forEach(n => { SEED[n === 276 ? 'BRK B' : abc(n)] = n; });
const seedOf = c => SEED[c] !== undefined ? SEED[c] : hash(c);   // 목록에 없는 코드(ETF·검색한 종목)도 늘 같은 월봉
// 학습 결과와 같은 꼴의 가짜 점수 모델(진짜 weights.json은 학습할 때마다 바뀌어 시험 기준으로 못 씀)
const F = 'range volat12 us upwick vol3 gap ret12 body dd36 turn ma10_ma24 etf cross24 below above24 slope1 slope3 slope6 c_ma12 c_ma60 vol lowwick ret1 ret3 high24 idx_ret12 up6 hi12_break vol_max36 prev_fail ma_up6 close_pos gap_prev'.split(' ');
const WEIGHTS = { b: 0.0177, feats: F.map((f, i) => ({ f, lo: -0.6 - i % 3, hi: 1.2 + i % 4, m: 0.1 + (i % 5) / 20, sd: 0.2 + (i % 7) / 10, w: ((i * 7) % 11 - 5) / 300 })), pct: Array.from({ length: 101 }, (_, i) => -0.12 + i * 0.0028) };
const GBM = { init: 0.01, feats: WEIGHTS.feats.slice(0, 9), pct: Array.from({ length: 101 }, (_, i) => -0.05 + i * 0.0012), trees: Array.from({ length: 40 }, (_, k) => ({ f: [k % 9, (k + 3) % 9, -1, -1, -1], t: [0.05 + (k % 5) / 10, 0.15, 0, 0, 0], l: [1, 3, 0, 0, 0], r: [2, 4, 0, 0, 0], v: [0, 0, (k % 7 - 3) / 400, 0.002, -0.003] })) };

// 하루 환율(야후 KRW=X): 달·날로 정한 값, 주말 없음, 15일은 빈 값, 여름 시간인 달은 전날 23시, 오늘 것은 지금 시각
function fxDays(q, now) { const ts = [], cl = []; for (let t = +q.period1; t < Math.min(+q.period2, now / 1000); t += 86400) { const d = new Date(t * 1000), w = d.getUTCDay(), m = d.getUTCMonth(); if (w % 6 === 0) continue; ts.push(t + 86400 > now / 1000 ? Math.floor(now / 1000) : t - (m > 2 && m < 10 ? 3600 : 0)); cl.push(d.getUTCDate() === 15 ? null : 1300 + d.getUTCMonth() * 10 + d.getUTCDate() / 10); } return { chart: { result: [{ meta: { currency: 'KRW', gmtoffset: 0 }, timestamp: ts, indicators: { quote: [{ close: cl }] } }] } }; }

// 가짜 인터넷. net = {up: 값에 곱할 수, off: 안 되는 곳(정규식), rate: 금리 흐름, gbm: 트리 모델 있음, log: 물은 주소}
function fake(o) {
  const net = o.net, out = (code, x) => ({ getResponseCode: () => code, getContentText: () => typeof x === 'string' ? x : JSON.stringify(x) });
  const yahoo = (sym, q) => {
    const kr = /^(\d{6})\.(KS|KQ)$/.exec(sym), code = kr ? kr[1] : sym.replace('-', ' '), now = o.now(), n = seedOf(code), b = bars(n), off = kr ? 32400 : -18000, z = b[b.length - 1];
    if (kr ? (kr[2] === 'KQ') !== KQ.has(code) || n % 17 === 0 : /^NO/.test(sym)) return out(404, { chart: { result: null, error: { code: 'Not Found' } } });   // 야후에 없는 종목
    const meta = { currency: kr ? 'KRW' : 'USD', gmtoffset: off, regularMarketPrice: r2((sym === 'KRW=X' ? 1400 : n % 3 ? z.c : z.c * 1.01) * net.up), regularMarketTime: Date.UTC(2026, 11, kr ? 22 : 21, kr ? 6 : 21, 30) / 1000 };
    if (sym === 'KRW=X' && q.period1) return out(200, fxDays(q, now));
    if (q.events === 'div') { const D = {}; if (n % 3) for (const [ym, d] of [[202603, 27], [202606, 29], [202609, 29], [202512, 29]]) { const t = Date.UTC(Math.floor(ym / 100), ym % 100 - 1, d) / 1000 + (kr ? 0 : 52200); D[t] = { amount: n % 5 ? r2(z.c / 200) : 0, date: t }; } return out(200, { chart: { result: [Object.assign({ meta }, n % 3 ? { events: { dividends: D } } : {})] } }); }   // 셋에 하나는 배당 없음
    if (q.interval === '1mo') {
      const ts = b.map(x => (Date.UTC(Math.floor(x.ym / 100), x.ym % 100 - 1, 1) / 1000 - off - (!kr && x.ym % 100 >= 4 && x.ym % 100 <= 10 ? 3600 : 0))), qt = { open: b.map(x => x.o), high: b.map(x => x.h), low: b.map(x => x.l), close: b.map(x => x.c), volume: b.map(x => x.v) };
      if (n % 5 === 0 && b.length > 60) { qt.close[7] = null; qt.open[9] = null; qt.volume[11] = null; }
      if (n % 2) { ts.push(meta.regularMarketTime); const k = n % 7 === 0 ? 0 : 1; qt.open.push(z.o * k); qt.high.push(r2(z.h * 1.02) * k); qt.low.push(r2(z.l * 0.99) * k); qt.close.push(r2(z.c * 1.005)); qt.volume.push(1234); }   // 이번 달이 두 번(월봉 + 오늘)
      return out(200, { chart: { result: [{ meta, timestamp: ts, indicators: { quote: [qt] } }] } });
    }
    if (q.range === '1d') { if (n % 2) meta.previousClose = r2(z.c * 0.98); else meta.chartPreviousClose = r2(z.c * 0.97); return out(200, { chart: { result: [{ meta }] } }); }
    const open = kr ? 0 : 14.5 * HOUR, len = kr ? 6.5 * HOUR : 6.5 * HOUR, d0 = Math.floor(now / DAY) * DAY, ts = [], cl = [];
    for (let k = 9; k >= 0; k--) { const t = d0 - k * DAY + open; if (t > now) continue; ts.push(t / 1000); cl.push(k === 4 ? null : r2(z.c * (1 + k / 100) * net.up)); }
    if (n % 9 === 0) { ts.length = 0; cl.length = 0; }
    if (sym !== 'KRW=X') meta.currentTradingPeriod = { regular: { start: (d0 + open) / 1000, end: (d0 + open + len) / 1000 } };
    return out(200, { chart: { result: [{ meta, timestamp: ts, indicators: { quote: [{ close: cl }] } }] } });
  };
  const trend = code => { const n = seedOf(code), s = [[1, 1], [1, -1], [-1, -1], [-1, 1]][n % 4]; return n % 10 === 7 ? out(500, '') : n % 10 === 9 ? out(200, []) : out(200, Array.from({ length: 30 }, (_, k) => { const d = new Date(Date.UTC(2026, 11, 21) - k * DAY); return { bizdate: d.toISOString().slice(0, 10).replace(/-/g, ''), closePrice: won(50000 + n % 1000), foreignerPureBuyQuant: (s[0] > 0 ? '+' : '-') + won(1000 + k * 100), organPureBuyQuant: (s[1] > 0 ? '+' : '-') + won(20000 - k * 300) }; })); };
  const div = (code, key) => { const n = seedOf(code); return n % 19 === 0 ? out(500, '') : n % 13 === 0 ? out(200, { [key]: [{ code: 'per', value: '10' }] }) : n % 29 === 0 ? out(200, '<html>') : out(200, { [key]: [{ code: 'per', value: '9.9' }, { code: 'dividendYieldRatio', value: n % 6 ? (n % 500) / 100 + '%' : 'N/A' }] }); };
  const page = (L, q) => ({ stocks: L.slice((+q.page - 1) * +q.pageSize, +q.page * +q.pageSize) });
  const krList = mk => PICK[mk].map((n, i) => ({ itemCode: kr6(n), stockName: '종목 ' + n, stockEndType: n % 7 ? 'stock' : 'etf', marketValue: won((mk === 'KOSPI' ? 900000 : 500000) - i * 1001) })).concat({ itemCode: '999999', stockName: '가짜 국고채 10년', stockEndType: 'etf', marketValue: '99' }, { itemCode: '999998', stockName: '가짜 레버리지', stockEndType: 'etf', marketValue: '98' });
  const usList = ex => PICK.US.filter((n, i) => i % 3 === ['NASDAQ', 'NYSE', 'AMEX'].indexOf(ex)).map(n => { const c = n === 276 ? 'BRK B' : abc(n); return { symbolCode: c, reutersCode: n === 276 ? 'BRKb' : c + '.O', stockName: '미국 ' + n, stockEndType: n % 7 ? 'stock' : undefined, marketValue: won(4e9 - n * 1e5), localTradedAt: '2026-12-21T16:00:00-05:00' }; }).concat({ symbolCode: 'MUNI', reutersCode: 'MUNI', stockName: 'Fake Municipal Income Fund', marketValue: '9,000,000' }, { symbolCode: 'ZERO', reutersCode: 'ZERO', stockName: '값 없음', marketValue: '' });
  const real = Object.fromEntries(Object.keys(SEED).map(c => [c.replace('BRK B', 'BRKb'), c]));
  const ask = url => {
    const u = new URL(url), q = Object.fromEntries(u.searchParams), p = decodeURIComponent(u.pathname), w = p.split('/').filter(Boolean); net.log.push(url.replace(/^https:\/\//, ''));
    if (net.off && net.off.test(url)) return typeof net.bad === 'string' ? out(200, net.bad) : out(503, 'busy');
    switch (u.host) {
      case 'm.stock.naver.com': if (w[2] === 'marketValue') return out(200, page(krList(w[3]), q)); return w[3] === 'trend' ? trend(w[2]) : w[3] === 'integration' ? div(w[2], 'totalInfos') : out(404, '');
      case 'api.stock.naver.com': {
        if (w[1] === 'exchange') return out(200, page(usList(w[2]), q)); const c = real[w[w[0] === 'chart' ? 3 : 1].replace(/\.\w$/, '')] || w[w[0] === 'chart' ? 3 : 1].replace(/\.\w$/, '');
        if (w[0] === 'stock') return div(c, 'stockItemTotalInfos'); const n = seedOf(c); if (n % 16 === 3) return out(500, ''); if (n % 16 === 5) return out(200, []);
        return out(200, bars(n).filter(x => x.ym >= +q.startDateTime.slice(0, 6)).map(x => ({ localDate: x.ym + '01', closePrice: x.c, openPrice: x.o, highPrice: x.h, lowPrice: x.l, accumulatedTradingVolume: x.v })));
      }
      case 'fchart.stock.naver.com': { const n = seedOf(q.symbol); return n % 34 === 0 ? out(200, '<protocol></protocol>') : out(200, '<protocol>' + bars(n).slice(-q.count).map(x => '<item data="' + x.ym + (x.ym === ymOf(LAST) ? '22' : '28') + '|' + [x.o, x.h, x.l, x.c, x.v].join('|') + '" />').join('') + '</protocol>'); }
      case 'query1.finance.yahoo.com': return yahoo(w[w.length - 1], q);
      case 'fred.stlouisfed.org': { let s = 'DATE,DGS10\n'; for (let t = Date.parse(q.cosd); t < o.now(); t += 7 * DAY) { const k = (t - NOW) / (30 * DAY); s += new Date(t).toISOString().slice(0, 10) + ',' + ((net.rate === 'dots' ? new Date(t).getUTCDate() > 22 : new Date(t).getUTCDate() < 5) ? '.' : (4 + (net.rate === 'up' || net.rate === 'dots' ? k / 50 : net.rate === 'down' ? -k / 50 : net.rate === 'turn' ? +(k > -0.7) : Math.sin(k / 3))).toFixed(2)) + '\n'; } return out(200, s); }
      case 'raw.githubusercontent.com': return /weights\.json$/.test(p) ? out(200, WEIGHTS) : net.gbm ? out(200, GBM) : out(404, 'Not Found');
      case 'ac.stock.naver.com': return q.q === '빈' ? out(200, { items: [] }) : out(200, { items: q.q === '배열' ? [[['종목 20', '000020', 'KOSPI', '', 'KOR'], ['종목 109', '000109', '코스닥', '', 'KOR'], ['애플', 'aapl', 'NASDAQ', '', 'USA'], ['이상한 코드', 'A B', '', '', '']]] : [{ code: '000020', name: '종목 20', typeCode: 'KOSPI', nationCode: 'KOR' }, { code: '000020', name: '겹침', typeCode: 'KOSPI' }, { code: '000109', name: '종목 109', typeCode: 'KOSDAQ' }, { code: 'AAPL', name: 'Apple', typeCode: 'NASDAQ', nationCode: 'USA' }, null].concat(Array.from({ length: 12 }, (_, i) => ({ code: 'X' + i, name: '긴 목록 ' + i }))) });
      case 'polling.finance.naver.com': return out(200, { result: { areas: [{ datas: q.query.replace('SERVICE_ITEM:', '').split(',').filter(c => seedOf(c) % 4).map(c => { const z = bars(seedOf(c)).slice(-1)[0]; return { cd: c, nv: z.c, pcv: seedOf(c) % 7 ? r2(z.c * 0.99) : 0 }; }) }] } });
    }
    throw new Error('다른 곳을 부름: ' + u.host);
  };
  return (url, a) => { const r = ask(url); if (r.getResponseCode() >= 400 && !(a && a.muteHttpExceptions)) throw new Error('Request failed for ' + url.slice(0, 40) + ' returned code ' + r.getResponseCode()); return r; };   // 실제처럼: 오류를 안 받겠다고 하지 않으면 멈춤
}
// ---------- 부르는 법: 화면·주문 프로그램·가계부가 부르는 그대로 ----------
// 이름 'doGet.live'·'doPost.save'(점 뒤는 robust.js가 종류를 나누는 데만 씀) → 답 글자, 주문 취소 화면은 {화면: html}
const ask = (ctx, fn, v) => {
  if (/^doPost/.test(fn)) return ctx.doPost({ postData: { contents: JSON.stringify(v) } }).getContent();
  const r = ctx.doGet(v === null ? undefined : { parameter: v }); return r.html !== undefined ? { 화면: r.html } : r.getContent();
};
const get = (x, k, q) => x.ask('doGet_' + k + (q && Object.keys(q)[0] !== k ? ' ' + JSON.stringify(q) : ''), 'doGet.' + k, q === null ? null : q || { [k]: '1' });
const send = (x, b, raw) => raw || !b ? x.rec('doPost_없음', () => x.ctx.doPost({ postData: { contents: raw || 'null' } }).getContent()) : x.ask('doPost_' + (b.op || '없음'), 'doPost.' + (b.op || '없음'), Object.assign({ k: 'mk' }, b));
const site = x => ['sig', 'lite', 'ch', 'pre', 'all'].forEach(k => get(x, k, k === 'sig' ? {} : undefined));
const asked = (x, re) => { const L = x.o.net.log.splice(0).filter(u => re.test(u)).sort(); x.rec('물은 곳', () => L); };
const cut = (x, re, from, to) => { const f = fake(x.o); let n = 0; x.o.fetch = (u, a) => { if (re.test(u) && n++ >= (from || 0) && !(n > to)) throw new Error('Address unavailable: ' + u.slice(0, 30)); return f(u, a); }; };   // re에 맞는 주소가 from번째부터 to번까지 연결이 안 됨(비우면 늘)
const thin = (x, f) => { const g = fake(x.o); x.o.fetch = (u, a) => { const r = g(u, a); let t = r.getContentText(); try { const j = JSON.parse(t); f(j, u); t = JSON.stringify(j); } catch (e) { } return { getResponseCode: () => r.getResponseCode(), getContentText: () => t }; }; };   // 답에서 칸 몇 개를 빼거나 바꿈
const mons = (n, f) => bars(n).map((b, i, L) => { const m = { ym: String(b.ym), date: String(b.ym), open: b.o, high: b.h, low: b.l, close: b.c, vol: b.v }; if (f) f(m, L.length - 1 - i); return m; });   // 서버가 쓰는 월봉 꼴, f(달, 끝에서 몇 번째)
const text = (x, k) => x.ctx.doGet({ parameter: { [k]: '1' } }).getContent();
const HEAD = ['시장', '코드', '이름', '종류', '시총', '시총단위', '최근종가', '10이평', '전달종가', '전달10이평', '신호', '기준일', '개월수', '차트', '점수', '확인', '익절', '판매이평', '배당률', '', '갱신', '2026-12-21 17:09'];
const CH = JSON.stringify(bars(20).slice(-30).map(z => [z.ym, z.o, z.h, z.l, z.c, z.v])), R = (o, us) => { const d = Object.assign({ 시장: us ? 'US' : 'KOSPI', 코드: '000020', 이름: '종목 20', 종류: 'stock', 시총: 900000, 시총단위: '억원', 최근종가: 100, '10이평': 90.5, 전달종가: 80, 전달10이평: 85, 신호: '위', 기준일: '2026-12-21', 개월수: 47 }, o); return HEAD.slice(0, 19).map(h => d[h] === undefined ? '' : d[h]); };
// 시험마다 새로 쓰는 가짜 주식 시트
const base = () => ({
  한국: [HEAD, R({ 신호: '매수', 점수: 77, 차트: CH, 배당률: 1.5 }), R({ 코드: '000109', 시장: 'KOSDAQ', 신호: '위', 확인: '202611|64', 익절: '도달|2.31|202612', 차트: CH, 배당률: 0, 판매이평: 88 }), R({ 코드: '000053', 신호: '아래' }), R({ 코드: '000029', 신호: '매도', 차트: '깨진 글', 배당률: '' }), R({ 코드: '000031', 신호: '위', 확인: '~202610|12', 차트: CH })],
  미국: [HEAD.map(h => h === '2026-12-21 17:09' ? '2026-12-22 07:02' : h), R({ 코드: 'FC', 신호: '유예', 차트: CH, 배당률: 3.21 }, 1), R({ 코드: 'TRUE', 이름: '=이름', 신호: '위', 익절: '하락|2.02|202611', 차트: CH }, 1), R({ 코드: 'IH', 신호: '위' }, 1)],
  로그: [['2026-12-01 13:34:00', 'setup', '옛 기록']],
  내일지: [['내일지 (비공개 데이터, 지우지 마세요)', 1700000000000], [JSON.stringify({ trades: [{ id: 1, d: '2026-11-02', code: '000020', name: '가', side: 'B', qty: 10, cur: 'KRW' }] })]]
});
const T = (id, d, code, side, qty, cur, name) => ({ id, d, code, side, qty, cur: cur || 'KRW', name });
const P = (...a) => Object.assign(T(...a), { px: a[5] ? 50 : 1000, fee: 3, fx: a[5] ? 1300 : 1 });   // 값이 있는 체결
const book = o => s => { const t = JSON.stringify(o); s.내일지 = [['내일지', 5]].concat(Array.from({ length: Math.ceil(t.length / 40000) }, (_, i) => [t.substr(i * 40000, 40000)])); };
module.exports = {
  bars, seedOf, PICK, fake, WEIGHTS, kr6, abc,
  dir: 'apps-script', sheets: base, props: { MY_KEY: 'mk' }, now: NOW, opt: { spare: 990 }, ignore: ['b'],   // spare = 탭의 빈 줄(실제 시트처럼 1,000줄쯤)
  setup: (ctx, o) => { o.net = Object.assign({ up: 1, log: [], rate: 'wave' }, o.net0); o.fetch = fake(o); },
  ask, codes: ['nokey', 'badkey', 'badop', 'conflict', 'nodata', 'badjson', 'nobatch'],   // 화면·주문 프로그램·가계부가 알아듣는 오류 말
  logs: ['로그'],   // 멈춰도 까닭을 적는 탭
  okBad: [['update ⇒ 잠그기 전에', '1분 동안 받는 일이라 배당률만 먼저 읽고 잠그지 않음. 그 탭은 하루 한 번 이 함수만 씀(update.gs RULES)'], ['setup ⇒ ', '처음 한 번 편집기에서 손으로 — 안 되면 오류가 보여야 함'], ['doGet.live ⇒ URI malformed', '반쪽 그림 글자는 주소로 올 수 없음']],
  // 바깥 사이트가 안 될 때(robust.js): fetchAll은 하나만 연결이 안 돼도 전체가 오류로 멈춤
  net: Object.fromEntries(Object.entries({
    '연결이 안 될 때': () => { throw new Error('Address unavailable: https://query1.finance.yahoo.com'); }, 'HTML 오류 쪽': () => [502, '<html>Bad Gateway</html>'], '너무 자주 물었다고 할 때': () => [429, '{"error":"Too Many Requests"}'], '200인데 HTML': () => [200, '<html>점검 중</html>'], '빈 답': () => [200, ''],
    '모르는 꼴의 답': u => [200, JSON.stringify(/chart\/foreign|trend/.test(u) ? [{}, null] : /chart/.test(u) ? { chart: { result: [{}] } } : /marketValue/.test(u) ? { stocks: [{}] } : { items: [null, {}, [[]]], result: { areas: [{}, { datas: [{}] }] }, totalInfos: [null], stockItemTotalInfos: {} })]
  }).map(([k, f]) => [k, o => { const was = o.fetch; o.fetch = (u, a) => { const [code, t] = f(u); if (code >= 400 && !(a && a.muteHttpExceptions)) throw new Error('Request failed for ' + u.slice(0, 40) + ' returned code ' + code); return { getResponseCode: () => code, getContentText: () => t }; }; return () => { o.fetch = was; }; }])),
  before: x => { if (x.sheets.한국 && x.sheets.미국) x.ctx.warmSite(); },   // 저장본을 먼저 채워 둠 → 갱신이 저장본을 안 버리면 after에서 드러남
  after: (x, name) => {   // 저장본 = 지금 시트로 새로 만든 것
    if (name === 'robust') x.o.fetch = fake(x.o);   // 금리는 바깥에 다시 물어야 해서, 바깥 장애 시험이라도 견줄 때는 되는 것으로
    const K = ['sig', 'lite', 'ch', 'pre', 'all'], a = K.map(k => text(x, k)); x.ctx.CacheService.getScriptCache()._m.clear(); x.ctx.__fresh(); return K.filter((k, i) => text(x, k) !== a[i]).map(k => '저장본이 지금 시트와 다름: ' + k);
  },
  tidy: tabs => { (tabs.로그 || []).forEach(r => { if (typeof r[2] === 'string') r[2] = r[2].replace(/ \[(.*)초\]$/, (m, t) => ' [' + t.split(' / ').filter(p => !/ -?\d+\.\d$/.test(p)).join(' / ') + ']'); }); return tabs; },   // 단계마다 걸린 시간은 코드 구조에 따라 달라 뺌(알림 말은 남김)
  data: /us_etf\.gs$/,   // 자료 표뿐인 파일(mutate.js가 안 바꿔 봄)
  cases: {
    kr: { run: x => { x.call('updateKR'); asked(x, /chart|sise|trend|integration/); site(x); site(x); } },
    us: { run: x => { x.call('updateUS'); asked(x, /chart|basic/); site(x); } },
    // 매매일(12월 30일): 아침 갱신이 미국을 확정 → 그날 밤·말일 장 뒤의 갱신은 시트를 그대로 둠 → 새 달 첫 장(1월 4일) 뒤에 새로. 보유 종목 답의 '확정' = 매매일 전날 종가
    dealDay: { now: Date.UTC(2026, 11, 29, 22, 5), run: x => { const on = (d, up) => { x.o.net.up = up; thin(x, j => (j.stocks || []).forEach(s => { if (s.localTradedAt) s.localTradedAt = d + 'T16:00:00-05:00'; })); x.call('updateUS'); get(x, 'hold', { hold: '000020.KS,FC,IH' }); x.rec('로그·적어 둔 것', () => [x.sheets.로그.length, x.sheets.로그[x.sheets.로그.length - 1][2].slice(0, 20), JSON.parse(x.props.PICK_US_202612 || '{}').at, x.sheets.미국[1].slice(0, 7), Object.keys(JSON.parse(x.props.PICKED_US || '{}'))]); };
      on('2026-12-29', 1); x.later(DAY); on('2026-12-30', 1.1); x.later(2 * DAY); on('2026-12-31', 1.2); x.later(3 * DAY); on('2027-01-04', 1.3); } },
    dealLate: { now: Date.UTC(2026, 11, 30, 22, 5), run: x => { thin(x, j => (j.stocks || []).forEach(s => { if (s.localTradedAt) s.localTradedAt = '2026-12-30T16:00:00-05:00'; })); x.call('updateUS'); x.call('updateUS'); x.rec('로그', () => x.sheets.로그.map(r => r[2].slice(0, 20))); } },   // 매매일 아침 갱신이 안 됐으면 늦게라도 한 번
    // 지난달 후보였는지 적어 둔 것이 있으면: 모두 후보였음 → 새 후보 없음, 아무도 아니었음 → 지난달 월말에만 채운 종목이 이번 달 후보로
    picked: { run: x => { const n = () => x.sheets.미국.slice(1).filter(r => r[15] && r[15][0] !== '~').map(r => r[1]), all = x.ctx.naverUSTop_(550).map(s => s.code).join(','); ['{}', '{"202611":""}', JSON.stringify({ 202611: all })].forEach(p => { x.props.PICKED_US = p; x.call('updateUS'); x.rec('미국 후보', n); }); get(x, 'pre'); } },
    days: { run: x => { x.call('updateAll'); for (let k = 0; k < 8; k++) { x.o.net.up = 1 + k / 50; x.later(DAY); x.call('updateKR'); if (k > 5) x.call('updateUS'); asked(x, /integration|basic/); } site(x); } },   // 배당률은 종목마다 7일에 한 번만 새로
    rateUp: { opt: { net0: { rate: 'up' } }, run: x => { x.call('updateAll'); site(x); } },
    rateDown: { opt: { net0: { rate: 'down' } }, run: x => { x.call('updateAll'); site(x); } },
    rateFail: { opt: { net0: { off: /fred/ } }, run: x => { x.call('updateKR'); get(x, 'sig', {}); x.o.net.off = null; x.o.net.rate = 'up'; x.call('updateKR'); get(x, 'pre'); } },
    gbm: { opt: { net0: { gbm: 1 } }, run: x => { x.call('updateAll'); site(x); } },
    noModel: { opt: { net0: { off: /raw\.github/ } }, run: x => { x.call('updateAll'); site(x); } },
    yahooDown: { opt: { net0: { off: /yahoo/ } }, run: x => { x.call('updateAll'); site(x); get(x, 'hold', { hold: '000020.KS,FC' }); get(x, 'live', { live: '000020,000109,FC' }); get(x, 'px', { px: '000020' }); } },
    naverDown: { opt: { net0: { off: /fchart|foreign|trend|integration|basic|polling|ac\.stock/ } }, run: x => { x.call('updateAll'); site(x); get(x, 'live', { live: '000020,000109,FC' }); get(x, 'flow', { flow: '000020' }); get(x, 'q', { q: '삼성' }); } },
    naverHtml: { opt: { net0: { off: /fchart|foreign|trend|integration|basic|polling|ac\.stock/, bad: '<html>' } }, run: x => { x.call('updateAll'); site(x); get(x, 'live', { live: '000020,000109,FC' }); get(x, 'flow', { flow: '000020' }); get(x, 'q', { q: '삼성' }); } },
    listDown: { run: x => { x.o.net.off = /marketValue/; x.rec('updateKR(목록 안 됨)', () => { try { x.ctx.updateKR(); return '안 멈춤'; } catch (e) { return '멈춤'; } }); site(x); } },   // 목록을 못 받으면 시트를 안 건드림
    noApi: { opt: { noApi: true }, run: x => { x.call('updateAll'); site(x); x.later(DAY); x.call('updateKR'); site(x); send(x, { op: 'load' }); send(x, { op: 'save', base: 1700000000000, data: { a: "'따옴표", b: '=1+1' } }); send(x, { op: 'load' }); send(x, { op: 'value' }); } },
    setup: { sheets: () => ({ 시트1: [] }), run: x => { x.call('setup'); x.call('setup'); site(x); x.call('updateAll'); site(x); } },
    noTabs: { tag: '없는 탭이 있을 때', sheets: () => ({ 시트1: [['메모']] }), run: x => { site(x); send(x, { op: 'value' }); send(x, { op: 'load' }); send(x, { op: 'save', data: { a: 1 } }); send(x, { op: 'load' }); x.call('updateKR'); site(x); } },
    oneTab: { tag: '없는 탭이 있을 때', prep: s => { delete s.미국; s.한국.length = 1; }, run: x => { site(x); x.call('updateUS'); site(x); } },
    sheet: { run: x => { site(x); get(x, '없음', null); get(x, 'sig', { 모름: '1' }); x.call('warmSite'); site(x); x.later(7 * HOUR); site(x); } },
    journal: { run: x => { const D = n => ({ trades: Array.from({ length: n }, (_, i) => T(i, '2026-12-01', kr6(i), 'B', i, 'KRW', '이름 ' + i)), memo: '"따옴표"와 \\ 역빗금' }); send(x, { op: 'load' }); send(x, { op: 'save', base: 0, data: { a: 1 } }); send(x, { op: 'save', base: 1700000000000, data: D(1600) }); const r = send(x, { op: 'load' }); x.later(MIN);
      const w = send(x, { op: 'save', base: r.rev, data: D(3) }); send(x, { op: 'load' }); send(x, { op: 'save', base: r.rev, data: { 늦음: 1 } }); send(x, { op: 'save', base: w.rev + MIN, data: { 되돌린시트: 1 } }); send(x, { op: 'save', base: w.rev, data: null }); send(x, { op: 'load' }); send(x, { op: 'value' }); } },
    emoji: { run: x => { const D = { a: 'x' + '😀'.repeat(25000), b: '가'.repeat(100) + '👨‍👩‍👧' }; send(x, { op: 'save', base: 1700000000000, data: D }); const r = send(x, { op: 'load' }); x.rec('그림 글자가 나눈 자리에 걸려도 그대로', () => JSON.stringify(r.data) === JSON.stringify(D)); } },
    dates: { prep: (s, M) => { s.한국[0][21] = new M.SC(46377 + 17 / 24 + 9 / 1440); s.한국[1][11] = new M.SC(46377); s.미국[0][21] = '2026-12-21T22:02:00.000Z'; }, run: x => { site(x); } },   // 갱신 시각·기준일 칸이 글자가 아니라 날짜로 바뀌어 있어도 한국 시각 글자로
    rules: { run: x => x.rec('종목 범위·제외 규칙이 학습 목록(tools/learn/1_lists.js)과 같은지', () => { const s = require('fs').readFileSync(require('path').join(__dirname, '../../learn/1_lists.js'), 'utf8'), n = k => +new RegExp('const ' + k + ' = .*: (\\d+)\\);').exec(s)[1], re = k => new RegExp('^const ' + k + ' = (/.*/i?);', 'm').exec(s)[1], C = x.ctx.CFG; return { 수: ['KOSPI_N', 'KOSDAQ_N', 'US_N'].map(k => C[k] === n(k)), 제외: [String(x.ctx.EXCLUDE_RE) === re('EXCLUDE'), String(x.ctx.EXCLUDE_US_RE) === re('EXCLUDE_US')] }; }) },
    keys: { run: x => { send(x, { op: 'load', k: '틀림' }); send(x, null, 'null'); send(x, null, '{'); send(x, { op: '모름' }); send(x, {}); delete x.props.MY_KEY; send(x, { op: 'load' }); } },
    // 시트의 글이 깨졌거나(잘림·칸에 잘못 친 글) 저장한 적이 있는데 비어 있으면 읽기도 저장도 안 하고 멈춤. 저장 번호만 지워졌으면 합치게 돌려줌
    broken: { run: x => { const S = x.sheets, good = S.내일지, all = () => { send(x, { op: 'load' }); send(x, { op: 'value' }); send(x, { op: 'save', base: 1700000000000, data: { a: 1 } }); send(x, { op: 'save', base: 0, data: { a: 1 } }); x.rec('시트', () => S.내일지); };
      [[good[0], ['{깨짐']], [good[0], [good[1][0].slice(0, 30)]], [good[0], [5]], [good[0], ['[1]']], [good[0], ['null']], [good[0]], [good[0], ['메모'], good[1]], [['', ''], good[0], good[1]]].forEach(v => { S.내일지 = v; all(); });
      S.내일지 = [['내일지', ''], good[1]]; send(x, { op: 'load' }); send(x, { op: 'save', base: 1700000000000, data: { a: 1 } }); send(x, { op: 'save', base: 0, data: { a: 1 } }); send(x, { op: 'load' }); } },
    busy: { opt: { lockBusy: true }, run: x => { x.rec('바쁠 때', () => ['load', 'save'].map(op => JSON.parse(x.ctx.doPost({ postData: { contents: JSON.stringify({ k: 'mk', op, base: 9e15, data: {} }) } }).getContent()).ok)); } },
    value: { prep: book({ del: [9], trades: [T(1, '2026-11-02', '000020', 'B', 10), T(2, '2026-11-03', '000020', 'S', 4), T(3, '2026-11-03', 'BRK.B', 'B', 2.5, 'USD'), T(4, '2026-11-04', 'fc', 'B', 3, 'USD'), T(5, '2026-10-01', 'FC', 'S', 99, 'USD'), T(6, '2026-11-05', '000109', 'B', 7), T(7, '2026-11-05', '', 'B', 1, 'KRW', '코드 없는 것'), T(8, '2026-11-05', 'NOPE', 'B', 1, 'USD'), T(9, '2026-11-06', '000053', 'B', 100), T(10, '2026-11-07', '000029', 'D', 5), T(11, '2026-11-08', '000086', 'B', 1), T(12, '2026-11-09', '000086', 'S', 1)] }),
      run: x => { send(x, { op: 'value' }); x.later(7 * HOUR); send(x, { op: 'value' }); x.o.net.off = /KRW/; send(x, { op: 'value' }); x.o.net.off = /yahoo/; send(x, { op: 'value' }); } },
    // 날마다 주식에 넣은 돈: 산 돈 + 수수료, 판 돈은 수수료·세금을 빼고 · 달러는 적힌 환율(없으면 지금 환율) · 원화 체결에 적힌 환율은 안 씀 · 배당과 지운 줄은 뺌
    valueBuys: { prep: book({ del: [6], trades: [[1, '2026-11-30', 'B', 3, { px: 1000, fee: 10, fx: 1334 }], [2, '2026-11-30', 'S', 1, { px: 1200, fee: 5, tax: 3 }], [3, '2026-12-31', 'B', 2, { px: 50.5, cur: 'USD', fx: 1300, code: 'FC' }], [4, '2026-12-30', 'B', 1, { px: 10, cur: 'USD', code: 'FC' }], [5, '2026-12-30', 'D', 0, { amt: 999 }], [6, '2026-12-30', 'B', 9, { px: 9 }]].map(r => Object.assign(T(r[0], r[1], '000020', r[2], r[3]), r[4])) }), run: x => { send(x, { op: 'value' }); } },
    // 원화만 있으면 환율이 안 돼도 됨 · 같은 날 산 것과 판 것은 넣은 차례(번호)대로 · 코드도 이름도 없는 줄은 뺌 · 25종목째부터는 값을 못 받은 것으로
    // 지난달 마감 평가(prev): 1일(말일 종가) → 첫 거래일(4일)에 판 돈으로 산 것도 지난달 몫이고 그날 종가로 → 그 뒤 산 것은 이달 것 → 15일부터는 prev 없음. 사용자 "12월 가계부에 한 덩어리로", "평가수익은 12월 종가기준으로"
    valuePrev: { now: Date.UTC(2027, 0, 1, 1, 0), prep: book({ trades: [P(1, '2026-12-30', '000020', 'B', 10), P(2, '2026-12-31', 'FC', 'B', 2, 'USD')] }), run: x => { const add = (...L) => { const S = x.sheets.내일지, o = JSON.parse(S[1][0]); o.trades.push(...L); S[1][0] = JSON.stringify(o); };
      send(x, { op: 'value' }); x.later(3 * DAY + 8 * HOUR); add(P(3, '2027-01-04', 'FC', 'S', 1, 'USD'), P(4, '2027-01-04', '000109', 'B', 3)); send(x, { op: 'value' }); x.later(3 * DAY); add(P(5, '2027-01-07', '000109', 'B', 2)); send(x, { op: 'value' }); x.later(8 * DAY); send(x, { op: 'value' }); } },
    valueKrw: { prep: book({ trades: [T(2, '2026-11-02', '000020', 'S', 4), T(1, '2026-11-02', '000020', 'B', 10), T(3, '2026-11-02', '', 'B', 5, 'KRW', ''), T(4, '2026-11-02', '000053', 'B', 1e-10)] }), run: x => { x.o.net.off = /KRW/; send(x, { op: 'value' }); } },
    valueMany: { prep: book({ trades: PICK.KOSPI.slice(0, 27).map((n, i) => T(i + 1, '2026-11-02', kr6(n), 'B', 1)) }), run: x => { send(x, { op: 'value' }); } },
    valueNone: { prep: book({ trades: [T(1, '2026-11-02', '000020', 'B', 1), T(2, '2026-11-02', '000020', 'S', 5)] }), run: x => { send(x, { op: 'value' }); } },
    // 받는 곳이 연결이 안 될 때: 한 번이면 다시 물어 다 받음 · 늘 안 되면 다른 곳으로 · 둘 다 안 되거나 빠지는 종목이 많으면(5분의 1 넘게) 시트를 그대로 둠
    netOnce: { run: x => { cut(x, /finance\.yahoo/, 45, 46); x.call('updateKR'); asked(x, /chart/); cut(x, /raw\.github|trend/, 0, 1); x.call('updateKR'); site(x); } },
    netDead: { run: x => { cut(x, /finance\.yahoo/); x.call('updateAll'); asked(x, /chart/); site(x); send(x, { op: 'value' }); get(x, 'live', { live: '000020,000109,FC' }); get(x, 'hold', { hold: '000020.KS' }); } },
    netAll: { run: x => { cut(x, /finance\.yahoo|fchart|foreign/); x.call('updateKR'); x.call('updateUS'); site(x); cut(x, /marketValue/); x.call('updateKR'); x.o.fetch = fake(x.o); x.o.net.off = /marketValue/; x.o.net.bad = '{"stocks":null}'; x.call('updateKR'); site(x); } },
    netPart: { run: x => { const L = PICK.KOSPI.filter(n => n % 34).map(kr6), go = n => { x.o.net.off = new RegExp('yahoo|symbol=(' + L.slice(0, n).join('|') + ')&'); x.call('updateKR'); site(x); }; go(12); go(11); } },
    oddRow: { run: x => { const f = x.o.fetch; x.o.fetch = (u, a) => /foreign\/item\/FC|000020\/trend/.test(u) ? { getResponseCode: () => 200, getContentText: () => '[null]' } : f(u, a); x.call('updateUS'); get(x, 'flow', { flow: '000020,000109' }); site(x); } },   // 한 종목의 답만 이상한 꼴
    cacheDown: { run: x => { x.o.cacheDown = true; site(x); get(x, 'live', { live: '000020' }); get(x, 'flow', { flow: '000109' }); x.call('updateKR'); x.o.cacheDown = false; x.call('warmSite'); site(x); } },   // 못 버린 저장본은 4시간마다 도는 warmSite가 바꿈
    // 두 기기: 다른 기기가 먼저 저장했으면 그 자료를 돌려줌 · 저장하는 사이에 끼어들지 못함
    two: { run: x => { const B = x.other(), P = b => JSON.parse(ask(B, 'doPost', Object.assign({ k: 'mk' }, b))), rev = P({ op: 'load' }).rev; let r; send(x, { op: 'save', base: rev, data: { a: 1 } }); x.rec('다른 기기가 앞의 번호로 저장', () => P({ op: 'save', base: rev, data: { b: 1 } }));
      const now = P({ op: 'load' }).rev; x.midRead(() => { r = P({ op: 'save', base: now, data: { c: 1 } }); }); send(x, { op: 'save', base: now, data: { d: 1 } }); x.rec('저장하는 사이에 다른 기기', () => r); send(x, { op: 'load' }); } },
    lostSave: { opt: { apiLost: 1 }, run: x => { send(x, { op: 'save', base: 1700000000000, data: { a: 1, b: '가'.repeat(90000) } }); send(x, { op: 'load' }); x.o.apiLost = 1; x.call('updateKR'); site(x); } },   // 다 쓰였는데 답만 못 받음
    cancelMid: { run: x => { const B = x.other(), PS = x.ctx.PropertiesService, g = PS.getScriptProperties; send(x, { op: 'notify', batch: 'z' }); const t = JSON.parse(x.props.B_z).t; let on = true;
      PS.getScriptProperties = () => { const p = g(); return Object.assign({}, p, { setProperties: o => { if (on) { on = false; ask(B, 'doGet', { cancel: 'z', t }); } return p.setProperties(o); } }); };   // 상태를 읽은 뒤·쓰기 바로 전에
      send(x, { op: 'notify', batch: 'z' }); send(x, { op: 'status', batch: 'z' }); send(x, { op: 'notify', batch: 'z' }); } },   // 알림을 보내는 사이에 취소를 누름 → 취소가 남아야 함
    // 답에 있어야 할 칸이 빠졌을 때(그 칸만 기본값으로, 멈추지 않음)
    thin: { run: x => { thin(x, (j, u) => { const r = j.chart && j.chart.result && j.chart.result[0]; if (r) { const m = r.meta, q = r.indicators && r.indicators.quote[0]; if (m.currency === 'USD') delete m.gmtoffset; delete m.currency; delete m.regularMarketTime; delete m.currentTradingPeriod; if (q && q.high) { q.high = q.high.map((v, i) => i % 3 ? v : null); q.low = q.low.map((v, i) => i % 3 ? v : 0); } }
        (j.stocks || []).forEach((s, i) => { delete s.localTradedAt; if (i % 2) delete s.reutersCode; if (i === 3) s.marketValue = '-'; }); if (/ac\?q/.test(u)) delete j.items; if (j.result && j.result.areas) j.result.areas.unshift({}); if (j.datas) delete j.datas; if (j.totalInfos && /0000[0-4]/.test(u)) delete j.totalInfos; });
      x.call('updateAll'); asked(x, /basic/); site(x); get(x, 'live', { live: '000020,000109,FC,BRK-B' }); get(x, 'px', { px: '000020,FC,KRW=X' }); get(x, 'q', { q: '삼성' }); get(x, 'hold', { hold: '000020.KS,FC' }); } },
    zero: { run: x => { thin(x, j => { if (j.result && j.result.areas) j.result.areas[0].datas.forEach((d, i) => { if (i % 2) d.nv = 0; }); }); get(x, 'live', { live: '000020,000109,000053,000086' }); } },   // 지금 값 0원 = 못 받은 것(야후로)
    oneRow: { prep: s => { s.한국.length = 2; s.미국.length = 1; }, run: x => { site(x); x.call('updateUS'); site(x); } },
    turn: { opt: { net0: { rate: 'turn' } }, run: x => { x.call('updateAll'); site(x); } },   // 금리가 이번 달에 막 오르기 시작
    dots: { opt: { net0: { rate: 'dots' } }, run: x => { x.call('updateAll'); site(x); } },   // 달 끝 값이 빈 날('.')이면 그 앞의 값
    modelRetry: { run: x => { cut(x, /weights\.json/, 0, 2); x.call('updateKR'); site(x); } },   // 점수 모델을 두 번 못 받고 세 번째에
    late: { run: x => { x.o.trigDown = true; x.call('updateKR'); x.o.trigDown = false; site(x); const S = x.ctx.SpreadsheetApp, g = S.getActive; let on = 1; S.getActive = () => { if (on-- > 0) throw new Error('시트가 답 안 함'); return g(); }; x.ctx.__fresh(); x.ctx.CacheService.getScriptCache()._m.clear(); x.o.noApi = true; x.call('warmSite'); x.o.noApi = false; site(x); } },   // 예약을 못 걸어도 갱신은 됨 · 미리 채우기가 안 되면 로그에
    top: { run: x => { const go = (f, ...a) => x.rec(f + ' ' + a, () => { const L = x.ctx[f](...a); return [L.length, L.slice(0, 12), L.slice(-2)]; }); go('naverUSTop_', 9); go('naverUSTop_', 1e4); [1, 3, 60].forEach(n => go('naverTop_', 'KOSPI', n)); go('naverTop_', 'KOSDAQ', 5); } },   // 시총 큰 차례로 앞 n개
    // 특별한 월봉: 거래정지로 값이 그대로·거래량 0·고가=저가·딱 25/59/60/61달
    odd: { run: x => { x.o.fetch = fake(x.o); const f4 = v => typeof v === 'number' ? +v.toPrecision(4) : v, flat = k => (m, i) => { if (i < k) { m.open = m.high = m.low = m.close = 5000; m.vol = 0; } }, L = [['그대로 3달', 29, flat(3)], ['그대로 14달', 53, flat(14)], ['거래량 0', 44, (m, i) => { if (i < 40) m.vol = 0; }], ['고가=저가', 86, (m, i) => { m.high = m.low = m.close; }], ['뛰었다 멈춤', 116, (m, i) => { m.open = m.high = m.low = m.close = i > 11 ? 1000 : i > 4 ? 1200 : 1500; }]].concat([25, 26, 59, 60, 61].map(n => [n + '달', 9002, null, n]));
      ['KOSPI', 'US'].forEach(mk => L.forEach(([t, n, f, len]) => x.rec(mk + ' ' + t, () => { const m = mons(n, f).slice(-(len || 47)), s = { market: mk, type: n % 2 ? 'etf' : 'stock', code: '1', name: 'n', cap: 1, capUnit: '억원' }, c = x.ctx.closes_(m), g = x.ctx.signal_(mk, c); return [Object.values(x.ctx.feats_(m, s)).map(f4), x.ctx.scoreMonthly_(m, s), g, x.ctx.confirmInfo2_(s, m), x.ctx.tpInfo_(m)]; }))); } },
    live: { run: x => { const L = '000020, 000109,000002,fc,BRK-B,KRW=X,NOPE,,999997'; get(x, 'live', { live: L }); x.o.net.up = 2; get(x, 'live', { live: L }); x.later(4000); x.ctx.CacheService.getScriptCache()._m.clear(); get(x, 'live', { live: L }); get(x, 'live', { live: Array.from({ length: 40 }, (_, i) => kr6(i)).join(',') }); get(x, 'live', { live: ',' });
      x.rec('한국·미국을 같이 물을 때 바깥에 다녀온 번 수', () => { const U = x.ctx.UrlFetchApp, f = U.fetchAll; let n = 0; U.fetchAll = a => { if (a.length) n++; return f(a); }; try { x.ctx.liveFetch_(['000109', 'FC']); } finally { U.fetchAll = f; } return n; }); } },
    px: { run: x => { const L = '000020,000109,FC,BRK-B,KRW=X,NOPE,000009,BRK B'; get(x, 'px', { px: L }); x.later(7 * HOUR); get(x, 'px', { px: L }); x.later(8 * HOUR); get(x, 'px', { px: L }); get(x, 'px', { px: ',' }); } },
    flow: { run: x => { get(x, 'flow', { flow: '000020,000109, 000031,000069,FC,000147,000019,abc' }); x.o.net.off = /trend/; get(x, 'flow', { flow: '000020,000109, 000031,000069,FC,000147,000019,abc' }); get(x, 'flow', { flow: '000053' }); get(x, 'flow', { flow: 'FC' }); } },
    find: { run: x => { ['삼성', '배열', '빈', ' '].forEach(q => get(x, 'q', { q })); } },
    div: { run: x => { const L = '000020,000109,FC,BRK-B,NOPE,000053.KS,000009'; get(x, 'div', { div: L }); get(x, 'div', { div: L }); x.later(7 * HOUR); x.o.net.off = /yahoo/; get(x, 'div', { div: L }); } },   // 배당: 6시간 기억, 안 되면 빈 답
    fx: { run: x => { x.later(14.5 * HOUR); get(x, 'fx', { fx: '2026-12-22' }); ['2026-12-18', '2026-12-20', '2026-07-15', '2026-07-01', '2026-12-21', '2027-02-30', '12/20', '<b>'].forEach(d => get(x, 'fx', { fx: d })); x.o.net.off = /yahoo/; get(x, 'fx', { fx: '2026-12-18' }); get(x, 'fx', { fx: '2026-11-03' }); } },   // 지난 날의 환율: 한국 아침 8시 반에 어제 것, 평일, 일요일, 빈 값인 날, 여름 시간, 어제, 없는 날, 틀린 글, 기억한 답, 안 될 때
    hold: { run: x => { get(x, 'hold', { hold: PICK.KOSPI.map(n => kr6(n) + '.KS').slice(0, 30).join(',') + ',FC,BRK-B,NOPE,<b>, ,000109.KQ,000109.KS' }); get(x, 'hold', { hold: PICK.KOSPI.slice(30).map(n => kr6(n) + '.KS').concat(PICK.KOSDAQ.map(n => kr6(n) + '.KQ')).join(',') }); get(x, 'hold', { hold: PICK.US.filter(n => n !== 276).map(abc).join(',') }); get(x, 'hold', { hold: '<' }); get(x, 'hold', { hold: 'SH08,SH01,0099Z0.KS' }); } },   // SH08·0099Z0(글자가 든 국내 코드) = 상장 여덟 달(신호 없이 월봉만), SH01 = 한 달(안 줌)
    order: { props: { B_old: '{"t":"x","c":0,"n":1,"at":1}', B_bad: '{', OTHER: '1' }, run: x => { send(x, { op: 'status', batch: '2026-12-23' }); send(x, { op: 'notify', batch: '2026-12-23', subject: '<제목>', intro: '안내 & 말', lines: ['가 1주', '나 <b>2주</b>'], stage: '2시간 전' }); send(x, { op: 'notify', batch: '2026-12-23' }); send(x, { op: 'notify', batch: '!!' }); send(x, { op: 'notify' }); send(x, { op: 'status' }); send(x, { op: 'status', batch: '2026-12-23' });
      const st = JSON.parse(x.props['B_2026-12-23']); get(x, 'cancel', { cancel: '2026-12-23', t: '틀림' }); get(x, 'cancel', { cancel: '2026-12-23', t: st.t }); get(x, 'cancel', { cancel: '2026-12-23', t: st.t }); get(x, 'cancel', { cancel: '없는것', t: '1' }); send(x, { op: 'status', batch: '2026-12-23' }); send(x, { op: 'notify', batch: '2026-12-23', stage: '1시간 전' }); x.later(41 * DAY); send(x, { op: 'notify', batch: 'b2' }); } }
  }
};
