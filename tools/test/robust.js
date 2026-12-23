// 서버가 이상한 것을 받거나 중간에 막혀도 멋대로 멈추거나 시트를 망가뜨리지 않는지
// (가계부·할 일·항공권·주식·디코더 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사)
// 언제 썼나: 2026-12-22 사용자 "빈 값, 잘못된 날짜·금액, 없는 탭, 두 곳에서 동시에 저장, 중간에 끊김, 구글이나 외부 사이트가 응답하지 않을 때"
// 쓰는 법: node tools/test/robust.js <household|todo|flight|stock|decoder> [함수 이름…] [-v]   (일 목록 cases/<이름>.js에서 화면·메뉴·자동 실행이 부르는 진짜 요청을 모아, 요청마다 아래처럼 망가뜨려 봄)
// 하는 일: ① 값 하나씩을 빈 값·잘못된 날짜·금액·엉뚱한 꼴로 ② 탭 하나씩을 없애거나 비워서 ③ 잠금이 안 풀릴 때 · 구글 시트 API가 안 될 때 · 저장본(캐시)이 안 될 때 · 속성이나 자동 실행을 못 쓸 때 ④ 바깥 사이트가 안 될 때(일 목록의 net = {무엇: o => 되돌리는 함수})
// 규칙: 코드 오류(영어)가 그대로 나가지 않음 · 오류로 답했으면 시트가 그대로 · 시트에 NaN·undefined 같은 글자가 안 남음 · 저장본 = 새로 계산한 것(일 목록의 after) · 잠금이 풀림 · 쓰기는 잠금을 쥔 채, 쥔 뒤에 읽은 것으로
// 통과 기준: 마지막 줄 '문제 0', 종료 코드 0. 까닭이 있어 봐주는 것은 일 목록의 okBad(['함수 ⇒ 글의 일부', 까닭])에 적음, 사람에게 안 보이고 부른 프로그램이 알아듣는 오류 말은 codes에
const path = require('path'), R = require('./case_run'), M = require('./mock');
const args = process.argv.slice(2), VERB = args.includes('-v'), [NAME, ...ONLY] = args.filter(a => a !== '-v'), L = R.load(NAME);
if (!L) { console.error('사용법: node tools/test/robust.js <' + R.names().join('|') + '> [함수…] [-v]'); process.exit(2); }
const K = L.K, FILES = M.gsFiles(path.join(R.ROOT, K.dir)), WRITES = ['apiWrite', 'ssWrite', 'ssFmt', 'ssRow'], READS = ['apiBatchGet', 'apiGet', 'ssRead'];

// ---------- 값 망가뜨리기 ----------
const DAY = [null, '', '2026-13-45', '2026-02-30', '2026-2-3', '12/31', '어제', '0000-00-00', 20261231, {}], NUM = [null, '', '글자', '-', -1, 0, 0.5, 1e15, '1,2a4', '=1+1', true], TXT = [null, '', '   ', '=1+1', "'따옴표", '줄\r\n바꿈', '😀\ud83d', 0, '가'.repeat(60000)], NUL = ['', 0], YES = [null, '', 0, 'x'];
const kind = v => Array.isArray(v) ? (v[0] && typeof v[0] === 'object' && !Array.isArray(v[0]) ? [[], [{}]] : [[]]) : v && typeof v === 'object' ? [{}] : typeof v === 'number' ? NUM : typeof v === 'string' ? /^\d{4}-\d{2}(-\d{2})?$/.test(v) ? DAY : /^-?[\d,.]+$/.test(v) ? NUM : TXT : v === null ? NUL : YES;   // 묶음·목록 자리에 글자를 넣는 것(코드를 짠 사람만 하는 실수)은 안 봄
function bends(a) {   // 부르는 값들 → [[무엇을 어떻게, 바꾼 값들], …]: 칸 하나씩(두 겹까지, 목록은 앞 2개만)
  const out = [], put = (path, v) => { const b = JSON.parse(JSON.stringify(a)); let o = b; path.slice(0, -1).forEach(k => { o = o[k]; }); o[path[path.length - 1]] = v; return b; };
  const walk = (v, path) => {
    kind(v).forEach(x => { if (JSON.stringify(x) !== JSON.stringify(v)) out.push([path.join('.') + ' = ' + String(JSON.stringify(x)).slice(0, 24), put(path, x)]); });
    if (v && typeof v === 'object' && path.length < 4) Object.keys(v).slice(0, Array.isArray(v) ? 2 : 40).forEach(k => walk(v[k], path.concat(k)));
  };
  a.forEach((v, i) => walk(v, [i])); return out;
}
const shape = v => Array.isArray(v) ? '[' + v.slice(0, 2).map(shape).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + shape(v[k])).join() + '}' : typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? 'day' : v === null ? 'null' : typeof v;

