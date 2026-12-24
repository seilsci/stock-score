// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : bulk_read.gs
// ROLE   : 필요한 탭을 Sheets API 1번에 읽어 메모리 상태 S로 만든다
// RULES  : 요청 하나에 읽기 1번이 기준 — 필요한 탭·줄을 먼저 다 정해 한 번에 읽고, 만든 S를 아래 함수들에 넘긴다(함수마다 따로 읽지 않는다)
//          두 번 읽는 곳은 까닭을 그 줄에 적는다(잠그기 전에 읽은 것으로는 쓰지 않음 · 쓴 뒤 다시 계산된 수식 값 · 값과 수식을 둘 다 앎 …)
//          값을 바꾸지 않는다. 줄마다 시트를 부르지 않는다(계산은 S에서만)
//          날짜는 일련번호(숫자)로 온다 → parsers.gs로 읽는다. 줄 끝 빈칸은 빠져 온다 → 칸 수가 필요하면 padRow_
// FLOW   : snapRead_(S) → precheck → 메모리 계산 → bulk_write.gs의 wFlush_
// NOTE   : 탭 표 SNAP_ = {열쇠: ["'탭 이름'!A2:M", 첫 줄, 칸 수]}(필요한 칸만 "'탭 이름'!L2:M"도 됨)는 프로젝트마다 config.gs에 둔다
//          원본은 household-ledger/apps-common/ — 다른 저장소에서는 고치지 않는다(tools/dev/common_sync.py --apply가 복사)
// =====================================================

// Sheets API를 쓸 수 있는지. 시트에서 손으로 고칠 때 도는 onEdit(단순 트리거)는 권한이 없어 부르는 족족 실패함 → onEdit 맨 처음에 NO_API_ = true
var NO_API_ = false;
function sheetsApi_() { return typeof Sheets !== 'undefined' && !NO_API_; }

