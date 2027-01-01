// =====================================================
// 주식 서버
// FILE   : site.gs
// ROLE   : 사이트·매매일지·주문 도구가 읽는 답(신호 목록·그래프·마감 직전 후보)을 시트에서 만들어 저장본에 넣음
// RULES  : 두 탭을 한 번에 읽어 네 가지 답을 함께 만든다. 시트를 고치지 않는다
//          저장본은 다섯 가지가 세대 하나('site')를 같이 쓰고, 시트를 쓴 쪽(update.gs)이 siteDrop_로 한꺼번에 버린다. 읽기 시작한 뒤에 버려졌으면 넣어도 안 쓰인다(utils.gs 세대) → 갱신 전 답이 남지 않음
//          답의 칸 이름은 index.html·journal.html·tools/kiwoom·tools/check가 그대로 씀 → 바꾸면 그쪽도 같이
// =====================================================

// 답의 종류: sig 기본(그래프 포함, 매매일지) · lite 그래프를 뺀 목록(종목 화면의 첫 답, 작음) · ch 그 목록의 그래프 · pre 마감 직전 후보 · all 모든 종목(부를 때만 만듦)
function siteText_(kind) { var C = cacheGet_('site_' + kind, BUILD_, 'site'); return C.str || buildSite_(C.gen, kind === 'all')[kind]; }
function siteDrop_() { return genDrop_('site'); }   // 새 세대 번호를 돌려줌
function siteTrig_() { return trigEnsure_('warmSite', function (t) { return t.everyHours(4); }); }   // 저장본은 6시간 보관

function buildSite_(gen, all) {   // → {종류: JSON 글자}. gen = 시트를 읽기 전에 받은 저장본 세대
  if (!REQ_P_) propsRun_(); var S = siteRead_(), sig = sigObj_(S, all);
  var o = all ? { all: sig } : { sig: sig, lite: liteObj_(sig), ch: chObj_(sig), pre: preObj_(S) };
  for (var k in o) { o[k] = JSON.stringify(o[k]); cachePut_('site_' + k, o[k], BUILD_, gen); }
  return o;
}
function siteRead_() {   // → {updated: {탭: 갱신 시각}, rows: [HEAD 이름을 단 종목 줄]}, 빈 탭은 빠짐
  var S = snapRead_(['kr', 'us']), out = { updated: {}, rows: [] };
  [['kr', '한국'], ['us', '미국']].forEach(function (t) {
    var L = S[t[0]]; if (L.length < 2) return;
    out.updated[t[1]] = cellTime_(padRow_(L[0], STAMP_COL_ + 1)[STAMP_COL_]);
    L.slice(1).forEach(function (r) { var v = padRow_(r, HEAD.length), o = {}; HEAD.forEach(function (h, i) { o[h] = v[i]; }); o['기준일'] = cellYmd_(o['기준일']); out.rows.push(o); });
  });
  return out;
}
// 매수·매도·유예 신호 줄 + 익절(2배)·확인 후보는 신호를 '익절'·'확인'으로 바꾼 줄을 따로. all이면 모든 종목. rateUp = 금리가 오르는 중인지(매매일지의 매도 예정 계산용)
function sigObj_(S, all) {
  var rows = [];
  S.rows.forEach(function (r) {
    var on = r['신호'] === '매수' || r['신호'] === '매도' || r['신호'] === '유예', cf = String(r['확인']), tp = String(r['익절']).split('|'); if (cf.charAt(0) === '~') cf = '';   // 근접 후보는 pre에만
    if (!all && !on && !cf && !tp[0]) return;
    var o = Object.assign({}, r); delete o['확인']; delete o['익절']; if (o['차트']) o['차트'] = jsonOf_(o['차트']);
    if (all || on) rows.push(o);
    if (tp[0]) rows.push(Object.assign({}, o, { '신호': '익절', '익절상태': tp[0], '배율': +tp[1], '익절월': tp[2] }));
    if (cf) { cf = cf.split('|'); rows.push(Object.assign({}, o, { '신호': '확인', '돌파월': cf[0], '점수': +cf[1] })); }   // 점수 = 돌파 달 점수
  });
  return { updated: S.updated, rows: rows, rateUp: rateAt_(0), picks: picks_() };   // picks = 달마다 적어 둔 말일 후보(update.gs pickKeep_)
}
function liteObj_(sig) { return { updated: sig.updated, rows: sig.rows.map(function (o) { var l = Object.assign({}, o); delete l['차트']; return l; }), rateUp: sig.rateUp, b: BUILD_ }; }   // b = 판 번호(배포가 새 판이 답하는지 봄)
function chObj_(sig) { var ch = {}; sig.rows.forEach(function (o) { if (o['신호'] !== '매수' && o['차트']) ch[o['시장'] + '|' + o['코드']] = o['차트']; }); return { updated: sig.updated, charts: ch }; }
// 확인·근접 후보의 월봉 + 금리 판단 기록(rateBack[k] = k달 전에 오르는 중이었는지). 매매일지가 지금 값을 이번 달 종가로 넣어 후보 조건을 다시 계산함(규칙은 signal.gs confirmInfo2_와 같음). picked = 달마다의 미국 후보 코드
function preObj_(S) {
  var out = { updated: S.updated, rows: [], rateBack: [], picked: pickedUS_() }; for (var k = 0; k <= 36; k++) out.rateBack.push(rateAt_(k));
  S.rows.forEach(function (r) {
    var cf = String(r['확인']), near = cf.charAt(0) === '~', p = cf.replace('~', '').split('|'), ch = cf ? jsonOf_(r['차트']) : null; if (!ch) return;
    out.rows.push({ '시장': r['시장'], '코드': r['코드'], '이름': r['이름'], '최근종가': r['최근종가'], '10이평': r['10이평'], '기준일': r['기준일'], '신호': near ? '근접' : '확인', '돌파월': p[0], '점수': +p[1], '판매이평': r['판매이평'], '차트': ch });
  });
  return out;
}
