// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : precheck.gs
// ROLE   : 시트에 쓰기 전에 들어온 값을 검사(날짜·달·금액·글자·고르기·그 사이 바뀐 줄)
// RULES  : 값을 바꾸지 않고, 틀리면 오류로 멈춘다 → 시트에 쓰는 함수는 맨 처음에 부른다(반만 써진 채 멈추지 않게)
//          여러 줄을 넣을 때는 needEach_로 틀린 줄을 모두 모아 한 번에 알린다
// NOTE   : 원본은 household-ledger/apps-common/ — 다른 저장소에서는 고치지 않는다(tools/dev/common_sync.py --apply가 복사)
// =====================================================

// 진짜 있는 날짜 'YYYY-MM-DD'만(2026-02-31이면 거절 — 예전엔 모양만 봐서 3월 3일로 저장됐음). lunar면 음력(달마다 30일까지)
function needYmd_(v, msg, lunar) { var s = String(v); if (!isDay_(s, lunar)) throw new Error(msg || '날짜를 확인해 주세요.'); return s; }
// 'YYYY-MM' 꼴이고 1~12월인지(아니면 멈춤). 맞으면 글자로 돌려줌
function needYm_(v, msg) {
  var s = String(v), m = isYm_(s) ? Number(s.slice(5)) : 0;
  if (m < 1 || m > 12) throw new Error(msg || '달을 확인해 주세요.');
  return s;
}
// 숫자가 하나는 있어야 함(글자만 적으면 거절 — 예전엔 0으로 저장됐음). '1,234원' → 1234
function needAmt_(v, msg) {
  var n = /\d/.test(String(v)) ? amt_(v) : NaN;
  if (!isFinite(n)) throw new Error(msg || '금액을 확인해 주세요.');
  return n;
}
function needText_(v, msg, max) { var s = txt_(v); if (!s || (max && s.length > max)) throw new Error(msg); return s; }   // 빈칸·max자 넘으면 거절
// 안 적어도 되는 글 칸: 앞뒤 빈칸을 뗌. max자를 넘으면 말없이 자르지 않고 멈춤(name = 화면에 보일 칸 이름)
function mayText_(v, name, max) { var s = txt_(v); if (s.length > max) throw new Error(name + ' 칸에는 ' + max + '자까지 적을 수 있어요(지금 ' + s.length + '자).'); return s; }
function mayAmt_(v, msg) { return blank_(v) ? '' : Math.round(needAmt_(v, msg)); }   // 안 적어도 되는 금액 칸: 빈칸이면 빈 값, 적었으면 숫자여야 함
function needOne_(v, list, msg) { if (list.indexOf(v) < 0) throw new Error(msg); return v; }
function needList_(a, max, msg) { if (!Array.isArray(a) || !a.length || a.length > max) throw new Error(msg); return a; }
// 줄 번호로 고치거나 지울 때: 그 줄이 화면에서 본 줄과 같은지(그 사이 줄이 밀렸으면 거절)
function needSame_(ok) { if (!ok) throw new Error('그 사이 시트가 바뀌었어요. 새로 불러온 뒤 다시 해 주세요.'); }

// 여러 줄 검사: 줄마다 fn(줄, 번호)를 부르고 틀린 줄을 모두 모아 한 번에 알림 → 하나라도 틀리면 아무것도 안 씀
function needEach_(list, fn) {
  var state = { errors: [] }, out = list.map(function (x, i) {
    try { return fn(x, i); } catch (e) { precheck_addError_(state, (list.length > 1 ? (i + 1) + '번째 줄: ' : '') + (e && e.message || e)); return null; }
  });
  precheck_throwIfAny_(state);
  return out;
}
function precheck_addError_(state, msg) { state.errors.push(String(msg)); }
// 모아 둔 잘못(state.errors)이 있으면 한꺼번에 알리고 멈춤(다섯 줄까지만 보여 줌)
function precheck_throwIfAny_(state) {
  var a = state.errors; if (!a.length) return;
  throw new Error(a.slice(0, 5).join(' / ') + (a.length > 5 ? ' / 외 ' + (a.length - 5) + '줄' : ''));
}
