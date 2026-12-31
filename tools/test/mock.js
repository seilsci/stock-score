// Apps Script 흉내(가계부·할 일·항공권·주식·디코더·업무일지 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사)
// - 서버 코드: gsFiles(폴더)가 .gs를 파일마다 따로 읽힘(진짜처럼 이름을 함께 쓰는 한 공간, 옆에 apps-common/이 있으면 그 5개도). server(폴더, 시트, 속성, 옵션) → 함수를 그대로 부를 수 있는 ctx
// - 시트 = data/export_all.json(HH_DATA로 바꿈), 없으면 make_sample.js가 만든 가짜(날짜는 날짜 부분만 → 한국 자정 일련번호), 시트·스크립트 시간대 모두 Asia/Seoul
// - Sheets API: 값 batchGet/get(UNFORMATTED+SERIAL, FORMULA)·batchUpdate(RAW·USER_ENTERED)·batchClear — 실제처럼 줄 끝 빈칸·끝 빈 줄을 뺀 들쭉날쭉한 줄로, 없는 탭이 섞이면 통째로 실패
//   시트 batchUpdate(updateCells·repeatCell 서식·copyPaste·cutPaste 칸 옮기기·insertDimension 빈 열·deleteDimension 줄·열·updateDimensionProperties 폭·sortRange) — 실제처럼 하나라도 틀리면 아무것도 안 바뀜, 모르는 요청·빠진 칸은 오류. apiLost = 켠 뒤 n번째 시트 batchUpdate는 다 하고도 답을 못 받은 것처럼 오류(한 번)
// - SpreadsheetApp: 시트 줄·열 밖을 읽고 쓰거나 0줄을 달라고 하면 실제처럼 오류. 탭 이름은 실제처럼 대소문자를 안 가림. 필터·숨긴 열은 ctx.__view에 남음
// - 링크가 걸린 글자 칸 = LC(글, 주소, 글자 일부에만 걸린 조각들) → getRichTextValues·칸 자료 읽기(get + includeGridData, 달라고 한 칸 항목만 줌). opt.look = true면 칸 모양(맞춤·굵게·줄 높이·열 너비·고정 줄)도 ctx.__view에 남음
// - 캐시·속성은 실제처럼 값을 기억(캐시 한 칸 100KB 넘으면 오류), 호출 횟수를 셈(속성 setProperties 1번 = 쓰기 1번). post(ctx, 함수, …)는 화면처럼 doPost로 부름
// 옵션: now = () => ms(시계 고정), seed = 난수 고정, tz = 시트 시간대(기본 Asia/Seoul), noApi = Sheets API 없음, apiDown = Sheets API가 부를 때마다 오류, spare = 시트 여유 줄(기본 50), fetch = (url, 옵션) => 응답, stock = 주식 응답, reverse = 파일을 거꾸로 읽힘, ui = 알림 받기,
//       cols = {탭: 시트 열 수}(기본 26 또는 자료 폭), dateCols = {탭: [날짜 서식이 걸린 열]}, calc = (탭, 줄, 열, 수식, 칸 읽기) => 값(수식 칸을 읽을 때마다 셈, 없으면 적힌 값 그대로), valDown = 값 쓰기(Values.batchUpdate)만 안 됨(true 또는 앞의 몇 번), valLost = n번째 값 쓰기는 다 하고도 답을 못 받음
const fs = require('fs'), vm = require('vm'), path = require('path');
const FMT = {}, fmtOf = tz => FMT[tz] || (FMT[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
const fmtParts = (tz, ms) => { const p = {}; fmtOf(tz).formatToParts(new Date(ms)).forEach(x => p[x.type] = x.value); return p; };
const OFF = new Map(), off = (tz, ms) => {   // 시간대 차이(ms). 바뀌는 때는 늘 15분 단위라 그 칸마다 한 번만 셈(Intl이 느림)
  if (tz === 'Asia/Seoul' && ms > 6e11) return 324e5; const k = tz + Math.floor(ms / 9e5); let v = OFF.get(k);
  if (v === undefined) { const p = fmtParts(tz, ms); OFF.set(k, v = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000); }
  return v;
};
const DAYS = {};   // formatDate가 만든 글(시간대·서식마다): 같은 날짜 칸을 수만 번 읽으므로 기억해 둠
const wallToUtc = (tz, w) => { let g = w - off(tz, w); return w - off(tz, g); };
class SC { constructor(s) { this.s = s; } }   // 시트 칸 날짜(일련번호, 시트 시간대 벽시계)
class FC { constructor(f, v) { this.f = f; this.v = v; } }   // 수식 칸(수식 글, 계산된 값)
// 링크가 걸린 글자 칸. runs = 글자 일부에만 걸렸을 때 [[글 조각, 주소 또는 null], …]
class LC extends FC { constructor(v, url, runs) { super('', v); this.url = url || ''; this.runs = runs; } }
const isD = x => Object.prototype.toString.call(x) === '[object Date]';
const sd = (y, m, d) => new SC(Date.UTC(y, m - 1, d) / 864e5 + 25569);   // 시험 자료에 날짜 칸 넣기
// 자료: HH_DATA > data/export_all.json(실제 시트 복사본, 저장소에 안 올림) > 가짜(make_sample.js가 그 자리에서 만듦)
function dataPath() {
  const d = path.join(__dirname, 'data');
  if (process.env.HH_DATA) return process.env.HH_DATA;
  const f = path.join(d, 'export_all.json'); return fs.existsSync(f) ? f : '';
}
const fake = now => require('./make_sample')(sd, now || Date.now());
// 시험 시트: 견본 파일이 있으면 그것, 없으면 여기서 만든 가짜
function loadSheets() {
  if (!dataPath()) return fake();
  const J = JSON.parse(fs.readFileSync(dataPath(), 'utf8')), S = {};
  for (const k in J) S[k] = J[k].map(r => r.map(v => (v && v.__d) ? sd(+v.__d.slice(0, 4), +v.__d.slice(5, 7), +v.__d.slice(8, 10)) : v));
  return S;
}
const cloneSheets = S => { const o = {}; for (const k in S) o[k] = S[k].map(r => r.map(v => v instanceof SC ? new SC(v.s) : v instanceof LC ? v : v instanceof FC ? new FC(v.f, v.v) : v)); return o; };
const colN = a => { let n = 0; for (const ch of a) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
// "'거래'!A:L"·'Ledger!K10:K12'·'A1'·'Summary!F2:AE'(끝 줄 없음 = r1 null)·"'Stock'"(탭 전체 = c1도 null)
const parseA1 = rg => { const all = /^'([^']+)'$/.exec(rg); if (all) return { n: all[1], r0: 1, c0: 1, c1: null, r1: null }; const m = rg.match(/^(?:(?:'(.+)'|([^'!]+))!)?([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/); if (!m) throw new Error('Unable to parse range: ' + rg); return { n: m[1] || m[2], r0: m[4] ? +m[4] : 1, c0: colN(m[3]), c1: m[5] ? colN(m[5]) : colN(m[3]), r1: m[6] ? +m[6] : (m[5] || !m[4] ? null : +m[4]) }; };
const shiftRows = (f, d) => f.split(/("[^"]*")/).map((t, i) => i % 2 ? t : t.replace(/(^|[^A-Za-z0-9_$.])(\$?[A-Z]{1,3})(\d+)(?![\w(])/g, (z, a, c, r) => a + c + (+r + d))).join('');   // 수식이 d줄 옮겨 갈 때: $ 없는 줄 번호만 같이 움직임(글자 안은 그대로)
const DATE_COLS = { '거래': [1] };   // 열 전체에 날짜 서식이 걸린 칸(RAW로 쓴 숫자가 날짜로 보임). 다른 칸은 날짜가 있던 칸이거나 setNumberFormat('yyyy-mm-dd')를 해야 날짜가 됨
const empty = x => x === '' || x === undefined || x === null;

// 서버 폴더의 .gs → [[파일 이름, 코드], …]. 옆의 공통 폴더(apps-common/, 시트 코드 sheet-…는 sheet-common/)가 있으면 앞에 붙임(배포 때 한 프로젝트로 올라가는 것과 같게)
function gsFiles(dir) {
  const rd = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => /\.gs$/.test(f)).sort().map(f => [path.basename(d) + '/' + f, fs.readFileSync(path.join(d, f), 'utf8')]) : [];
  const own = rd(dir); if (!own.length) throw new Error('.gs 파일이 없어요: ' + dir);
  return rd(path.join(dir, '..', /^sheet-/.test(path.basename(dir)) ? 'sheet-common' : 'apps-common')).concat(own);
}

