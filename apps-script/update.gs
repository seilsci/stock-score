// =====================================================
// 주식 서버
// FILE   : update.gs
// ROLE   : 하루 한 번 시장 하나를 갱신 — 목록 → 월봉 → 신호·점수 → 배당률 → 수급 → 시트에 한 번 쓰기 → 사이트 답 미리 채움
// RULES  : 두 시장이 같은 차례(update_)를 탄다. 시장마다 다른 것은 market_ 표에만 둔다
//          시트는 처음에 두 열만 읽고(배당률) 끝에 한 번 쓴다(지우기 + 새 줄 + 갱신 시각이 다 되거나 하나도 안 됨). 받는 1분 동안 잠그지 않는다
//          목록을 못 받거나 월봉을 못 받은 종목이 많으면 시트를 건드리지 않고 멈춘다(앞의 것이 그대로 남음)
// =====================================================

function market_(k) {
  return k === 'KR' ? {
    tab: '한국', job: 'updateKR', list: function () { return naverTop_('KOSPI', CFG.KOSPI_N).concat(naverTop_('KOSDAQ', CFG.KOSDAQ_N)); },
    // 월봉은 야후 먼저: 15:30 정규장 종가(네이버 값엔 16~18시 시간외 단일가가 섞임). 야후에 10달 이하만 있거나 막히면 네이버
    from: [{ name: '야후', url: function (s) { return yahooMonthUrl_(s.yahoo); }, parse: function (t) { var m = parseYahooMonthly_(t); return m && m.length > CFG.MONTHS ? m : null; } }, { name: '네이버', url: function (s) { return naverMonthUrl_(s.code); }, parse: parseNaverMonthly_ }],
    info: function (s) { return 'https://m.stock.naver.com/api/stock/' + s.code + '/integration'; }, flow: true
  } : {
    tab: '미국', job: 'updateUS', list: function () { return naverUSTop_(CFG.US_N); },
    from: [{ name: '네이버', url: function (s) { return naverUSMonthUrl_(s.reuters); }, parse: function (t, s) { return parseNaverUSMonthly_(t, s.date); } }, { name: '야후', url: function (s) { return yahooMonthUrl_(s.yahoo); }, parse: parseYahooMonthly_ }],
    info: function (s) { return 'https://api.stock.naver.com/stock/' + encodeURIComponent(s.reuters || s.code) + '/basic'; }
  };
}
function update_(k) {
  var M = market_(k), T = timer_(); propsRun_();   // 적어 둔 후보를 여러 곳에서 보므로 속성은 한 번만 읽음
  try {
    var list = M.list(), a = M.from[0], b = M.from[1], retry = [], rows = []; T.lap('목록');
    if (k === 'US' && pickDone_(list)) { log_(M.job, '이번 달 매매를 확정해 그대로 둠(새 달 첫 장이 끝나면 새로)'); return; }
    var mons = monthly_(list, a); T.lap(a.name + '받기');
    mons.forEach(function (m, i) { if (!m) retry.push(i); });
    if (retry.length) { monthly_(retry.map(function (i) { return list[i]; }), b).forEach(function (m, j) { mons[retry[j]] = m; }); T.lap(b.name + '대체(' + retry.length + '개)'); }
    list = list.filter(function (s, i) { if (mons[i]) rows.push(makeRow_(s, mons[i])); return mons[i]; }); T.lap('계산·점수');
    var fail = mons.length - rows.length; if (!rows.length || fail * 5 > mons.length) throw new Error('월봉을 못 받은 종목이 많아 시트를 그대로 뒀어요(' + mons.length + '개 중 ' + fail + '개).' + (NET_ERR_ ? ' ' + NET_ERR_ : ''));   // 평소엔 0개, 받는 곳 하나가 통째로 안 돼도 8~14%
    T.note(model_() ? '' : '⚠ 점수 모델을 못 받아 점수 빈칸'); T.note(rates_().ok ? '' : '⚠ 금리를 못 받아 오르는 중 아님으로');
    T.note(addDiv_(M, list, rows)); T.lap('배당률');
    if (M.flow) { T.note(flowCheck_(rows)); T.lap('수급확인'); }
    pickKeep_(k, rows); writeTab_(M.tab, rows.sort(function (x, y) { return y['시총'] - x['시총']; })); T.lap('시트쓰기' + (sheetsApi_() ? '' : '(API 안 됨 → 기존 방식)'));
    try { buildSite_(gen_('site')); T.lap('미리채움'); if (siteTrig_()) T.note('4시간 미리채움 설치'); } catch (e) { T.note('미리채움 실패: ' + e); }   // 첫 방문자가 기다리지 않게. 안 돼도 갱신은 끝난 것
    log_(M.job, '후보 ' + mons.length + ' → ' + rows.length + '종목, ' + b.name + ' 대체 ' + (retry.length - fail) + ', 실패 ' + fail + ', ' + T.sec() + '초 ' + T.text());
  } catch (e) { log_(M.job, '멈춤: ' + (e && e.message || e)); throw e; }
}
function monthly_(list, from) { return fetchAll_(list.map(from.url)).map(function (t, i) { try { return from.parse(t, list[i]); } catch (e) { return null; } }); }   // 한 종목의 답이 이상해도 그 종목만 못 받은 것으로

