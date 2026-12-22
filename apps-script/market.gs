// =====================================================
// 주식 서버
// FILE   : market.gs
// ROLE   : 바깥 시세 자료 받기 — 시총 순위(네이버), 월봉(야후·네이버), 외국인·기관 순매수(네이버)
// RULES  : 주소와 응답 모양은 여기만 안다. 월봉은 어디서 받아도 같은 꼴 [{ym 'YYYYMM', date, open, high, low, close, vol}](오래된 것부터, 마지막 = 이번 달 최근 값)
//          여러 개는 fetchAll_로 한꺼번에(하나씩 돌며 받지 않는다). 못 받은 것(오류 답·연결 안 됨)은 null, 부른 쪽이 정한다
// =====================================================

function num_(v) { return amt_(v) || 0; }   // '1,234'·'+5' → 숫자, 못 읽으면 0
function round_(x) { return blank_(x) || !isFinite(x) ? '' : Math.round(x * 100) / 100; }   // 소수 둘째 자리까지, 값이 없으면 빈칸

var NET_ERR_ = '';   // 마지막 연결 오류(목록을 못 받아 멈출 때 까닭으로 적음)
function fetchAll_(urls, size) {   // → 주소마다 글자(200이 아니거나 연결이 안 되면 null). size = 한꺼번에 받는 수(비우면 CFG.BATCH)
  var out = [], n = size || CFG.BATCH, down = 0;
  for (var i = 0; i < urls.length; i += n) {
    var ask = urls.slice(i, i + n).map(function (u) { return { url: u, headers: CFG.UA, muteHttpExceptions: true }; }), got = null;
    // 하나만 연결이 안 돼도 묶음 전체가 오류로 멈춤 → 다시 물음. 모두 세 번이면 그곳이 안 되는 것으로 보고 나머지는 못 받은 것으로(하루 갱신이 실행 시간 한도를 넘지 않게)
    while (!got && down < 3) try { got = UrlFetchApp.fetchAll(ask); } catch (e) { down++; NET_ERR_ = String(e && e.message || e).slice(0, 120); console.log('연결이 안 됨 ' + down + '번: ' + NET_ERR_); }
    ask.forEach(function (x, k) { out.push(got && got[k].getResponseCode() === 200 ? got[k].getContentText() : null); });
  }
  return out;
}

// ---------- 시총 순위 ----------
// 순위 쪽들을 한꺼번에 받음 → 쪽마다 종목 목록. 못 받은 쪽은 한 번 더, 그래도 안 되면 멈춤(그냥 가면 그 쪽의 100종목이 조용히 빠짐 — 시트는 어제 것 그대로 둠)
function pages_(urls) {
  var list = function (t) { var d = jsonOf_(t); return d && Array.isArray(d.stocks) ? d.stocks : null; }, got = fetchAll_(urls).map(list), bad = [];
  got.forEach(function (L, i) { if (!L) bad.push(i); });
  if (bad.length) fetchAll_(bad.map(function (i) { return urls[i]; })).forEach(function (t, k) { got[bad[k]] = list(t); });
  got.forEach(function (L, i) { if (!L) throw new Error('시총 목록을 못 받았어요(' + urls[i].replace(/^.*(KOSPI|KOSDAQ|NASDAQ|NYSE|AMEX).*page=(\d+).*$/, '$1 $2쪽') + ').' + (NET_ERR_ ? ' ' + NET_ERR_ : '')); });
  return got;
}
function naverTop_(market, n) {   // 코스피·코스닥 앞 n개(제외 종목 빼고)
  var url = function (p) { return 'https://m.stock.naver.com/api/stocks/marketValue/' + market + '?page=' + p + '&pageSize=100'; }, urls = [], out = [];
  for (var p = 1; p <= Math.ceil(n / 100) + 1; p++) urls.push(url(p));   // 제외 종목이 섞이니 한 쪽 더
  for (var got = pages_(urls), i = 0; out.length < n; i++) {
    var L = got[i] || pages_([url(i + 1)])[0]; if (!L.length) break;
    L.forEach(function (x) {
      if (out.length < n && !EXCLUDE_RE.test(x.stockName)) out.push({ market: market, code: x.itemCode, yahoo: x.itemCode + (market === 'KOSPI' ? '.KS' : '.KQ'), name: x.stockName, type: x.stockEndType, cap: num_(x.marketValue), capUnit: '억원' });
    });
  }
  return out;
}
function naverUSTop_(n) {   // 나스닥·뉴욕·아멕스 + ETF(us_etf.gs, 순자산을 시총처럼) → 앞 n개
  var urls = [], all = [], usd = function (k) { return Math.round(k / 1e5); };   // 천 달러 → 억 달러
  [['NASDAQ', 5], ['NYSE', 5], ['AMEX', 1]].forEach(function (e) { for (var p = 1; p <= e[1]; p++) urls.push('https://api.stock.naver.com/stock/exchange/' + e[0] + '/marketValue?page=' + p + '&pageSize=100'); });
  pages_(urls).forEach(function (L) {
    L.forEach(function (x) {
      var cap = num_(x.marketValue); if (!(cap > 0) || EXCLUDE_US_RE.test(x.stockName)) return;
      all.push({ market: 'US', code: x.symbolCode, reuters: x.reutersCode, yahoo: String(x.symbolCode).replace(/\s+/g, '-'), name: x.stockName, type: x.stockEndType || 'stock', cap: usd(cap), capUnit: '억달러', date: String(x.localTradedAt || '').slice(0, 10) });
    });
  });
  US_ETF.forEach(function (e) { all.push({ market: 'US', code: e[0], reuters: e[1], yahoo: e[0], name: e[2], type: 'etf', cap: usd(e[3]), capUnit: '억달러', date: '' }); });
  return all.sort(function (a, b) { return b.cap - a.cap; }).slice(0, n);
}

