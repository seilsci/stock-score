// =====================================================
// 주식 서버
// FILE   : journal.gs
// ROLE   : 내 일지(매매일지 ?x=1의 체결·금액) 불러오기·저장, 그 체결로 낸 보유 주식 평가액(가계부 월말 자산 '주식'이 씀)
// RULES  : '내일지' 탭 = A1 안내 글 · B1 저장 번호(rev) · A2부터 JSON 글자를 나눠 담음. 비우기와 새 글이 한 번에(다 되거나 하나도 안 됨) 써진다
//          화면이 본 번호(base)와 시트의 번호가 다르면 저장하지 않고 conflict로 알린다(화면이 합쳐서 다시 보냄)
//          시트의 글이 깨졌거나, 저장한 적이 있는데 비어 있으면 읽기도 저장도 하지 않고 badjson으로 멈춘다(기기 것으로 덮으면 시트에만 있던 체결이 사라짐)
//          읽기도 잠그고 한다(기존 방식으로 쓰는 중이면 반만 써진 것을 읽음). 종가를 묻는 일은 잠금 밖에서
// =====================================================

function myRead_() {   // → {rev, d: 자료(없거나 깨졌으면 null), bad: 깨졌거나 저장한 적이 있는데 비어 있음, miss: 탭이 없음}
  var S = snapRead_(['my']), rev = +padRow_(S.my[0], 2)[1] || 0, txt = S.my.slice(1).map(function (r) { return padRow_(r, 1)[0]; }).join(''), d = jsonOf_(txt);
  if (!d || typeof d !== 'object' || Array.isArray(d)) d = null;   // 칸에 잘못 친 숫자나 글자도 JSON으로는 읽힘
  return { rev: rev, d: d, bad: !d && (txt !== '' || rev > 0), miss: S.miss.length > 0 };
}
function myLoad_() { var R = withLock_(myRead_, 15000); return R.bad ? { ok: false, err: 'badjson' } : { ok: true, rev: R.rev, data: R.d }; }
function mySave_(b) {
  return withLock_(function () {
    var R = myRead_(), W = [], rev = Math.max(Date.now(), R.rev + 1);
    if (R.bad) return { ok: false, err: 'badjson' };
    if (R.d && (+b.base || 0) !== R.rev) return { ok: false, err: 'conflict', rev: R.rev, data: R.d };   // 시트를 버전 기록으로 되돌려 번호가 작아졌거나 지워졌어도 합침
    if (R.miss) tabGet_('내일지');
    wClear_(W, '내일지'); wPush_(W, '내일지', 1, 1, [['내일지 (비공개 데이터, 지우지 마세요)', rev]]);
    wPush_(W, '내일지', 2, 1, chunks_(JSON.stringify(b.data || {}), 40000).map(function (x) { return [x]; }), { 1: '@' }); wFlush_(W);   // 한 칸은 5만 자까지
    return { ok: true, rev: rev };
  }, 15000);
}

// 보유 수량 × 직전 마감 종가(미국은 환율) → {ok, value 원, n 평가한 종목 수, miss [값을 못 구한 코드], asof 가장 오래된 종가 날짜, buys 날마다 주식에 넣은 돈(myBuys_)}
// 하나도 못 구했거나 환율을 못 받았으면 오류로 답함(시세 사이트가 안 될 때 0원이나 한국 주식만의 값이 가계부에 적히지 않게)
function myValue_() {
  var R = withLock_(myRead_, 15000), d = R.d; if (!d) return { ok: false, err: R.bad ? 'badjson' : 'nodata' };
  var open = myOpen_(d), yc = function (c) { return isKr_(c) ? c : c.replace(/[\s.]+/g, '-'); };   // 'BRK B'·'BRK.B' → 야후 'BRK-B'
  var px = pxRows_(open.map(function (p) { return yc(p.code); }).filter(String).slice(0, 24).concat('KRW=X').join(',')), fx = px['KRW=X'] && px['KRW=X'].px, out = { ok: true, value: 0, n: 0, miss: [], asof: '' }, noFx = false;
  open.forEach(function (p) {
    var q = p.code && px[yc(p.code)], won = q && q.cur === 'KRW'; if (!q || !(q.px > 0)) { out.miss.push(p.code || '(코드 없음)'); return; }
    if (!won && !(fx > 0)) { noFx = true; return; }
    out.value += p.qty * q.px * (won ? 1 : fx); out.n++; if (!out.asof || q.date < out.asof) out.asof = q.date;
  });
  if (noFx || (open.length && !out.n)) return { ok: false, err: '종가를 못 받았어요' };
  out.value = Math.round(out.value); out.buys = myBuys_(d, fx); return out;
}
// 날마다 주식에 넣은 돈(산 돈 + 수수료 − 판 돈 + 수수료·세금) [[날, 원], …] 날짜 차례 — 가계부가 '주식변동'에서 이만큼을 뺌(새로 산 돈은 오른 것이 아님, 2027-01-01 사용자). 달러 체결에 환율이 안 적혔으면 지금 환율 fx
function myBuys_(d, fx) {
  var by = {};
  myTrades_(d).forEach(function (t) {
    var won = (+t.qty || 0) * (+t.px || 0) * (t.cur === 'USD' ? +t.fx || fx || 0 : 1), cost = (+t.fee || 0) + (+t.tax || 0);
    by[t.d] = (by[t.d] || 0) + (t.side === 'B' ? won : -won) + cost;
  });
  return Object.keys(by).sort().map(function (k) { return [k, Math.round(by[k])]; });
}
function myTrades_(d) {   // 지우지 않은 매수·매도 체결만(배당 D는 뺌)
  var del = {}; (d.del || []).forEach(function (x) { del[x] = 1; });
  return (d.trades || []).filter(function (t) { return !del[t.id] && t.side !== 'D'; });
}
function myOpen_(d) {   // 체결(side B 매수·S 매도, D 배당은 뺌) → 아직 가진 것 [{code, qty}]. 가진 것보다 많이 판 체결은 0까지만
  var P = {};
  myTrades_(d).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id; }).forEach(function (t) {
    var k = String(t.code || t.name || '').toUpperCase().replace(/\s+/g, ''); if (!k) return;
    var p = P[k] || (P[k] = { code: '', qty: 0 }); if (t.code) p.code = String(t.code).toUpperCase();
    p.qty += t.side === 'B' ? t.qty : -Math.min(t.qty, p.qty);
  });
  return Object.keys(P).map(function (k) { return P[k]; }).filter(function (p) { return p.qty > 1e-9; });
}
