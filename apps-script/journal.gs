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

// 내 보유의 평가 {ok, value 원, n 평가한 종목 수, miss [값을 못 구한 코드], asof 가장 오래된 종가 날짜, buys 날마다 주식에 넣은 돈(myBuys_)}
// 매달 14일까지는 prev = 지난달 말 평가도(myPrev_). 하나도 못 구했거나 환율을 못 받았으면 오류로 답함(시세 사이트가 안 될 때 0원이나 한국 주식만의 값이 가계부에 적히지 않게)
function myValue_() {
  var R = withLock_(myRead_, 15000), d = R.d; if (!d) return { ok: false, err: R.bad ? 'badjson' : 'nodata' };
  var last = myLast_(d), open = myOpen_(d), codes = open.concat(last ? myOpen_(d, last.day) : []).map(function (p) { return myYahoo_(p.code); }).filter(function (c, i, L) { return c && L.indexOf(c) === i; });
  var px = pxRows_(codes.slice(0, 24).concat('KRW=X').join(','), last && last.day), fx = px['KRW=X'] && px['KRW=X'].px, out = myEval_(myOpen_(d), px, fx);
  if (!out) return { ok: false, err: '종가를 못 받았어요' };
  out.ok = true; out.buys = myBuys_(d, fx); if (last) out.prev = myPrev_(d, px, fx, last, out.buys); return out;
}
function myYahoo_(c) { return isKr_(c) ? c : c.replace(/[\s.]+/g, '-'); }   // 'BRK B'·'BRK.B' → 야후 'BRK-B'
// 보유 목록을 종가(at이 'end'면 지난달 마감 날의 종가)로 평가. 환율이 없거나 하나도 못 구했으면 null
function myEval_(open, px, fx, at) {
  var out = { value: 0, n: 0, miss: [], asof: '' }, noFx = false;
  open.forEach(function (p) {
    var x = p.code && px[myYahoo_(p.code)], q = x && at ? x[at] : x, won = x && x.cur === 'KRW'; if (!q || !(q.px > 0)) { out.miss.push(p.code || '(코드 없음)'); return; }
    if (!won && !(fx > 0)) { noFx = true; return; }
    var v = p.qty * q.px * (won ? 1 : fx); out.value += v; out.n++; if (at) (out.items = out.items || []).push([p.name || p.code, p.qty, Math.round(p.cost), Math.round(v)]); if (!out.asof || q.date < out.asof) out.asof = q.date;
  });
  if (noFx || (open.length && !out.n)) return null;
  out.value = Math.round(out.value); return out;
}
// 지난달 마감(매달 1~14일에만, 그 뒤는 null) {ym 지난달, day 마감 기준 날 = 그 달 몫인 마지막 체결 날이자 평가할 종가의 날}. 보통은 말일, 월말 매매가 이달 첫 거래일까지 넘어갔으면 그날(이달 14일 안에 처음 매매한 날)
// (2027-01-01 사용자 "미국주식 매도한 금액으로 한국주식을 첫 거래일에 사는경우 … 12월 가계부에 한 덩어리로", "다른달도 마찬가지야", "첫거래일에 모든 거래가 끝나는경우는 그 첫거래일 기준으로")
function myLast_(d) {
  var now = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), ym = now.slice(0, 7); if (Number(now.slice(8)) > 14) return null;
  var end = new Date(Date.parse(ym + '-01') - 864e5).toISOString().slice(0, 10);
  var day = myTrades_(d).map(function (t) { return t.d; }).filter(function (x) { return x >= ym + '-01' && x <= ym + '-14'; }).sort()[0] || end;
  return { ym: end.slice(0, 7), day: day };
}
// 지난달 몫의 체결까지 가진 것을 마감 기준 날까지의 마지막 종가·환율로 평가 {ym, value, n, miss, asof, put 그때까지 넣은 돈}(사용자 "평가수익은 12월 종가기준으로 계산 돼야해"). 그 종가를 못 구했으면 null
// items = 종목마다 [이름, 수량, 산 돈, 평가금액](원) — 가계부의 지난달 주식 창 '상세'(2027-01-01 사용자 "주식당 가치를 각각 보여줘서 차이를 수정가능하게")
function myPrev_(d, px, fx, last, buys) {
  var k = px['KRW=X'], out = myEval_(myOpen_(d, last.day, fx), px, k && k.end && k.end.px, 'end'); if (!out || out.miss.length) return null;
  out.ym = last.ym; out.put = buys.reduce(function (a, b) { return b[0] <= last.day ? a + b[1] : a; }, 0); return out;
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
// 체결(side B 매수·S 매도, D 배당은 뺌) → 아직 가진 것 [{code, name, qty, cost}]. 가진 것보다 많이 판 체결은 0까지만. upto = 그날까지의 체결만(없으면 모두)
// cost = 남은 것을 산 돈(원, 수수료 포함, 매매일지처럼 평균 단가로 줄임). 달러 체결에 환율이 안 적혔으면 fx
function myOpen_(d, upto, fx) {
  var P = {};
  myTrades_(d).filter(function (t) { return !upto || t.d <= upto; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id; }).forEach(function (t) {
    var k = String(t.code || t.name || '').toUpperCase().replace(/\s+/g, ''); if (!k) return;
    var p = P[k] || (P[k] = { code: '', name: '', qty: 0, cost: 0 }); if (t.code) p.code = String(t.code).toUpperCase(); if (t.name) p.name = String(t.name);
    if (t.side !== 'B') { var q = Math.min(t.qty, p.qty); p.cost -= p.qty > 0 ? p.cost * q / p.qty : 0; p.qty -= q; return; }
    p.qty += t.qty; p.cost += t.qty * (+t.px || 0) * (t.cur === 'USD' ? +t.fx || fx || 0 : 1) + (+t.fee || 0);
  });
  return Object.keys(P).map(function (k) { return P[k]; }).filter(function (p) { return p.qty > 1e-9; });
}
