// 화면 시험 도우미: 모의 서버(mock.js)에 붙인 페이지를 Playwright로 엶 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score)·디코더(decoder-helper)·순위컷(galaxy-ko)·커밋 기록(seilsci.github.io, 둘은 서버 없이 web만) 공통(원본은 household-ledger, common_sync.py가 복사)
// const { openPage, servers } = require('./page'); const srv = servers(); const { b, p, errs, calls } = await openPage(srv, { page: 'household', width: 393 });
// 요청은 실제처럼 그 서버의 doPost·doGet으로 감(키 확인·api_() 목록·오류 글까지 그대로). 실제 시트에는 아무것도 안 감
// page: 'household' | 'todo' | 'flight'. 먼저 build.py로 화면 저장소 쪽 파일을 만들어 둘 것(STOCK_DIR, 기본 ../seilsci.github.io). 주식·디코더는 page 대신 url(web으로 연 주소)
// web(폴더, {바꿀 주소: 상태 번호 또는 글}) → {url, close, bad}: 그 폴더를 여는 작은 http 서버(자료 파일을 fetch하는 화면·새 판 확인). bad는 시험 도중에 바꿔도 됨
// o.delay = 응답 지연(ms, 또는 {함수 이름: ms}), o.hold = 이 약속(Promise)이 끝날 때까지 답을 붙잡음(받는 동안의 화면을 볼 때 — 시간으로 재면 PC가 느릴 때 놓침, 2026-12-22),
// o.fail = 처음 n번 연결 실패, o.failFn = {함수 이름: n} 그 함수만 처음 n번 연결 실패,
// o.cut = {함수 이름 또는 '*'(전부)·save(읽기 말고 저장만): 'cut' 보내기 전에 끊김 | 'lost' 서버는 다 했는데 답만 못 받음 | 'html' 서버는 다 했는데 구글 오류 쪽이 옴 | 'err' 서버가 거절} — 시험 도중에 바꿔도 됨(그때부터),
// o.url = 만들어 둔 화면(page) 대신 이 주소로 엶. page는 작은 http 서버로 엶(file://로 열면 새로고침 때 기기 저장(localStorage)을 가끔 통째로 잃어 시험이 흔들림, 2026-12-23: 36번 중 9번 → 0번), o.init = 페이지 코드보다 먼저 돌릴 함수(예: fetch 기록), o.now = 화면 시계를 이 때로 고정(서버는 servers(…, {now: () => 때}), o.flow = 고정하지 않고 이 때부터 흐르게 — Date.now()를 번호로 쓰는 화면), o.query = 주소 뒤에 붙일 글, o.block = 바깥 주소(글꼴·통계)는 모두 막음
// o.quick = 다시 시도 간격(공통 pgTry의 1.5초)을 기다리지 않음(간격이 맞는지는 pages_common.js가 봄),
// 가계부 화면은 저장마다 '먼저 보이기(show)' 뒤 '되돌리기(undo)'를 한 번 해 보고 화면 자료(D·TXC)가 처음과 같은지 봄 → 다르면 돌려주는 errs에 '되돌리기가 …'로(저장에 실패했을 때 화면에 틀린 값이 남는 것, 2026-12-22)
// 시험을 걸음으로 적기: runAll([async log => { const step = stepOf(log, P); await step('무엇이 어떻게', async () => { eq(본 값, 이어야 할 값, '무엇'); if (!await wait(p, 조건)) return '틀린 까닭'; }); await P.b.close(); }, …]) → 동시에 돌리고 걸음마다 ✔·✖, 화면 오류가 나면 그 걸음이 실패, 실패가 있으면 종료 코드 1
// 돌려주는 calls = 부른 함수 이름 차례대로('(실패)이름' = 끊은 것), by = {hh: [...], td: [...], fl: [...]} 서버마다
const fs = require('fs'), http = require('http'), path = require('path'), { chromium } = require('playwright');   // 모의 서버(mock.js)는 servers()를 부를 때만 — 서버가 없는 저장소(순위컷)도 씀
const STOCK = process.env.STOCK_DIR || path.join(__dirname, '..', '..', '..', 'seilsci.github.io');   // 화면 저장소(build.py와 같은 곳, 2026-12-18 옮김)
const APPS = { hh: ['https://example.test/exec', 'apps-script/home.gs'], td: ['https://td.test/exec', 'apps-todo/todos.gs'], fl: ['https://fl.test/exec', 'apps-flight/trips.gs'], st: [/^https:\/\/script\.google\.com\/macros\//, 'apps-script/signal.gs'], dc: [/^https:\/\/script\.google\.com\/macros\//, 'apps-script/Code.gs'] };   // 화면이 기억하는 이름(hh_u·hh_k …, 주식·디코더는 화면에 적힌 주소) → [시험 주소, 그 서버에만 있는 파일]
const READ = /^(homeBoot|homeTxns|homeClassify|homeFc|homeLoan|homeStock|tdBoot|todoHh|txChunks|txSearch|flightBoot|load|\?.*)$/;   // 읽기만 하는 것(주식의 GET은 '?lite'처럼 물음표 + 첫 이름)
const TYPE = { '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.txt': 'text/plain' };
function web(root, bad) {
  const st = { bad: bad || {} }, srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(root, u), send = (c, t, b) => { r.writeHead(c, { 'content-type': t + '; charset=utf-8' }); r.end(b); }, x = st.bad[u.slice(1)];
    if (x === 0) return r.destroy(); if (x !== undefined) return typeof x === 'number' ? send(x, 'text/plain', 'x') : send(200, 'text/html', x);
    if (!f.startsWith(root) || !fs.existsSync(f)) return send(404, 'text/plain', ''); send(200, TYPE[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
  });
  return new Promise(z => srv.listen(0, '127.0.0.1', () => z(Object.assign(st, { url: 'http://127.0.0.1:' + srv.address().port + '/', close: () => { srv.closeAllConnections(); srv.close(); } }))));
}
// 이 저장소에 있는 서버마다 하나씩(시트·속성은 따로). sheets = {hh: {...}, td: {...}}(비우면 가계부는 loadSheets, 나머지는 빈 시트 → 탭은 서버가 만듦), opt = mock 옵션
function servers(sheets, opt) {
  const M = require('./mock'), o = {}; for (const k in APPS) { const f = path.join(__dirname, '..', '..', APPS[k][1]); if (fs.existsSync(f)) o[k] = M.server(path.dirname(f), (sheets || {})[k] || (k === 'hh' ? M.loadSheets() : {}), k === 'st' ? { MY_KEY: 'x' } : { HH_KEY: 'x' }, Object.assign({}, opt)); }
  return o;
}
// 화면이 보낸 요청 하나 → 서버의 답 글자
const answer = (ctx, req) => { const raw = req.postData(); return (raw === null ? ctx.doGet({ parameter: Object.fromEntries(new URL(req.url()).searchParams) }) : ctx.doPost({ postData: { contents: raw } })).getContent(); };
const nameOf = req => { const raw = req.postData(); if (raw === null) return '?' + (new URL(req.url()).search.slice(1).split('=')[0]); try { const b = JSON.parse(raw); return b.fn || b.op || ''; } catch (e) { return '기록'; } };   // JSON이 아닌 글 = 디코더의 판 기록
async function openPage(srv, o) {
  const b = o && o.browser || await chromium.launch(), w = o && o.url ? null : await web(STOCK);
  if (w) { o = Object.assign({ page: 'household' }, o); o.url = w.url + o.page + '/index.html'; b.on('disconnected', w.close); }
  const c = o.context || await b.newContext({ viewport: { width: o.width || 393, height: o.height || 900 } });
  const p = await c.newPage(), errs = [], calls = [], by = {}, ks = Object.keys(srv); let nf = 0; const nff = {};
  p.on('pageerror', e => errs.push(String(e)));
  // 창이 열리고 0.05초 뒤 커서를 옮기는 화면은 컴퓨터가 바쁠 때 적던 글이 딴 칸으로 감 → 빈 채면 한 번 더 적음(2026-12-23 smoke가 가끔 실패하던 까닭)
  const fill = p.fill.bind(p); p.fill = async (sel, v, q) => { await fill(sel, v, q); if (v !== '' && await p.$eval(sel, e => e.value) === '') await fill(sel, v, q); };
  await p.addInitScript(a => a.forEach(([k, u]) => { if (localStorage.getItem(k + '_u') === null) { localStorage.setItem(k + '_u', u); localStorage.setItem(k + '_k', 'x'); } }), ks.filter(k => typeof APPS[k][0] === 'string').map(k => [k, APPS[k][0]]));
  if (o.now) await p.clock[o.flow ? 'setSystemTime' : 'setFixedTime'](new Date(o.now)); if (o.init) await p.addInitScript(o.init);
  if (o.quick) await p.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 1500 ? 20 : ms, ...a); });   // 화면 시계(clock)보다 뒤에 넣어야 먹음
  // 바깥으로는 아무것도 안 보냄(글꼴만 받고, block이면 글꼴도 막음): 시험이 진짜 서버에 기록을 넣거나 방문 수를 올리지 않게(2026-12-22 디코더 시험 23판이 진짜 기록 시트에 들어감)
  await p.route(u => /^http/.test(u.protocol) && !o.url.startsWith(u.origin) && (o.block || !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)), r => r.abort());
  for (const k of ks) { by[k] = []; await p.route(APPS[k][0], async r => {
    const say = s => { calls.push(s); by[k].push(s); }, req = r.request(), fn = nameOf(req);
    if (o.fail && nf < o.fail) { nf++; say('(실패)'); return r.abort('failed'); }
    if (o.failFn && o.failFn[fn] && (nff[fn] || 0) < o.failFn[fn]) { nff[fn] = (nff[fn] || 0) + 1; say('(실패)' + fn); return r.abort('failed'); }
    const cut = o.cut && (o.cut[fn] || o.cut['*'] || !READ.test(fn) && o.cut.save); if (cut === 'cut') { say('(실패)' + fn); return r.abort('failed'); } if (cut === 'err') { say('(거절)' + fn); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: false, err: '시험 거절' }) }); }
    if (cut) { say('(답 못 받음)' + fn); answer(srv[k], req); return cut === 'lost' ? r.abort('failed') : r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html><body>Sorry, unable to open the file at this time.</body></html>' }); }
    say(fn); const dl = typeof o.delay === 'object' ? o.delay[fn] : o.delay; if (dl) await new Promise(z => setTimeout(z, dl)); if (o.hold) await o.hold;
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: answer(srv[k], req) }).catch(() => { });   // 그사이 페이지를 닫았으면 무시
  }); }
  if ((o.page || (srv.hh ? 'household' : '')) === 'household') {
    await p.exposeFunction('__undoBad', s => errs.push(s));
    // 저장마다 보이기 → 되돌리기를 미리 해 봐서 화면 자료가 처음과 같은지 봄(월말 자산 줄의 차례는 화면이 안 쓰므로 빼고)
    const wrap = () => p.evaluate(() => { const real = window.saveNow; if (!real || real.w) return; const snap = () => JSON.stringify([typeof D === 'undefined' ? 0 : Object.assign({}, D, { ma: (D.ma || []).slice().sort() }), typeof TXC === 'undefined' ? 0 : TXC]), at = (a, b) => { let i = 0; while (a[i] === b[i]) i++; return a.slice(Math.max(0, i - 60), i + 40) + ' → ' + b.slice(Math.max(0, i - 60), i + 40); };
      window.saveNow = j => { if (j.show && j.undo && !j.add) { const a = snap(); j.show(); j.undo(); const b = snap(); if (a !== b) window.__undoBad('되돌리기가 처음과 다름(' + (j.fn || '') + ' ' + (j.key || '') + '): ' + at(a, b)); } return real(j); }; window.saveNow.w = 1; }).catch(() => { });
    p.on('load', wrap);
  }
  await p.goto(o.url + (o.query || ''));
  return { b, c, p, errs, calls, by };
}
// ---------- 걸음 ----------
const FAILS = [], wait = (p, f, a, ms) => p.waitForFunction(f, a, { timeout: ms || 6000 }).then(() => true, () => false);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ': ' + JSON.stringify(a) + ' (이어야 할 값 ' + JSON.stringify(b) + ')'); };
const stepOf = (log, P) => async (name, fn) => {
  const n0 = P.errs.length; let r; try { r = await fn(); } catch (e) { r = String(e && e.message || e).split('\n')[0]; }
  const e = P.errs.slice(n0); if (e.length) r = '화면 오류: ' + e.join(' | '); const ok = r === undefined || r === true; log((ok ? '✔ ' : '✖ ') + name + (ok ? '' : ' — ' + r)); if (!ok) FAILS.push(name);
};
function runAll(jobs) {   // 'node page_fail.js 0,2' = 그 차례의 묶음만(하나만 다시 볼 때)
  const only = process.argv.slice(2).filter(a => /^\d+(,\d+)*$/.test(a)).join().split(',').filter(Boolean); if (only.length) jobs = jobs.filter((f, i) => only.includes(String(i)));
  const L = jobs.map(() => []), show = () => L.forEach(a => a.forEach(s => console.log(s)));
  return Promise.all(jobs.map((f, i) => f(s => L[i].push(s)))).then(() => { show(); if (!L.some(a => a.length)) FAILS.push('돌린 걸음이 없음'); console.log(FAILS.length ? '실패 ' + FAILS.length + '개' : '모두 통과'); process.exit(FAILS.length ? 1 : 0); }, e => { show(); console.error(e); process.exit(1); });
}
module.exports = { openPage, servers, web, STOCK, wait, eq, stepOf, runAll };
