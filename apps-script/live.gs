// =====================================================
// 주식 서버
// FILE   : live.gs
// ROLE   : 그때그때 바깥에 물어 답하는 것 — 종목 찾기(q) · 지금 값(live) · 직전 마감 종가(px) · 보유 종목의 신호(hold) · 외국인·기관(flow) · 배당(div) · 지난 날의 환율(fx)
// RULES  : 시트를 읽지 않는다. 한 종목이 안 되면 그 종목만 뺀다(답 전체가 멈추지 않게)
//          받는 값은 쉼표로 이은 코드. 한국 6자리는 야후에서 .KS → .KQ 차례로 찾는다
// =====================================================

function codes_(list, max) { return String(list).split(',').map(function (x) { return x.trim().toUpperCase(); }).filter(String).slice(0, max); }
// 같은 물음이 겹치면(여러 기기·잦은 새로고침) sec초(답을 보고 정하려면 함수) 동안 같은 답(바깥 부르기 한도 보호) → JSON 글자
function shortCache_(key, sec, fn) {
  var fits = key.length <= 250, hit = fits && cacheDo_(function (c) { return c.get(key); }); if (hit) return hit;   // 저장본 열쇠는 250자까지
  var o = fn(), s = JSON.stringify(o), t = typeof sec === 'function' ? sec(o) : sec; if (fits && s.length < CACHE_CHUNK_) cacheDo_(function (c) { c.put(key, s, t); }); return s;
}
function isKr_(c) { return /^\d{6}$/.test(c); }
// 야후에 한꺼번에 물어 코드마다 처음 되는 답: pick(chart.result[0], 야후 이름)이 준 값. more = 같이 물을 다른 주소 [주소, 답 글자를 받는 함수]
function yahooEach_(codes, query, pick, more) {
  var ask = [], out = {}; codes.forEach(function (c) { (isKr_(c) ? [c + '.KS', c + '.KQ'] : [c]).forEach(function (y) { ask.push([c, y]); }); });
  var got = fetchAll_(ask.map(function (a) { return yahooUrl_(a[1], query); }).concat(more ? [more[0]] : []), 51); if (more) more[1](got.pop());
  got.forEach(function (t, i) { var c = ask[i][0], r = jsonOf_(t), v = null; if (out[c] || !r) return; try { v = pick(r.chart.result[0], ask[i][1]); } catch (e) { } if (v) out[c] = v; });
  return out;
}
function curOf_(y, m) { return /\.(KS|KQ)$/.test(y) ? 'KRW' : (m.currency || 'USD'); }

// 이름·코드 일부 → [{code, name, mk}] 10개까지(네이버 자동완성, 매매일지 체결 입력의 '목록에 없는 종목'용). 안 되면 빈 목록
function searchRows_(q) {
  q = txt_(q); if (!q) return [];
  try {
    var flat = [], out = [], seen = {}; (JSON.parse(fetchAll_(['https://ac.stock.naver.com/ac?q=' + encodeURIComponent(q) + '&target=stock'])[0]).items || []).forEach(function (x) { if (Array.isArray(x) && Array.isArray(x[0])) flat = flat.concat(x); else flat.push(x); });
    flat.forEach(function (x) {
      if (Array.isArray(x)) x = { name: x[0], code: x[1], typeCode: x[2], nationCode: x[4] };   // 옛 모양(배열)도 받음
      var code = String(x && x.code || '').toUpperCase(), name = String(x && x.name || ''); if (!name || !/^[0-9A-Z.\-]{1,12}$/.test(code) || seen[code]) return; seen[code] = 1;
      out.push({ code: code, name: name, mk: !isKr_(code) && x.nationCode !== 'KOR' ? 'US' : /KOSDAQ|코스닥/i.test(x.typeCode || '') ? 'KOSDAQ' : 'KOSPI' });
    });
    return out.slice(0, 10);
  } catch (e) { return []; }
}

