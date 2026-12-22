// =====================================================
// 주식 서버
// FILE   : journal.gs
// ROLE   : 내 일지(매매일지 ?x=1의 체결·금액) 불러오기·저장, 그 체결로 낸 보유 주식 평가액(가계부 월말 자산 '주식'이 씀)
// RULES  : '내일지' 탭 = A1 안내 글 · B1 저장 번호(rev) · A2부터 JSON 글자를 나눠 담음. 비우기와 새 글이 한 번에(다 되거나 하나도 안 됨) 써진다
//          화면이 본 번호(base)보다 시트가 새것이면 저장하지 않고 conflict로 알린다(화면이 합쳐서 다시 보냄)
//          읽기도 잠그고 한다(기존 방식으로 쓰는 중이면 반만 써진 것을 읽음). 종가를 묻는 일은 잠금 밖에서
// =====================================================

function myRead_() {   // → {rev, txt: JSON 글자(없으면 ''), miss: 탭이 없음}
  var S = snapRead_(['my'], true);
  return { rev: +padRow_(S.my[0], 2)[1] || 0, txt: S.my.slice(1).map(function (r) { return padRow_(r, 1)[0]; }).join(''), miss: S.miss.length > 0 };
}
function myLoad_() { var R = withLock_(myRead_, 15000); return { ok: true, rev: R.rev, data: jsonOf_(R.txt) }; }
function mySave_(b) {
  return withLock_(function () {
    var R = myRead_(), W = [], rev = Math.max(Date.now(), R.rev + 1);
    if (R.rev > 0 && (+b.base || 0) < R.rev) return { ok: false, err: 'conflict', rev: R.rev, data: jsonOf_(R.txt) };
    if (R.miss) tabGet_('내일지');
    wClear_(W, '내일지'); wPush_(W, '내일지', 1, 1, [['내일지 (비공개 데이터, 지우지 마세요)', rev]]);
    wPush_(W, '내일지', 2, 1, chunks_(JSON.stringify(b.data || {}), 40000).map(function (x) { return [x]; }), { 1: '@' }); wFlush_(W);   // 한 칸은 5만 자까지
    return { ok: true, rev: rev };
  }, 15000);
}

// 보유 수량 × 직전 마감 종가(미국은 환율) → {ok, value 원, n 평가한 종목 수, miss [값을 못 구한 코드], asof 가장 오래된 종가 날짜}
// 하나도 못 구했거나 환율을 못 받았으면 오류로 답함(시세 사이트가 안 될 때 0원이나 한국 주식만의 값이 가계부에 적히지 않게)
function myValue_() {
  var R = withLock_(myRead_, 15000), d = jsonOf_(R.txt); if (!R.txt) return { ok: false, err: 'nodata' }; if (!d) return { ok: false, err: 'badjson' };
  var open = myOpen_(d), yc = function (c) { return /^\d{6}$/.test(c) ? c : c.replace(/[\s.]+/g, '-'); };   // 'BRK B'·'BRK.B' → 야후 'BRK-B'
  var px = pxRows_(open.map(function (p) { return yc(p.code); }).filter(String).slice(0, 24).concat('KRW=X').join(',')), fx = px['KRW=X'] && px['KRW=X'].px, out = { ok: true, value: 0, n: 0, miss: [], asof: '' }, noFx = false;
  open.forEach(function (p) {
    var q = p.code && px[yc(p.code)], won = q && q.cur === 'KRW'; if (!q || !(q.px > 0)) { out.miss.push(p.code || '(코드 없음)'); return; }
    if (!won && !(fx > 0)) { noFx = true; return; }
    out.value += p.qty * q.px * (won ? 1 : fx); out.n++; if (!out.asof || q.date < out.asof) out.asof = q.date;
  });
  if (noFx || (open.length && !out.n)) return { ok: false, err: '종가를 못 받았어요' };
  out.value = Math.round(out.value); return out;
}
function myOpen_(d) {   // 체결(side B 매수·S 매도, D 배당은 뺌) → 아직 가진 것 [{code, qty}]. 가진 것보다 많이 판 체결은 0까지만
  var del = {}, P = {}; (d.del || []).forEach(function (x) { del[x] = 1; });
  (d.trades || []).filter(function (t) { return !del[t.id] && t.side !== 'D'; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id; }).forEach(function (t) {
    var k = String(t.code || t.name || '').toUpperCase().replace(/\s+/g, ''); if (!k) return;
    var p = P[k] || (P[k] = { code: '', qty: 0 }); if (t.code) p.code = String(t.code).toUpperCase();
    p.qty += t.side === 'B' ? t.qty : -Math.min(t.qty, p.qty);
  });
  return Object.keys(P).map(function (k) { return P[k]; }).filter(function (p) { return p.qty > 1e-9; });
}
