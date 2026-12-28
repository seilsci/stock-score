// 구조 보기: 코드가 업무일지 구조를 지키는지 — ① 시트를 반복문 안에서 하나씩 부름 ② 시트를 만지는 역할이 아닌 파일이 시트를 바로 만짐 ③ 주석·머리말이 없음 ④ 함수 하나가 여러 일을 함(갈라지는 곳이 BIG을 넘음)
//   filecheck.js가 부름(혼자 돌리지 않음). 10곳 같은 파일(원본 household-ledger, common_sync.py가 복사)
//   만든 까닭(2026-12-24 사용자 "지금 넣어줘"): 구조변경의 골격(CLAUDE.md '아홉 지침')이 글로만 있어, ①~③은 어겨도 올리기 전 점검이 못 잡았음
//   ④를 더한 까닭(2026-12-26 사용자 "함수 하나에 일 하나를 공통 지침 아홉째로 … 넣어줘"): 글로만 두면 새 코드에서 큰 함수가 또 생김
// 받는 것: 파일 이름 → 글(Map). 내는 것: [{file, line, key, say}] — key는 줄 번호가 없는 이름이라, filecheck.js가 견줄 커밋에도 있던 것은 빼고 새로 생긴 것만 막음
// 까닭을 적으면 지나감(gs_check.js와 같은 약속): ①은 반복문 바로 윗줄~그 줄, ②는 그 함수 안이나 바로 위, ④는 그 함수 안이나 바로 위에 "나누지 않은 까닭: …"
// 못 보는 것: ①~③은 VBA(.bas)와 화면(.html — 만든 쪽은 주석을 빼고 올림), ④는 .php·.sh·.ps1, 짧지만 뜻이 다른 일이 섞인 함수. 배열에 모으는 함수가 조건에 따라 가끔 시트를 읽는 것, 적힌 주석이 맞는 말인지
const path = require('path'), { parse, inline } = require('./names.js');

// 시트를 실제로 읽고 쓰는 부름(IO)과, 손에 쥐기만 하는 부름(HOLD: 반복해도 거의 공짜라 ②에서만 봄)
const IO = /^((get|set)(Display|RichText)?Values?|(get|set)(Formula|FormulaR1C1|Note|NumberFormat|Background|BackgroundColor|FontColor|FontSize|FontWeight|FontFamily|FontStyle|FontLine|HorizontalAlignment|VerticalAlignment|Wrap|WrapStrategy|DataValidation|RowHeight|ColumnWidth|ConditionalFormatRule)s?|set(Border|FrozenRows|FrozenColumns)|appendRow|(insert|delete)(Row|Column|Sheet)\w*|get(Last|Max)(Row|Column)s?|getMergedRanges|merge(Across|Vertically)?|breakApart|copyTo|copyFormatToRange|clear(Contents?|Formats?|DataValidations|Notes?)?|(hide|show|unhide)(Row|Column|Sheet)s?|removeDuplicates)$/;
const HOLD = /^(getRange|getRangeList|getDataRange|getActiveRange|getActiveSheet|getSheetByName|getSheets)$/;
const SHEET_FILE = /(^|\/)(bulk_read|bulk_write|utils|[^/]*_io)\.gs$/;   // 시트를 만지는 것이 역할인 파일
const EACH = /^(forEach|map|filter|some|every|find|findIndex|flatMap|reduce|reduceRight)$/, LOOP = /^(For|ForIn|ForOf|While|DoWhile)Statement$/, FN = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
const LONG = 3;   // 이 줄 수부터는 새 함수에 주석이 있어야 함(한두 줄짜리는 이름이 곧 설명)

const lineAt = (code, i) => code.slice(0, i).split('\n').length, spanOf = (code, n) => code.slice(n.start, n.end).split('\n').length;

