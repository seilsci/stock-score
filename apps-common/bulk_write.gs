// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : bulk_write.gs
// ROLE   : 바꿀 것(값·서식·칸 복사·탭 비우기·줄 지우기)을 목록 W에 모았다가 끝에 Sheets API 1번으로 쓴다
// RULES  : 요청 하나에 쓰기 1번이 기준 — 줄마다 시트를 부르지 않는다. W에 넣기 전에 precheck를 끝낸다
//          한 번에 보낸 것은 다 되거나 하나도 안 된다(값만 쓰이고 줄은 안 지워지는 일이 없음)
//          줄 번호는 모두 '지우기 전' 번호로 넣는다(지우기는 넣은 차례와 상관없이 맨 끝에 함)
//          글자는 글자 그대로 들어간다 → 날짜 칸은 {d: 'YYYY-MM-DD'}(일련번호로 써짐, 시간대 계산 없음), 수식은 {f: '=…'}
// NOTE   : 시트 줄을 늘린 뒤 할 일이 있으면(체크칸 규칙 복사 등) 프로젝트에 wGrown_(시트, 늘리기 전 마지막 줄, 늘린 줄 수)를 둔다
//          원본은 household-ledger/apps-common/ — 다른 저장소에서는 고치지 않는다(tools/dev/common_sync.py --apply가 복사)
// =====================================================

// ---------- 모으기 ----------
function wPush_(W, name, r, c, rows, fmt) { W.push({ name: name, r: r, c: c, rows: rows, fmt: fmt || null }); }   // rows = 줄 배열(칸 수 같게), fmt = {열 번호(1부터): 서식} — 새로 넣는 줄에만
function wCopy_(W, name, from, to, c) { W.push({ name: name, r: to, c: c, copy: from }); }   // c열의 from줄 칸을 to줄로 복사(수식은 줄에 맞게 바뀌고 서식도 따라감)
function wClear_(W, name) { W.push({ name: name, clear: true }); }                              // 탭의 값을 모두 비움(서식은 그대로) — 그다음에 넣는 값은 남음
function wDel_(W, name, rows) { if (rows.length) W.push({ name: name, del: rows }); }        // rows = 지울 줄 번호들(1부터)
function wEnd_(W, name) { return W.reduce(function (m, w) { return w.rows && w.name === name ? Math.max(m, w.r + w.rows.length - 1) : m; }, 0); }   // 그 탭에 넣기로 한 맨 아래 줄(없으면 0)