// ---------- 배당률(%) ----------
// 천천히 바뀌니 시트의 앞 값을 다시 쓰고 종목마다 7일에 한 번만 새로 받음(앞 값이 없으면 바로). 배당이 없으면 0 → 아직 못 받은 빈칸과 구분
function addDiv_(M, list, rows) {
  var S = snapRead_([['code', "'" + M.tab + "'!B2:B", 2, 1], ['div', "'" + M.tab + "'!S2:S", 2, 1]]), old = {}, day = Math.floor(Date.now() / 864e5), need = [];
  S.code.forEach(function (r, i) { var y = (S.div[i] || [])[0]; if (!blank_(y) && !isNaN(+y)) old[String(r[0])] = +y; });
  var turn = function (c) { var h = 0; for (var i = 0; i < c.length; i++) h += c.charCodeAt(i); return (h + day) % 7 === 0; };   // 종목마다 다른 요일
  rows.forEach(function (r, i) { var c = String(r['코드']); if (old[c] !== undefined) r['배당률'] = old[c]; if (old[c] === undefined || turn(c)) need.push(i); });
  fetchAll_(need.map(function (i) { return M.info(list[i]); })).forEach(function (t, k) { var y = divOf_(t); if (y !== null) rows[need[k]]['배당률'] = y; });   // 못 받으면 앞 값 그대로
  return '(배당률 새로 ' + need.length + '·재사용 ' + (rows.length - need.length) + ')';
}
function divOf_(txt) {   // 네이버 종목 정보 → 배당수익률, 없으면 0, 못 읽으면 null
  var d = jsonOf_(txt); if (!d) return null;
  var x = (d.totalInfos || d.stockItemTotalInfos || []).filter(function (a) { return a && a.code === 'dividendYieldRatio'; })[0], y = x ? parseFloat(String(x.value).replace(/[^0-9.\-]/g, '')) : NaN;
  return y >= 0 ? round_(y) : 0;
}

// ---------- 수급 규칙(2026-11-27 채택, 한국) ----------
// 확인 후보 가운데 이번 달(월 중에는 오늘까지) 외국인·기관이 둘 다 순매수 또는 둘 다 순매도면 후보에서 뺌. 자료를 못 받으면 그대로 둠. tools/learn/flow.js·7_backtest.js(JOURNAL_FLOW)와 같은 규칙
function flowCheck_(rows) {
  var L = rows.filter(function (r) { return r['확인'] && r['확인'].charAt(0) !== '~'; }), out = [], miss = 0, won = function (n) { return Math.round(n / 1e8) + '억'; }; if (!L.length) return '수급: 후보 없음';   // ~ = 근접 후보라 안 봄
  fetchAll_(L.map(function (r) { return flowUrl_(r['코드']); })).forEach(function (t, i) {
    var r = L[i], f = flowSum_(t, r['기준일'].slice(0, 7).replace('-', '')); if (!f) { miss++; return; }
    if ((f.fv > 0 && f.iv > 0) || (f.fv < 0 && f.iv < 0)) { r['확인'] = ''; out.push(r['이름'] + '(외 ' + won(f.fv) + '/기 ' + won(f.iv) + ')'); }
  });
  return '수급: 후보 ' + L.length + '개 중 같은 방향 ' + out.length + '개 제외' + (miss ? ', 자료 없음 ' + miss : '') + (out.length ? ' — ' + out.join(', ') : '');
}