// 지금 값 {코드: {px, prev 전일 종가, chg·pct 전일 대비, cur, src, t}}, 3초 기억. 한국은 네이버(거의 실시간), 미국은 야후(약 15분 늦음) — 둘을 한꺼번에 물음. 네이버에 없는 한국 종목만 야후에 또 물음
function liveRows_(list) { var codes = codes_(list, 25); return shortCache_('lv:' + codes.join(','), 3, function () { return liveFetch_(codes); }); }
function liveFetch_(codes) {
  var out = {}, now = Date.now(), kr = codes.filter(isKr_), us = codes.filter(function (c) { return !isKr_(c); });
  var quote = function (px, prev, cur, src) { return { px: px, prev: prev > 0 ? prev : null, chg: prev > 0 ? px - prev : null, pct: prev > 0 ? (px / prev - 1) * 100 : null, cur: cur, src: src, t: now }; };
  var yahoo = function (list, more) { return yahooEach_(list, 'range=1d&interval=5m', function (r, y) { var m = r.meta, px = +m.regularMarketPrice; return px > 0 ? quote(px, +(m.chartPreviousClose || m.previousClose), curOf_(y, m), 'yahoo') : null; }, more); };
  var naver = function (t) { try { JSON.parse(t).result.areas.forEach(function (a) { (a.datas || []).forEach(function (d) { if (d.cd && +d.nv > 0) out[d.cd] = quote(+d.nv, +d.pcv, 'KRW', 'naver'); }); }); } catch (e) { } };
  var url = 'https://polling.finance.naver.com/api/realtime?query=SERVICE_ITEM:' + kr.join(','), got = yahoo(us, kr.length ? [url, naver] : null), none = function (o) { return !Object.keys(o).length; };
  if (kr.length && us.length && none(out) && none(got)) { naver(fetchAll_([url])[0]); got = yahoo(us); }   // 한쪽에 아예 연결이 안 되면 같이 물은 답이 모두 비어서 옴 → 따로따로 다시
  return Object.assign(out, got, yahoo(kr.filter(function (c) { return !out[c]; })));
}

// 직전 마감 종가 {코드: {px, date 거래소 날짜, cur, key 야후 이름}}. 오늘 장이 아직 안 끝났으면 오늘 봉은 뺌(체결 평가용)
// end('yyyy-MM-dd')를 주면 그날까지의 마지막 종가도 end: {px, date}로(가계부의 지난달 말 평가용, 받는 수는 그대로)
function pxRows_(list, end) {
  var now = Date.now() / 1000;
  return yahooEach_(codes_(list, 25), 'range=' + (end ? '1mo' : '10d') + '&interval=1d', function (r, y) {
    var m = r.meta, day = function (i) { return new Date((r.timestamp[i] + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10); }, q = r.indicators.quote[0].close, reg = m.currentTradingPeriod && m.currentTradingPeriod.regular, k = r.timestamp.length - 1;
    while (k >= 0 && (q[k] == null || (reg && r.timestamp[k] >= reg.start && now < reg.end))) k--;
    if (k < 0) return null;
    var o = { px: q[k], date: day(k), cur: curOf_(y, m), key: y }; if (!end) return o;
    var z = closeTo_(r, end); if (z) o.end = z; return o;
  });
}
function closeTo_(r, end) {   // 야후 일봉 답(result[0])에서 거래소 날짜 end까지의 마지막 종가 {px, date}, 없으면 null
  var q = r.indicators.quote[0].close, day = function (i) { return new Date((r.timestamp[i] + (r.meta.gmtoffset || 0)) * 1000).toISOString().slice(0, 10); }, k = (r.timestamp || []).length - 1;
  while (k >= 0 && (q[k] == null || day(k) > end)) k--; return k < 0 ? null : { px: q[k], date: day(k) };
}

// 보유 종목(야후 이름 005930.KS·AAPL, 40개까지)의 이번 달 신호와 월봉: 시총 순위 밖으로 밀린 종목도 볼 수 있게 그때그때 계산
// 확정 = [달, 그 달 매매를 정한 종가](미국만, confDay_가 정한 달): 그 달 월봉의 종가는 매매일 밤 장에서 바뀌므로 일봉에서 따로 찾음. 일봉도 월봉과 한꺼번에 물음
function holdRows_(list) {
  var ys = String(list).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return /^[A-Za-z0-9.\-]{1,14}$/.test(x); }).slice(0, 40), rows = [], D = confDay_(), us = D ? ys.filter(function (y) { return !/\.K[SQ]$/.test(y); }) : [];
  var got = fetchAll_(ys.map(yahooMonthUrl_).concat(us.map(function (y) { return yahooUrl_(y, 'range=1mo&interval=1d'); })), 80), conf = {};
  us.forEach(function (y, i) { try { var z = closeTo_(JSON.parse(got[ys.length + i]).chart.result[0], new Date(Date.parse(D) - 864e5).toISOString().slice(0, 10)); if (z && z.date.slice(0, 7) === D.slice(0, 7)) conf[y] = [+D.slice(0, 7).replace('-', ''), z.px]; } catch (e) { } });
  got.slice(0, ys.length).forEach(function (t, i) {
    var y = ys[i], mon = parseYahooMonthly_(t), mk = /\.KS$/.test(y) ? 'KOSPI' : /\.KQ$/.test(y) ? 'KOSDAQ' : 'US'; if (!mon || mon.length < 2) return;   // 상장한 지 얼마 안 된 종목은 신호 없이 월봉만(2026-12-31 사용자 "월봉 받기 실패함")
    var g = signal_(mk, closes_(mon), mon[mon.length - 1].ym); rows.push({ '시장': mk, '코드': mk === 'US' ? y : y.slice(0, -3), '키': y, '최근종가': round_(g.cur), '10이평': round_(g.ma), '전달종가': round_(g.prev), '전달10이평': round_(g.pma), '신호': g.sig, '기준일': mon[mon.length - 1].date, '판매이평': round_(g.xma), '차트': chart_(mon) }); if (conf[y]) rows[rows.length - 1]['확정'] = conf[y];
  });
  return { rows: rows };
}
// 확정한 종가를 보여 줄 달의 매매일: 이번 달 매매일 아침 06:00부터는 이번 달, 새 달 12일까지는 지난달(못 산 것·안 판 것이 이어지는 동안), 그 밖은 ''
function confDay_() {
  var now = kst_(null, 'yyyy-MM-dd HH:mm'), D = dealDay_(now.slice(0, 7)); if (now >= D + ' 06:00') return D;
  return +now.slice(8, 10) <= 12 ? dealDay_(ymAdd_(now.slice(0, 7), -1)) : '';
}

