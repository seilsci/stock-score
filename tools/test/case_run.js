// 서버 시험의 공통 부분: 일 목록(cases/<이름>.js)의 일 하나를 모의 서버로 돌려 걸음마다 답·시트 전체·속성·자동 실행을 모음
// (가계부·할 일·항공권·주식·디코더·업무일지 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사)
// 쓰는 곳: same_result.js(저장해 둔 결과와 견주기) · robust.js(이상한 값·없는 탭·끊김) · mutate.js(일부러 틀리게 바꿔 보기)
// 일 목록 파일 K = { dir: 서버 폴더, sheets(M): 가짜 시트, props, now: 시계 고정, opt: mock 옵션, setup(ctx, o), ask: 부르는 꼴이 다를 때, ignore: 견줄 때 빼는 칸, downOpt: 견주는 쪽을 어떻게 장애로 돌리나(기본 { apiDown: true }, 읽기에 API가 꼭 필요한 업무일지는 값 쓰기만 안 되게), before·step·after: 아래 규칙, setup이 o.notes에 모은 것 = 시트에 안 남는 것(서식 요청·실행 기록 글)도 견줌, tidy(tabs), cases: {이름: {run(x), prep?, sheets?, props?, opt?, now?, tag?}} }
const fs = require('fs'), path = require('path'), M = require('./mock');
const ROOT = path.join(__dirname, '..', '..'), CASES = path.join(__dirname, 'cases');
const names = () => fs.readdirSync(CASES).filter(f => /\.js$/.test(f)).map(f => f.replace(/\.js$/, ''));
function load(name) { const file = path.join(CASES, name + '.js'); return name && fs.existsSync(file) ? { K: require(file), snapFile: file + 'on' } : null; }

const plain = v => v === undefined ? null : JSON.parse(JSON.stringify(v, (k, x) => x instanceof M.SC ? M.norm(x) : x));
const BUG = /is not defined|is not a function|Cannot read|Cannot set|is not iterable|call stack|Invalid array length|범위와 값 크기|Invalid values/;   // 사용자에게 주는 안내가 아니라 코드가 틀린 것
// 요청 하나(걸음)가 구글을 부른 수: [시트 읽기(API), 칸 직접 읽기, 시트 쓰기, flush, 저장본, 속성] — 시트는 업무일지처럼 읽기 1·쓰기 1이 목표, 저장본·속성도 한 번에 30~60ms라 셈
const TRACE = ['apiBatchGet', 'apiGet', 'ssRead', 'ssLast', 'apiWrite', 'ssWrite', 'ssFmt', 'ssRow', 'flush'], CNT = ['읽기', '칸 읽기', '쓰기', 'flush', '저장본', '속성'];
const callsOf = (a, b) => { const d = k => b[k] - a[k]; return [d('apiBatchGet') + d('apiGet'), d('ssRead') + d('ssLast'), d('apiWrite') + d('ssWrite') + d('ssFmt') + d('ssRow'), d('flush'), d('cacheGet') + d('cachePut'), d('prop') + d('propW')]; };