// 부르는 것 하나가 시트 일인지: 'io' | 'hold' | ''
function sheetCall(n) {
  const c = n.callee; if (c.type !== 'MemberExpression' || c.computed) return '';
  let r = c; while (r.type === 'MemberExpression' || r.type === 'CallExpression') r = r.type === 'MemberExpression' ? r.object : r.callee;
  if (r.name === 'Sheets') return 'io'; const k = c.property.name;
  if (c.object.name === 'SpreadsheetApp') return /^(flush|open|openById|openByUrl)$/.test(k) ? 'io' : '';
  return IO.test(k) ? 'io' : HOLD.test(k) ? 'hold' : '';
}
// 스크립트 하나 → 이름 있는 함수들 [{name, node, up(바깥 함수), calls: [{to 부른 이름 | sheet 시트 일, what, at, loop 감싼 반복문, maybe 조건에 따라서만}]}]과 주석들. 문법이 틀렸으면 null(문법은 다른 점검이 말함)
function funcs(code) {
  const notes = [], list = []; let tree; try { tree = parse(code, false, notes); } catch (e) { return null; }
  const see = (n, c) => {   // c = {f 지금 함수, loop, maybe}
    if (!n || typeof n.type !== 'string') return;
    const all = (x, d, skip = []) => { for (const k in x) if (!skip.includes(k)) [].concat(x[k]).forEach(v => { if (v && typeof v === 'object') see(v, d); }); };
    const name = n.type === 'FunctionDeclaration' ? n.id.name : n.type === 'VariableDeclarator' && n.init && FN.test(n.init.type) && n.id.name;
    if (name) { const f = { name, node: n, up: c.f, calls: [] }; list.push(f); return all(n.init || n, { f }); }
    if (LOOP.test(n.type)) { all(n, c, ['test', 'update', 'body']); return [n.test, n.update, n.body].forEach(x => see(x, { ...c, loop: n })); }
    if (n.type === 'ConditionalExpression') { see(n.test, c); return all(n, { ...c, maybe: true }, ['test']); }
    if (n.type === 'LogicalExpression') { see(n.left, c); return see(n.right, { ...c, maybe: true }); }
    if (n.type !== 'CallExpression') return all(n, c);
    const s = sheetCall(n), k = n.callee, add = x => c.f && c.f.calls.push({ at: n, loop: c.loop, maybe: c.maybe, ...x });
    if (s) add({ sheet: s, what: k.property.name }); else if (k.type === 'Identifier') add({ to: k.name, what: k.name });
    if (k.type !== 'MemberExpression' || k.computed || !EACH.test(k.property.name)) return all(n, c);
    see(k.object, c); n.arguments.forEach((x, i) => { if (i || !(FN.test(x.type) || x.type === 'Identifier')) see(x, c); else if (x.name) add({ to: x.name, what: x.name, loop: n }); else all(x, { ...c, loop: n }); });   // 배열.forEach(함수)의 함수 안은 반복문 안
  };
  tree.body.forEach(n => see(n, {})); return { list, notes, body: tree.body };
}
const nearNote = (code, notes, a, b, has) => notes.some(n => has.test(n.value) && n.end >= a && n.start <= b);
// 문장 바로 위에 붙은 주석 묶음의 시작 자리(없으면 그 문장의 시작)
function aboveOf(code, notes, at) { let s = at; notes.slice().reverse().forEach(n => { if (n.end <= s && /^[ \t]*\r?\n?[ \t]*$/.test(code.slice(n.end, s))) s = n.start; }); return s; }
const stmtOf = (F, f) => F.body.find(n => n.start <= f.node.start && n.end >= f.node.end) || f.node, topOf = f => { while (f.up) f = f.up; return f; };

