// 서버 코드를 고친 뒤 예전과 같은 결과를 내는지: 같은 일을 옛 폴더·새 폴더로 돌려 응답·시트 전체·속성·자동 실행을 비교하고 시트 호출 수를 나란히 찍음
// (가계부·할 일·항공권·주식 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사. 일 목록은 저장소마다 tools/test/cases/<이름>.js)
// 언제 썼나: 2026-12-17 대출 저장을 한 번 읽기·한 번 쓰기로 고칠 때, 2026-12-22 서버를 공통 파일(apps-common/)·역할별 파일로 나눌 때(API 함수 전부 + 틀린 값 넣기)
// 쓰는 법: ① 고친 뒤 늘(push 전 훅·PR 점검이 돌림): node tools/test/same_result.js - <household|todo|flight|stock> [일 이름…]
//             저장해 둔 결과(cases/<이름>.json)와 같은지 + 파일을 거꾸로 읽혀도 같은지 + 아래 규칙. 일부러 바꿔서 달라졌으면 ②로 무엇이 달라졌는지 본 뒤 끝에 --save를 붙여 새로 적고 같은 커밋에
//          ② 옛것과 자세히: git archive origin/main | tar x -C <빈 폴더> 뒤 → node tools/test/same_result.js <그 폴더> <이름> [일 이름…] -v
//          ③ 시트를 몇 번 부르나: --req = 요청(함수)별 '읽기 · 칸 직접 읽기 · 쓰기 · flush' 표(①이면 지금, ②면 옛 → 새), --from = 걸음마다 어느 코드 줄이 불렀는지
//          옵션 -v = 다른 곳을 모두 찍음, --calls = 일마다 호출 수도 찍음, --show = 걸음마다 새 서버의 답을 짧게 찍음(시험이 뜻한 길을 지나는지)
// ①에서 보는 규칙: 코드 오류(없는 이름·빈 값 읽기)가 없음, 잠금이 풀리고 겹쳐 잡지 않음, 일 목록의 after(일 끝·시트에서 고친 뒤마다: 저장본 = 새로 계산한 것 등)·step(걸음마다 돌려준 값이 시트와 같은지)
//          Sheets API가 안 될 때의 기존 방식도 같은 결과(견주는 쪽을 API 장애로 돌림), 걸음마다 시트 호출 수가 적어 둔 기준(.json 넷째 칸)보다 늘지 않음(2026-12-22 사용자 "요청별 횟수를 시험에 기준값으로")
//          늘어난 것이 꼭 필요하면 까닭을 코드 그 줄에 적고 --save, 줄었으면 --save로 기준을 낮춤
// 통과 기준: 마지막 줄 '모두 같음'(종료 코드 0). ②에서 일부러 바꾼 것은 '다름'으로 나옴 → 하나하나 뜻한 변경인지 보고 notes에 적음
const fs = require('fs'), path = require('path'), W = require('worker_threads'), M = require('./mock');
const args = process.argv.slice(2), flag = f => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
const VERB = flag('-v'), CALLS = flag('--calls'), SHOW = flag('--show'), SAVE = flag('--save'), REQ = flag('--req'), FROM = flag('--from'), [OLD0, NAME, ...ONLY] = args, ROOT = path.join(__dirname, '..', '..'), SELF = OLD0 === '-', OLD = SELF ? ROOT : OLD0;
const file = NAME && path.join(__dirname, 'cases', NAME + '.js'), snapFile = file && file + 'on';
if (!OLD || !NAME || !fs.existsSync(file) || !fs.existsSync(OLD)) { console.error('사용법: node tools/test/same_result.js <- 또는 옛 저장소 폴더> <' + fs.readdirSync(path.join(__dirname, 'cases')).filter(f => /\.js$/.test(f)).map(f => f.replace(/\.js$/, '')).join('|') + '> [일 이름…]'); process.exit(2); }
const K = require(file), NOW = K.now || Date.now(), plain = v => v === undefined ? null : JSON.parse(JSON.stringify(v, (k, x) => x instanceof M.SC ? M.norm(x) : x));
const drop = v => { if (v && typeof v === 'object') for (const k of K.ignore || []) delete v[k]; return v; };   // 판 번호처럼 늘 다른 칸