// 일의 처음 상태: 시트·속성·mock 옵션(아직 서버는 안 만듦). 일마다 따로 → 앞의 일이 고친 값이 남지 않게 줄까지 새로 만듦
function start(K, name) {
  const c = K.cases[name], sheets = c.sheets ? c.sheets(M) : K.sheets(M), props = Object.assign({}, K.props, c.props), clock = { t: c.now || K.now || Date.now() };
  Object.keys(sheets).forEach(n => { sheets[n] = sheets[n].map(r => r ? r.slice() : r); });
  if (c.prep) c.prep(sheets, M);
  return { c, sheets, props, clock, o: Object.assign({ seed: 7, triggers: [] }, K.opt, c.opt, { now: () => clock.t }) };
}
// 시트들 → 견주기 좋은 꼴(날짜는 'D번호', 끝 빈칸·빈 줄 뺌)
function tabsOf(K, sheets) {
  const tabs = {}; Object.keys(sheets).sort().forEach(n => { const rows = sheets[n].map(r => { const a = (r || []).map(M.norm); while (a.length && a[a.length - 1] === '') a.pop(); return a; }); while (rows.length && !rows[rows.length - 1].length) rows.pop(); tabs[n] = rows; });
  if (K.tidy) K.tidy(tabs); return tabs;   // tidy = 걸린 시간처럼 늘 다른 칸 빼기
}
// 일 하나를 돌림. files = [[파일 이름, 코드], …](M.gsFiles). how = { reverse: 파일을 거꾸로 읽힘, down: API 장애, isNew: 규칙을 봄(새 서버 쪽), self: 저장해 둔 결과와 견주는 방식(규칙 before·step·after를 걸음마다), from: 시트를 부른 코드 줄도 적음 }
function run(K, files, name, how) {
  const { c, sheets, props, clock, o } = start(K, name), steps = [], rule = [], { isNew, self } = how; let where = null;
  o.reverse = how.reverse; if (how.down) Object.assign(o, K.downOpt || { apiDown: true });
  if (how.from) o.trace = (k, stack) => { if (where && TRACE.includes(k)) where.push(k + ' ← ' + stack.split('\n').filter(l => /\.gs:/.test(l)).slice(0, 4).map(l => l.replace(/^\s*at (?:(\S+) \()?(?:.*\/)?([\w-]+\.gs:\d+).*$/, (m, f, p) => (f || '') + '(' + p + ')')).join(' ← ')); };
  if (how.onPost) o.onCall = null;   // robust.js가 도중에 켬(셀 때마다 알림)
  const made = [], mk = opt => { const c = M.mk(files, sheets, props, opt); made.push(c); return c; }, ctx = mk(o); if (K.setup) K.setup(ctx, o);
  M.reset(ctx.__C);
  const drop = v => { if (v && typeof v === 'object') for (const k of K.ignore || []) delete v[k]; return v; };   // 판 번호처럼 늘 다른 칸
  const rec = (label, f) => { let r; ctx.__fresh(); const c0 = Object.assign({}, ctx.__C); where = isNew ? [] : null; try { r = plain(f()); } catch (e) { r = { 오류: String(e && e.message || e) }; } if (typeof r === 'string' && /^[[{]/.test(r)) r = JSON.parse(r); if (r && r.ms !== undefined) delete r.ms; drop(r); if (r && r.v) { if (typeof r.v === 'string' && /^[[{]/.test(r.v)) r.v = JSON.parse(r.v); drop(r.v); } steps.push([label, r, callsOf(c0, ctx.__C), where]); where = null;
    if (self && K.step && r) try { (K.step(x, r, label) || []).forEach(m => rule.push(label.slice(0, 90) + ' ⇒ ' + m)); } catch (e) { rule.push('step이 멈춤: ' + (e && e.stack || e)); }
    return r; };
  const x = {
    ctx, sheets, props, o, M,
    post: (fn, ...a) => rec(fn + JSON.stringify(a).slice(0, 90), () => { if (how.onPost) how.onPost(x, fn, a); return M.post(ctx, fn, ...a); }),   // 화면이 부르는 함수
    call: (fn, ...a) => rec(fn, () => { if (typeof ctx[fn] !== 'function') throw new Error('함수 없음: ' + fn); if (how.onPost && /^[a-z].*[^_]$/i.test(fn)) how.onPost(x, fn, a, true); return ctx[fn](...a); }),          // 메뉴·자동 실행 함수(이름이 바뀌면 안 되는 것)
    ask: (label, fn, ...a) => rec(label, () => { if (how.onPost) how.onPost(x, fn, a); return K.ask(ctx, fn, ...a); }),   // 부르는 꼴이 다른 서버(주식의 doGet·doPost): 일 목록의 ask(ctx, 이름, 값들) → 답
    raw: (fn, ...a) => K.ask ? K.ask(ctx, fn, ...a) : M.post(ctx, fn, ...a),   // 적지 않고 부르기(after에서 확인용)
    rec,   // 이름, 할 일 → 그 밖의 부르기(주식의 doGet·doPost처럼 꼴이 다른 것)를 한 걸음으로 적음
    edit: (tab, r, c0, rows) => {   // 시트에서 손으로 고칠 때(onEdit): Sheets API 권한이 없음
      const rg = ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab).getRange(r, c0, rows.length, rows[0].length), no = () => { throw new Error('권한 없음'); }, S0 = ctx.Sheets; rg.setValues(rows);
      const v = rec('시트에서 고침 ' + tab + ' ' + r + '행 ' + c0 + '열', () => { ctx.Sheets = S0 && { Spreadsheets: { batchUpdate: no, get: no, Values: { get: no, batchGet: no, batchUpdate: no, batchClear: no } } }; try { ctx.onEdit({ range: rg }); } finally { ctx.Sheets = S0; ctx.NO_API_ = false; } });
      if (self && K.after) (K.after(x, name) || []).forEach(m => rule.push('시트에서 고친 뒤 ' + tab + ' ⇒ ' + m));
      return v;
    },
    later: ms => { clock.t += ms; },
    // 다른 사람이 같은 때 쓰는 상황: 시트·속성·저장본·잠금을 함께 쓰는 서버를 하나 더(여기서 부른 것은 안 적음)
    other: () => mk(Object.assign({}, o, { seed: 11, locks: ctx.__lock, scache: ctx.CacheService.getScriptCache(), dcache: ctx.CacheService.getDocumentCache() })),
    // 다음 시트 읽기(API)가 끝난 바로 뒤에 f를 끼워 넣음
    midRead: f => { const V = ctx.Sheets.Spreadsheets.Values, g = V.batchGet; V.batchGet = function () { const r = g.apply(V, arguments); V.batchGet = g; f(); return r; }; }
  };
  const lost = o.apiLost; o.apiLost = 0;   // 답 못 받기는 일을 시작한 뒤부터 셈
  if (self && K.before) K.before(x, name);   // 새 서버만 볼 때: 저장본을 먼저 채워 둠(저장이 저장본을 안 버리면 after에서 드러남)
  o.apiLost = lost;
  try { c.run(x); } catch (e) { if (e && e.stop) throw e; steps.push(['시험이 멈춤', { 오류: String(e && e.stack || e).split('\n').slice(0, 3).join(' ') }]); }
  if (ctx.__lock.on || ctx.LOCKED_) steps.push(['잠금이 안 풀림', ctx.__lock.on || 'LOCKED_']);
  if (isNew && ctx.__lock.twice) rule.push('쥔 채 같은 잠금을 또 잡음: ' + ctx.__lock.twice);
  if (isNew && ctx.__lock.late) rule.push('SpreadsheetApp으로 쓴 것을 반영(flush)하지 않은 채 ' + ctx.__lock.late + ' — 실제로는 옛 값이 보일 수 있음');
  const tabs = tabsOf(K, sheets), P = Object.assign({}, props); for (const k in P) if (ctx.BUILD_ && P[k] === ctx.BUILD_) P[k] = 'BUILD_';   // 판 번호는 늘 바뀌니 이름으로
  const C = Object.assign({}, ctx.__C);
  if (isNew) {
    steps.forEach(s => { const e = s[1] && (s[1].오류 || s[1].err); if (e && BUG.test(e)) rule.push('코드 오류: ' + s[0] + ' ⇒ ' + e); });
    if (K.after) try { rule.push(...(K.after(x, name) || [])); } catch (e) { rule.push('after가 멈춤: ' + (e && e.stack || e)); }
  }
  const alerts = ctx.__ui.alerts; made.forEach(c => c.__free());   // 다음 일이 이 서버를 다시 씀
  return { C, rule, steps, tabs, P, T: o.triggers.map(z => JSON.stringify(z.spec)).sort(), mails: o.mails || [], alerts, notes: o.notes || [] };
}
// 처음 다른 곳까지의 길과 두 값
function diff(a, b, p, out) {
  if (out.length > 200) return;
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') { [...new Set(Object.keys(a).concat(Object.keys(b)))].forEach(k => diff(a[k], b[k], p.concat(k), out)); return; }
  out.push(p.join(' › ') + ': ' + JSON.stringify(a) + ' → ' + JSON.stringify(b));
}

// ---------- 저장해 둔 결과(cases/<이름>.json) ----------
// 일마다 [걸음별, 탭별, 그 밖] 짧은 해시(값은 안 적음, 무엇이 달라졌는지는 옛 폴더와 비교) + 걸음별로 구글을 부른 수 '읽기.칸 읽기.쓰기.flush.저장본.속성'
const hash = v => require('crypto').createHash('sha1').update(JSON.stringify(v === undefined ? null : v)).digest('hex').slice(0, 6);
const snapOf = r => [r.steps.map(s => hash(s[1])).join(' '), Object.keys(r.tabs).map(n => n + '=' + hash(r.tabs[n])).join(' · '), '속성=' + hash(r.P) + ' · 자동 실행=' + hash(r.T) + ' · 메일=' + hash(r.mails) + ' · 알림=' + hash(r.alerts) + (r.notes.length ? ' · 기록=' + hash(r.notes) : ''), r.steps.map(s => (s[2] || CNT.map(() => 0)).join('.')).join(' ')];
const readSnaps = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
// 저장해 둔 것(old)과 다른 곳. fewer = 호출 수가 줄어든 걸음을 담을 목록
function snapDiff(old, r, now, fewer) {
  if (!old) return ['저장해 둔 결과가 없음(새 일이면 --save)'];
  const a = old[0].split(' '), out = r.steps.map((s, i) => a[i] === hash(s[1]) ? '' : (i + 1) + '번째 ' + s[0].slice(0, 60)).filter(Boolean);
  if (a.length !== r.steps.length) out.push('걸음 수 ' + a.length + '→' + r.steps.length);
  [1, 2].forEach(k => { const p = old[k].split(' · '), q = now[k].split(' · '); q.filter(z => !p.includes(z)).concat(p.filter(z => !q.some(y => y.split('=')[0] === z.split('=')[0]))).forEach(z => out.push(z.split('=')[0])); });
  if (!old[3]) out.push('시트 호출 기준이 없음(--save)');
  const more = [], c = (old[3] || '').split(' ');
  if (old[3] && a.length === r.steps.length) r.steps.forEach((s, i) => { const was = (c[i] || '').split('.').map(Number); (s[2] || []).forEach((n, k) => { if (n > was[k]) more.push((i + 1) + '번째 ' + s[0].slice(0, 40) + ' ' + CNT[k] + ' ' + was[k] + '→' + n); else if (n < was[k]) fewer.push(s[0]); }); });
  return (out.length ? ['저장해 둔 결과와 다름: ' + out.slice(0, 8).join(' / ') + (out.length > 8 ? ' 외 ' + (out.length - 8) : '')] : []).concat(more.length ? ['구글을 부른 수가 기준보다 늘어남: ' + more.slice(0, 6).join(' / ') + (more.length > 6 ? ' 외 ' + (more.length - 6) : '') + ' — 어디서인지는 --from'] : []);
}

// ---------- 일을 나눠 동시에 ----------
// 부르는 파일 자신을 일꾼(다른 프로세스)으로 띄워 list를 하나씩 맡김: work(항목) = 일꾼이 할 일(항목·결과는 JSON이 되는 것), done(결과들 — list 차례대로) = 다 끝난 뒤. done 안에서 한 번 더 불러도 됨(work는 같은 것)
// opt = { jobs: 몇 개까지(기본 4), per: 항목 몇 개마다 일꾼 하나, limit: 항목 하나에 이 시간(ms)이 넘거나 일꾼이 죽으면 결과를 {hang: true}로 하고 일꾼을 새로 띄움, fresh: 그만큼 하고 나면 일꾼을 새로 띄움(모의 서버를 수천 번 만들 때) }
// worker_threads를 안 쓰는 까닭: 끝낸 일꾼이 쓰던 메모리가 안 돌아와 수백 번 바꿔 보면 10GB가 넘었음(2026-12-22)
const CP = require('child_process');
function pool(file, list, work, done, opt) {
  opt = opt || {};
  if (process.env.POOL_KID) { process.on('message', m => { let r; try { r = work(m[1]); } catch (e) { r = { crash: String(e && e.stack || e) }; } process.send([m[0], r === undefined ? null : r]); }); process.on('disconnect', () => process.exit()); return; }
  const R = [], n = Math.min(opt.jobs || 4, require('os').cpus().length, Math.ceil(list.length / (opt.per || 1))); let next = 0, left = list.length;
  if (!left) return done([]);
  if (n < 2 && !opt.limit) return done(list.map(x => work(x)));
  const go = () => {
    if (next >= list.length) return; const w = CP.fork(file, process.argv.slice(2), { env: Object.assign({}, process.env, { POOL_KID: '1' }), execArgv: ['--max-old-space-size=1024'] }); let cur = -1, t = null, did = 0;
    const end = r => { clearTimeout(t); R[cur] = r; cur = -1; if (!--left) done(R); };
    const give = () => { if (next >= list.length || (opt.fresh && did++ >= opt.fresh)) { w.removeAllListeners('exit'); w.kill(); return go(); } cur = next++; if (opt.limit) t = setTimeout(() => w.kill('SIGKILL'), opt.limit); w.send([cur, list[cur]]); };
    w.on('message', m => { end(m[1]); give(); });
    w.on('exit', () => { if (cur < 0) return; if (!opt.limit) { console.error('일꾼이 죽음: ' + JSON.stringify(list[cur]).slice(0, 200)); process.exit(2); } end({ hang: true }); go(); });   // 스스로 죽음(메모리 넘침 등)·시간 넘김
    give();
  };
  for (let k = 0; k < Math.max(1, n); k++) go();
}
module.exports = { ROOT, names, load, start, run, tabsOf, diff, hash, snapOf, snapDiff, readSnaps, plain, pool, BUG, CNT };