// ①② 서버 하나(한 폴더의 .gs + 옆 apps-common/, 시트 코드 sheet-…는 sheet-common/)를 통째로: 부른 함수가 또 시트를 부르는지까지 따라감
function server(dir, text, out) {
  const gs = d => [...text.keys()].filter(f => f.endsWith('.gs') && path.posix.dirname(f) === d), own = gs(dir), base = path.posix.basename(dir), lib = /-common$/.test(base) ? [] : gs(path.posix.join(path.posix.dirname(dir), /^sheet-/.test(base) ? 'sheet-common' : 'apps-common'));
  const all = [], globals = new Map();
  own.concat(own.length > 1 ? lib : []).forEach(file => { const code = text.get(file), F = funcs(code); if (F) F.list.forEach(f => { Object.assign(f, { file, code, F }); all.push(f); if (!f.up) globals.set(f.name, f); }); });
  const find = (f, name) => { for (let u = f; u; u = u.up) { const g = all.find(x => x.up === u && x.name === name); if (g) return g; } return globals.get(name); };
  const touch = f => { if (f.touch === undefined) { f.touch = false; f.touch = f.calls.some(c => !c.maybe && (c.sheet === 'io' || (c.to && find(f, c.to) && touch(find(f, c.to))))); } return f.touch; };
  all.filter(f => own.includes(f.file)).forEach(f => {
    const { code, F, file } = f, put = (c, kind, say) => out.push({ file, line: lineAt(code, c.at.type === 'CallExpression' ? c.at.callee.end : c.at.start), key: kind + ' ' + topOf(f).name + ' ' + c.what, say });
    const st = stmtOf(F, topOf(f)), told = nearNote(code, F.notes, aboveOf(code, F.notes, st.start), st.end, /까닭/);
    f.calls.forEach(c => {
      const g = c.to && find(f, c.to);
      if (c.loop && (c.sheet === 'io' || (g && touch(g))) && !nearNote(code, F.notes, code.lastIndexOf('\n', code.lastIndexOf('\n', c.loop.start) - 1) + 1, (code.indexOf('\n', c.at.end) + 1 || code.length + 1) - 1, /까닭/))
        put(c, '반복', '반복문 안에서 시트를 하나씩 부름: ' + c.what + (g ? '(안에서 시트를 부르는 함수)' : '') + ' — 한 번에 읽어 메모리에서 셈하고 한 번에 쓰게 고치거나, 꼭 필요하면 반복문 바로 위에 "하나씩 부르는 까닭: …"');
      if (c.sheet && own.length > 1 && !SHEET_FILE.test(file) && !told)
        put(c, '역할', '시트를 만지는 파일이 아닌데 시트를 바로 만짐: ' + topOf(f).name + '의 ' + c.what + ' — 읽기·쓰기 파일(bulk_read·bulk_write·utils·…_io)의 함수로 하거나, 꼭 필요하면 그 함수에 "여기서 만지는 까닭: …"');
    });
  });
}
// ③ 새 함수(세 줄부터)의 주석: 바로 위, 안, 끝줄 뒤 어디든 하나
function noted(file, code, out) {
  const miss = (name, line) => out.push({ file, line, key: '주석 ' + name, say: '새 함수에 주석이 없음: ' + name + ' — 바로 위에 하는 일과 까닭을 한 줄로' });
  if (file.endsWith('.py')) {   // 맨 바깥 def·class. 글로 봄: 바로 위의 # 줄, 안의 # 또는 """
    const L = code.split(/\r?\n/);
    L.forEach((l, i) => {
      const m = /^(?:async )?(?:def|class) (\w+)/.exec(l); if (!m) return; let e = i + 1, a = i - 1; while (e < L.length && /^($|\s|\))/.test(L[e])) e++; while (a >= 0 && L[a][0] === '@') a--;
      const body = L.slice(i, e).join('\n').trimEnd(); if (body.split('\n').length >= LONG && !/#|"""|'''/.test(body) && !(a >= 0 && L[a][0] === '#')) miss(m[1], i + 1);
    }); return;
  }
  const F = funcs(code); if (F) F.list.filter(f => !f.up && spanOf(code, f.node) >= LONG).forEach(f => { const s = stmtOf(F, f), end = code.indexOf('\n', s.end); if (!nearNote(code, F.notes, aboveOf(code, F.notes, s.start), end < 0 ? code.length : end, /\S/)) miss(f.name, lineAt(code, f.node.start)); });
}
// ③ 새 파일의 머리말: 코드는 첫 줄이 주석, 나눈 서버 파일은 ROLE까지, 돌리는 도구는 언제·쓰는 법·통과 기준까지(CLAUDE.md ④)
function head(file, code, text, out) {
  const say = m => out.push({ file, line: 0, key: '머리말', say: m }), t = code.replace(/^\uFEFF?(#!.*\r?\n)?(\s*(#.*coding.*\r?\n|(['"])use strict\4;?))?\s*/, ''), top = t.split('\n').slice(0, 25).join('\n');
  if (!/^(\/\/|\/\*|#|"""|''')/.test(t)) return say('새 파일에 머리말이 없음 — 맨 위에 무엇을 하는 파일인지 주석으로');
  if (file.endsWith('.gs')) { if ([...text.keys()].filter(f => f.endsWith('.gs') && path.posix.dirname(f) === path.posix.dirname(file)).length > 1 && !/ROLE\s*:/.test(top)) say('새 서버 파일의 머리말에 ROLE이 없음 — 다른 파일처럼 FILE·ROLE·RULES'); return; }
  if (!/(^|\/)tools\//.test(file) || !(/\.(sh|ps1)$/.test(file) || /^#!|require\.main|__main__/m.test(code) || (/process\.argv|sys\.argv/.test(code) && !/module\.exports/.test(code)))) return;   // 다른 도구가 불러 쓰기만 하는 파일은 첫 줄이면 됨
  const no = [['언제', /언제/], ['쓰는 법', /쓰는 법|사용법/], ['통과 기준', /통과 ?기준/]].filter(([, re]) => !re.test(top)).map(([k]) => k); if (no.length) say('새 도구의 머리말에 없는 것: ' + no.join('·'));
}

// ④ 함수 하나에 일 하나: 조건·반복으로 갈라지는 곳이 BIG을 넘는 함수. 안쪽의 이름 있는 함수는 따로 셈
// 이름 없는 함수(누르기 연결 따위)·적자마자 부르는 함수·함수 밖에 바로 적은 코드도 셈(2026-12-26: 항공권의 누르기 함수가 73인데 이름이 없어 못 셌음)
// 기준이 40인 까닭: 보통 함수는 2~4이고, 정할 때 잰 10곳의 함수 7,747개 가운데 40을 넘는 것은 61개뿐 → 멀쩡한 것은 안 막고 아주 큰 것만 잡음
const BIG = 40, WHY = /나누지\s*않은\s*까닭/, OUT = '함수 밖의 코드', HEAD = 25;   // 함수 밖의 코드는 까닭을 파일 머리(HEAD줄 안)에서 찾음
const MADE = /^(household|todo|flight)\/index\.html$/;   // 만든 화면은 주석이 없어 까닭을 못 봄 → 원본이 있는 저장소에서 봄
const FORK = /^((If|For|ForIn|ForOf|While|DoWhile)Statement|ConditionalExpression|LogicalExpression|CatchClause)$/;

// 이름 있는 함수면 그 이름: function a(), const a = …, x.a = …, { a: … }, 클래스의 a()
function nameOf(n, code) {
  const text = k => code.slice(k.start, k.end), fn = v => v && FN.test(v.type);
  if (n.type === 'FunctionDeclaration') return n.id ? n.id.name : '';
  if (n.type === 'VariableDeclarator') return fn(n.init) ? text(n.id) : '';
  if (n.type === 'AssignmentExpression') return fn(n.right) ? text(n.left) : '';
  if (n.type === 'Property' || n.type === 'MethodDefinition') return fn(n.value) ? text(n.key) : '';
  return '';
}
// 이름 없는 함수를 부를 말 = 그것을 넘긴 곳(app.addEventListener('click') 따위). 줄 번호를 안 쓰는 까닭: 줄이 밀려도 전부터 있던 것으로 알아보게
function handedTo(call, code) {
  const at = call ? code.slice(call.callee.start, call.callee.end).replace(/\s+/g, ' ').slice(-40) + '(' + ((call.arguments[0] || {}).raw || '') + ')' : '';
  return '이름 없는 함수 ' + at;
}
// 스크립트 하나 → 기준을 넘는 함수 [{name, line, ways 갈라지는 곳, told 까닭을 적었는지}]
function waysJs({ code, module }) {
  const notes = [], list = [{ name: OUT, ways: 1, loose: true }]; let tree;   // loose = 그 안의 이름 없는 함수를 따로 셈(아니면 감싼 함수에 더함)
  try { tree = parse(code, module, notes); } catch (e) { return []; }   // 문법은 다른 점검이 말함
  const see = (n, f, stmt, call) => {
    if (!n || typeof n.type !== 'string') return;
    const from = /(Declaration|Statement)$/.test(n.type) ? n.start : stmt;   // const a = …는 const부터가 그 문장
    const now = !!call && call.callee === n, bare = f.loose && FN.test(n.type) && (now ? '바로 부르는 함수' : handedTo(call, code)), name = nameOf(n, code) || bare;
    if (name) { f = { name, n, from, ways: 1, loose: now }; list.push(f); }
    if (FORK.test(n.type) || (n.type === 'SwitchCase' && n.test)) f.ways++;
    if (/^(Call|New)Expression$/.test(n.type)) call = n;
    for (const k in n) [].concat(n[k]).forEach(v => { if (v && typeof v === 'object') see(v, f, from, call); });
  };
  see(tree, list[0], 0, null);
  const told = f => f.n ? nearNote(code, notes, aboveOf(code, notes, f.from), f.n.end, WHY) : notes.some(x => WHY.test(x.value) && lineAt(code, x.start) <= HEAD);
  return list.filter(f => f.ways > BIG).map(f => ({ name: f.name, ways: f.ways, line: f.n ? lineAt(code, f.n.start) : 1, told: told(f) }));
}
// 파이썬·VBA는 파서가 없어 글로 셈: 따옴표 안과 주석을 비우고, 줄마다 갈라지는 말을 셈
const TEXT = {
  py: {
    loose: true,   // 함수 밖에 바로 적은 코드도 있음
    blank: /("""|''')[^]*?\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g,
    open: /^(\s*)(?:async )?def (\w+)/,
    note: /^\s*[#@]/,
    fork: /\b(?:if|elif|for|while|except|and|or)\b|^\s*case\b/g,
    shut: (l, f) => /\S/.test(l) && !/^\s*[)\]}]/.test(l) && l.search(/\S/) <= f.deep,   // 들여쓰기가 def까지 돌아오면 끝
  },
  bas: {
    blank: /"[^"\n]*"|'[^\n]*/g,
    open: /^(\s*)(?:(?:Public|Private|Friend)\s+)?(?:Static\s+)?(?:Sub|Function|Property\s+(?:Get|Let|Set))\s+(\w+)/i,
    note: /^\s*'/,
    fork: /^\s*(?:If|ElseIf|For|While|Do\s+While|Do\s+Until)\b|^\s*Case\b(?!\s+Else\b)|\b(?:And|Or)\b/gi,
    shut: (l, f, before) => /^\s*End\s+(Sub|Function|Property)\b/i.test(before),
  },
};
function waysText(code, how) {
  const raw = code.split(/\r?\n/), L = code.replace(how.blank, m => m.replace(/[^\n]/g, ' ')).split(/\r?\n/), open = [];
  const out = { name: OUT, line: 1, ways: 1, told: WHY.test(raw.slice(0, HEAD).join('\n')) }, list = how.loose ? [out] : [];
  const end = i => { const f = open.pop(); f.told = WHY.test(raw.slice(f.from, i).join('\n')); };
  L.forEach((l, i) => {
    while (open.length && how.shut(l, open[open.length - 1], i ? L[i - 1] : '')) end(i);
    const m = how.open.exec(l);
    if (m) {
      let from = i; while (from > 0 && how.note.test(raw[from - 1])) from--;   // 바로 위의 주석부터
      const f = { name: m[2], line: i + 1, ways: 1, deep: m[1].length, from }; open.push(f); list.push(f);
    }
    (open[open.length - 1] || out).ways += (l.match(how.fork) || []).length;
  });
  while (open.length) end(L.length);
  return list;
}
// 파일 하나에서 기준을 넘고 까닭도 없는 함수를 말함
function big(file, code, out) {
  if (MADE.test(file)) return;
  const how = TEXT[file.split('.').pop()], parts = /\.html$/.test(file) ? inline(code) : [{ code, line: 1 }];
  const list = how ? waysText(code, how) : parts.flatMap(p => waysJs(p).map(f => ({ ...f, line: f.line + p.line - 1 })));
  list.filter(f => f.ways > BIG && !f.told).forEach(f => out.push({
    file, line: f.line, key: '큰 함수 ' + f.name,
    say: '함수 하나가 여러 일을 함: ' + f.name + '(갈라지는 곳 ' + f.ways + ', ' + BIG + '까지) — 이름 하나로 말할 수 있는 일로 나누거나, 꼭 하나여야 하면 그 함수(함수 밖이면 파일 머리)에 "나누지 않은 까닭: …"',
  }));
}

// files: 볼 파일(바뀐 것), text: 그때의 글(서버는 한 폴더를 같이 봐야 해 저장소의 .gs 모두)
function shape(files, text) {
  const out = []; if (!parse) return out;
  [...new Set(files.filter(f => f.endsWith('.gs')).map(f => path.posix.dirname(f)))].forEach(d => server(d, text, out));
  files.forEach(f => { const t = text.get(f); if (!t) return; if (/\.(gs|js|py)$/.test(f)) noted(f, t, out); if (/\.(gs|js|py|sh|ps1)$/.test(f)) head(f, t, text, out); if (/\.(gs|js|py|html|bas)$/.test(f)) big(f, t, out); });
  return out;
}
module.exports = { shape };