// 요청 하나(걸음)의 시트 호출 수: [읽기(API), 칸 직접 읽기, 쓰기, flush] — 업무일지처럼 읽기 1·쓰기 1이 목표
const TRACE = ['apiBatchGet', 'apiGet', 'ssRead', 'ssLast', 'apiWrite', 'ssWrite', 'ssFmt', 'ssRow', 'flush'], CNT = ['읽기', '칸 읽기', '쓰기', 'flush']; let WHERE = null;
const callsOf = (a, b) => { const d = k => b[k] - a[k]; return [d('apiBatchGet') + d('apiGet'), d('ssRead') + d('ssLast'), d('apiWrite') + d('ssWrite') + d('ssFmt') + d('ssRow'), d('flush')]; };
const BUG = /is not defined|is not a function|Cannot read|Cannot set|is not iterable|call stack|Invalid array length|범위와 값 크기|Invalid values/;   // 사용자에게 주는 안내가 아니라 코드가 틀린 것
function run(root, name, reverse, isNew, down) {
  const c = K.cases[name], sheets = c.sheets ? c.sheets(M) : K.sheets(M), props = Object.assign({}, K.props, c.props), triggers = [], steps = [], rule = [];
  let t = NOW; const o = Object.assign({ now: () => t, seed: 7, triggers, reverse }, K.opt, c.opt); o.now = () => t; if (down) o.apiDown = true;
  if (FROM && isNew) o.trace = (k, stack) => { if (WHERE && TRACE.includes(k)) WHERE.push(k + ' ← ' + stack.split('\n').filter(l => /\.gs:/.test(l)).slice(0, 4).map(l => l.replace(/^\s*at (?:(\S+) \()?(?:.*\/)?([\w-]+\.gs:\d+).*$/, (m, f, p) => (f || '') + '(' + p + ')')).join(' ← ')); };
  Object.keys(sheets).forEach(n => { sheets[n] = sheets[n].map(r => r ? r.slice() : r); });   // 일마다 따로: 일 목록이 같은 줄을 나눠 써도 앞의 일이 고친 값이 남지 않게
  if (c.prep) c.prep(sheets, M);
  const ctx = M.server(path.join(root, K.dir), sheets, props, o); if (K.setup) K.setup(ctx, o);
  M.reset(ctx.__C);
  const rec = (label, f) => { let r; ctx.__fresh(); const c0 = Object.assign({}, ctx.__C); WHERE = isNew ? [] : null; try { r = plain(f()); } catch (e) { r = { 오류: String(e && e.message || e) }; } if (typeof r === 'string' && /^[[{]/.test(r)) r = JSON.parse(r); if (r && r.ms !== undefined) { delete r.ms; delete r.b; } drop(r); if (r && r.v) { if (typeof r.v === 'string' && /^[[{]/.test(r.v)) r.v = JSON.parse(r.v); drop(r.v); } steps.push([label, r, callsOf(c0, ctx.__C), WHERE]); WHERE = null;
    if (SELF && K.step && r) try { (K.step(x, r, label) || []).forEach(m => rule.push(label.slice(0, 90) + ' ⇒ ' + m)); } catch (e) { rule.push('step이 멈춤: ' + (e && e.stack || e)); }
    return r; };
  const x = {
    ctx, sheets, props, o, M,
    post: (fn, ...a) => rec(fn + JSON.stringify(a).slice(0, 90), () => M.post(ctx, fn, ...a)),            // 화면이 부르는 함수
    call: (fn, ...a) => rec(fn, () => { if (typeof ctx[fn] !== 'function') throw new Error('함수 없음: ' + fn); return ctx[fn](...a); }),   // 메뉴·자동 실행 함수(이름이 바뀌면 안 되는 것)
    raw: (fn, ...a) => M.post(ctx, fn, ...a),   // 적지 않고 부르기(after에서 확인용)
    rec,   // 이름, 할 일 → 그 밖의 부르기(주식의 doGet·doPost처럼 꼴이 다른 것)를 한 걸음으로 적음
    edit: (tab, r, c0, rows) => {   // 시트에서 손으로 고칠 때(onEdit): Sheets API 권한이 없음
      const rg = ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab).getRange(r, c0, rows.length, rows[0].length), no = () => { throw new Error('권한 없음'); }, S0 = ctx.Sheets; rg.setValues(rows);
      const v = rec('시트에서 고침 ' + tab + ' ' + r + '행 ' + c0 + '열', () => { ctx.Sheets = S0 && { Spreadsheets: { batchUpdate: no, get: no, Values: { get: no, batchGet: no, batchUpdate: no, batchClear: no } } }; try { ctx.onEdit({ range: rg }); } finally { ctx.Sheets = S0; ctx.NO_API_ = false; } });
      if (SELF && K.after) (K.after(x, name) || []).forEach(m => rule.push('시트에서 고친 뒤 ' + tab + ' ⇒ ' + m));
      return v;
    },
    later: ms => { t += ms; },
    // 다른 사람이 같은 때 쓰는 상황: 시트·속성·저장본을 함께 쓰는 서버를 하나 더(여기서 부른 것은 안 적음)
    other: () => M.server(path.join(root, K.dir), sheets, props, Object.assign({}, o, { seed: 11, scache: ctx.CacheService.getScriptCache(), dcache: ctx.CacheService.getDocumentCache() })),
    // 다음 시트 읽기(API)가 끝난 바로 뒤에 f를 끼워 넣음
    midRead: f => { const V = ctx.Sheets.Spreadsheets.Values, g = V.batchGet; V.batchGet = function () { const r = g.apply(V, arguments); V.batchGet = g; f(); return r; }; }
  };
  const lost = o.apiLost; o.apiLost = 0;   // 답 못 받기는 일을 시작한 뒤부터 셈
  if (SELF && K.before) K.before(x, name);   // 새 서버만 볼 때: 저장본을 먼저 채워 둠(저장이 저장본을 안 버리면 after에서 드러남)
  o.apiLost = lost;
  try { c.run(x); } catch (e) { steps.push(['시험이 멈춤', { 오류: String(e && e.stack || e).split('\n').slice(0, 3).join(' ') }]); }
  if (ctx.__lock.on || ctx.LOCKED_) steps.push(['잠금이 안 풀림', ctx.__lock.on || 'LOCKED_']);
  if (isNew && ctx.__lock.twice) rule.push('쥔 채 같은 잠금을 또 잡음: ' + ctx.__lock.twice);
  const tabs = {}; Object.keys(sheets).sort().forEach(n => { const rows = sheets[n].map(r => { const a = (r || []).map(M.norm); while (a.length && a[a.length - 1] === '') a.pop(); return a; }); while (rows.length && !rows[rows.length - 1].length) rows.pop(); tabs[n] = rows; }); if (K.tidy) K.tidy(tabs);   // tidy = 걸린 시간처럼 늘 다른 칸 빼기
  const P = Object.assign({}, props); for (const k in P) if (ctx.BUILD_ && P[k] === ctx.BUILD_) P[k] = 'BUILD_';   // 판 번호는 늘 바뀌니 이름으로
  const C = Object.assign({}, ctx.__C);
  if (isNew) {
    steps.forEach(s => { const e = s[1] && (s[1].오류 || s[1].err); if (e && BUG.test(e)) rule.push('코드 오류: ' + s[0] + ' ⇒ ' + e); });
    if (K.after) try { rule.push(...(K.after(x, name) || [])); } catch (e) { rule.push('after가 멈춤: ' + (e && e.stack || e)); }
  }
  return { C, rule, steps, tabs, P, T: triggers.map(z => JSON.stringify(z.spec)).sort(), mails: o.mails || [], alerts: ctx.__ui.alerts };
}
// 처음 다른 곳까지의 길과 두 값
function diff(a, b, p, out) {
  if (out.length > 200) return;
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') { [...new Set(Object.keys(a).concat(Object.keys(b)))].forEach(k => diff(a[k], b[k], p.concat(k), out)); return; }
  out.push(p.join(' › ') + ': ' + JSON.stringify(a) + ' → ' + JSON.stringify(b));
}
// 저장해 둔 결과: 일마다 [걸음별, 탭별, 그 밖] 짧은 해시(값은 안 적음, 무엇이 달라졌는지는 옛 폴더와 비교) + 걸음별 시트 호출 수 '읽기.칸 읽기.쓰기.flush'
const hash = v => require('crypto').createHash('sha1').update(JSON.stringify(v === undefined ? null : v)).digest('hex').slice(0, 6);
const snapOf = r => [r.steps.map(s => hash(s[1])).join(' '), Object.keys(r.tabs).map(n => n + '=' + hash(r.tabs[n])).join(' · '), '속성=' + hash(r.P) + ' · 자동 실행=' + hash(r.T) + ' · 메일=' + hash(r.mails) + ' · 알림=' + hash(r.alerts), r.steps.map(s => (s[2] || [0, 0, 0, 0]).join('.')).join(' ')];
const SNAPS = SELF && fs.existsSync(snapFile) ? JSON.parse(fs.readFileSync(snapFile, 'utf8')) : {};
function snapDiff(old, r, now, fewer) {
  if (!old) return ['저장해 둔 결과가 없음(새 일이면 --save)'];
  const a = old[0].split(' '), out = r.steps.map((s, i) => a[i] === hash(s[1]) ? '' : (i + 1) + '번째 ' + s[0].slice(0, 60)).filter(Boolean);
  if (a.length !== r.steps.length) out.push('걸음 수 ' + a.length + '→' + r.steps.length);
  [1, 2].forEach(k => { const p = old[k].split(' · '), q = now[k].split(' · '); q.filter(z => !p.includes(z)).concat(p.filter(z => !q.some(y => y.split('=')[0] === z.split('=')[0]))).forEach(z => out.push(z.split('=')[0])); });
  if (!old[3]) out.push('시트 호출 기준이 없음(--save)');
  const more = [], c = (old[3] || '').split(' ');
  if (old[3] && a.length === r.steps.length) r.steps.forEach((s, i) => { const was = (c[i] || '').split('.').map(Number); (s[2] || []).forEach((n, k) => { if (n > was[k]) more.push((i + 1) + '번째 ' + s[0].slice(0, 40) + ' ' + CNT[k] + ' ' + was[k] + '→' + n); else if (n < was[k]) fewer.push(s[0]); }); });
  return (out.length ? ['저장해 둔 결과와 다름: ' + out.slice(0, 8).join(' / ') + (out.length > 8 ? ' 외 ' + (out.length - 8) : '')] : []).concat(more.length ? ['시트 호출이 기준보다 늘어남: ' + more.slice(0, 6).join(' / ') + (more.length > 6 ? ' 외 ' + (more.length - 6) : '') + ' — 어디서인지는 --from'] : []);
}
const noApi = r => { const z = SELF ? plain(r) : r; if (SELF && z && z.v && typeof z.v === 'object') for (const k of K.viaApi || []) delete z.v[k]; return z; };   // 읽기 방식(API인지)을 알려 주는 칸은 API 장애 쪽과 견줄 때 뺌
const kindOf = l => /^시트에서 고침/.test(l) ? '시트에서 손으로 고침(onEdit)' : (/^[A-Za-z_]\w*/.exec(l) || [l])[0];   // 걸음 이름 → 부른 함수
const keys = ['apiBatchGet', 'apiGet', 'apiWrite', 'ssRead', 'ssWrite', 'ssFmt', 'ssRow', 'flush', 'cacheGet', 'cachePut', 'prop', 'fetch'];
// 일 하나를 옛·새로 돌려 견줌 → {log: 찍을 줄, bad, C: [옛, 새] 호출 수, req: 걸음마다 [요청, 옛 횟수, 새 횟수], news: 저장할 결과, fewer: 기준보다 줄어든 걸음}
function check(nm) {
  const a = run(OLD, nm, SELF, false, SELF && !/midRead/.test(K.cases[nm].run)), b = run(ROOT, nm, false, true), out = b.rule.slice(), fewer = [], log = [], news = SELF ? snapOf(b) : null;   // ①의 견주는 쪽: 파일을 거꾸로 읽히고 API 장애(읽는 중에 끼어드는 일은 API로만)
  if (SELF && !SAVE) out.push(...snapDiff(SNAPS[nm], b, news, fewer));
  const sa = a.steps, sb = b.steps; for (let i = 0; i < Math.max(sa.length, sb.length); i++) diff(noApi((sa[i] || [])[1]), noApi((sb[i] || [])[1]), ['[' + ((sa[i] || sb[i])[0]) + ']'], out);
  diff(a.tabs, b.tabs, ['시트'], out); diff(a.P, b.P, ['속성'], out); diff(a.T, b.T, ['자동 실행'], out); diff(a.mails, b.mails, ['메일'], out); diff(a.alerts, b.alerts, ['알림'], out);
  const how = K.cases[nm].opt || {}, tag = K.cases[nm].tag ? ' · ' + K.cases[nm].tag : how.noApi || how.apiDown ? ' · API 장애 때' : how.apiLost ? ' · 답을 못 받았을 때' : how.spare < 2 ? ' · 시트 줄 모자랄 때' : '';   // 표에서 보통 때와 나눔
  const bad = !!(out.length || sb.some(s => s[0] === '시험이 멈춤'));
  log.push((bad ? '✖ ' : '✔ ') + nm.padEnd(16) + ' ' + sb.length + '걸음' + (out.length ? ' · 다름 ' + out.length : '') + (CALLS ? ' | ' + keys.map(k => a.C[k] + '→' + b.C[k]).join(' ') : ''));
  if (SHOW) sb.forEach(s => log.push('     ' + s[0].slice(0, 100) + ' ⇒ ' + JSON.stringify(s[1] && s[1].v !== undefined ? s[1].v : s[1]).slice(0, 170)));
  if (FROM) sb.forEach(s => { log.push('     ' + s[0].slice(0, 90) + ' [' + (s[2] || []).join(' ') + ']'); (s[3] || []).forEach(w => log.push('         ' + w)); });
  out.slice(0, VERB ? 60 : 4).forEach(x => log.push('     ' + x.slice(0, VERB ? 600 : 260)));
  return { log, bad, C: [a.C, b.C], req: sb.map((s, i) => [kindOf(s[0]) + tag, sa[i] ? sa[i][2] || [0, 0, 0, 0] : null, s[2] || [0, 0, 0, 0]]), news, fewer: fewer.length };
}
if (!W.isMainThread) { W.parentPort.on('message', nm => W.parentPort.postMessage([nm, check(nm)])); return; }
const names = ONLY.length ? ONLY : Object.keys(K.cases), t0 = Date.now(), jobs = Math.min(4, require('os').cpus().length, Math.ceil(names.length / 8)), no = names.find(nm => !K.cases[nm]);
if (no) { console.error('없는 일: ' + no + ' (있는 것: ' + Object.keys(K.cases).join(' ') + ')'); process.exit(2); }
// 일이 많으면 나눠서 동시에(서로 시트를 안 나눠 씀). 찍는 차례는 늘 일 목록 차례
const R = {}, wait = names.slice();
if (jobs < 2) { names.forEach(nm => { R[nm] = check(nm); }); report(); }
else for (let k = 0; k < jobs; k++) {
  const w = new W.Worker(__filename, { argv: process.argv.slice(2) }), next = () => { const nm = wait.shift(); if (nm) w.postMessage(nm); else w.terminate(); };
  w.on('message', m => { R[m[0]] = m[1]; if (Object.keys(R).length === names.length) report(); else next(); }); w.on('error', e => { console.error(e); process.exit(2); }); next();
}
function report() {
  let bad = 0, fewer = 0; const sum = [{}, {}], REQS = {}, NEWS = {};
  names.forEach(nm => {
    const r = R[nm]; r.log.forEach(l => console.log(l)); if (r.bad) bad++; fewer += r.fewer; if (r.news) NEWS[nm] = r.news;
    keys.forEach(k => sum.forEach((s, i) => { s[k] = (s[k] || 0) + r.C[i][k]; }));
    r.req.forEach(q => { const g = REQS[q[0]] || (REQS[q[0]] = [[], []]); if (q[1]) g[0].push(q[1]); g[1].push(q[2]); });
  });
  if (REQ) {   // 요청별 표: 그 함수를 부른 걸음 가운데 가장 많을 때(보통 = 가운데 값)
    const mid = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)], cell = (g, i) => { const f = z => z.length ? mid(z.map(x => x[i])) + '/' + Math.max(...z.map(x => x[i])) : '-'; return (SELF ? '' : f(g[0]) + ' → ') + f(g[1]); };
    console.log('| 요청 | 걸음 | ' + CNT.join(' | ') + ' |  (보통/가장 많을 때' + (SELF ? '' : ', 옛 → 새') + ')\n|---|---|---|---|---|---|');
    Object.keys(REQS).sort().forEach(k => console.log('| ' + k + ' | ' + REQS[k][1].length + ' | ' + CNT.map((x, i) => cell(REQS[k], i)).join(' | ') + ' |'));
  }
  if (SAVE && SELF) {   // 규칙에 걸린 일이 있으면 적지 않음
    if (bad) console.log('걸린 일이 있어 저장해 둔 결과를 바꾸지 않음');
    else { const all = {}; Object.keys(K.cases).forEach(k => { const v = NEWS[k] || SNAPS[k]; if (v) all[k] = v; }); const ch = Object.keys(NEWS).filter(k => JSON.stringify(NEWS[k]) !== JSON.stringify(SNAPS[k]));
      fs.writeFileSync(snapFile, '{\n' + Object.keys(all).map(k => JSON.stringify(k) + ': ' + JSON.stringify(all[k])).join(',\n') + '\n}\n'); console.log('저장해 둔 결과를 새로 적음: ' + (ch.join(' ') || '바뀐 것 없음')); }
  }
  console.log('시트 호출 합계(옛 → 새): API 읽기 ' + ['apiBatchGet', 'apiGet'].map(k => sum[0][k] + '→' + sum[1][k]).join('·') + ' · API 쓰기 ' + sum[0].apiWrite + '→' + sum[1].apiWrite + ' · 한 칸씩 읽기 ' + sum[0].ssRead + '→' + sum[1].ssRead + ' · 한 칸씩 쓰기 ' + sum[0].ssWrite + '→' + sum[1].ssWrite + ' · 서식 ' + sum[0].ssFmt + '→' + sum[1].ssFmt + ' · 줄 ' + sum[0].ssRow + '→' + sum[1].ssRow + ' · flush ' + sum[0].flush + '→' + sum[1].flush + ' · 캐시 ' + (sum[0].cacheGet + sum[0].cachePut) + '→' + (sum[1].cacheGet + sum[1].cachePut) + ' · 속성 ' + sum[0].prop + '→' + sum[1].prop);
  if (fewer && !SAVE) console.log('시트 호출이 기준보다 줄어든 걸음 ' + fewer + '개 → --save로 기준을 낮춰 두기');
  console.log((bad ? '다름 ' + bad + '/' + names.length + '개' : '모두 같음 (' + names.length + '가지)') + ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + '초');
  process.exitCode = bad ? 1 : 0; process.exit();
}