// ---------- 쓰기 ----------
// 쓰고 W를 비움(두 번 불러도 한 번만 써짐). 넣은 것 수를 돌려줌. API가 안 되면 SpreadsheetApp으로 같은 일
function wFlush_(W) {
  if (!W || !W.length) return 0;
  W.forEach(function (w) { (w.rows || []).forEach(function (r) { r.forEach(function (x) { if (typeof x === 'string' && x.length > 50000) throw new Error('글자가 너무 길어요(한 칸에 5만 자까지).'); }); }); });   // 쓰다가 멈추면 기존 방식이 반만 써 놓음
  var n = W.length, done = false;
  if (sheetsApi_()) {
    // 되풀이하는 까닭: 시트 줄이 모자라 실패했을 때만 줄을 늘려 한 번 더(보통 1번에 끝남)
    for (var id = ss_().getId(), k = 0; k < 2 && !done; k++) {
      var size = wSize_(W);
      try { Sheets.Spreadsheets.batchUpdate({ requests: wReqs_(W) }, id); done = true; }
      catch (e) {
        Logger.log('Sheets API 쓰기 실패' + (k ? '' : ' → 줄을 늘려 다시') + ': ' + e);
        if (size && wSize_(W, id) !== size) done = true;   // 답만 못 받고 실제로는 됐음(줄 수가 줄었음) → 다시 보내면 다른 줄이 지워짐
        else if (k === 0) { try { wGrow_(W); } catch (g) { break; } }   // 두 번 쓰는 까닭: 시트 줄이 모자랐음(약 200줄에 한 번). 하나도 안 쓰인 채 실패하므로 처음부터 다시
      }
    }
  }
  if (!done) wOld_(W);
  W.length = 0;
  return n;
}
// 모은 것 → API 요청 목록. 값·복사는 넣은 차례대로, 줄 지우기는 맨 끝에 아래 줄부터
function wReqs_(W) {
  var ids = {}, req = [], D = wDels_(W);
  // 탭 번호는 쓸 때마다 이름으로 찾음(쓰는 탭마다 가벼운 호출 1번). 적어 두고 쓰지 않는 까닭: 탭 이름을 바꾸고 같은 이름으로 새로 만들면 옛 탭에 조용히 써짐
  var sid = function (nm) { if (ids[nm] === undefined) ids[nm] = sheet_(nm).getSheetId(); return ids[nm]; };
  var box = function (nm, r, nr, c) { return { sheetId: sid(nm), startRowIndex: r - 1, endRowIndex: r - 1 + nr, startColumnIndex: c - 1, endColumnIndex: c }; };
  W.forEach(function (w) {
    if (w.clear) req.push({ updateCells: { range: { sheetId: sid(w.name) }, fields: 'userEnteredValue' } });
    if (w.copy) req.push({ copyPaste: { source: box(w.name, w.copy, 1, w.c), destination: box(w.name, w.r, 1, w.c), pasteType: 'PASTE_NORMAL' } });
    if (!w.rows) return;
    req.push({ updateCells: { start: { sheetId: sid(w.name), rowIndex: w.r - 1, columnIndex: w.c - 1 }, rows: w.rows.map(function (row) { return { values: row.map(wCell_) }; }), fields: 'userEnteredValue' } });
    for (var c in w.fmt) req.push({ repeatCell: { range: box(w.name, w.r, w.rows.length, Number(c)), cell: { userEnteredFormat: { numberFormat: wFmt_(w.fmt[c]) } }, fields: 'userEnteredFormat.numberFormat' } });
  });
  for (var nm in D) delRuns_(D[nm]).forEach(function (x) { req.push({ deleteDimension: { range: { sheetId: sid(nm), dimension: 'ROWS', startIndex: x[0] - 1, endIndex: x[0] - 1 + x[1] } } }); });
  return req;
}
function wCell_(x) {   // 넣을 값 → API 칸({}는 빈칸)
  if (blank_(x)) return {};
  if (typeof x === 'object' && x.d) return { userEnteredValue: { numberValue: ser_(x.d) } };
  if (typeof x === 'object' && x.f) return { userEnteredValue: { formulaValue: x.f } };
  return { userEnteredValue: typeof x === 'number' ? { numberValue: x } : typeof x === 'boolean' ? { boolValue: x } : { stringValue: String(x) } };
}
function wFmt_(p) { return { type: p === '@' ? 'TEXT' : /y/.test(p) ? 'DATE' : /%/.test(p) ? 'PERCENT' : 'NUMBER', pattern: p }; }   // setNumberFormat에 넣는 글자 → API 서식
function wDels_(W) { var D = {}; W.forEach(function (w) { if (w.del) D[w.name] = (D[w.name] || []).concat(w.del); }); return D; }   // {탭: 지울 줄 번호들}
// 지울 탭들의 줄 수를 이은 글(지울 것이 없으면 ''). 쓰기가 실패한 뒤에는 id를 주어 API에 바로 물음(SpreadsheetApp은 옛 수를 기억하고 있을 수 있음)
function wSize_(W, id) {
  var names = Object.keys(wDels_(W)), n = null; if (!names.length) return '';
  if (id) try { n = {}; Sheets.Spreadsheets.get(id, { fields: 'sheets.properties(title,gridProperties.rowCount)' }).sheets.forEach(function (s) { n[s.properties.title] = s.properties.gridProperties.rowCount; }); } catch (e) { n = null; SpreadsheetApp.flush(); }
  // 탭마다 부르는 까닭: 줄을 지우는 탭(한두 개)의 줄 수만 물음
  return names.map(function (nm) { return nm + ' ' + (n ? n[nm] : sheet_(nm).getMaxRows()); }).join();
}
// 기존 방식(onEdit은 API 권한이 없음 · API 장애): 서식('@')을 먼저 넣어야 'YYYY-MM' 글자가 날짜로 안 바뀜, 지우기는 끝에
function wOld_(W) {
  wGrow_(W);
  // 하나씩 부르는 까닭: API가 안 될 때만 쓰는 옛 방식이라 한 번에 쓰는 길이 없음
  W.forEach(function (w) {
    var sh = sheet_(w.name);
    if (w.clear) sh.clearContents();
    if (w.copy) sh.getRange(w.copy, w.c).copyTo(sh.getRange(w.r, w.c));
    if (!w.rows) return;
    // 열마다 부르는 까닭: 위와 같음(서식을 넣는 열은 한두 개)
    for (var c in w.fmt) sh.getRange(w.r, Number(c), w.rows.length, 1).setNumberFormat(w.fmt[c]);
    sh.getRange(w.r, w.c, w.rows.length, w.rows[0].length).setValues(w.rows.map(function (row) { return row.map(function (x) { return blank_(x) ? '' : typeof x === 'object' && x.d ? ymdDate_(x.d) : typeof x === 'object' && x.f ? x.f : typeof x === 'string' && /^['=]/.test(x) ? "'" + x : x; }); }));   // 앞에 ' = 글자 그대로(수식으로 안 바뀌고 따옴표도 안 빠짐)
  });
  // 탭마다 부르는 까닭: 위와 같음(지우는 탭은 한두 개)
  var D = wDels_(W); for (var nm in D) delRows_(sheet_(nm), D[nm]);
  SpreadsheetApp.flush();
}
function wGrow_(W) {   // 시트 줄이 모자라면 200줄 여유로 늘림
  var need = {}, grown = false; W.forEach(function (w) { need[w.name] = Math.max(need[w.name] || 0, w.del || w.clear ? 0 : w.r + (w.rows ? w.rows.length : 1) - 1); });
  // 탭마다 묻는 까닭: 줄 수는 탭에 따로 물어야 함. 줄이 모자라 쓰기가 실패했을 때와 옛 방식에서만 돎
  for (var nm in need) {
    var sh = sheet_(nm), mr = sh.getMaxRows(), more = need[nm] - mr + 200; if (need[nm] <= mr) continue;
    sh.insertRowsAfter(mr, more); grown = true;
    if (typeof wGrown_ === 'function') wGrown_(sh, mr, more);
  }
  if (grown) SpreadsheetApp.flush();
}

// ---------- 설정 탭 ----------
// 설정 탭(A 이름 · B 값) 한 줄 고치기: 그 이름 줄(여럿이면 맨 아래, stVal_이 읽는 줄) → 없으면 첫 빈 줄 → 없으면 맨 아래. val이 null이면 그 이름 줄을 모두 비움. S.st와 W를 같이 고침. fmt = 값 칸 서식(새로 적는 줄에만)
function stPut_(S, W, key, val, fmt) {
  var st = S.st, hit = [], empty = -1;
  st.forEach(function (r, i) { var k = r ? txt_(r[0]) : ''; if (k === key) hit.push(i); else if (!k && empty < 0) empty = i; });
  if (val === null) { hit.forEach(function (i) { st[i] = ['', '']; wPush_(W, '설정', i + 2, 1, [st[i]]); }); return; }
  var at = hit.length ? hit[hit.length - 1] : empty >= 0 ? empty : st.length;
  st[at] = [key, val]; wPush_(W, '설정', at + 2, 1, [st[at]], fmt && !hit.length ? { 2: fmt } : null);
}

// ---------- 줄 지우기 ----------
// 줄 번호들(1부터) → [[첫 줄, 줄 수], …] 아래쪽부터, 붙어 있는 줄은 한 묶음(위부터 지우면 번호가 밀림)
function delRuns_(rows) {
  var a = rows.filter(function (r, i) { return rows.indexOf(r) === i; }).sort(function (x, y) { return y - x; }), out = [];
  for (var i = 0, k; i < a.length; i += k) { k = 1; while (a[i + k] === a[i] - k) k++; out.push([a[i] - k + 1, k]); }
  return out;
}
function delRows_(sh, rows) { delRuns_(rows).forEach(function (x) { sh.deleteRows(x[0], x[1]); }); }   // SpreadsheetApp으로 지우기(wOld_). 묶음마다 부르는 까닭: 옛 방식에는 여러 곳을 한 번에 지우는 부름이 없음