// ---------- 한 번 불러 보고 규칙 확인 ----------
const DIRTY = /NaN|undefined|\[object |Invalid Date/, GOOGLE = /^(Service |The service is|Empty response)/;   // 구글이 안 된다고 알리는 말은 그대로 보여 줌
const real = (now, was) => { const o = {}; for (const n in now) if (was[n] && !(K.logs || []).includes(n)) o[n] = now[n]; return JSON.stringify(o); };   // 없던 탭을 새로 만들어 둔 것(제목 줄·처음 자료)과 기록 탭(logs)에 멈춘 까닭을 적은 것은 바뀐 것으로 안 봄
function probe(x, fn, a, what, how) {   // how.auto: 화면이 아니라 메뉴·자동 실행이 부르는 함수. 돌려줌 = 걸린 것들
  const C = x.ctx.__C, w0 = WRITES.reduce((s, k) => s + C[k], 0), A0 = x.o.appends || 0, back = x.ctx.__hold(), P0 = Object.assign({}, x.props), T0 = x.o.triggers.slice(), N0 = x.o.net && Object.fromEntries(Object.entries(x.o.net).map(([k, v]) => [k, Array.isArray(v) ? v.slice() : v])), bad = [];
  let r; if (how.auto) { x.ctx.__fresh(); try { r = { ok: true, v: x.ctx[fn](...a) }; } catch (e) { r = { ok: false, err: String(e && e.message || e) }; } } else try { r = x.raw(fn, ...a); if (typeof r === 'string') r = JSON.parse(r); if (!r || r.ok !== false) r = { ok: true, v: r }; } catch (e) { r = { ok: false, err: String(e && e.message || e) }; }
  const cnt = WRITES.reduce((s, k) => s + C[k], 0) - w0, wrote = cnt > 0, put = cnt > (x.o.appends || 0) - A0, say = m => bad.push(fn + ' ' + what + ' ⇒ ' + m);
  if (!r.ok && !GOOGLE.test(r.err) && !(K.codes || []).includes(r.err) && (R.BUG.test(r.err) || !/[가-힣]/.test(r.err))) say('코드 오류가 그대로 나감: ' + String(r.err).slice(0, 120));
  if (x.ctx.__lock.on) { say('잠금이 안 풀림'); x.ctx.__lock.on = 0; x.ctx.__lock.held = {}; }
  if (wrote) {
    const now = R.tabsOf(K, x.sheets), was = how.was;
    if (!r.ok && real(now, was) !== real(was, was)) say('오류로 답했는데 시트가 바뀜: ' + String(r.err).slice(0, 80));
    if (r.ok) {
      for (const n in now) now[n].forEach((row, i) => { const o = JSON.stringify((was[n] || [])[i]); if (JSON.stringify(row) !== o) row.forEach((v, j) => { if ((typeof v === 'number' && !isFinite(v)) || (typeof v === 'string' && DIRTY.test(v) && !(o || '').includes(v))) say(n + ' ' + (i + 1) + '행 ' + (j + 1) + '열에 ' + String(v).slice(0, 40)); }); });
      if (K.after && how.after) try { (K.after(x, 'robust') || []).forEach(m => say(m)); } catch (e) { say('after가 멈춤: ' + (e && e.message)); }
    }
    back();
  }
  for (const k in x.props) delete x.props[k]; Object.assign(x.props, P0); x.o.triggers.splice(0, x.o.triggers.length, ...T0);
  ['getScriptCache', 'getDocumentCache'].forEach((k, i) => { const m = x.ctx.CacheService[k]()._m; m.clear(); how.cache[i].forEach(z => m.set(z[0], z[1])); }); if (N0) Object.assign(x.o.net, N0);
  return { bad, r, wrote, put };
}
// 쓰기는 잠금을 쥔 채, 잠금을 쥔 뒤에 읽은 것으로(두 곳에서 동시에 저장해도 서로 안 덮게, appendRow는 읽지 않고 맨 아래에 붙이기만 해 뺌)
function lockRule(x, fn) {
  const LK = x.ctx.__lock, bad = new Set(); let early = false, inside = false;
  x.o.onCall = k => { if (READS.includes(k)) { if (LK.on) inside = true; else early = true; } if (WRITES.includes(k) && !x.o.append) { if (!LK.on) bad.add(fn + ' ⇒ 잠금 없이 시트에 씀(' + k + ')'); else if (early && !inside) bad.add(fn + ' ⇒ 잠그기 전에 읽은 것으로 씀'); } };
  return () => { x.o.onCall = null; return [...bad]; };
}

// ---------- 일 하나에서 맡은 요청들 ----------
function work(job) {
  const got = [], out = [], n = { calls: 0, ok: 0 }; let at = -1;
  R.run(K, FILES, job.case, { onPost: (x, fn, a, auto) => {
    at++; const cache = ['getScriptCache', 'getDocumentCache'].map(k => [...x.ctx.CacheService[k]()._m]), how = { auto, was: R.tabsOf(K, x.sheets), cache, after: true }, C = x.ctx.__C, C0 = Object.assign({}, C);
    if (!job.picks) {   // 자동 실행 함수는 받는 값이 없어 '무엇을 했나'(시트에 쓴 수·바깥에 물은 수)가 다르면 다른 꼴로 봄
      if (auto) probe(x, fn, a, '', Object.assign({}, how, { after: false })); got.push([fn, fn + (auto ? [...WRITES, 'fetch'].map(k => C[k] - C0[k]).join() : shape(a))]); Object.assign(C, C0); return;
    }
    if (!job.picks.includes(at)) return;
    const go = (what, b, h) => { const p = probe(x, fn, b, what, Object.assign({}, how, h)); n.calls++; if (p.r.ok) n.ok++; out.push(...p.bad); return p; };
    const end = lockRule(x, fn), base = go('그대로', a, {}), asks = C.fetch > C0.fetch; out.push(...end());
    bends(a).forEach(b => go(b[0], b[1], {}));
    const back = x.ctx.__hold(), clear = () => ['getScriptCache', 'getDocumentCache'].forEach(k => x.ctx.CacheService[k]()._m.clear());   // 탭은 저장본이 없을 때 없앰(있으면 옛 저장본과 다른 것이 당연함)
    Object.keys(x.sheets).forEach(t => { clear(); delete x.sheets[t]; go("'" + t + "' 탭이 없을 때", a, { was: R.tabsOf(K, x.sheets), cache: [[], []] }); back(); clear(); x.sheets[t].length = 0; go("'" + t + "' 탭이 비었을 때", a, { was: R.tabsOf(K, x.sheets), cache: [[], []] }); back(); });
    if (base.wrote) { x.o.lockBusy = true; const p = go('다른 저장이 안 끝날 때', a, {}); if (p.r.ok && p.put) out.push(fn + ' ⇒ 잠금을 못 잡았는데 시트에 씀'); x.o.lockBusy = false; x.o.saveDown = true; go('구글이 쓰기를 안 받을 때', a, {}); x.o.saveDown = false; }
    x.o.apiDown = true; go('시트 API가 안 될 때', a, {}); x.o.apiDown = false;
    x.o.cacheDown = true; const c = go('저장본(캐시)이 안 될 때', a, { after: false }); x.o.cacheDown = false; if (base.r.ok && !c.r.ok) out.push(fn + ' 저장본(캐시)이 안 될 때 ⇒ ' + (c.wrote ? '저장은 됐는데 오류로 답함' : '열지 못함') + ': ' + String(c.r.err).slice(0, 60));
    [['propDown', '속성을 못 쓸 때'], ['trigDown', '자동 실행을 못 만들 때']].forEach(([k, what]) => { x.o[k] = true; const p = go(what, a, {}); x.o[k] = false; if (base.r.ok && !p.r.ok && p.wrote) out.push(fn + ' ' + what + ' ⇒ 저장은 됐는데 오류로 답함: ' + String(p.r.err).slice(0, 60)); });
    if (asks) Object.keys(K.net || {}).forEach(what => { const undo = K.net[what](x.o); go(what, a, {}); undo(); });
    Object.assign(C, C0);
  } });
  return job.picks ? { out, n } : got;
}
const T0 = Date.now(), CASES = Object.keys(K.cases).filter(c => !/apiLost|midRead/.test(JSON.stringify(K.cases[c].opt || {}) + K.cases[c].run));
R.pool(__filename, CASES.map(c => ({ case: c })), work, seen => {
  // 같은 꼴의 요청은 한 번만, 함수마다 4가지까지(꼴이 많은 저장은 앞의 것부터)
  const had = new Set(), per = {}, jobs = []; seen.forEach((g, i) => { if (!Array.isArray(g)) { console.error(CASES[i] + ': ' + JSON.stringify(g).slice(0, 300)); process.exit(2); } const picks = []; g.forEach((q, k) => { if (had.has(q[1]) || (ONLY.length && !ONLY.includes(q[0])) || (per[q[0]] || 0) >= 4) return; had.add(q[1]); per[q[0]] = (per[q[0]] || 0) + 1; picks.push(k); }); picks.forEach(k => jobs.push({ case: CASES[i], picks: [k] })); });
  if (!jobs.length) { console.error('부를 요청이 없음 — 함수 이름이 틀렸거나, 요청을 받지 않고 메뉴만 있는 서버'); process.exit(2); }   // 아무것도 안 보고 '문제 0'으로 끝나지 않게
  R.pool(__filename, jobs, work, res => {
    const bad = [], sum = { calls: 0, ok: 0 }, okBad = K.okBad || []; res.forEach((r, i) => { if (r.hang || r.crash) bad.push('멈춤: ' + jobs[i].case + ' ' + jobs[i].picks + ' ' + (r.crash || '')); else { bad.push(...r.out); sum.calls += r.n.calls; sum.ok += r.n.ok; } });
    const g = {}, left = [...new Set(bad)].filter(b => !okBad.some(o => { const [f, t] = o[0].split(' ⇒ '); return b.startsWith(f) && b.includes(t); })); left.forEach(b => { const [w, m] = b.split(' ⇒ '), k = w.split(' ')[0] + ' ⇒ ' + m.slice(0, 90); (g[k] = g[k] || []).push(w.split(' ').slice(1).join(' ')); });
    Object.keys(g).forEach(k => console.log('✖ ' + k + '\n     ' + g[k].slice(0, VERB ? 40 : 4).join(' / ') + (g[k].length > 4 && !VERB ? ' 외 ' + (g[k].length - 4) : '')));
    console.log(NAME + ': 함수 ' + Object.keys(per).length + '개 · 요청 꼴 ' + jobs.length + '가지 · 부른 수 ' + sum.calls + '(받아들인 것 ' + sum.ok + ') · 문제 ' + Object.keys(g).length + ' · ' + ((Date.now() - T0) / 1000).toFixed(1) + '초'); process.exit(Object.keys(g).length ? 1 : 0);
  }, { limit: 60000 });
}, {});