// ---------- 말일 후보 적어 두기 ----------
// 확인 후보를 달마다 스크립트 속성 PICK_KR_202612 같은 이름에 적음(날마다 덮어써 그 달 마지막 것이 남음, 석 달 지난 것은 지움). 시트는 새 달 첫 거래일 저녁에 바뀌는데, 매매일지는 지난달에 못 산 후보를 며칠 더 보여 줘야 해서(2026-12-30 사용자)
// 미국은 매매일(signal.gs dealDay_) 아침 갱신이 그 달의 마지막 — 그 뒤 새 달 첫 장이 끝날 때까지는 시트를 통째로 그대로 둠(pickDone_). 그날 밤 신호가 바뀌어도 낸 주문을 그대로 두기로 했고(2027-01-01 사용자가 확정), 매매일지도 확정한 값으로 보여야 해서
// 한 칸이 9KB까지라 이름을 줄여 점수 높은 60개까지: [시장, 코드, 이름, 최근종가, 돌파월, 점수]. up = 그 달 금리가 오르는 중이었나(판매 판단), at = 적은 날(한국)
// PICKED_US = {달: '코드,코드'} 최근 1년: 지난달들에 미국 후보였던 종목(signal.gs confirmAt_·매매일지 마감 직전 모드가 '처음 채운 달'을 셀 때 봄)
function pickKeep_(k, rows) {
  var ym = rows.reduce(function (m, r) { var x = String(r['기준일']).slice(0, 7).replace('-', ''); return x > m ? x : m; }, ''), P = props_(), put = {}; if (!/^\d{6}$/.test(ym)) return;
  var L = rows.filter(function (r) { return r['확인'] && r['확인'].charAt(0) !== '~' && String(r['기준일']).slice(0, 7).replace('-', '') === ym; }).map(function (r) { var c = r['확인'].split('|'); return [r['시장'], String(r['코드']), r['이름'], r['최근종가'], +c[0], +c[1]]; });
  put['PICK_' + k + '_' + ym] = JSON.stringify({ up: rateAt_(0, ym), at: kst_(null, 'yyyy-MM-dd'), rows: L.sort(function (a, b) { return b[5] - a[5]; }).slice(0, 60) });
  if (k === 'US') { var was = pickedUS_(), now = {}; was[ym] = L.map(function (x) { return x[1]; }).join(','); Object.keys(was).sort().slice(-12).forEach(function (m) { now[m] = was[m]; }); put.PICKED_US = JSON.stringify(now); }
  var old = ymAdd_(ym.slice(0, 4) + '-' + ym.slice(4), -2).replace('-', ''); for (var n in P) if (/^PICK_\w\w_\d{6}$/.test(n) && n.slice(-6) <= old) put[n] = '';
  try { propsPut_(put); } catch (e) { console.log('말일 후보를 못 적음: ' + e); }   // 못 적어도 갱신은 끝까지
}
function pickedUS_() { return jsonOf_(props_().PICKED_US) || {}; }
function pickedIn_(ym, code) { PICKED_ = PICKED_ || pickedUS_(); var L = PICKED_[ym]; return L === undefined ? null : (',' + L + ',').indexOf(',' + code + ',') >= 0; }   // 그 달 미국 후보였나(적어 둔 것이 없는 달은 null)
var PICKED_ = null;   // 종목마다 부르므로 이 실행 동안 한 번만 풀어 둠
// 미국: 받은 목록의 마지막 거래일이 그 달 매매일부터면(= 확정한 뒤의 장) true. 매매일 아침 갱신이 실패했으면 false → 늦게라도 새로 적음
function pickDone_(list) {
  var day = list.reduce(function (m, s) { return s.date > m ? s.date : m; }, ''), D = day && dealDay_(day.slice(0, 7)), P = day >= D && D ? jsonOf_(props_()['PICK_US_' + D.slice(0, 7).replace('-', '')]) : null;
  return !!P && P.at >= D;
}
function picks_() {   // → {달: {up, rows: [사이트 답과 같은 칸 이름의 후보]}}(한국·미국을 합침)
  var P = props_(), out = {}; Object.keys(P).sort().forEach(function (n) {
    var m = /^PICK_\w\w_(\d{6})$/.exec(n), o = m && jsonOf_(P[n]); if (!o || !Array.isArray(o.rows)) return; var x = out[m[1]] = out[m[1]] || { up: false, rows: [] }; x.up = x.up || o.up === true;
    o.rows.forEach(function (r) { x.rows.push({ '시장': r[0], '코드': r[1], '이름': r[2], '최근종가': r[3], '돌파월': r[4], '점수': r[5], '신호': '확인' }); });
  });
  return out;
}

// ---------- 시트에 쓰기 ----------
function writeTab_(tab, rows) {
  withLock_(function () {
    var W = []; tabNew_({ sheet: tab, cols: HEAD });
    wClear_(W, tab); wPush_(W, tab, 1, 1, [HEAD].concat(rows.map(function (r) { return HEAD.map(function (h) { return r[h]; }); })), HEAD_FMT_);
    var F = {}; F[STAMP_COL_] = F[STAMP_COL_ + 1] = '@'; wPush_(W, tab, 1, STAMP_COL_, [['갱신', kst_()]], F); wFlush_(W);
  }, 60000);
  siteDrop_();
}

// ---------- 로그 탭 ----------
// 여기서 시트를 만지는 까닭: 로그 탭 맨 아래 한 줄이고, 시트 쓰기가 다 끝난 뒤에야 걸린 시간을 적을 수 있음
function log_(what, msg) { var sh = ss_().getSheetByName('로그'); if (sh) { sh.appendRow([kst_(null, 'yyyy-MM-dd HH:mm:ss'), what, msg]); SpreadsheetApp.flush(); } }   // 따로 쓰는 까닭: 시트 쓰기가 끝난 뒤 걸린 시간을 적음
function timer_() {   // 단계별 걸린 시간: lap(이름) = 앞 단계가 끝난 뒤부터
  var t0 = Date.now(), t = t0, parts = [], sec = function (a) { return ((Date.now() - a) / 1000).toFixed(1); };
  return {
    lap: function (label) { parts.push(label + ' ' + sec(t)); t = Date.now(); }, note: function (s) { if (s) parts.push(s); },
    sec: function () { return Math.round((Date.now() - t0) / 1000); }, text: function () { return '[' + parts.join(' / ') + ' / 총 ' + sec(t0) + '초]'; }
  };
}
