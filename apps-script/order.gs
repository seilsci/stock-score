// =====================================================
// 주식 서버
// FILE   : order.gs
// ROLE   : 자동 주문 알림 메일과 취소 단추(주문 프로그램은 tools/kiwoom, 지금은 멈춤 — notes/06)
// RULES  : 메일은 이 스크립트 주인의 계정으로만 보낸다(주소를 서버·저장소에 두지 않음). 확인이 안 되면 주문하지 않는 쪽이 안전 → 상태를 못 읽으면 오류로 답한다
//          취소는 따로 적는다(알림을 보내는 때와 취소를 누르는 때가 겹쳐도 취소가 안 지워지게)
// FLOW   : 주문 전에 POST {op:'notify', batch, subject, intro, lines:['줄1',…], stage:'2시간 전'} → 메일에 취소 단추(GET ?cancel=배치&t=토큰)
//          주문 직전에 POST {op:'status', batch} → cancelled:true면 주문하지 않음
// NOTE   : 상태는 스크립트 속성 'B_배치이름' = {t 토큰, c 취소 0|1, n 보낸 횟수, at 시각}과 'C_배치이름' = 취소한 시각, 40일 지나면 지움
//          일부 메일 보안 기능이 링크를 미리 열어 취소로 표시될 수 있음(주문이 안 나가는 안전한 쪽)
// =====================================================

function h_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function batchId_(s) { return String(s || '').replace(/[^\w\-]/g, '').slice(0, 40); }
function batch_(id) { var P = props_(true), st = JSON.parse(P['B_' + id] || 'null'); if (st && P['C_' + id]) st.c = 1; return st; }   // 없으면 null. 깨진 상태면 오류로 멈춤 → 주문 프로그램은 확인 실패로 보고 주문하지 않음
function batchPut_(key, v) { var o = {}; o[key] = v; propsPut_(o); }
function notify_(b) {
  var id = batchId_(b.batch); if (!id) return { ok: false, err: 'nobatch' };
  var st = batch_(id) || { t: Utilities.getUuid().replace(/-/g, ''), c: 0, n: 0, at: Date.now() };
  st.n++; batchPut_('B_' + id, JSON.stringify(st));
  var url = ScriptApp.getService().getUrl() + '?cancel=' + encodeURIComponent(id) + '&t=' + st.t;
  var lines = (b.lines || []).map(function (x) { return '<li style="margin:4px 0">' + h_(x) + '</li>'; }).join('');
  var html = '<div style="font-family:-apple-system,Segoe UI,Malgun Gothic,sans-serif;max-width:520px;margin:0 auto;padding:16px;color:#222">'
    + '<h2 style="margin:0 0 8px">' + h_(b.subject || '자동 주문 알림') + '</h2>'
    + (b.stage ? '<p style="margin:0 0 8px;color:#a33;font-weight:700">' + h_(b.stage) + '</p>' : '')
    + (b.intro ? '<p style="margin:0 0 10px">' + h_(b.intro) + '</p>' : '')
    + '<ul style="padding-left:18px;margin:0 0 16px">' + lines + '</ul>'
    + '<p style="margin:0 0 14px">취소하지 않으시면 <b>위 내용대로 그대로 진행</b>됩니다.</p>'
    + '<a href="' + url + '" style="display:block;text-align:center;background:#d32f2f;color:#fff;text-decoration:none;font-size:20px;font-weight:700;padding:16px 12px;border-radius:10px">❌ 이번 주문 취소하기</a>'
    + '<p style="margin:14px 0 0;color:#888;font-size:12px">버튼을 누르면 바로 취소 표시가 남고, 주문 프로그램은 주문 직전에 이 표시를 확인합니다.</p></div>';
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: (b.stage ? '[' + b.stage + '] ' : '') + (b.subject || '자동 주문 알림'), htmlBody: html, name: '주식 자동 주문' });
  log_('notify', id + ' #' + st.n);
  var P = props_(), old = {}; for (var k in P) if (k.indexOf('B_') === 0) { var o = jsonOf_(P[k]); if (o && o.at && Date.now() - o.at > 40 * 864e5) old[k] = old['C_' + k.slice(2)] = ''; } propsPut_(old);   // 오래된 배치 정리
  return { ok: true, batch: id, cancelled: st.c === 1, n: st.n };
}
// 주문 프로그램이 묻는 것: 이 주문 묶음을 사용자가 취소했는지
function status_(b) {
  var st = batch_(batchId_(b.batch));
  if (!st) return { ok: true, known: false, cancelled: false };
  return { ok: true, known: true, cancelled: st.c === 1 };
}
// 메일의 '취소' 단추를 눌렀을 때 보이는 쪽(열쇠 t가 맞을 때만 취소)
function cancelPage_(batch, t) {
  var id = batchId_(batch), st = batch_(id);
  var page = function (msg, ok) {
    return HtmlService.createHtmlOutput('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,Segoe UI,Malgun Gothic,sans-serif;text-align:center;padding:48px 20px">'
      + '<div style="font-size:56px">' + (ok ? '✅' : '⚠️') + '</div><h2>' + h_(msg) + '</h2></body>').setTitle('주문 취소');
  };
  if (!st || String(t) !== st.t) return page('링크가 올바르지 않거나 만료됐어요.', false);
  if (st.c !== 1) { batchPut_('C_' + id, Date.now()); log_('cancel', id); }
  return page('취소했어요. 이번 주문은 나가지 않아요.', true);
}