// ---------- 월봉 ----------
function yahooUrl_(sym, query) { return 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?' + query; }
function yahooMonthUrl_(sym) { return yahooUrl_(sym, 'period1=' + CFG.CHART_P1 + '&period2=' + (Math.floor(Date.now() / 864e5) * 86400 + 172800) + '&interval=1mo'); }   // 끝 = 모레(오늘 값까지)
function parseYahooMonthly_(txt) {
  try {
    var r = JSON.parse(txt).chart.result[0], m = r.meta, ts = r.timestamp, q = r.indicators.quote[0], by = {}, keys = [];
    // 월봉 시각은 거래소 자정이라 서머타임 때 gmtoffset(겨울 기준)으로 바꾸면 전날로 밀림 → 6시간 더함
    var day = function (t) { return new Date((t + (m.gmtoffset || 0) + 6 * 3600) * 1000).toISOString().slice(0, 10); };
    ts.forEach(function (t, i) {
      if (q.close[i] == null) return;
      var ym = day(t).slice(0, 7), p = by[ym], b = { open: q.open[i] || null, high: q.high[i] || null, low: q.low[i] || null, close: q.close[i], vol: q.volume[i] || 0 };
      if (p) {   // 같은 달이 두 번(월봉 + 오늘 하루치): 종가는 뒤, 시가는 앞, 고가·저가는 최대·최소(0은 빈 값), 거래량은 큰 쪽
        b.open = p.open || b.open; b.high = Math.max(p.high || 0, b.high || 0) || null; b.vol = Math.max(p.vol, b.vol);
        b.low = Math.min(p.low || Infinity, b.low || Infinity); if (b.low === Infinity) b.low = null;
      } else keys.push(ym);
      by[ym] = b;
    });
    var last = day(m.regularMarketTime || ts[ts.length - 1]), ly = last.slice(0, 7); if (m.regularMarketPrice && by[ly]) by[ly].close = m.regularMarketPrice;
    return keys.map(function (ym) { return Object.assign({ ym: ym.replace('-', ''), date: ym === ly ? last : ym }, by[ym]); });
  } catch (e) { return null; }
}
function naverMonthUrl_(code) { return 'https://fchart.stock.naver.com/sise.nhn?symbol=' + code + '&timeframe=month&count=' + CFG.NAVER_N + '&requestType=0'; }
function parseNaverMonthly_(xml) {   // <item data="20261123|시가|고가|저가|종가|거래량" />
  var re = /data="(\d{4})(\d{2})(\d{2})\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)\|(\d*)/g, m, mon = [];
  while ((m = re.exec(xml || ''))) mon.push({ ym: m[1] + m[2], date: m[1] + '-' + m[2] + '-' + m[3], open: +m[4], high: +m[5], low: +m[6], close: +m[7], vol: +m[8] || 0 });
  return mon.length ? mon : null;
}
function naverUSMonthUrl_(reuters) { return 'https://api.stock.naver.com/chart/foreign/item/' + encodeURIComponent(reuters) + '/month?startDateTime=' + CFG.CHART_FROM + '010000&endDateTime=' + (new Date().getFullYear() + 1) + '01010000'; }
function parseNaverUSMonthly_(txt, lastDate) {   // [{localDate: '20261101', closePrice, …}], 이번 달 봉 = 최근 종가(날짜는 목록의 거래일 lastDate)
  var d = jsonOf_(txt); if (!Array.isArray(d) || !d.length) return null;
  return d.map(function (x, i) {
    var ld = String(x.localDate), ym = ld.slice(0, 4) + '-' + ld.slice(4, 6);
    return { ym: ld.slice(0, 6), date: i === d.length - 1 && lastDate ? lastDate : ym, open: +x.openPrice, high: +x.highPrice, low: +x.lowPrice, close: +x.closePrice, vol: +x.accumulatedTradingVolume || 0 };
  });
}

// ---------- 외국인·기관 순매수(한국) ----------
function flowUrl_(code) { return 'https://m.stock.naver.com/api/stock/' + code + '/trend?pageSize=30'; }
// 그 달(ym 'YYYYMM') 금액 합 {fv 외국인, iv 기관, days}(없으면 null). 금액 = 일별 순매수 수량 × 그날 종가(KRX 금액과 판단 일치 97~99%, tools/learn/2l_flow_naver.js)
function flowSum_(txt, ym) {
  var a = jsonOf_(txt), o = { fv: 0, iv: 0, days: 0 };
  (Array.isArray(a) ? a : []).forEach(function (x) { if (!x || String(x.bizdate).indexOf(ym) !== 0) return; var p = num_(x.closePrice); o.fv += num_(x.foreignerPureBuyQuant) * p; o.iv += num_(x.organPureBuyQuant) * p; o.days++; });
  return o.days ? o : null;
}