// S[열쇠] = 줄 배열, S.from[열쇠] = 그 범위의 첫 줄 번호, S.miss = 탭이 없는 열쇠들(그 줄은 빈 것으로). API가 안 되면 SpreadsheetApp으로 같은 일(느리지만 같은 결과).
// keys 한 칸 = SNAP_의 열쇠, 또는 그 자리에서 정한 범위 [열쇠, "'탭 이름'!A5:M5", 첫 줄, 칸 수](고칠 줄 하나는 rowKey_)
// SpreadsheetApp으로 쓴 것은 쓴 함수가 끝에서 flush해 두었다고 봄(여기서 늘 부르면 바뀐 것이 없어도 55~114ms)
// 열 차례(COLUMNS)로 받는 까닭: 거래 탭(1만 7천 줄)처럼 줄이 많으면 줄 차례보다 15~20% 빠름(2026-12-23 진짜 서버에서 잼, 작은 탭은 같음)
function snapRead_(keys) {
  var S = { miss: [], from: {} }, all = keys.map(function (k) { return typeof k === 'string' ? [k].concat(SNAP_[k]) : k; }), nameOf = function (d) { return d[1].replace(/^'(.+)'!.*$/, '$1'); }; if (!all.length) return S;
  var ss = ss_(); all.forEach(function (d) { S.from[d[0]] = d[2]; });
  if (sheetsApi_()) {
    // 되풀이하는 까닭: 없는 탭이 섞여 실패했을 때만 한 번 더(보통 1번에 끝남)
    for (var use = all, t = 0; t < 2 && use.length; t++) {
      try {
        var vr = Sheets.Spreadsheets.Values.batchGet(ss.getId(), { ranges: use.map(function (d) { return d[1]; }), majorDimension: 'COLUMNS',
          valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' }).valueRanges || [];
        if (vr.length !== use.length) break;
        all.forEach(function (d) { S[d[0]] = []; if (use.indexOf(d) < 0) S.miss.push(d[0]); }); use.forEach(function (d, i) { S[d[0]] = rowsOf_(vr[i].values || []); }); return S;
      } catch (e) { Logger.log('Sheets API 읽기 실패' + (t ? ' → 기존 방식' : '') + ': ' + e); }
      if (t === 0) {   // 두 번 읽는 까닭: 없는 탭이 하나라도 섞이면 통째로 실패함 → 있는 탭만 한 번 더(탭이 다 있으면 1번)
        var have = {}; ss.getSheets().forEach(function (sh) { have[sh.getName()] = 1; });
        var some = all.filter(function (d) { return have[nameOf(d)]; }); if (some.length === all.length) break; use = some;
      }
    }
  }
  if (use && use.length) NO_API_ = true;   // API 장애 → 이 실행은 쓰기도 기존 방식으로(여기서 읽은 날짜는 일련번호가 아니라 Date)
  // 탭마다 하나씩 부르는 까닭: API가 안 될 때만 쓰는 옛 방식이라 한 번에 읽는 길이 없음
  all.forEach(function (d) {   // API가 안 될 때(onEdit·API 장애)의 기존 방식: 탭마다 따로 읽음
    var r0 = d[2], c0 = colN_(d[1].replace(/^'.+'!([A-Z]+).*$/, '$1')), end = d[1].match(/:[A-Z]+(\d+)$/), sh = ss.getSheetByName(nameOf(d)), n = !sh ? 0 : end ? Math.min(Number(end[1]), sh.getMaxRows()) : sh.getLastRow(); if (!sh) S.miss.push(d[0]);
    S[d[0]] = sh && n >= r0 ? sh.getRange(r0, c0, n - r0 + 1, d[3]).getValues() : [];
  });
  return S;
}
function rowKey_(key, name, row, nc) { return [key, "'" + name + "'!A" + row + ':' + colA1_(nc) + row, row, nc]; }   // 한 줄만(고치기·지우기 확인용) → S[key][0], 칸 수는 padRow_로 채움
// S에 없는 열쇠만 더 읽어 합침. 두 번 읽는 까닭: 고칠 줄을 읽어 본 뒤에야 다른 탭이 더 필요한 것을 안 때(드묾)
function snapMore_(S, keys) {
  var more = keys.filter(function (k) { return !S[k]; }), T = more.length ? snapRead_(more) : {};
  more.forEach(function (k) { S[k] = T[k]; S.from = Object.assign({}, S.from, T.from); }); return S;
}
// 탭을 한 번에 읽고, 없는 탭 가운데 tabs(탭 표 목록, utils.gs tabNew_)에 있는 것은 만들어 다시 읽음 → 평소엔 탭이 있는지 따로 묻지 않음
function tabRead_(keys, tabs) {
  var S = snapRead_(keys), need = tabs.filter(function (K) { return S.miss.indexOf(K.key) >= 0; }); if (!need.length) return S;
  need.forEach(tabNew_); return snapRead_(keys);   // 두 번 읽는 까닭: 없던 탭을 방금 만들었음(처음 한 번)
}
function rowsOf_(cols) {   // 열 차례로 받은 값 → 줄 배열(줄 차례로 받은 것과 똑같이: 가운데 빈칸은 '', 줄 끝 빈칸은 빠짐)
  var n = cols.reduce(function (m, c) { return Math.max(m, c.length); }, 0), out = new Array(n);
  for (var i = 0; i < n; i++) {
    var w = cols.length, r = []; while (w > 0 && blank_(cols[w - 1][i])) w--;
    for (var j = 0; j < w; j++) r.push(cols[j][i] === undefined ? '' : cols[j][i]);
    out[i] = r;
  }
  return out;
}
function padRow_(r, n) { var o = []; for (var i = 0; i < n; i++) o.push(r && !blank_(r[i]) ? r[i] : ''); return o; }   // 끝이 잘린 줄을 n칸으로(빈칸은 '')
function colA1_(c) { var s = ''; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; }   // 1 → 'A', 27 → 'AA'
function colN_(a) { var n = 0; for (var i = 0; i < a.length; i++) n = n * 26 + a.charCodeAt(i) - 64; return n; }   // 'A' → 1, 'AA' → 27

// 설정 탭(A 이름 · B 값, S.st = 2행부터): 그 이름의 값. 같은 이름이 여럿이면 맨 아래 것(쓰기 stPut_도 같은 줄을 고침)
function stVal_(st, key) { var v = ''; (st || []).forEach(function (r) { if (r && txt_(r[0]) === key) v = blank_(r[1]) ? '' : r[1]; }); return v; }