// 실제처럼: 글자 서식('@')이 아닌 칸에 setValues로 넣은 '2026-12-31'·'9:30'·'12'·'5%'·'true'는 날짜·시각·숫자·참거짓으로 바뀜(시트 API의 stringValue는 안 바뀜)
function look(x) {
  if (typeof x !== 'string' || !/^(\d{4}-\d{1,2}(-\d{1,2})?|\d{1,2}:\d\d|-?\d[\d,]*(\.\d+)?%?|true|false)$/i.test(x)) return x;
  const m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(x), t = /^(\d+):(\d\d)$/.exec(x);
  if (m) { const u = Date.UTC(+m[1], m[2] - 1, +(m[3] || 1)); return new Date(u).getUTCMonth() === m[2] - 1 ? new SC(u / 864e5 + 25569) : x; }
  return t ? (+t[1] * 60 + +t[2]) / 1440 : /^[tf]/i.test(x) ? /^t/i.test(x) : /%$/.test(x) ? parseFloat(x) / 100 : Number(x.replace(/,/g, ''));
}
// 빠르게: 서버 하나를 새로 만들 때마다(시험 한 번에 수백 번) 코드를 다시 번역하고 처음 도는 것처럼 느리게 돌던 것을 다시 씀(2026-12-23 가계부 시험 17초 → 6초)
//  · 번역한 코드(codeOf): full = 파일 그대로, vars = 함수 선언을 뺀 나머지 — 새 실행마다 맨 위 변수만 처음 값으로 되돌릴 때
//  · 전역 공간(space): ctx.__free()로 돌려준 것을 다음 mk가 씀. 같은 코드 묶음(배열)·같은 읽는 차례끼리만, 남은 이름은 모두 지우고 함수·날짜·서비스는 처음 것으로
const CODE = new WeakMap(), SPACE = new WeakMap();
const codeOf = f => { let c = CODE.get(f); if (!c) CODE.set(f, c = { name: f[0], src: f[1], full: new vm.Script(f[1], { filename: f[0] }), vars: null }); return c; };
function varsOf(c, fns) {
  let s = c.src; fns.forEach(z => { const t = String(z[1]), i = /^function\s+[\w$]/.test(t) ? s.indexOf(t) : -1; if (i >= 0) s = s.slice(0, i) + ';' + s.slice(i + t.length); });
  return /^\s*(async\s+)?function\b/m.test(s) ? c.full : new vm.Script(s, { filename: c.name + '의 변수' });   // 못 뺀 함수가 남으면(같은 이름이 두 번 등) 파일 그대로. 이름을 달리해 mutate.js가 지나간 자리로 잘못 세지 않게
}
// 서버 코드를 돌릴 빈 방. 전에 쓴 방을 비워 다시 씀(새로 만들면 느림)
function space(code, reverse) {
  if (!Array.isArray(code)) return { ctx: newGlobal() };
  const all = SPACE.get(code) || SPACE.set(code, []).get(code), z = all.find(x => !x.busy && x.reverse === reverse); if (!z) { const n = { ctx: newGlobal(), reverse, busy: true }; all.push(n); return n; }
  z.busy = true; Object.getOwnPropertyNames(z.ctx).forEach(k => { if (!z.keep.has(k)) delete z.ctx[k]; }); z.ctx.Date = z.Date; return z;
}
// 보통 전역(가로채기 없음)이라야 서버 코드가 진짜만큼 빠름. 옛 노드(22.8 전)면 예전 방식
const newGlobal = () => vm.createContext(vm.constants && vm.constants.DONT_CONTEXTIFY || {});