// 최근 5년 배당 {코드: [[배당락일 'yyyy-MM-dd', 주당 배당(그 종목 통화)], …]}(오래된 순), 25개까지. 배당이 없으면 빈 목록, 못 받은 종목은 뺌(화면이 둘을 가름).
// 다 받았으면 6시간, 빠진 종목이 있으면 1분만 기억(야후가 잠깐 안 될 때의 답이 오래 남지 않게). .KS가 빈 답이면 .KQ에 배당이 있는지까지 보고 정함(2026-12-30 Duet)
function divRows_(list) {
  var codes = codes_(list, 25).filter(function (c) { return /^[A-Z0-9.\-]{1,14}$/.test(c); }); var all = function (o) { return codes.every(function (c) { return o[c]; }) ? 21600 : 60; };
  return shortCache_('dv:' + codes.join(','), all, function () {
    var none = {}, out = yahooEach_(codes, 'range=5y&interval=1mo&events=div', function (r, y) {
      var D = (r.events && r.events.dividends) || {}, off = r.meta.gmtoffset || 0;
      var L = Object.keys(D).map(function (k) { return [new Date((+D[k].date + off) * 1000).toISOString().slice(0, 10), +D[k].amount]; }).filter(function (x) { return x[1] > 0; }).sort();
      if (!L.length) { none[y] = 1; return null; } return L;
    });
    codes.forEach(function (c) { if (!out[c] && ['', '.KS', '.KQ'].some(function (x) { return none[c + x]; })) out[c] = []; }); return out;
  });
}

// 지난 날(yyyy-MM-dd)의 원/달러 {fx 종가, on 그 값의 날짜}. 쉬는 날이면 바로 앞 거래일, 못 받으면 빈 답. 이틀 넘게 지난 날은 6시간, 어제·그제는 10분, 못 받은 답은 1분 기억
function fxRows_(day) {
  day = txt_(day); if (!/^20\d\d-\d\d-\d\d$/.test(day)) return {}; var t = Date.parse(day + 'T00:00:00Z') / 1000; if (!(t > 0)) return {};
  return shortCache_('fx:' + day, function (o) { return !o.fx ? 60 : Date.now() / 1000 - t > 3 * 86400 ? 21600 : 600; }, function () {
    return yahooEach_(['KRW=X'], 'period1=' + (t - 10 * 86400) + '&period2=' + (t + 2 * 86400) + '&interval=1d', function (r) {
      var q = r.indicators.quote[0].close, at = function (k) { var s = r.timestamp[k]; return new Date((s + (s % 86400 === 82800 ? 3600 : 0)) * 1000).toISOString().slice(0, 10); };   // 환율 봉은 런던 0시라 여름 시간인 달은 전날 23시 정각(UTC)으로 옴 → 그것만 1시간을 더함(모두 더하면 '지금 시각'으로 오는 오늘 봉이 한국 아침에 다음 날로 넘어감)
      for (var k = q.length - 1; k >= 0; k--) if (q[k] > 0 && at(k) <= day) return { fx: round_(q[k]), on: at(k) }; return null;
    })['KRW=X'] || {};
  });
}

// 이번 달 외국인·기관 순매수 금액(원) {코드: {fv, iv, days}}, 한국 코드 12개까지, 60초 기억. update.gs flowCheck_와 같은 계산(flowSum_)
function flowRows_(list) {
  var codes = codes_(list, 1e3).filter(isKr_).slice(0, 12); if (!codes.length) return {};
  return shortCache_('fl:' + codes.join(','), 60, function () { var out = {}, ym = kst_(null, 'yyyyMM'); fetchAll_(codes.map(flowUrl_)).forEach(function (t, i) { var f = flowSum_(t, ym); if (f) out[codes[i]] = { fv: Math.round(f.fv), iv: Math.round(f.iv), days: f.days }; }); return out; });
}
