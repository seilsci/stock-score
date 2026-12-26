// 화면 시험 도우미(화면 있는 저장소 7곳 같은 파일, 원본은 household-ledger → common_sync.py가 복사): 파일 서버 · 가짜 웹 앱 · 화면 열기 · 걸음 적기
// 언제: 화면 시험 파일을 만들 때 불러 씀 · 쓰는 법: 아래 예(혼자 돌리면 폴더 띄우기·미리보기 그림) · 통과 기준: 부른 시험의 끝 줄 '모두 통과'
// 여기 한 곳에만: http 서버 만들기, 브라우저 띄우기, 바깥 주소 막기, '다 그릴 때까지' 기다리기. 시험 파일은 무엇을 누르고 무엇이어야 하는지만 적음
//
// const { openPage, servers, web, wait, eq, stepOf, runAll } = require('./page');
// const srv = servers(), P = await openPage(srv, { page: 'household' }), { p, errs, calls } = P; await P.idle(); … await P.close();
//   page: 'household' | 'todo' | 'flight' = build.py가 만드는 화면. 시험할 때마다 지금 원본으로 임시 폴더에 새로 만들어 씀(옛 화면을 시험하고 통과로 보는 일이 없게, 0.3초). STOCK_DIR=<폴더>면 거기 만들어 둔 것. 그 밖의 쪽은 url: (await web(폴더)).url + '쪽.html'
//   요청은 실제처럼 그 서버(.gs)의 doPost·doGet으로 감(키 확인·api_() 목록·오류 글까지 그대로). 바깥으로는 아무것도 안 나감(2026-12-22 디코더 시험 23판이 진짜 기록 시트에 들어간 뒤로)
//
// web(폴더, 바꿀 것, {cache: 초, gzip: true, port}) → {url, n, bad, close}: 그 폴더를 여는 http 서버. n = {주소: 받은 횟수}(0으로 되돌려도 됨)
//   바꿀 것(= bad, 도중에 바꿔도 됨) = {'data.json': 503 상태 번호 · 0 끊김 · '글' 그 글로 · (몇 번째, 전체 주소) => 앞의 셋 중 하나, 없으면(undefined) 파일 그대로. async면 그만큼 늦은 답}
//
// openPage 옵션
//   width·height·query, ctx = 창 옵션(isMobile·userAgent 등), context = 다른 P.c(같은 기기: 저장·캐시를 같이 씀), launch = 브라우저를 띄울 때의 옵션, fonts: true = 웹 글꼴을 받음(글자 폭을 볼 때만 — 늦게 오면 높이가 바뀌어 시험이 흔들림)
//   store = {이름: 값} 기기 저장에 미리 넣기(그 이름이 없을 때만), init = 페이지 코드보다 먼저 돌릴 함수, pass = 진짜로 보낼 바깥 주소(정규식, 읽기만)
//   now = 화면 시계를 이 때로 고정(서버는 servers(…, {now: () => 때})), flow = 고정하지 않고 이 때부터 흐르게, quick = 1.5초 간격(공통 pgTry의 다시 시도·pgSoon의 다시 보기)을 0.02초로({1500: 20, 3000: 800}처럼 간격마다 적어도 됨, 간격이 맞는지는 pages_common.js가 봄)
//   delay = 답이 늦음(ms 또는 {함수: ms}), hold = 이 약속(Promise)이 끝날 때까지 답을 붙잡음({함수: 약속}도) — 늦는 동안 읽기는 물은 때의 자료를 들고 있고(옛 자료가 늦게 옴), 쓰기는 아직 안 적힘, fail = 처음 n번 끊김, failFn = {함수: n} 그 함수만(n은 끊을 때마다 줄어듦 → 도중에 다시 적으면 또 끊김),
//     LATE=400 node 시험.js = 가짜 웹 앱의 모든 답과 web()의 자료(json·txt)를 0.4초 늦춤 → 답이 오기도 전에 보고 지나가는 걸음(느린 컴퓨터에서만 가끔 실패)이 늘 ✖로 나옴. 화면 시험을 새로 만들거나 고치면 한 번(2026-12-23 항공권 PR 점검이 한 번 실패한 까닭을 이렇게 찾음)
//   cut = {함수·'*'(전부)·save(저장만): 'cut' 보내기 전에 끊김 | 'lost' 서버는 다 했는데 답만 못 받음 | 'html' 서버는 다 했는데 구글 오류 쪽이 옴 | 'err' 서버가 거절 | 503 그 상태 번호 | 그 밖의 글('{}' 등)이면 그것을 답으로} — 도중에 바꿔도 됨
// 돌려주는 것 = {c 창, p 쪽, errs 화면 오류, calls 부른 함수 차례대로('(실패)이름' = 끊은 것), by = {hh: […], td: […]} 서버마다, miss 저장소 안에서 못 받은 주소, said 콘솔 오류, idle, close}
//   idle(길어야 ms) = 화면이 할 일을 다 하고 멎을 때까지(받는 중·1.6초 아래 기다림·가짜 서버가 아직 안 끝낸 요청(보내고 새로고침한 것도)이 없고 0.1초 동안 그린 것도 없음) → true. 정한 시간을 기다리면 느린 컴퓨터에서 흔들리고 빠른 컴퓨터에선 놂(2026-12-23)
//   가계부 화면은 저장마다 '먼저 보이기(show)' 뒤 '되돌리기(undo)'를 한 번 해 보고 화면 자료가 처음과 같은지 봄 → 다르면 errs에 '되돌리기가 …'(저장에 실패했을 때 틀린 값이 남는 것, 2026-12-22)
//
// 걸음: runAll([async log => { …; const step = stepOf(log, P); await step('무엇이 어떻게', async () => { eq(본 값, 이어야 할 값, '무엇'); if (!await wait(p, 조건)) return '틀린 까닭'; }); await P.close(); }, …])
//   묶음끼리 동시에 돌리고 걸음마다 ✔·✖(V=1이면 걸린 시간도). 화면 오류가 나면 그 걸음이 실패. 끝 줄 '모두 통과 (걸음 수, 초)' 또는 '실패 n개'(종료 코드 1), 걸음이 하나도 없어도 실패. 'node 시험.js 0,2' = 그 차례의 묶음만
// look(w, 쪽, 옵션) = 쪽 하나를 열어 탈을 셈([] = 멀쩡): 화면·콘솔 오류, 저장소 안에서 못 받은 파일, 오류 상자, 빈 화면, must = 있어야 할 요소들. skip = 못 받아도 되는 주소(정규식), shot = 그림 파일
// made(저장소 = 이 저장소) = 위의 '만드는 화면'이 있는 폴더
// poke(쪽, r, q, 뺄 것) = 아무거나 하나 누르기 → 누른 것의 이름. dice(씨앗) = 늘 같은 차례의 난수(0~1)
// 명령으로: node page.js <폴더> [포트=8771] = 그 폴더를 GitHub Pages처럼(압축, 캐시 10분) 띄워 둠(손으로 열어 볼 때)
//           node page.js <안.html> <그림.png> [폭=800] = 미리보기 그림(내용 높이에 맞춰 2배로): 고를 게 있는 화면은 안을 나란히 그린 HTML을 저장소 밖에 만들어 찍어 먼저 물음(CLAUDE.md 방식). 색·여백은 그 화면의 :root 값 그대로
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), zlib = require('zlib');   // playwright·모의 서버(mock.js)는 쓸 때만 부름(서버가 없는 저장소·명령줄)
let TMP; const BUILT = {};
// 시험할 화면이 든 폴더. 지금 원본으로 한 번 만들어 두고 같이 씀
function made(root = path.join(__dirname, '..', '..')) {
  if (process.env.STOCK_DIR) return process.env.STOCK_DIR;
  if (!TMP) { TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true })); }
  const r = BUILT[root] = BUILT[root] || require('child_process').spawnSync('python3', [path.join(root, 'tools/pages/build.py'), '--out=' + TMP], { encoding: 'utf8' });
  if (r.status !== 0) { console.log('✖ 화면을 못 만듦(' + root + ') — ' + (r.stderr || r.stdout || String(r.error)).trim().slice(-600)); process.exit(1); }
  return TMP;
}
const APPS = { hh: ['https://example.test/exec', 'apps-script/home.gs'], td: ['https://td.test/exec', 'apps-todo/todos.gs'], fl: ['https://fl.test/exec', 'apps-flight/trips.gs'], st: [/^https:\/\/script\.google\.com\/macros\//, 'apps-script/signal.gs'], dc: [/^https:\/\/script\.google\.com\/macros\//, 'apps-script/Code.gs'] };   // 화면이 기억하는 이름(hh_u·hh_k …, 주식·디코더는 화면에 적힌 주소) → [시험 주소, 그 서버에만 있는 파일]
const READ = /^(homeBoot|homeTxns|homeClassify|homeFc|homeLoan|homeStock|tdBoot|nvList|todoHh|txChunks|txSearch|flightBoot|load|\?.*)$/;   // 읽기만 하는 것(주식의 GET은 '?lite'처럼 물음표 + 첫 이름)
const TYPE = { '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain' };
const nap = ms => new Promise(z => setTimeout(z, ms));

// ---------- 파일 서버 ----------
function web(root, bad, o) {
  root = path.resolve(root); o = o || {}; const st = { bad: bad || {}, n: {} };
  const isFile = f => { const s = fs.statSync(f, { throwIfNoEntry: false }); return !!s && s.isFile(); };
  const srv = http.createServer(async (q, r) => {
    let u = decodeURIComponent(q.url.split('?')[0]).slice(1); if (!u || u.endsWith('/')) u += isFile(path.join(root, u, 'index.html')) ? 'index.html' : 'index.htm';
    const f = path.join(root, u), ext = path.extname(u).toLowerCase(), n = st.n[u] = (st.n[u] || 0) + 1;
    const send = (code, type, b) => {
      const h = { 'content-type': type + (/^(text|application\/json|image\/svg)/.test(type) ? '; charset=utf-8' : '') }; if (o.cache) h['cache-control'] = 'max-age=' + o.cache;
      if (o.gzip && /^\.(html?|js|css|svg|json|txt)$/.test(ext) && /gzip/.test(q.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b); h['content-encoding'] = 'gzip'; }
      r.writeHead(code, h); r.end(b);
    };
    if (+process.env.LATE && /^\.(json|txt)$/.test(ext)) await nap(+process.env.LATE);
    let x = st.bad[u]; if (typeof x === 'function') x = await x(n, q.url);
    if (x === 0) r.destroy(); else if (typeof x === 'number') send(x, 'text/plain', 'x'); else if (x !== undefined) send(200, TYPE[ext] || 'text/html', x);
    else if (!f.startsWith(root + path.sep) || !isFile(f)) send(404, 'text/plain', ''); else send(200, TYPE[ext] || 'application/octet-stream', fs.readFileSync(f));
  });
  return new Promise(z => srv.listen(o.port || 0, '127.0.0.1', () => z(Object.assign(st, { srv, url: 'http://127.0.0.1:' + srv.address().port + '/', close: () => { srv.closeAllConnections(); srv.close(); } }))));
}
// 브라우저와 만들어 둔 화면의 서버는 한 번만 띄워 같이 씀(창마다 저장·캐시는 따로). 서버 주소가 하나라 같은 기기로 다시 여는 시험(context)에서 기기 저장이 이어짐(2026-12-23, 열 때마다 주소가 달라 기기 저장 시험이 헛돌았음)
// 브라우저는 바깥 길을 아예 막아 띄움(없는 프록시): 쪽을 닫는 순간에 나가는 요청(keepalive)은 아래 route가 못 잡아 진짜 서버로 갈 수 있었음(2026-12-23). 바깥이 필요한 것(fonts·pass)만 막지 않은 브라우저로
const CHROME = {}; let SITE;
const chrome = (out, opt) => { const o = Object.assign(out ? {} : { proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' } }, opt), k = JSON.stringify(o); return CHROME[k] = CHROME[k] || require('playwright').chromium.launch(o); }, site = () => SITE = SITE || web(made()).then(w => (w.srv.unref(), w));
const end = async code => { for (const k in CHROME) await CHROME[k].then(b => b.close()).catch(() => { }); if (code !== undefined) process.exit(code); };

// ---------- 가짜 웹 앱 ----------
// 이 저장소에 있는 서버마다 하나씩(시트·속성은 따로). sheets = {hh: {...}, td: {...}}(비우면 가계부는 loadSheets, 나머지는 빈 시트 → 탭은 서버가 만듦), opt = mock 옵션
function servers(sheets, opt) {
  const M = require('./mock'), o = {}; for (const k in APPS) { const f = path.join(__dirname, '..', '..', APPS[k][1]); if (fs.existsSync(f)) o[k] = M.server(path.dirname(f), (sheets || {})[k] || (k === 'hh' ? M.loadSheets() : {}), k === 'st' ? { MY_KEY: 'x' } : { HH_KEY: 'x' }, Object.assign({}, opt)); }
  return o;
}
// 화면이 보낸 요청 하나 → 서버의 답 글자 / 부른 함수 이름(JSON이 아닌 글 = 디코더의 판 기록)
const answer = (ctx, req) => { const raw = req.postData(); return (raw === null ? ctx.doGet({ parameter: Object.fromEntries(new URL(req.url()).searchParams) }) : ctx.doPost({ postData: { contents: raw } })).getContent(); };
const nameOf = req => { const raw = req.postData(); if (raw === null) return '?' + (new URL(req.url()).search.slice(1).split('=')[0]); try { const b = JSON.parse(raw); return b.fn || b.op || ''; } catch (e) { return '기록'; } };
// 서버 하나의 요청을 받아 옵션(fail·failFn·cut·delay·hold)대로 답함
function serve(ctx, o, say) {
  const body = (type, text) => ({ status: 200, contentType: type, headers: { 'access-control-allow-origin': '*' }, body: text });
  return async r => {
    const req = r.request(), fn = nameOf(req), drop = t => { say('(실패)' + t); return r.abort('failed'); };
    if (o.fail > 0) { o.fail--; return drop(''); }
    if (o.failFn && o.failFn[fn] > 0) { o.failFn[fn]--; return drop(fn); }
    const cut = o.cut && (o.cut[fn] || o.cut['*'] || !READ.test(fn) && o.cut.save);
    if (cut === 'cut') return drop(fn);
    if (cut > 0) { say('(실패)' + fn); return r.fulfill(Object.assign(body('text/plain', 'x'), { status: cut })); }
    if (cut === 'err') { say('(거절)' + fn); return r.fulfill(body('application/json', JSON.stringify({ ok: false, err: '시험 거절' }))); }
    if (cut && cut !== 'lost' && cut !== 'html') { say('(엉뚱한 답)' + fn); return r.fulfill(body('application/json', cut)); }
    if (cut) { say('(답 못 받음)' + fn); answer(ctx, req); return cut === 'lost' ? r.abort('failed') : r.fulfill(body('text/html', '<html><body>Sorry, unable to open the file at this time.</body></html>')); }
    say(fn); const read = READ.test(fn) && answer(ctx, req), late = (typeof o.delay === 'object' ? o.delay[fn] : o.delay) || +process.env.LATE; if (late) await nap(late); const hold = o.hold && (o.hold.then ? o.hold : o.hold[fn]); if (hold) await hold;
    return r.fulfill(body('application/json', read || answer(ctx, req))).catch(() => { });   // 그사이 쪽을 닫았으면 무시
  };
}

// ---------- 화면 열기 ----------
// 화면이 다 하고 멎었는지 밖에서 물을 수 있게(P.idle): 받는 중인 것·짧은 기다림(1.6초 아래)의 수를 세고 그린 횟수를 셈. quick이면 다시 시도 간격도 여기서 줄임
const WATCH = short => {
  const T = new Set(), set = window.setTimeout, every = window.setInterval, clear = window.clearTimeout, get = window.fetch, soon = ms => short[ms] || ms; let net = 0, drawn = 0;
  window.setInterval = (f, ms, ...a) => every(f, soon(ms), ...a);
  window.setTimeout = (f, ms, ...a) => { ms = soon(ms); const id = set(typeof f === 'function' ? (...x) => { T.delete(id); f(...x); } : f, ms, ...a); if (typeof f === 'function' && !(ms > 1600)) T.add(id); return id; };
  window.clearTimeout = id => { T.delete(id); clear(id); };
  // 받는 중 = 답의 본문까지 다 읽을 때까지(월봉 묶음 13MB는 읽는 데 0.1초를 넘김). 실패를 여기서 받아 버리지 않음: 화면이 안 잡은 실패가 화면 오류로 보이게(2026-12-23 틀리게 바꿔 보기로 찾음)
  const count = f => function (...a) { net++; return f.apply(this, a).then(v => { net--; return v; }, e => { net--; throw e; }); };
  window.fetch = count(get); for (const k of ['text', 'json', 'blob', 'arrayBuffer']) Response.prototype[k] = count(Response.prototype[k]);
  window.addEventListener('beforeunload', () => { net++; });   // 새로고침이 시작됐으면 새 화면이 올 때까지 조용한 것이 아님
  new MutationObserver(() => { drawn++; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  window.__still = () => document.readyState !== 'complete' || T.size || net ? -1 : drawn;
  window.__soon = () => T.size;   // 기다리는 짧은 일(창의 커서 옮기기 등)의 수
};
// 화면이 할 일을 다 하고 멎을 때까지 기다림
async function idleOf(p, max, busy) {
  const t = Date.now(); let last = -1, since = 0;
  for (;;) { const n = busy.n ? -1 : await p.evaluate(() => window.__still()).catch(() => -1), now = Date.now(); if (n < 0 || n !== last) { last = n; since = now; } else if (now - since >= 100) return true; if (now - t > (max || 10000)) return false; await nap(25); }
}
// 가계부: 저장마다 보이기 → 되돌리기를 미리 해 봐서 화면 자료가 처음과 같은지 봄(월말 자산 줄의 차례는 화면이 안 쓰므로 빼고)
const UNDO = () => { const real = window.saveNow; if (!real || real.w) return; const snap = () => JSON.stringify([typeof D === 'undefined' ? 0 : Object.assign({}, D, { ma: (D.ma || []).slice().sort() }), typeof TXC === 'undefined' ? 0 : TXC]), at = (a, b) => { let i = 0; while (a[i] === b[i]) i++; return a.slice(Math.max(0, i - 60), i + 40) + ' → ' + b.slice(Math.max(0, i - 60), i + 40); };
  window.saveNow = j => { if (j.show && j.undo && !j.add) { const a = snap(); j.show(); j.undo(); const b = snap(); if (a !== b) window.__undoBad('되돌리기가 처음과 다름(' + (j.fn || '') + ' ' + (j.key || '') + '): ' + at(a, b)); } return real(j); }; window.saveNow.w = 1; };
async function openPage(srv, o) {
  o = Object.assign({ page: srv.hh ? 'household' : '' }, o); const url = o.url || (await site()).url + o.page + '/index.html', own = url.slice(0, url.indexOf('/', 8) + 1);
  const c = o.context || await (await chrome(!!(o.fonts || o.pass), o.launch)).newContext(Object.assign({ viewport: { width: o.width || 393, height: o.height || 900 } }, o.ctx));
  const p = await c.newPage(), errs = [], calls = [], by = {}, miss = [], said = [], busy = { n: 0 }, ks = Object.keys(srv); p.setDefaultTimeout(15000);   // 기본 30초면 틀린 화면에서 걸음마다 오래 멈춤
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') said.push(m.text()); });
  p.on('response', r => { if (r.status() >= 400 && r.url().startsWith(own)) miss.push(r.status() + ' ' + decodeURIComponent(r.url().slice(own.length))); });
  // 창이 열리고 0.05초 뒤 커서를 옮기는 화면은 컴퓨터가 바쁠 때 적던 글이 딴 칸으로 감 → 커서가 옮겨 간 뒤에 적음(2026-12-23 smoke가 가끔 실패하던 까닭, 2026-12-26 전에 있던 값이 그대로 남는 때도 막음)
  const fill = p.fill.bind(p); p.fill = async (sel, v, q) => { await p.waitForSelector(sel, { state: 'attached' }); await p.waitForFunction(() => !window.__soon || !window.__soon(), null, { timeout: 500 }).catch(() => { }); await fill(sel, v, q); };
  const store = Object.assign({}, o.store); ks.forEach(k => { if (typeof APPS[k][0] === 'string') { store[k + '_u'] = APPS[k][0]; store[k + '_k'] = 'x'; } });
  if (Object.keys(store).length) await p.addInitScript(s => { try { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); } catch (e) { } }, store);
  if (o.now) await p.clock[o.flow ? 'setSystemTime' : 'setFixedTime'](new Date(o.now)); if (o.init) await p.addInitScript(o.init);
  await p.addInitScript(WATCH, o.quick === true ? { 1500: 20 } : o.quick || {});   // 화면 시계(clock)보다 뒤에 넣어야 먹음
  const free = u => u.href.startsWith(own) || !/^http/.test(u.protocol) || o.fonts && /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  await p.route(u => !free(u), r => o.pass && o.pass.test(r.request().url()) && r.request().method() === 'GET' ? r.continue() : r.abort());
  for (const k of ks) { by[k] = []; const go = serve(srv[k], o, s => { calls.push(s); by[k].push(s); }); await p.route(APPS[k][0], r => { busy.n++; return go(r).finally(() => { busy.n--; }); }); }
  if (o.page === 'household') { await p.exposeFunction('__undoBad', s => errs.push(s)); p.on('load', () => p.evaluate(UNDO).catch(() => { })); }
  await p.goto(url + (o.query || ''));
  return { c, p, errs, calls, by, miss, said, idle: max => idleOf(p, max, busy), close: () => o.context ? p.close() : c.close() };
}
async function look(w, u, o) {
  o = o || {}; const bad = []; let P;
  try {
    P = await openPage({}, Object.assign({ url: w.url + encodeURI(u) }, o)); await P.idle(o.max);
    const s = await P.p.evaluate(() => { const b = document.body, e = document.getElementById('scrErr'); return [b ? b.innerText.trim().length + 10 * document.querySelectorAll('img,iframe,svg,canvas').length : 0, e ? e.textContent.trim() : '']; }).catch(() => [10, '']);   // 다른 쪽으로 넘어가는 중이면 볼 것이 없음
    if (s[0] < 10) bad.push('빈 화면: 보이는 글·그림이 거의 없음'); if (s[1]) bad.push('오류 상자: ' + s[1].slice(0, 200));
    for (const m of o.must || []) if (!await P.p.waitForSelector(m, { state: 'attached', timeout: o.max || 10000 }).catch(() => 0)) bad.push('없는 요소: ' + m);
    if (o.shot) await P.p.screenshot({ path: o.shot, fullPage: !!o.full });
  } catch (e) { bad.push('열기 실패: ' + e.message.split('\n')[0]); }
  if (P) { bad.push(...P.errs.map(e => '화면 오류: ' + e.slice(0, 200)), ...P.miss.filter(m => !o.skip || !o.skip.test(m)), ...P.said.filter(t => !/net::ERR_|Failed to load resource/.test(t)).map(t => '콘솔: ' + t.slice(0, 200))); await P.close(); }   // 못 받은 것은 miss가 셈, 바깥 주소는 일부러 막음
  return [...new Set(bad)];
}

// 보이고 가려지지 않은 단추·손 모양 커서·칸·고르기 중 r번째(0~1)를 진짜 마우스로 누름(q = 그 안의 자리). 칸엔 숫자나 글을, 고르기·날짜는 다른 것을 넣음. 다른 곳으로 가는 링크·파일 고르기와 skip은 뺌
const PICK = ([r, q, skip]) => {
  const W = innerWidth, H = innerHeight, on = e => e.getBoundingClientRect(), css = getComputedStyle, mid = b => [b.left + b.width / 2, b.top + b.height / 2], seen = ([x, y]) => x >= 0 && y >= 0 && x < W && y < H, TOP = /^(BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/;
  let cover = null; for (let x = document.elementFromPoint(W / 2, H / 2); x && x !== document.body; x = x.parentElement) if (css(x).position === 'fixed') { cover = x; break; }
  const L = [...document.body.querySelectorAll('*')].filter(e => {
    if (!(TOP.test(e.tagName) || css(e).cursor === 'pointer' && css(e.parentElement).cursor !== 'pointer') || e.disabled || e.type === 'file' || skip && e.closest(skip) || e.closest('a[href]:not([href^="#"])')) return false;
    const b = on(e), c = mid(b); if (!(b.width > 0 && b.height > 0) || css(e).visibility !== 'visible') return false;
    if (seen(c)) { const h = document.elementFromPoint(...c); return h && (h === e || e.contains(h)); } return !cover || cover.contains(e);
  });
  if (!L.length) return { say: '누를 것이 없음(Esc)' };
  const e = L[Math.floor(r * L.length)], ev = t => e.dispatchEvent(new Event(t, { bubbles: true })), say = L.length + '개 중 ' + e.tagName + (e.id ? '#' + e.id : '') + ' ' + (e.textContent || e.value || '').trim().slice(0, 20), put = v => { e.focus(); e.value = v; ev('input'); ev('change'); e.blur(); return { say, done: 1 }; };
  if (!seen(mid(on(e)))) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  if (e.tagName === 'SELECT') { e.selectedIndex = Math.floor(q * e.options.length); ev('input'); ev('change'); return { say, done: 1 }; }
  if (e.type === 'date' || e.type === 'month') return put(new Date(Date.now() + Math.round(q * 800 - 400) * 864e5).toISOString().slice(0, e.type === 'date' ? 10 : 7));
  if (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|range|color)$/.test(e.type)) return put(q < .5 ? String(Math.round(q * 2e7)) : q < .8 ? '가나 <b>\'"&' : '');
  const b = on(e); return { say, at: [b.left + b.width * (.1 + q * .8), b.top + b.height / 2] };
};
const poke = async (p, r, q, skip) => { const a = await p.evaluate(PICK, [r, q, skip || '']); if (a.at) await p.mouse.click(...a.at); else if (!a.done) await p.keyboard.press('Escape'); return a.say; };
const dice = s => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;

// ---------- 걸음 ----------
const FAILS = [], wait = (p, f, a, ms) => p.waitForFunction(f, a, { timeout: ms || 6000 }).then(() => true, () => false); let DONE = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ': ' + JSON.stringify(a) + ' (이어야 할 값 ' + JSON.stringify(b) + ')'); };
// 걸음 하나를 돌려 ✔·✖로 적음(그 사이 화면 오류가 나면 실패)
const stepOf = (log, P) => async (name, fn) => {
  const n0 = P.errs.length, t = Date.now(); let r; try { r = await fn(); } catch (e) { r = String(e && e.message || e).split('\n')[0]; }
  const e = P.errs.slice(n0); if (e.length) r = '화면 오류: ' + e.join(' | '); const ok = r === undefined || r === true; DONE++; if (!ok) FAILS.push(name);
  log((ok ? '✔ ' : '✖ ') + name + (process.env.V ? ' (' + (Date.now() - t) + 'ms)' : '') + (ok ? '' : ' — ' + r));
};
function runAll(jobs) {
  const only = process.argv.slice(2).filter(a => /^\d+(,\d+)*$/.test(a)).join().split(',').filter(Boolean), t = Date.now(); if (only.length) jobs = jobs.filter((f, i) => only.includes(String(i)));
  const L = jobs.map(() => []), one = async (f, i) => { try { await f(s => L[i].push(s)); } catch (e) { FAILS.push('묶음'); L[i].push('✖ 걸음 밖에서 멈춤(화면을 못 열었거나 시험 코드 오류) — ' + String(e && e.stack || e).split('\n').filter(s => s.trim()).slice(0, 4).join(' | ')); } };   // 한 묶음이 멈춰도 나머지 결과는 보임
  return Promise.all(jobs.map(one)).then(() => { L.forEach(a => a.forEach(s => console.log(s))); if (!DONE) FAILS.push('돌린 걸음이 없음'); console.log(FAILS.length ? '실패 ' + FAILS.length + '개' : '모두 통과 (' + DONE + '걸음, ' + ((Date.now() - t) / 1000).toFixed(1) + '초)'); return end(FAILS.length ? 1 : 0); });
}
module.exports = { openPage, servers, web, made, wait, eq, stepOf, runAll, look, poke, dice, nap, end };
if (require.main === module) {
  const [a, b, w] = process.argv.slice(2), is = a && fs.statSync(a, { throwIfNoEntry: false });
  if (is && is.isDirectory()) web(a, null, { cache: 600, gzip: true, port: +b || 8771 }).then(x => console.log(path.resolve(a) + ' → http://localhost:' + x.srv.address().port + '/'));
  else if (is && b) web(path.dirname(path.resolve(a))).then(async x => { const P = await openPage({}, { url: x.url + encodeURIComponent(path.basename(a)), width: +w || 800, height: 300, ctx: { deviceScaleFactor: 2 }, fonts: true }); await P.idle(); await P.p.screenshot({ path: b, fullPage: true }); console.log('찍음 ' + b); await end(0); });
  else { console.log('쓰는 법: node page.js <폴더> [포트=8771]  또는  node page.js <안.html> <그림.png> [폭=800]'); process.exit(2); }
}