function mk(code, sheets, PROPS, opt) {
  opt = opt || {}; PROPS = PROPS || {}; let SHEET_TZ = opt.tz || 'Asia/Seoul';
  const toSC = d => { const u = d.getTime(); return new SC((u + off(SHEET_TZ, u)) / 864e5 + 25569); };
  // 호출 수: ss = SpreadsheetApp(칸 읽기·마지막 줄 묻기·쓰기·서식·줄이나 탭 넣기/지우기), api = Sheets API. trace(이름, 호출한 곳)가 있으면 셀 때마다 알림
  const C0 = { ssRead: 0, ssLast: 0, ssCells: 0, ssWrite: 0, ssFmt: 0, ssRow: 0, apiGet: 0, apiBatchGet: 0, apiCells: 0, apiWrite: 0, fetch: 0, prop: 0, propW: 0, cacheGet: 0, cachePut: 0, flush: 0, tzAsk: 0, lock: 0, mail: 0 };
  const C = opt.trace || 'onCall' in opt ? new Proxy(C0, { set(t, k, v) { if (v > t[k]) { if (opt.trace) opt.trace(k, new Error().stack); if (opt.onCall) opt.onCall(k); } t[k] = v; return true; } }) : C0;
  const grid = {}, ids = {}; let idNext = 100, sent = 0; for (const k in sheets) grid[k] = sheets[k].length + (opt.spare === undefined ? 50 : opt.spare);
  const cols = {}, view = {}; for (const k in sheets) cols[k] = (opt.cols || {})[k] || sheets[k].reduce((m, r) => Math.max(m, r ? r.length : 0), 26);
  // SpreadsheetApp으로 쓴 것은 모아 두었다가 flush·SpreadsheetApp으로 읽기·실행이 끝날 때 시트에 반영됨 → 그 전에 API를 부르거나 잠금을 풀면 실제로는 옛 값이 읽힐 수 있음(LK.late, case_run이 잡음)
  // 줄·칸 늘리기와 새 탭은 모으지 않고 바로 반영됨(2026-12-23 진짜 구글에서 재 봄: 늘리고 바로 API로 써도 됨. 칸을 고친 것은 옛 값이 보임) → 앞서 모아 둔 것이 없으면 봐줌(grew)
  let done = 0; const wrote = () => C0.ssWrite + C0.ssFmt + C0.ssRow, seen = k => { C[k]++; done = wrote(); }, late = how => { if (wrote() !== done && !LK.late) LK.late = how; }, grew = f => { const clean = wrote() === done; f(); if (clean) done = wrote(); };
  const tabOf = n => n in sheets ? n : Object.keys(sheets).find(k => k.toLowerCase() === String(n).toLowerCase()), at = rg => { const p = parseA1(rg), n = tabOf(p.n); if (!n) throw new Error('Unable to parse range: ' + rg); return Object.assign(p, { n, c1: p.c1 || cols[n] }); };   // 실제처럼: 없는 탭이면 오류
  const idOf = n => ids[n] || (ids[n] = idNext += 7), byId = (i, q) => { const n = Object.keys(sheets).find(k => idOf(k) === i); if (!n) throw new Error('Invalid requests[' + q + ']: No grid with id: ' + i); return n; };
  let CD;
  const raw = x => x instanceof FC ? x.v : x;
  const out = x => { x = raw(x); return x instanceof SC ? new CD(wallToUtc(SHEET_TZ, Math.round((x.s - 25569) * 864e5))) : x; };
  // 수식 칸의 값: opt.calc가 있으면 읽을 때마다 셈. 실제처럼 ''를 내는 수식 칸도 마지막 줄·열을 셀 때는 찬 칸(API가 주는 줄에서는 빈칸)
  const cell = (n, r, c) => { const x = (sheets[n][r - 1] || [])[c - 1]; if (x instanceof FC && opt.calc) x.v = opt.calc(n, r, c, x.f, get); return x; }, get = (n, r, c) => { const t = tabOf(n); if (!t) return '#REF!'; const x = raw(cell(t, r, c)); return x === undefined || x === null ? '' : x instanceof SC ? x.s : x; };
  const blank = x => !(opt.calc && x instanceof FC) && empty(raw(x));
  const shown = x => { x = raw(x); return x === undefined || x === null ? '' : x instanceof SC ? new Date(Math.round((x.s - 25569) * 864e5)).toISOString().slice(0, 19).replace('T', ' ') : typeof x === 'boolean' ? String(x).toUpperCase() : String(x); };
  const inn = x => isD(x) ? toSC(x) : x === undefined || x === null ? '' : typeof x === 'string' && /^=./.test(x) ? new FC(x, 0) : typeof x === 'string' && x[0] === "'" ? x.slice(1) : x;   // 실제처럼: '=…'는 수식 칸(계산은 안 하고 0), 앞의 '는 글자로 두라는 표시(칸에는 안 남음)
  const keep = (was, x) => typeof x === 'number' && was instanceof SC ? new SC(x) : x;   // 날짜 서식이 걸린 칸에 숫자를 넣으면 실제처럼 날짜로 보임(서식은 칸에 남음)
  const flag = (w, c) => { if (!w._t) Object.defineProperty(w, '_t', { value: {} }); w._t[c] = 1; };   // 글자 서식('@')인 칸은 줄에 적어 둠
  const typed = (n, w, c, x) => ((opt.text || {})[n] || []).includes(c + 1) || (w._t && w._t[c]) || (typeof w[c] === 'string' && look(w[c]) !== w[c]) ? x : look(x);   // opt.text = {탭: [글자 서식인 열]}. 이미 '2026-12-31' 같은 글자가 든 칸도 '@'로 봄
  const lookOf = n => { const v = view[n] = view[n] || {}; return v.look || (v.look = { cells: {}, high: {}, wide: {}, frozen: 0 }); }, paint = (n, r0, r1, c0, c1, k, x) => { if (!opt.look) return; const L = lookOf(n).cells; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const z = L[r + ',' + c] || (L[r + ',' + c] = {}); z[k] = x; } };   // 칸 모양(opt.look일 때만)
  const lastRow = d => { let k = d.length; while (k > 0 && (d[k - 1] || []).every(blank)) k--; return k; };
  const row = (d, r) => { while (d.length < r) d.push([]); return d[r - 1] || (d[r - 1] = []); };
  const wr = k => { C[k]++; if (opt.saveDown) throw new Error('Service Spreadsheets failed'); };   // 값·줄·탭을 바꾸는 것은 모두 여기로(saveDown = 구글이 쓰기를 안 받음)
  const sheet = name => {
    const n = tabOf(name), d = sheets[n]; if (!d) return null;
    const chain = o => { for (const k in o) { const f = o[k]; if (typeof f === 'function' && /^(set|clear|copyTo|merge)/.test(k)) o[k] = function () { const v = f.apply(this, arguments); return v === undefined ? o : v; }; } return o; };
    const R = (r, c, nr = 1, nc = 1) => {
      if (!(nr >= 1)) throw new Error('The number of rows in the range must be at least 1.');
      if (!(nc >= 1)) throw new Error('The number of columns in the range must be at least 1.');
      if (!(r >= 1) || !(c >= 1) || r + nr - 1 > grid[n] || c + nc - 1 > cols[n]) throw new Error('The coordinates of the range are outside the dimensions of the sheet. (' + n + ' ' + r + '행 ' + nr + '줄 ' + c + '열 ' + nc + '칸, 시트 ' + grid[n] + '줄 ' + cols[n] + '열)');
      const each = f => { const S = sheets[n], o = []; for (let i = 0; i < nr; i++) { const a = S[r - 1 + i] || [], z = []; for (let j = 0; j < nc; j++) { const x = a[c - 1 + j]; z.push(f(x instanceof FC ? cell(n, r + i, c + j) : x)); } o.push(z); } return o; };
      const put = f => { wr('ssWrite'); for (let i = 0; i < nr; i++) { const w = row(d, r + i); for (let j = 0; j < nc; j++) { while (w.length < c - 1 + j) w.push(''); const x = f(i, j); const v = typeof x === 'string' && x[0] !== "'" ? typed(n, w, c - 1 + j, cellStr(inn(x))) : cellStr(inn(x)); w[c - 1 + j] = typeof v === 'number' && dateCol(n, c + j) ? new SC(v) : keep(w[c - 1 + j], v); } } };
      const size = v => { if (v.length !== nr || v.some(x => x.length !== nc)) throw new Error('The number of rows/columns in the data does not match the range. (' + n + ' ' + v.length + '×' + (v[0] || []).length + ' vs ' + nr + '×' + nc + ')'); };
      const fmt = () => { C.ssFmt++; }, look = k => x => { C.ssFmt++; paint(n, r, r + nr - 1, c, c + nc - 1, k, x); };
      const rich = x => { const v = raw(x), t = v === undefined || v === null ? '' : v; if (typeof t !== 'string') return opt.richNull ? null : { getText: () => '', getLinkUrl: () => null, getRuns: () => [] }; const L = x instanceof LC ? x : { url: '' }, runs = L.runs || [[t, L.url]]; return { getText: () => t, getLinkUrl: () => L.url || null, getRuns: () => runs.map(z => ({ getText: () => z[0], getLinkUrl: () => z[1] || null })) }; };   // 글이 아닌 칸(수·날짜·참거짓)은 글도 링크도 빈 것(2026-12-29 카헌트 실제 시트에서 숫자 칸이 null이 아니었음. opt.richNull = null로 오는 꼴), 일부에만 걸린 링크는 getRuns로만 보임
      const numFmt = f => { C.ssFmt++; const day = /y.*d/i.test(f); if (f === '@') for (let i = 0; i < Math.min(nr, d.length - r + 51); i++) { const w = row(d, r + i); for (let j = c - 1; j < c - 1 + nc; j++) flag(w, j); } for (let i = 0; i < nr; i++) { const w = d[r - 1 + i]; if (w) for (let j = c - 1; j < c - 1 + nc; j++) if (day && typeof w[j] === 'number') w[j] = new SC(w[j]); else if (/^[#0]/.test(f) && w[j] instanceof SC) w[j] = w[j].s; } };
      return chain({
        __r: [r, c, nr, nc], getSheet: () => sheet(n), getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getLastRow: () => r + nr - 1, getLastColumn: () => c + nc - 1,
        getValues: () => { seen('ssRead'); C.ssCells += nr * nc; return each(x => x === undefined ? '' : out(x)); },
        getValue: () => { seen('ssRead'); C.ssCells++; const x = cell(n, r, c); return x === undefined ? '' : out(x); },
        getDisplayValues: () => { seen('ssRead'); C.ssCells += nr * nc; return each(shown); }, getDisplayValue: () => { seen('ssRead'); C.ssCells++; return shown(cell(n, r, c)); },   // 보이는 글자(날짜는 서식과 상관없이 '2026-12-22 17:10:00' 꼴로)
        getRichTextValues: () => { seen('ssRead'); C.ssCells += nr * nc; return each(rich); }, getA1Notation: () => { const L = k => { let s = ''; for (; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; }; return L(c) + r + (nr * nc > 1 ? ':' + L(c + nc - 1) + (r + nr - 1) : ''); },
        getFormulas: () => { seen('ssRead'); C.ssCells += nr * nc; return each(x => x instanceof FC ? x.f : ''); },
        setValues: v => { size(v); put((i, j) => v[i][j]); }, setValue: x => put(() => x), setFormulas: v => { size(v); put((i, j) => v[i][j]); }, setFormula: x => put(() => x),
        clearContent: () => put(() => ''), clearContents: () => put(() => ''), clear: () => put(() => ''),
        setNumberFormat: numFmt, setNumberFormats: fmt, setDataValidation: fmt, setFontWeight: look('b'), setBackground: fmt, setFontColor: fmt, setHorizontalAlignment: look('h'), setVerticalAlignment: look('v'),
        sort: how => { wr('ssWrite'); order(n, r - 1, r - 1 + nr, c - 1, c - 1 + nc, [].concat(how).map(z => { const o = typeof z === 'number' ? { column: z, ascending: true } : z; if (o.ascending !== true || o.column < c || o.column > c + nc - 1) throw new Error('Invalid sort'); return o.column - 1; })); },
        setWrap: fmt, setNote: fmt,
        createFilter: () => { C.ssFmt++; if ((view[n] || {}).filter) throw new Error("You can't create a filter in a sheet that already has a filter."); (view[n] = view[n] || {}).filter = { box: [r, c, nr, nc], by: {} }; return sheet(n).getFilter(); },
        copyTo: (to, type) => { C.ssFmt++; if (type !== undefined) return; const [r2, c2] = to.__r; for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const w = row(d, r2 + i); while (w.length < c2 - 1 + j) w.push(''); w[c2 - 1 + j] = (d[r - 1 + i] || [])[c - 1 + j]; } }
      });
    };
    const hide = (c, k, on) => { C.ssFmt++; if (!(c >= 1) || !(k >= 1) || c + k - 1 > cols[n]) throw new Error('Those columns are out of bounds.'); const v = view[n] = view[n] || {}, h = new Set(v.hidden || []); for (let i = c; i < c + k; i++) on ? h.add(i) : h.delete(i); v.hidden = [...h].sort((a, b) => a - b); };
    const del = (i, k) => { if (!(i >= 1) || i + k - 1 > grid[n]) throw new Error('Those rows are out of bounds.'); wr('ssRow'); d.splice(i - 1, k); grid[n] -= k; };
    return {
      getName: () => n, setName: m => { sheets[m] = d; grid[m] = grid[n]; cols[m] = cols[n]; ids[m] = idOf(n); delete ids[n]; delete sheets[n]; return sheet(m); }, hideSheet() { }, getParent: () => SS, getSheetId: () => idOf(n),
      copyTo: () => { const m = n + '의 사본'; sheets[m] = cloneSheets({ d }).d; grid[m] = grid[n]; cols[m] = cols[n]; return sheet(m); },
      deleteRow: i => del(i, 1), deleteRows: (i, k) => del(i, k), clearContents: () => { wr('ssWrite'); d.length = 0; }, clear: () => { wr('ssWrite'); d.length = 0; if (opt.look) lookOf(n).cells = {}; },
      setRowHeights: (a, k, h) => { C.ssFmt++; if (!(a >= 1) || a + k - 1 > grid[n]) throw new Error('Those rows are out of bounds.'); if (opt.look) for (let i = a; i < a + k; i++) lookOf(n).high[i] = h; },
      getLastRow: () => { seen('ssLast'); return lastRow(d); }, getMaxRows: () => grid[n], getMaxColumns: () => cols[n], getLastColumn: () => Math.max(0, ...d.map(r => { let k = r.length; while (k > 0 && blank(r[k - 1])) k--; return k; })),
      insertColumnsAfter: (a, m) => { grew(() => wr('ssRow')); d.forEach(r => { if (r && r.length > a) r.splice(a, 0, ...Array(m).fill('')); }); cols[n] += m; },
      getFilter: () => { const f = (view[n] || {}).filter; return f ? { getRange: () => R(...f.box), remove: () => { C.ssFmt++; delete view[n].filter; }, setColumnFilterCriteria: (c, x) => { C.ssFmt++; f.by[c] = x; }, removeColumnFilterCriteria: c => { C.ssFmt++; delete f.by[c]; } } : null; },   // 열마다 걸린 조건(수식 글)
      showColumns: (c, k = 1) => hide(c, k, false), hideColumns: (c, k = 1) => hide(c, k, true),
      insertRowsAfter: (a, m) => { grew(() => wr('ssRow')); d.splice(a, 0, ...(a < d.length ? Array.from({ length: m }, () => []) : [])); grid[n] += m; }, insertRowBefore: a => { wr('ssRow'); d.splice(a - 1, 0, []); grid[n]++; },
      getRange: (a, b, c2, d2) => { if (typeof a !== 'string') return R(a, b, c2, d2); const p = parseA1(a), r1 = p.r1 === null ? grid[n] : p.r1; return R(p.r0, p.c0, r1 - p.r0 + 1, p.c1 - p.c0 + 1); },
      getRangeList: L => ({ setNumberFormat: f => L.forEach(a => sheet(n).getRange(a).setNumberFormat(f)) }),
      getDataRange: () => R(1, 1, Math.max(1, lastRow(d)), Math.max(1, ...d.map(r => r.length))), setFrozenRows: k => { if (opt.look) lookOf(n).frozen = k; }, setColumnWidth: (c, w) => { if (opt.look) lookOf(n).wide[c] = w; }, getActiveRange: () => R(...(opt.active || [n, 2, 1, 1, 1]).slice(1)),
      appendRow: v => { opt.append = true; opt.appends = (opt.appends || 0) + 1; wr('ssWrite'); opt.append = false; const k = lastRow(d); while (d.length > k) d.pop(); d[k] = v.map(inn); if (d.length > grid[n]) grid[n] = d.length; }
    };
  };
  const pad = (x, n) => String(x).padStart(n || 2, '0');
  const ser = x => { x = raw(x); return x instanceof SC ? x.s : x; };
  const vals = (rg, formula) => {   // 실제처럼 줄 끝 빈칸과 끝의 빈 줄을 뺌. 빈 범위는 values가 아예 없음
    const p = at(rg), d = sheets[p.n], o = []; let last = 0;
    if (p.r0 > grid[p.n]) throw new Error('Range (' + rg + ') exceeds grid limits. Max rows: ' + grid[p.n]);
    for (let r = p.r0, r1 = p.r1 === null ? d.length : p.r1; r <= r1; r++) {
      const a = d[r - 1] || [], w = [];
      for (let c = p.c0, c1 = Math.min(p.c1, a.length); c <= c1; c++) { const x = a[c - 1]; w.push(x === undefined ? '' : typeof x !== 'object' ? x : x instanceof FC ? (cell(p.n, r, c), formula ? x.f : ser(x)) : ser(x)); }
      while (w.length && empty(w[w.length - 1])) w.pop();
      o.push(w); if (w.length) { last = o.length; C.apiCells += w.length; }
    }
    o.length = last; return last ? o : undefined;
  };
  const byCol = rows => {   // majorDimension COLUMNS: 열마다 한 줄, 실제처럼 열 끝 빈칸을 뺌(가운데 빈 열은 [])
    if (!rows) return rows; const o = [], w = rows.reduce((m, r) => Math.max(m, r.length), 0);
    for (let j = 0; j < w; j++) { let n = rows.length; while (n && empty(rows[n - 1][j])) n--; const c = []; for (let i = 0; i < n; i++) { const x = rows[i][j]; c.push(x === undefined ? '' : x); } o.push(c); }
    return o;
  };
  const dateCol = (n, c) => ((opt.dateCols || {})[n] || DATE_COLS[n] || []).includes(c);
  const write = (rg, values, user) => {   // user = USER_ENTERED: 손으로 친 것처럼(수식·앞의 '·날짜 꼴 글자를 알아봄)
    const p = at(rg), d = sheets[p.n];
    if (values.length !== (p.r1 === null ? values.length : p.r1 - p.r0 + 1) || values.some(r => r.length !== p.c1 - p.c0 + 1)) throw new Error('범위와 값 크기가 달라요: ' + rg + ' ← ' + values.length + '×' + (values[0] || []).length);
    values.forEach((w, i) => { const t = row(d, p.r0 + i); w.forEach((x, j) => { const c = p.c0 + j; if (x === null) return; if (typeof x === 'object' || x === undefined) throw new Error('Invalid values: ' + rg + ' ' + String(x)); while (t.length < c - 1) t.push(''); const v = user && typeof x === 'string' ? (x[0] === "'" || /^=./.test(x) ? inn(x) : typed(p.n, t, c - 1, x)) : x; t[c - 1] = typeof v === 'number' && dateCol(p.n, c) ? new SC(v) : keep(t[c - 1], v); }); });
  };
  // 상자 안의 줄을 by(0부터 센 열)들의 오름차순으로: 수 → 글자 → 참거짓 → 빈칸(늘 맨 뒤), 같으면 원래 차례. 수식은 옮겨 간 줄 번호로
  const order = (n, r0, r1, c0, c1, by) => {
    const rank = v => empty(v) ? 3 : typeof v === 'number' ? 0 : typeof v === 'boolean' ? 2 : 1;
    const rows = []; for (let r = r0; r < r1; r++) rows.push([r, by.map(k => get(n, r + 1, k + 1)), Array.from({ length: c1 - c0 }, (_, j) => (sheets[n][r] || [])[c0 + j])]);
    rows.sort((a, b) => { for (let k = 0; k < a[1].length; k++) { const x = a[1][k], y = b[1][k], d = rank(x) - rank(y) || (rank(x) === 3 ? 0 : typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y); if (d) return d; } return a[0] - b[0]; });
    rows.forEach((z, i) => { const w = row(sheets[n], r0 + i + 1); while (w.length < c0) w.push(''); z[2].forEach((x, j) => { w[c0 + j] = x === undefined ? '' : x instanceof LC ? x : x instanceof FC ? new FC(shiftRows(x.f, r0 + i - z[0]), x.v) : x; }); });
  };
  // 시트 batchUpdate 요청 하나씩(실제와 같은 이름·0부터 세는 줄 번호). 모르는 이름은 실제처럼 오류
  const only = (o, keys, q) => { for (const k in o) if (!keys.includes(k)) throw new Error('Invalid JSON payload received. Unknown name "' + k + '" at \'requests[' + q + ']\''); return o; };
  const boxOf = (g, q) => { only(g, ['sheetId', 'startRowIndex', 'endRowIndex', 'startColumnIndex', 'endColumnIndex'], q); const n = byId(g.sheetId, q), v = [g.startRowIndex, g.endRowIndex, g.startColumnIndex, g.endColumnIndex]; if (v.some(x => !Number.isInteger(x) || x < 0) || v[0] >= v[1] || v[2] >= v[3]) throw new Error('Invalid requests[' + q + ']: 범위가 이상해요 ' + JSON.stringify(g)); if (v[1] > grid[n] || v[3] > cols[n]) throw new Error('Invalid requests[' + q + ']: Range (' + n + ') exceeds grid limits. Max rows: ' + grid[n] + ', max columns: ' + cols[n]); return [n, ...v]; };
  const REQ = {
    updateCells: (o, q) => {
      if (o.range && !o.rows) {   // 탭의 값을 모두, 또는 상자 안의 값만 비움
        only(o, ['range', 'fields'], q); if (o.fields !== 'userEnteredValue') throw new Error('Invalid requests[' + q + ']: fields ' + o.fields); if (Object.keys(o.range).length === 1) { sheets[byId(only(o.range, ['sheetId'], q).sheetId, q)].length = 0; return; }
        const [n, r0, r1, c0, c1] = boxOf(o.range, q); for (let r = r0; r < r1; r++) { const w = sheets[n][r]; if (w) for (let c = c0; c < Math.min(c1, w.length); c++) w[c] = ''; } return;
      }
      only(o, ['start', 'rows', 'fields'], q); only(o.start, ['sheetId', 'rowIndex', 'columnIndex'], q); if (!/^userEnteredValue(,userEnteredFormat\.numberFormat)?$/.test(o.fields)) throw new Error('Invalid requests[' + q + ']: fields ' + o.fields);
      const n = byId(o.start.sheetId, q), d = sheets[n], r0 = o.start.rowIndex, c0 = o.start.columnIndex; if (!(r0 >= 0) || !(c0 >= 0)) throw new Error('Invalid requests[' + q + ']: start');
      if (r0 + o.rows.length > grid[n]) throw new Error('Invalid requests[' + q + '].updateCells: Attempting to write row: ' + (r0 + o.rows.length - 1) + ', beyond the last requested row of: ' + (grid[n] - 1));
      o.rows.forEach((w, i) => { only(w, ['values'], q); const t = row(d, r0 + 1 + i); w.values.forEach((x, j) => {
        only(x, /numberFormat/.test(o.fields) ? ['userEnteredValue', 'userEnteredFormat'] : ['userEnteredValue'], q); if (x.userEnteredFormat && only(only(x.userEnteredFormat, ['numberFormat'], q).numberFormat, ['type'], q).type === 'TEXT') flag(t, c0 + j); const u = x.userEnteredValue || {}, ks = Object.keys(only(u, ['numberValue', 'stringValue', 'boolValue', 'formulaValue'], q)), c = c0 + 1 + j; if (ks.length > 1 || c > cols[n]) throw new Error('Invalid requests[' + q + ']: 칸 ' + JSON.stringify(x));
        const v = ks.length ? u[ks[0]] : ''; if (ks.length && typeof v !== { numberValue: 'number', stringValue: 'string', boolValue: 'boolean', formulaValue: 'string' }[ks[0]]) throw new Error('Invalid values: requests[' + q + '] ' + JSON.stringify(x));
        while (t.length < c - 1) t.push(''); t[c - 1] = ks[0] === 'formulaValue' && v ? new FC(v, 0) : typeof v === 'number' && dateCol(n, c) ? new SC(v) : keep(t[c - 1], cellStr(v)); }); });
    },
    repeatCell: (o, q) => {
      only(o, ['range', 'cell', 'fields'], q); if (o.fields === 'userEnteredFormat(horizontalAlignment,verticalAlignment)') { const [n, r0, r1, c0, c1] = boxOf(o.range, q), f = only(o.cell.userEnteredFormat, ['horizontalAlignment', 'verticalAlignment'], q); if (f.horizontalAlignment !== 'CENTER' || f.verticalAlignment !== 'MIDDLE') throw new Error('Invalid value at requests[' + q + ']'); paint(n, r0 + 1, r1, c0 + 1, c1, 'h', 'center'); paint(n, r0 + 1, r1, c0 + 1, c1, 'v', 'middle'); return; }
      if (!/^userEnteredFormat(\.numberFormat|\(numberFormat,horizontalAlignment\))$/.test(o.fields)) throw new Error('Invalid requests[' + q + ']: fields ' + o.fields);
      const [n, r0, r1, c0, c1] = boxOf(o.range, q), f = only(o.cell.userEnteredFormat.numberFormat, ['type', 'pattern'], q), day = f.type === 'DATE' || f.type === 'DATE_TIME'; if (!['TEXT', 'NUMBER', 'PERCENT', 'DATE', 'DATE_TIME'].includes(f.type)) throw new Error('Invalid value at requests[' + q + '] type ' + f.type);
      for (let r = r0; r < r1; r++) { const w = sheets[n][r]; if (w) for (let c = c0; c < c1; c++) if (day && typeof w[c] === 'number') w[c] = new SC(w[c]); else if (f.type === 'NUMBER' && w[c] instanceof SC) w[c] = w[c].s; }
    },
    copyPaste: (o, q) => {
      only(o, ['source', 'destination', 'pasteType', 'pasteOrientation'], q); if (!['PASTE_NORMAL', 'PASTE_VALUES'].includes(o.pasteType) || (o.pasteOrientation || 'NORMAL') !== 'NORMAL') throw new Error('Invalid requests[' + q + ']: pasteType'); const bare = o.pasteType === 'PASTE_VALUES'; const [n, r0, r1, c0, c1] = boxOf(o.source, q), [m, r2, r3, c2, c3] = boxOf(o.destination, q), h = r1 - r0, b = c1 - c0, fit = (a, k) => a % k ? k : a;   // 붙일 곳이 원본의 몇 배면 그만큼 되풀이해 채움
      for (let i = 0; i < fit(r3 - r2, h); i++) for (let j = 0; j < fit(c3 - c2, b); j++) { const w = row(sheets[m], r2 + 1 + i); while (w.length < c2 + j) w.push(''); const x = cell(n, r0 + i % h + 1, c0 + j % b + 1); w[c2 + j] = bare ? keep(w[c2 + j], ser(x)) : x; }
    },
    updateDimensionProperties: (o, q) => {   // 줄 높이·열 폭(값은 안 바뀜)
      only(o, ['range', 'properties', 'fields'], q); only(o.properties, ['pixelSize'], q); const g = only(o.range, ['sheetId', 'dimension', 'startIndex', 'endIndex'], q), n = byId(g.sheetId, q), max = g.dimension === 'COLUMNS' ? cols[n] : grid[n]; if (o.fields !== 'pixelSize' || !(g.startIndex >= 0) || !(g.endIndex > g.startIndex) || g.endIndex > max) throw new Error('Invalid requests[' + q + '].updateDimensionProperties: ' + JSON.stringify(g)); if (opt.look && g.dimension === 'ROWS') for (let i = g.startIndex; i < g.endIndex; i++) lookOf(n).high[i + 1] = o.properties.pixelSize;
    },
    sortRange: (o, q) => {
      only(o, ['range', 'sortSpecs'], q); const [n, r0, r1, c0, c1] = boxOf(o.range, q); if (o.sortSpecs.some(z => z.sortOrder !== 'ASCENDING' || z.dimensionIndex < c0 || z.dimensionIndex >= c1)) throw new Error('Invalid requests[' + q + '].sortRange');
      order(n, r0, r1, c0, c1, o.sortSpecs.map(z => z.dimensionIndex));
    },
    appendDimension: (o, q) => { only(o, ['sheetId', 'dimension', 'length'], q); const n = byId(o.sheetId, q); if (o.dimension !== 'ROWS' || !(o.length > 0)) throw new Error('Invalid requests[' + q + '].appendDimension'); grid[n] += o.length; },
    insertDimension: (o, q) => {   // 빈 열 넣기(줄 넣기는 쓰는 곳이 없음)
      only(o, ['range', 'inheritFromBefore'], q); const g = only(o.range, ['sheetId', 'dimension', 'startIndex', 'endIndex'], q), n = byId(g.sheetId, q), k = g.endIndex - g.startIndex; if (g.dimension !== 'COLUMNS' || !(g.startIndex >= 0) || !(k > 0) || g.startIndex > cols[n]) throw new Error('Invalid requests[' + q + '].insertDimension: ' + JSON.stringify(g));
      sheets[n].forEach(w => { if (w && w.length > g.startIndex) w.splice(g.startIndex, 0, ...Array(k).fill('')); }); cols[n] += k;
    },
    cutPaste: (o, q) => {   // 칸을 잘라 옮김: 있던 자리는 빈칸, 붙인 자리에 있던 것은 없어짐
      only(o, ['source', 'destination', 'pasteType'], q); if (o.pasteType !== 'PASTE_NORMAL') throw new Error('Invalid requests[' + q + ']: pasteType'); const [n, r0, r1, c0, c1] = boxOf(o.source, q), d = only(o.destination, ['sheetId', 'rowIndex', 'columnIndex'], q);
      const [m, r2, , c2] = boxOf({ sheetId: d.sheetId, startRowIndex: d.rowIndex, endRowIndex: d.rowIndex + r1 - r0, startColumnIndex: d.columnIndex, endColumnIndex: d.columnIndex + c1 - c0 }, q), took = [];
      for (let r = r0; r < r1; r++) { const w = row(sheets[n], r + 1); took.push(Array.from({ length: c1 - c0 }, (_, j) => { const x = w[c0 + j]; if (x !== undefined) w[c0 + j] = ''; return x === undefined ? '' : x; })); }
      took.forEach((a, i) => { const w = row(sheets[m], r2 + 1 + i); while (w.length < c2) w.push(''); a.forEach((x, j) => { w[c2 + j] = x; }); });
    },
    deleteDimension: (o, q) => {
      only(o, ['range'], q); const g = only(o.range, ['sheetId', 'dimension', 'startIndex', 'endIndex'], q), n = byId(g.sheetId, q);
      if (g.dimension === 'COLUMNS') { if (!(g.startIndex >= 0) || !(g.endIndex > g.startIndex) || g.endIndex > cols[n]) throw new Error('Invalid requests[' + q + '].deleteDimension: 지울 열 ' + JSON.stringify(g)); sheets[n].forEach(w => { if (w) w.splice(g.startIndex, g.endIndex - g.startIndex); }); cols[n] -= g.endIndex - g.startIndex; return; }
      if (g.dimension !== 'ROWS' || !(g.startIndex >= 0) || !(g.endIndex > g.startIndex)) throw new Error('Invalid requests[' + q + ']: 지울 줄 ' + JSON.stringify(g));
      if (g.endIndex > grid[n]) throw new Error('Invalid requests[' + q + "].deleteDimension: Cannot delete a row that doesn't exist. Tried to delete row index " + (g.endIndex - 1) + ' but there are only ' + grid[n] + ' rows.');
      sheets[n].splice(g.startIndex, g.endIndex - g.startIndex); grid[n] -= g.endIndex - g.startIndex;
    }
  };
  // 시트들을 지금 모습으로 되돌리는 함수를 줌(탭을 지우거나 새로 만든 것까지)
  const hold = () => { const was = cloneSheets(sheets), arr = Object.assign({}, sheets), g0 = Object.assign({}, grid), w0 = Object.assign({}, cols), i0 = Object.assign({}, ids), p0 = Object.assign({}, PROPS), c0 = [SCACHE, DCACHE].map(c => [...c._m]); return () => { for (const k in PROPS) delete PROPS[k]; Object.assign(PROPS, p0); [SCACHE, DCACHE].forEach((c, i) => { c._m.clear(); c0[i].forEach(z => c._m.set(z[0], z[1])); }); for (const k in sheets) if (!was[k]) { delete sheets[k]; delete grid[k]; } for (const k in was) { sheets[k] = arr[k]; arr[k].splice(0, arr[k].length, ...cloneSheets({ d: was[k] }).d); } Object.assign(grid, g0); Object.assign(cols, w0); Object.assign(ids, i0); }; };
  const sheetBatch = body => {
    C.apiWrite++; if (opt.apiDown || opt.saveDown) throw new Error('The service is currently unavailable.'); late('API로 씀'); if (!body || !Array.isArray(body.requests) || !body.requests.length) throw new Error('Must specify at least one request.');
    const back = hold();
    try { JSON.parse(JSON.stringify(body.requests)).forEach((r, q) => { const k = Object.keys(r); if (k.length !== 1 || !REQ[k[0]]) throw new Error('Invalid requests[' + q + ']: ' + k.join()); REQ[k[0]](r[k[0]], q); }); }
    catch (e) { back(); throw e; }   // 하나라도 틀리면 처음대로
    if (opt.apiLost && ++sent === opt.apiLost) { opt.apiLost = sent = 0; throw new Error('Empty response'); } return { replies: body.requests.map(() => ({})) };
  };
  // 칸 자료 읽기(includeGridData): 탭마다 달라고 한 상자의 칸들을 실제처럼 — 칸 항목은 fields에 적은 것만, 줄 끝 빈칸과 끝의 빈 줄은 뺌, 탭은 시트의 차례대로
  const cellsOf = o => {
    const has = k => new RegExp('\\b' + k + '\\b').test(o.fields), by = {}; if (!/^sheets\(/.test(o.fields)) throw new Error('fields'); o.ranges.map(at).forEach(p => (by[p.n] = by[p.n] || []).push(p));
    const one = x => { const v = raw(x), c = {}; if (blank(x) && !(x instanceof FC)) return c; if (has('formattedValue')) c.formattedValue = shown(x); if (has('userEnteredValue')) { if (x instanceof FC && x.f) c.userEnteredValue = { formulaValue: x.f }; else if (!/userEnteredValue\(formulaValue\)/.test(o.fields)) c.userEnteredValue = typeof v === 'string' ? { stringValue: v } : { numberValue: ser(x) }; }
      const url = x instanceof LC ? x.url : x instanceof FC ? (/^=HYPERLINK\("([^"]+)"/i.exec(x.f) || [])[1] : ''; if (url && has('hyperlink')) c.hyperlink = url; if (x instanceof LC && x.runs && has('textFormatRuns')) c.textFormatRuns = x.runs.map(z => z[1] ? { format: { link: { uri: z[1] } } } : {}); return c; };
    return { sheets: Object.keys(sheets).filter(n => by[n]).map(n => Object.assign(has('properties') ? { properties: { title: n } } : {}, { data: by[n].map(p => { const L = []; for (let r = p.r0; r <= Math.min(p.r1 || grid[n], sheets[n].length); r++) { const w = []; for (let c = p.c0; c <= p.c1; c++) w.push(one((sheets[n][r - 1] || [])[c - 1])); while (w.length && !Object.keys(w[w.length - 1]).length) w.pop(); C.apiCells += w.length; L.push(w.length ? { values: w } : {}); } while (L.length && !L[L.length - 1].values) L.pop(); return L.length ? { rowData: L } : {}; }) })) };
  };
  const utf = v => (v = String(v)).isWellFormed && v.isWellFormed() ? v : v.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '?');   // 반쪽 그림 글자는 저장하면 깨짐
  const cellStr = v => { if (typeof v !== 'string') return v; if (v.length > 50000) throw new Error('Your input contains more than the maximum of 50000 characters in a single cell.'); return utf(v); };
  const down = f => function () { if (opt.apiDown) throw new Error('The service is currently unavailable.'); return f.apply(this, arguments); };
  const clock = () => opt.now ? opt.now() : Date.now();
  const store = () => {   // 저장본: 실제처럼 열쇠 250자·값 100KB까지, 정한 시간(비우면 10분, 길어야 6시간)이 지나면 없어짐
    const m = new Map(), has = k => { const x = m.get(k); if (x && x[1] <= clock()) m.delete(k); return m.has(k); };
    const set = (k, v, sec) => { if (k.length > 250) throw new Error('Argument too large: key'); if (Buffer.byteLength(String(v)) > 102400) throw new Error('Argument too large: value'); m.set(k, [utf(v), clock() + Math.min(sec === undefined ? 600 : sec, 21600) * 1000]); };
    const up = f => (...a) => { if (opt.cacheDown) throw new Error('Service unavailable: Cache'); return f(...a); };
    return { get: up(k => { C.cacheGet++; return has(k) ? m.get(k)[0] : null; }), put: up((k, v, sec) => { C.cachePut++; set(k, v, sec); }), putAll: up((o, sec) => { C.cachePut++; for (const k in o) set(k, o[k], sec); }), getAll: up(ks => { C.cacheGet++; const o = {}; ks.forEach(k => { if (has(k)) o[k] = m.get(k)[0]; }); return o; }), remove: up(k => { C.cachePut++; m.delete(k); }), removeAll: up(ks => { C.cachePut++; ks.forEach(k => m.delete(k)); }), _m: m };
  };
  const SCACHE = opt.scache || store(), DCACHE = opt.dcache || store();
  const pw = () => { C.propW++; if (opt.propDown) throw new Error('Service error: Properties'); };
  // 속성 칸 하나(O에 기억). 스크립트 속성과 문서 속성은 같은 기능이고 칸만 따로
  const propStore = O => ({ getProperty: k => { C.prop++; return O[k] ?? null; }, getProperties: () => { C.prop++; return Object.assign({}, O); }, setProperty: (k, v) => { pw(); O[k] = String(v); }, deleteProperty: k => { pw(); delete O[k]; },
    setProperties: (o, del) => { pw(); if (del) for (const k in O) delete O[k]; for (const k in o) O[k] = String(o[k]); } });
  const DOCS = opt.docs || {}, props = propStore(PROPS), dprops = propStore(DOCS);   // opt.docs = 문서 속성의 처음 값(돌린 뒤 여기 남음)
  const ui = opt.ui || { alerts: [], alert(...a) { this.alerts.push(a[0]); return 'YES'; } };
  const menu = () => { const m = {}; ['addItem', 'addSeparator', 'addSubMenu', 'addToUi'].forEach(k => m[k] = () => m); return m; };
  const UI = { alert: (...a) => ui.alert(...a), createMenu: menu, ButtonSet: { YES_NO: 1, OK_CANCEL: 2, OK: 3 }, Button: { YES: 'YES', OK: 'YES', NO: 'NO' } };
  const net = (url, o) => { C.fetch++; if (opt.fetch) { const r = opt.fetch(url, o || {}), k = r.getResponseCode ? r.getResponseCode() : 200; if (k >= 400 && !(o && o.muteHttpExceptions)) throw new Error('Request failed for ' + String(url).replace(/^(https?:\/\/[^/?]+).*$/, '$1') + ' returned code ' + k + '.'); return r; }   // 실제처럼: muteHttpExceptions가 없으면 4xx·5xx에 멈춤
    if (opt.stock === undefined) throw new Error('no net'); return { getContentText: () => JSON.stringify(opt.stock), getResponseCode: () => 200 }; };
  // 잠금: 종류(script·user·document)마다 따로. LK.on = 지금 잡은 수, LK.twice = 쥔 채 같은 종류를 또 잡음(안쪽이 풀면 바깥 잠금까지 풀림), LK.late = 반영(flush) 없이 API를 부르거나 잠금을 풂 → 둘 다 case_run이 잡음
  // opt.locks = 다른 서버(같은 스크립트의 다른 실행)의 잠금표를 같이 씀: 그쪽이 쥐고 있으면 못 잡음(실제로는 기다리다 못 잡은 것)
  const ME = {}, LK = opt.locks || { on: 0, max: 0, twice: '', late: '', held: {}, by: {} }, busy = k => opt.lockBusy || (LK.held[k] && LK.by[k] !== ME), take = k => { if (LK.held[k]) LK.twice = k; LK.by[k] = ME; LK.held[k] = (LK.held[k] || 0) + 1; LK.on++; LK.max = Math.max(LK.max, LK.on); };
  const lockOf = k => () => ({ waitLock() { C.lock++; if (busy(k)) throw new Error('Lock timeout'); take(k); }, tryLock: () => { C.lock++; if (busy(k)) return false; take(k); return true; }, releaseLock() { if (LK.held[k] && LK.by[k] === ME) { if (k === 'script') late('잠금을 풂'); LK.held[k]--; LK.on--; } }, hasLock: () => !!LK.held[k] && LK.by[k] === ME });
  const SS = { getId: () => 'x', getName: () => '시험', getSheetByName: sheet, getSpreadsheetTimeZone: () => { C.tzAsk++; return SHEET_TZ; }, setSpreadsheetTimeZone: z => { SHEET_TZ = z; }, getSheets: () => Object.keys(sheets).map(sheet), toast: (...a) => { (opt.toasts || (opt.toasts = [])).push(a); }, getActiveSheet: () => sheet((opt.active || [])[0]) || sheet(Object.keys(sheets)[0]),
    getRange: a => { const p = at(a); return sheet(p.n).getRange(a); },
    insertSheet: n => { if (tabOf(n)) throw new Error('A sheet with the name "' + n + '" already exists.'); grew(() => wr('ssRow')); sheets[n] = []; grid[n] = 1000; cols[n] = 26; return sheet(n); }, deleteSheet: s => { C.ssRow++; delete sheets[s.getName()]; } };
  const box = {
    console: { log: opt.log ? (...a) => console.log('  [log]', ...a.map(x => String(x).slice(0, 300))) : () => { } }, JSON,
    Math: opt.seed === undefined ? Math : (() => { let s = opt.seed; return Object.create(Math, { random: { value: () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296 } }); })(),
    UrlFetchApp: { fetch: (url, o) => typeof url === 'object' ? net(url.url, url) : net(url, o), fetchAll: a => a.map(x => typeof x === 'string' ? net(x) : net(x.url, x)) },
    Sheets: opt.noApi ? undefined : { Spreadsheets: { batchUpdate: sheetBatch, get: down((id, o) => { C.apiGet++; if (o && o.includeGridData) { late('API로 읽음'); return cellsOf(o); } if (!/^sheets\.properties/.test(o && o.fields)) throw new Error('fields'); return { sheets: Object.keys(sheets).map(n => ({ properties: { sheetId: idOf(n), title: n, gridProperties: { rowCount: grid[n] } } })) }; }), Values: {
      get: (id, rg, o) => { C.apiGet++; if (opt.apiDown) throw new Error('The service is currently unavailable.'); late('API로 읽음'); return { values: vals(rg, o && o.valueRenderOption === 'FORMULA') }; },
      batchGet: (id, o) => { C.apiBatchGet++; if (opt.apiDown) throw new Error('The service is currently unavailable.'); late('API로 읽음'); const d = o.majorDimension || 'ROWS'; if (!['ROWS', 'COLUMNS'].includes(d)) throw new Error('Invalid value at \'major_dimension\': ' + d); return { valueRanges: o.ranges.map(rg => ({ values: d === 'ROWS' ? vals(rg) : byCol(vals(rg)) })) }; },
      clear: (body, id, rg) => box.Sheets.Spreadsheets.Values.batchClear({ ranges: [rg] }),
      batchClear: body => { C.apiWrite++; if (opt.apiDown || opt.saveDown) throw new Error('The service is currently unavailable.'); body.ranges.map(at).forEach(p => { const d = sheets[p.n]; for (let r = p.r0; r <= Math.min(p.r1 || d.length, d.length); r++) if (d[r - 1]) for (let c = p.c0; c <= p.c1; c++) if (c <= d[r - 1].length) d[r - 1][c - 1] = ''; }); return {}; },
      batchUpdate: body => { C.apiWrite++; if (opt.apiDown || opt.saveDown || opt.valDown) { if (opt.valDown > 0 && opt.valDown !== true) opt.valDown--; throw new Error('The service is currently unavailable.'); } if (!['RAW', 'USER_ENTERED'].includes(body.valueInputOption)) throw new Error("'valueInputOption' is required but not specified"); body.data.forEach(x => { const p = at(x.range); if (p.r0 + x.values.length - 1 > grid[p.n] || p.c1 > cols[p.n]) throw new Error('Range (' + x.range + ') exceeds grid limits. Max rows: ' + grid[p.n] + ', max columns: ' + cols[p.n]); }); body.data.forEach(x => write(x.range, x.values, body.valueInputOption === 'USER_ENTERED')); if (opt.valLost && !--opt.valLost) throw new Error('Empty response'); return {}; } } } },
    Session: { getScriptTimeZone: () => 'Asia/Seoul', getEffectiveUser: () => ({ getEmail: () => '주인@시험' }) },
    LockService: { getDocumentLock: lockOf('document'), getScriptLock: lockOf('script'), getUserLock: lockOf('user') },
    PropertiesService: { getScriptProperties: () => props, getDocumentProperties: () => dprops },
    CacheService: { getScriptCache: () => SCACHE, getDocumentCache: () => DCACHE },
    MailApp: { sendEmail: (...a) => { C.mail++; (opt.mails || (opt.mails = [])).push(a); }, getRemainingDailyQuota: () => 90 },
    SpreadsheetApp: { getActiveSpreadsheet: () => SS, getActive: () => SS, getActiveSheet: () => SS.getActiveSheet(), getUi: () => UI, openById: () => SS, newFilterCriteria: () => ({ whenFormulaSatisfied: f => ({ build: () => f }) }),
      flush() { seen('flush'); }, CopyPasteType: { PASTE_DATA_VALIDATION: 1 }, newDataValidation: () => { const b = {}; ['requireCheckbox', 'requireValueInList', 'setAllowInvalid', 'setHelpText'].forEach(k => b[k] = () => b); b.build = () => 1; return b; } },
    Utilities: {
      formatDate: (d, tz, f) => {   // 실제(자바 날짜 서식)처럼: '글자'는 그대로, 모르는 서식 글자는 오류
        const u = d.getTime(), was = DAYS[tz + ' ' + f] || (DAYS[tz + ' ' + f] = new Map()); if (was.has(u)) return was.get(u);
        if (!isFinite(u)) throw new Error('Invalid argument: date'); const w = new Date(u + off(tz, u)), y = w.getUTCFullYear(), n = { M: w.getUTCMonth() + 1, d: w.getUTCDate(), H: w.getUTCHours(), m: w.getUTCMinutes(), s: w.getUTCSeconds(), u: w.getUTCDay() || 7 };
        const s = f.replace(/'([^']*)'|([A-Za-z])\2*/g, (t, q, c) => { if (q !== undefined) return q || "'"; if (t === 'yyyy') return y; if (t === 'yy') return pad(y % 100); if (n[c] === undefined || t.length > 2) throw new Error('Illegal pattern character: ' + t); return t.length === 2 ? pad(n[c]) : n[c]; }); was.set(u, s); return s;
      },
      parseDate: (s, tz, f) => { if (f !== 'yyyy-M-d') throw new Error('fmt ' + f); const p = s.split('-').map(Number); return new CD(wallToUtc(tz, Date.UTC(p[0], p[1] - 1, p[2]))); },
      sleep: () => { }, getUuid: () => 'uuid-' + (++C.lock), newBlob: s => ({ getBytes: () => [...Buffer.from(String(s))], getDataAsString: () => String(s) }), base64Encode: s => Buffer.from(s).toString('base64'), base64EncodeWebSafe: s => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'), DigestAlgorithm: { MD5: 'md5', SHA_1: 'sha1', SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (a, s) => [...require('crypto').createHash(a).update(String(s), 'utf8').digest()].map(b => b > 127 ? b - 256 : b), base64Decode: s => [...Buffer.from(s, 'base64')]
    },
    ScriptApp: (function () {
      const T = opt.triggers || (opt.triggers = []);
      return {
        WeekDay: { MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6, SUNDAY: 7 }, getService: () => ({ getUrl: () => 'https://script.example/exec' }),
        getProjectTriggers: () => T.slice(),
        deleteTrigger: t => { const i = T.indexOf(t); if (i >= 0) T.splice(i, 1); },
        newTrigger: h => { const spec = { h }; const b = {};
          ['timeBased', 'forSpreadsheet', 'onEdit', 'onChange', 'onOpen', 'onFormSubmit', 'inTimezone', 'nearMinute'].forEach(k => b[k] = () => b);
          ['everyHours', 'everyMinutes', 'everyDays', 'everyWeeks', 'onMonthDay', 'onWeekDay', 'atHour', 'after', 'at'].forEach(k => b[k] = v => { spec[k] = v; return b; });   // after·at = 1번만 도는 트리거
          b.create = () => { if (opt.trigDown) throw new Error('Service error: ScriptApp (too many triggers)'); const t = { spec, getHandlerFunction: () => h, getUniqueId: () => 'id' + T.length }; T.push(t); return t; };
          return b; }
      };
    })(),
    HtmlService: { createTemplateFromFile: () => ({ evaluate() { const o = { data: this.data, setTitle: () => o, addMetaTag: () => o }; return o; } }), createHtmlOutput: h => { const o = { html: h, setTitle: () => o, addMetaTag: () => o }; return o; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }) }, Logger: null
  };
  box.Logger = { log: box.console.log };
  const sp = space(code, !!opt.reverse), ctx = sp.ctx, first = !sp.fns; if (first) sp.Date = vm.runInContext('Date', ctx); Object.assign(ctx, box);
  if (opt.now) ctx.Date = vm.runInContext('(function (now) { var B = Date; return class Date extends B { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }; })', ctx)(opt.now);
  CD = vm.runInContext('Date', ctx);
  const files = Array.isArray(code) ? code.slice() : [['code.gs', code]]; if (opt.reverse) files.reverse();
  const codes = files.map(codeOf);
  if (first) {
    const had = new Set(Object.getOwnPropertyNames(ctx)); codes.forEach(c => c.full.runInContext(ctx));   // 파일마다 따로(실제와 같게) → 맨 위에서 다른 파일 이름을 쓰면 여기서 오류
    const own = Object.getOwnPropertyNames(ctx).filter(k => !had.has(k)); sp.vars = own.filter(k => typeof ctx[k] !== 'function'); sp.fns = own.filter(k => typeof ctx[k] === 'function').map(k => [k, ctx[k]]); sp.keep = new Set(Object.getOwnPropertyNames(ctx));
  }
  // 새 실행: 진짜 서버는 부를 때마다 파일을 다시 읽어 전역 변수가 모두 처음 값('var X;'·'var X = this.X || {}'도), 함수는 시험이 바꿔 둔 것까지 원래대로. 앞 실행이 SpreadsheetApp으로 쓴 것은 그 실행이 끝날 때 다 반영됨
  const fresh = () => { codes.forEach(c => { if (!c.vars) c.vars = varsOf(c, sp.fns); }); done = wrote(); sp.vars.forEach(k => { ctx[k] = undefined; }); sp.fns.forEach(z => { ctx[z[0]] = z[1]; }); codes.forEach(c => c.vars.runInContext(ctx)); };
  if (!first) fresh();
  ctx.__fresh = fresh; ctx.__free = () => { sp.busy = false; };   // 다 쓴 서버를 돌려줌(그 뒤로는 이 ctx를 쓰면 안 됨)
  ctx.__C = C; ctx.__grid = grid; ctx.__S = SCACHE; ctx.__D = DCACHE; ctx.__P = PROPS; ctx.__sheets = sheets; ctx.__lock = LK; ctx.__ui = ui; ctx.__hold = hold; ctx.__view = view; ctx.__docs = DOCS; ctx.__rows = grid;
  return ctx;
}
const server = (dir, sheets, props, opt) => mk(gsFiles(dir), sheets, props, opt);
// 화면이 부르는 것과 똑같이 doPost로(키는 속성 HH_KEY) → {ok, v} 또는 {ok:false, err}
function post(ctx, fn, ...args) {
  if (!ctx.__P.HH_KEY) ctx.__P.HH_KEY = 'x';
  return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ k: ctx.__P.HH_KEY, fn, args }) } }).getContent());
}
const reset = C => { for (const k in C) C[k] = 0; };
// 시트 비교: 날짜는 일련번호로, 빈칸·undefined·null은 같게
const norm = v => v instanceof SC ? 'D' + v.s : v instanceof LC ? 'L' + v.v + '|' + (v.url || JSON.stringify(v.runs)) : v instanceof FC ? 'F' + v.f : (v === undefined || v === null ? '' : v);
// 두 시트 묶음에서 값이 다른 칸들의 자리
function diffSheets(A, B, names) {
  const out = [];
  (names || [...new Set(Object.keys(A).concat(Object.keys(B)))]).forEach(n => {
    const a = A[n] || [], b = B[n] || [], L = Math.max(a.length, b.length);
    for (let i = 0; i < L; i++) { const ra = a[i] || [], rb = b[i] || [], W = Math.max(ra.length, rb.length);
      for (let j = 0; j < W; j++) if (norm(ra[j]) !== norm(rb[j])) { out.push(n + ' ' + (i + 1) + '행 ' + (j + 1) + '열: ' + JSON.stringify(norm(ra[j])) + ' vs ' + JSON.stringify(norm(rb[j]))); if (out.length > 40) return; } }
  });
  return out;
}
module.exports = { dataPath, fake, mk, server, post, gsFiles, loadSheets, cloneSheets, diffSheets, reset, norm, SC, FC, LC, sd, look };
