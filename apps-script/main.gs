// =====================================================
// 주식 서버 — 월봉 10이평 돌파 신호와 점수를 매일 시트에 적고 사이트(seilsci.github.io/stock-score)·매매일지에 답함
// FILE   : main.gs
// ROLE   : 들어오는 곳만 — 자동 실행(updateKR·updateUS·warmSite), 편집기에서 손으로 돌리는 것(setup·updateAll), 웹 앱(doGet·doPost)
// RULES  : 계산·시트 일은 역할별 파일에서. 여기 함수 이름은 예약된 자동 실행과 바깥에서 부르므로 바꾸지 않는다
// FLOW   : 갱신 = update.gs(목록·월봉은 market.gs → 신호 signal.gs · 점수 score.gs → 배당률·수급 → 시트에 한 번 쓰기) → site.gs(사이트 답 미리 채움)
//          답   = site.gs(신호 목록) · live.gs(지금 값) · journal.gs(내 일지) · order.gs(주문 알림·취소)
// NOTE   : 처음 한 번 setup 실행 → 탭 만들기 + 매일 자동 갱신 예약
// =====================================================

// 처음 한 번: 탭 만들기 + 매일 자동 갱신 걸기. 탭마다 하나씩·칸을 직접 부르는 까닭: 편집기에서 손으로 한 번만 돌리는 일(탭 셋)이라 모아 쓸 것이 없음
function setup() {
  // 탭마다 하나씩 부르는 까닭: 위와 같음(처음 한 번, 탭 둘)
  ['한국', '미국'].forEach(function (n) { tabNew_({ sheet: n, cols: HEAD }); }); tabGet_('로그');
  var s1 = ss_().getSheetByName('시트1'); if (s1 && s1.getLastRow() === 0) ss_().deleteSheet(s1);
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  var daily = function (h) { return function (t) { return t.everyDays(1).atHour(h).nearMinute(5).inTimezone(KST_); }; };
  trigNew_('updateKR', daily(17));   // 한국 장 마감(15:30) 뒤
  trigNew_('updateUS', daily(7));    // 미국 마감(뉴욕 16:00 = 한국 05:00~06:00) 뒤
  siteTrig_();
  log_('setup', '탭·자동 갱신 예약 완료');
}

function updateKR() { update_('KR'); }
function updateUS() { update_('US'); }
function updateAll() { var T = timer_(); updateKR(); updateUS(); log_('updateAll', '합계 ' + T.sec() + '초'); }   // 한국·미국을 한 번에(손으로 돌릴 때)
function warmSite() { try { buildSite_(siteDrop_()); } catch (e) { log_('warmSite', '미리채움 실패: ' + e); } }          // 4시간마다: 저장본(6시간 보관)을 미리 다시 만들어 언제 열어도 시트 읽기를 기다리지 않게

// ?cancel 주문 취소 단추 · q 종목 찾기 · live 지금 값 · px 직전 종가 · flow 외국인·기관 · hold 보유 종목 · div 배당 · fx 지난 날의 환율, 나머지는 시트로 만든 답(site.gs): pre · all · lite · ch · 없으면 sig
function doGet(e) {
  var q = (e && e.parameter) || {}, now = { q: searchRows_, live: liveRows_, px: pxRows_, flow: flowRows_, hold: holdRows_, div: divRows_, fx: fxRows_ };
  if (q.cancel) return cancelPage_(q.cancel, q.t);
  for (var k in now) if (q[k]) return json_(now[k](q[k]));
  return json_(siteText_(['pre', 'all', 'lite', 'ch'].filter(function (x) { return q[x]; })[0] || 'sig'));
}

// 본문 {k: 스크립트 속성 MY_KEY, op, …} → {ok: true, …} 또는 {ok: false, err}. 매매일지(load·save), 가계부(value), 주문 프로그램(notify·status)이 부름
function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents), key = propsRun_().MY_KEY, ops = { load: myLoad_, save: mySave_, value: myValue_, notify: notify_, status: status_ };
    if (!key) return json_({ ok: false, err: 'nokey' });
    if (!b || b.k !== key) return json_({ ok: false, err: 'badkey' });
    return json_(Object.prototype.hasOwnProperty.call(ops, b.op) ? ops[b.op](b) : { ok: false, err: 'badop' });
  } catch (err) { return json_({ ok: false, err: String(err && err.message || err) }); }
  finally { REQ_P_ = null; }
}
