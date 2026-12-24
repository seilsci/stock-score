// 서버·자료 파일이 안 될 때의 주식 화면(종목·매매일지·백테스트): ① 연결 끊김 ② 서버는 적었는데 답만 못 받음 ③ 구글 오류 쪽(HTML)이 옴 ④ 자료 파일이 없거나 깨짐 ⑤ 두 기기에서 동시에
//   화면 오류가 없는지, 지난 자료·까닭·다시 불러오기 단추가 보이는지, 내 일지(?x=1)의 체결이 사라지거나 두 번 들어가거나 지운 것이 되살아나지 않는지 봄
// 언제 썼나: 2026-12-22 사용자 "두 곳에서 동시에 저장, 중간에 끊김, 구글이나 외부 사이트가 응답하지 않을 때"
// 쓰는 법: node tools/test/page_fail.js   (저장소 파일을 작은 http 서버로 열고 서버·시세는 모두 가짜 — cases/stock.js. 실제 시트·바깥에는 아무것도 안 감, 글꼴도 안 받음: 늦게 오면 높이가 달라짐)
// 통과 기준: 마지막 줄 '모두 통과', 종료 코드 0(약 20초, 묶음 여섯을 동시에). 실제 서버로 여는 점검은 tools/dev/pages.js
/* global SYNC */   // 화면 안에서 도는 함수가 쓰는 화면의 이름(파일 점검 filecheck용)
const path = require('path'), M = require('./mock'), K = require('./cases/stock'), { openPage, servers, web, wait, eq, stepOf, runAll } = require('./page'), ROOT = path.join(__dirname, '..', '..');
// 가짜 시세로 하루 갱신까지 마친 서버. o = {up: 값 곱하기, off: 안 되는 곳}
function stock(sheets) { const o = { now: () => K.now, net: { up: 1, log: [], rate: 'wave' } }, srv = servers({ st: Object.assign(K.sheets(M), sheets) }, { now: o.now, spare: 990, fetch: K.fake(o) }); srv.net = o.net; srv.st.updateAll(); return srv; }
const open = (srv, w, page, o) => openPage({ st: srv.st }, Object.assign({ url: w.url + page, now: K.now, flow: true, quick: true }, o)).then(P => { P.p.setDefaultTimeout(8000); return P; });
const T = (id, side, qty, px, o) => Object.assign({ id, d: '2026-11-0' + (id % 9 + 1), side, name: '가짜 ' + id, code: '000020', qty, px, cur: 'KRW', fx: 1, fee: 0, tax: 0 }, o);
const BOOK = () => [['내일지', 5], [JSON.stringify({ v: 1, trades: [T(1, 'B', 10, 1000)], del: [], init: null, dep: null, cash: 0, start: null, sts: 0 })]];   // 서버 '내일지' 탭: 체결 하나

async function index(log) {
  const srv = stock(), w = await web(ROOT), cut = {}, P = await open(srv, w, 'index.html', { cut }), { p, calls } = P, step = stepOf(log, P);
  const upd = () => p.$eval('#upd', e => e.textContent), rows = () => p.$$eval('#L .row', a => a.length), again = async () => { calls.length = 0; await p.reload(); }, sent = f => calls.filter(c => c.endsWith(f)).length;
  const bars = () => p.evaluate(() => (chart(DATA.rows[0]) || []).length > 24);   // 월봉이 줄에 이어졌는지
  await step('종목: 처음 열면 목록과 그래프', async () => { if (!await wait(p, () => document.querySelectorAll('#L .row').length && CH)) return '목록이 안 보임'; eq([await rows() > 0, /2026-12-22/.test(await upd()), await bars()], [true, true, true], '[목록, 기준일, 고른 종목의 그래프 자료]'); });
  await step('종목: 그래프를 못 받으면 저장해 둔 그래프로', async () => { cut['?ch'] = 'cut'; await again(); if (!await wait(p, () => document.querySelectorAll('#L .row').length)) return '목록이 안 보임'; await P.idle(); eq([await bars(), await p.evaluate(() => !!explain(DATA.rows[0]))], [true, true], '[그래프 자료, 점수 풀이]'); delete cut['?ch']; });
  for (const [how, asks] of [['cut', 3], ['html', 3], ['{}', 1], ['null', 1]]) await step('종목: 목록이 ' + how + ' → ' + (asks > 1 ? '세 번 묻고 ' : '') + '지난 목록 그대로', async () => { const n = await rows(); cut['?lite'] = how; await again(); if (!await wait(p, () => /새로고침 실패, 지난 데이터/.test(document.getElementById('upd').textContent))) return '알림: ' + await upd(); eq([await rows(), sent('?lite')], [n, asks], '[목록 줄, 물은 수]'); delete cut['?lite']; });
  await step('종목: 지난 자료도 없으면 까닭과 다시 불러오기 단추', async () => { await p.evaluate(() => localStorage.clear()); cut['*'] = 'html'; await again(); if (!await wait(p, () => document.querySelector('#L .msg button'))) return '단추가 없음: ' + await p.$eval('#L', e => e.textContent); const t = await p.$eval('#L', e => e.textContent); if (!/원인: ./.test(t)) return '까닭이 없음: ' + t; delete cut['*'];
    calls.length = 0; await p.click('#L .msg button'); if (!await wait(p, () => document.querySelectorAll('#L .row').length)) return '다시 불러오기를 눌러도 안 나옴'; });
  await step('종목: 그래프만 못 받아도 목록·점수 창은 열림', async () => { await p.evaluate(() => localStorage.clear()); cut['?ch'] = 'cut'; await again(); if (!await wait(p, () => document.querySelectorAll('#L .row').length)) return '목록이 안 보임'; await p.click('#L .score'); eq(await p.$eval('#sc-modal', e => e.classList.contains('open')), true, '점수 창'); if (!await wait(p, () => !/받는 중/.test(document.getElementById('sc-body').textContent), null, 9000)) return '받는 중에서 안 끝남'; await p.evaluate(() => document.getElementById('sc-modal').classList.remove('open')); delete cut['?ch']; });
  await step('종목: 기기에 남은 자료가 깨져 있어도 열림', async () => { for (const [a, b] of [['{깨짐', '['], ['{"rows":[{}],"updated":{}}', '{"charts":null}'], ['null', 'null']]) { await p.evaluate(([a, b]) => { localStorage.setItem('dataLite', a); localStorage.setItem('dataCh', b); localStorage.setItem('dataChU', 'x'); }, [a, b]); await again(); if (!await wait(p, () => document.querySelectorAll('#L .row').length > 1 && CH)) return a + ' 때 목록이 안 나옴'; } });
  await step('종목: 빈칸이 많은 줄·후보가 없는 날', async () => { const S = srv.st.__sheets, keep = S.한국; S.한국 = keep.slice(0, 1).concat([['KOSPI', '000001', '빈 종목', '', '', '', '', '', '', '', '매도', '', '', '', '', '', '', '', '', '', '', '']]); srv.st.siteDrop_(); await again(); await P.idle(); await p.click('.seg button[data-s="매도"]'); await p.click('.seg button[data-s="익절"]'); await p.click('.seg button[data-s="매수"]'); eq([await rows(), await p.$$eval('#L .msg', a => a.length)], [0, 1], '[줄, 없다는 글]'); S.한국 = keep; srv.st.siteDrop_(); });
  await step('종목: 점수 모델·장부 숫자 파일이 없거나 깨져도 열림', async () => { w.bad = { 'tools/learn/result/weights.json': 404, 'tools/learn/result/site_stats.json': '<html>' }; await again(); if (!await wait(p, () => document.querySelectorAll('#L .row').length > 1)) return '목록이 안 나옴'; await p.click('#L .score'); if (!await wait(p, () => /불러오지 못했어요/.test(document.getElementById('sc-body').textContent))) return '점수 창: ' + await p.$eval('#sc-body', e => e.textContent); w.bad = {}; });
  await step('종목: 자료를 종목마다 잘라 쓰기·숫자 글자가 통째로 풀 때·브라우저 방식과 같음', async () => eq(await p.evaluate(() => {
    const bad = [], all = o => o && Object.keys(o).reduce((z, k) => (z[k] = cutGet(o, k), z), {}), same = (t, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(t + ' → ' + JSON.stringify(a)); };
    [['{"가":[[1,2],[3]],"b":[],"c":[[4]]}', ']]'], ['{}', ']]'], ['{"a":[1,-2],"b":[],"c":[3]}', ']']].forEach(([t, e]) => same(t, all(cutMap(t, 1, e)), JSON.parse(t)));
    ['{"a":[[1]', '{"a":[[1]]', '{"a":1}', '{"a":[[1]],', '{"a\\"b":[[1]]}', '<html>', ''].forEach(t => same('깨진 글 ' + t, cutMap(t, 1, ']]'), null));
    same('못 푸는 조각', cutGet({ a: '[[1,]]' }, 'a'), null); same('저장분 되읽기', all(chOf(JSON.stringify({ updated: { KR: 1 }, charts: { 'KR|1': [[1, 2]] } })).charts), { 'KR|1': [[1, 2]] });
    for (let i = 1, x = 7; i < 4000; i++) { x = x * 16807 % 2147483647; const v = (x / 2147483647 - .5) * Math.pow(10, i % 9), d = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n = Math.round(v * 10) || 0; if (usd2(v) !== d || pgNum(n) !== n.toLocaleString()) { bad.push(v + ' → ' + usd2(v) + ' · ' + pgNum(n)); break; } }
    [1.005, 2.675, 0, .005, 999.995].forEach(v => same('달러 ' + v, usd2(v), v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))); return bad; }), [], '다른 것'));
  w.close(); await P.close();
}
async function book(log) {   // 매매일지(모두 보는 화면)
  const srv = stock(), w = await web(ROOT), cut = {}, P = await open(srv, w, 'journal.html', { cut }), { p, calls } = P, step = stepOf(log, P), main = () => p.$eval('main', e => e.innerText), again = async () => { calls.length = 0; await p.reload(); };
  const drawn = () => wait(p, () => document.querySelector('.tk') && typeof LED !== 'undefined' && LED, null, 9000);
  await step('매매일지: 처음 열기', async () => { if (!await drawn()) return '장부가 안 그려짐'; });
  for (const f of ['ledger.json', 'trades.json']) await step('매매일지: ' + f + '을 못 받으면 까닭과 단추, 다음엔 열림', async () => { w.bad = { ['tools/learn/result/' + f]: 503 }; await again(); if (!await wait(p, () => /불러오지 못했어요/.test(document.querySelector('main').innerText), null, 9000)) return '알림이 없음: ' + (await main()).slice(0, 160); const t = await main(); if (!t.includes(f)) return '까닭에 파일 이름이 없음: ' + t.slice(0, 200); w.bad = {}; await p.click('main button'); if (!await drawn()) return '다시 불러오기를 눌러도 안 나옴'; });
  await step('매매일지: 곁 자료(배당·지수·점수 모델)가 없거나 깨져도 열림', async () => { for (const x of [404, '<html>', '{"a":']) { w.bad = Object.fromEntries(['divs', 'bench', 'weights'].map(f => ['tools/learn/result/' + f + '.json', x])); await again(); if (!await drawn()) return x + ' 때 안 열림'; await P.idle(); } w.bad = {}; });
  await step('매매일지: 점수 모델이 늦게 오면 그때 점수가 나옴', async () => { const f = async r => { await new Promise(z => setTimeout(z, 900)); await r.continue(); }, sc = () => p.$$eval('.h-sc', a => a.filter(e => /\d점/.test(e.textContent)).length); await p.route(/weights\.json/, f); await again(); await drawn(); const a = await sc(); if (!await wait(p, () => [...document.querySelectorAll('.h-sc')].some(e => /\d점/.test(e.textContent)), null, 4000)) return '점수가 안 나옴'; eq(a, 0, '오기 전 점수 줄'); await p.unroute(/weights\.json/, f); });
  await step('매매일지: 월봉 묶음의 꼴이 달라도(빈칸) 통째로 풀어 씀', async () => { w.bad = { 'tools/learn/result/bars.json': '{ "_s": 6, "가짜": [202611, 1, 2, 3, 4, 5] }' }; await again(); await drawn(); if (!await wait(p, () => BARS && BARS['가짜'], null, 4000)) return '묶음을 못 풂'; eq(await p.evaluate(() => [BARS._s, barsFor('가짜').yms.length]), [6, 1], '[꼴, 달 수]'); w.bad = {}; });
  await step('매매일지: 월봉이 한꺼번에 오면 보유 목록은 한 번만 다시 그림', async () => { await again(); await drawn(); await P.idle(); const c = await p.evaluate(() => { const f = renderHoldings; window.__n = 0; window.__was = document.getElementById('hold-list').innerText; renderHoldings = o => { window.__n++; return f(o); }; BARS = BARS_P = null; BARS_U = {}; HMA_TRY = {}; f(); return document.querySelectorAll('.h-row').length; });
    await P.idle(); eq([c > 3].concat(await p.evaluate(() => [window.__n, document.getElementById('hold-list').innerText === window.__was])), [true, 1, true], '[보유 4종목 이상, 다시 그린 번 수, 처음과 같은 글]'); });
  await step('매매일지: 한국 날짜의 달·수량 글자·겹치는 카드만 벌리기', async () => eq(await p.evaluate(() => {
    const bad = [], real = Date.now; [[Date.UTC(2026, 11, 31, 14, 59, 59), 202612], [Date.UTC(2026, 11, 31, 15), 202701]].forEach(([t, ym]) => { Date.now = () => t; if (myThisYm() !== ym) bad.push(ym + '이 아님 ' + myThisYm()); }); Date.now = real;
    [0, 1, 10, 100, 1200, 1.5, 2.1234, 1234.505, .004, -3.1].forEach(v => { const w = v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '주'; if (qtyS(v) !== w) bad.push(v + ' → ' + qtyS(v)); });
    tightenCards(document.getElementById('pane-log')); const cards = [...document.querySelectorAll('#pane-log .lr.buy,#pane-log .lr.sell,#pane-log .lr.div')].filter(c => c.querySelector('.lr-d') && c.querySelector('.lr-a .lr-b') && c.offsetParent), was = cards.map(c => c.classList.contains('tight'));
    cards.forEach((c, i) => { c.classList.add('tight'); const b = c.querySelector('.lr-a .lr-b').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(c.querySelector('.lr-d')); const hit = [...g.getClientRects()].some(r => r.width > 0 && r.right > b.left - 4 && r.left < b.right && r.bottom > b.top && r.top < b.bottom); if (hit === was[i]) bad.push(i + '번째 카드 ' + (hit ? '겹침' : '벌어짐')); c.classList.toggle('tight', !hit); });
    const t = was.filter(x => x).length; if (!t || t === was.length) bad.push('붙은 카드 ' + t + '/' + was.length + ' — 두 가지가 다 있어야 시험이 됨');
    if (cards.length < 3) bad.push('카드가 적음 ' + cards.length); return bad; }), [], '다른 것'));
  // 2026-12-23 사용자 "꺾은선 3개다 마우스 올리면 회색 음영처리 안됨 수치만 나옴": 월별(rc)·누적(cc)·연도별(yc)이 공통 pgChart를 맞게 부르는지. 고른 칸의 글에 적힌 달·해로 가야 함
  await step('매매일지: 수익률 그래프 셋에 올리면 회색 띠와 값, 누르면 그 달·해로', async () => {
    await p.click('.ntab[data-p="ret"]');
    for (const id of ['rc', 'cc', 'yc']) {
      await P.idle(); const el = await p.$('#' + id); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(), got = [];
      for (const f of [.75, .5, .25]) { await p.mouse.move(b.x + b.width * f, b.y + 60); got.push(await p.evaluate(id => { const c = document.getElementById(id), k = c.nextElementSibling, q = k.getBoundingClientRect(), z = c.getBoundingClientRect(), x = c._pgc.box; return [k.className === 'pgband' && k.style.display !== 'none' && q.width > 4 && q.left > z.left - 1 && q.right < z.right + 1 ? Math.round(q.left) : '', x.style.display === 'none' ? '' : x.innerText.split('\n')[0]]; }, id)); }
      if (got.some(g => !g[0] || !g[1]) || new Set(got.map(g => g[0])).size < 3 || new Set(got.map(g => g[1])).size < 3) return id + ' [띠 자리, 값]: ' + got.join(' / ');
      const want = got[2][1].match(/^(\d{4})년(?: (\d+)월)?/); await p.mouse.down(); await p.mouse.up(); await P.idle(); const ym = await p.evaluate(() => String(SEL_YM)); if (!ym.startsWith(want[1] + (want[2] || '').padStart(want[2] ? 2 : 0, '0'))) return id + '에서 ' + got[2][1] + '을 눌렀는데 ' + ym;
    }
  });
  w.close(); await P.close();
}
async function plan(log) {   // 매매일지의 다음 달 예정
  const srv = stock(), w = await web(ROOT), cut = {}, failFn = {}, P = await open(srv, w, 'journal.html', { cut, failFn }), { p, calls } = P, step = stepOf(log, P), main = () => p.$eval('main', e => e.innerText);
  const show = async () => { calls.length = 0; await p.reload(); await P.idle(); await p.evaluate(() => { SEL_YM = PLAN_YM; renderAll(); }); return wait(p, () => PLAN || PLAN_ERR, null, 9000); }, why = async () => /예정 주문을 만들지 못했어요/.test(await main()) ? undefined : '까닭이 안 보임';
  await step('예정: 계산해서 보임', async () => { if (!await show()) return '계산이 안 끝남'; eq(await p.evaluate(() => [!!PLAN, PLAN_ERR]), [true, null], '[계산, 오류]'); });
  await step('예정: 자료를 두 번 못 받아도 다시 물어 나옴', async () => { failFn['?'] = 2; if (!await show()) return '계산이 안 끝남'; eq([await p.evaluate(() => PLAN_ERR), failFn['?']], [null, 0], '[오류, 남은 끊김]'); });
  await step('예정: 끝내 못 받으면 까닭(세 번만 물음)', async () => { cut['?'] = 'html'; if (!await show()) return '계산 중에서 안 끝남'; await P.idle(); delete cut['?']; eq(calls.filter(c => c.endsWith(')?')).length, 3, '물은 수'); return why(); });
  await step('예정: 월봉·비용 파일이 없으면 까닭', async () => { w.bad = { 'tools/learn/result/bars.json': 404, 'tools/learn/costs.json': '<html>' }; if (!await show()) return '계산 중에서 안 끝남'; w.bad = {}; return why(); });
  w.close(); await P.close();
}
async function mine(log) {   // 내 일지(?x=1): 두 기기 + 서버
  const srv = stock({ 내일지: BOOK() }), w = await web(ROOT), cut = {};
  const init = `if(location.search.includes('x=1')&&localStorage.getItem('jkey')===null)localStorage.setItem('jkey','x');`;
  const A = await open(srv, w, 'journal.html', { cut, query: '?x=1', init }), { p } = A, step = stepOf(log, A), B = await open(srv, w, 'journal.html', { query: '?x=1', init }), q = B.p;
  [p, q].forEach(x => x.on('dialog', d => d.accept().catch(() => { })));
  const saved = () => { const r = JSON.parse(srv.st.doPost({ postData: { contents: JSON.stringify({ k: 'x', op: 'load' }) } }).getContent()); return r.data; }, ids = () => saved().trades.map(t => t.id).sort(), msg = x => x.$eval('#my-sync-t', e => e.textContent);
  const ready = x => wait(x, () => typeof MY !== 'undefined' && /동기화됨/.test(document.getElementById('my-sync-t').textContent) && document.querySelector('.tk'), null, 12000), here = x => x.evaluate(() => MY.map(t => t.id).sort());
  const synced = x => wait(x, () => /동기화됨/.test(document.getElementById('my-sync-t').textContent) && !SYNC.wait, null, 5000), pull = async x => { await x.evaluate(() => { syncMsg('…'); return syncPull(); }); };
  const add = (x, n, f) => x.evaluate(([n, f]) => { const $ = i => document.getElementById(i); $('my-d').value = '2026-11-20'; $('my-n').value = n; $('my-k').value = '000020'; $('my-q').value = f && f.q !== undefined ? f.q : '3'; $('my-p').value = f && f.p !== undefined ? f.p : '1000'; if (f && f.d !== undefined) $('my-d').value = f.d; syncMsg('…'); $('my-add').click(); return $('my-msg').textContent; }, [n, f]);
  const alarm = () => p.$eval('#my-stop', e => e.offsetHeight ? e.innerText : '');   // 맨 위에 보이는 멈춤 알림(안 보이면 '')
  const names = () => saved().trades.map(t => t.name).sort(), del = (x, n) => x.evaluate(n => { const t = MY.find(z => z.name === n); syncMsg('…'); document.querySelector('[data-del="' + t.id + '"]').click(); }, n);
  await step('내 일지: 두 기기에서 같은 체결이 보임', async () => { if (!await ready(p) || !await ready(q)) return '동기화가 안 끝남: ' + await msg(p); eq([await here(p), await here(q)], [[1], [1]], '[이 기기, 다른 기기]'); });
  await step('내 일지: 넣으면 서버에 한 번', async () => { await add(p, '첫째'); if (!await synced(p)) return await msg(p); eq(names(), ['가짜 1', '첫째'], '서버'); });
  await step('내 일지: 빈 값·0·음수·글자는 안 받음', async () => { const bad = []; for (const f of [{ q: '' }, { q: '0' }, { q: '-3' }, { p: '' }, { p: '0' }, { d: '' }]) if (!await add(p, '이상한 값', f)) bad.push(JSON.stringify(f)); if (!await add(p, '')) { const k = await p.evaluate(() => { const $ = i => document.getElementById(i); $('my-k').value = ''; $('my-n').value = ''; $('my-add').click(); return $('my-msg').textContent; }); if (!k) bad.push('이름·코드 없음'); } eq(bad, [], '그냥 받은 값'); await A.idle(); });
  for (const how of ['cut', 'html', 'lost', 'err']) await step('내 일지: 저장이 ' + how + ' → 이 기기에 남고, 돌아오면 서버에 한 줄', async () => {
    cut.save = how; await add(p, '끊김 ' + how); if (!await wait(p, () => /실패/.test(document.getElementById('my-sync-t').textContent), null, 6000)) return '알림: ' + await msg(p); eq(await p.evaluate(n => [MY, JSON.parse(localStorage.getItem('jmy'))].map(a => a.filter(t => t.name === n).length), '끊김 ' + how), [1, 1], '이 기기 [화면, 저장본]'); delete cut.save;
    await pull(p); if (!await synced(p)) return await msg(p); eq(names().filter(n => n === '끊김 ' + how).length, 1, '서버'); });
  await step('내 일지: 받기가 끊기면 이 기기 것 그대로', async () => { const n = (await here(p)).length; for (const how of ['cut', 'html', 'err']) { cut.load = how; await pull(p); if (!/실패/.test(await msg(p))) return how + ' 알림: ' + await msg(p); eq((await here(p)).length, n, how + ' 뒤 체결 수'); } delete cut.load; await pull(p); });
  await step('내 일지: 두 기기가 동시에 넣어도 둘 다 남음', async () => { await pull(q); await Promise.all([add(p, '가에서'), add(q, '나에서')]); if (!await synced(p) || !await synced(q)) return await msg(p) + ' / ' + await msg(q); const both = w => { const N = names(); eq(['가에서', '나에서'].map(t => N.filter(n => n === t).length), [1, 1], w); }; both('두 저장이 끝난 때 서버'); await pull(p); await pull(q); both('서버'); eq(await here(p), await here(q), '두 기기'); });
  await step('내 일지: 지운 체결은 다른 기기가 와도 안 되살아남', async () => { await del(p, '가에서'); if (!await synced(p)) return await msg(p); await pull(q); await pull(p); eq([names().includes('가에서'), (await q.evaluate(() => MY.map(t => t.name))).includes('가에서')], [false, false], '[서버, 다른 기기]'); });
  await step('내 일지: 끊긴 채 지워도 돌아오면 지워짐', async () => { cut.save = 'cut'; await del(p, '나에서'); await wait(p, () => /실패/.test(document.getElementById('my-sync-t').textContent)); delete cut.save; await pull(q); await pull(p); await pull(q); eq([names().includes('나에서'), (await q.evaluate(() => MY.map(t => t.name))).includes('나에서')], [false, false], '[서버, 다른 기기]'); });
  const paste = t => p.evaluate(t => { document.querySelector('.my-bk').open = true; document.getElementById('my-bk-t').value = t; }, t);
  await step('내 일지: 불러오기(덮어쓰기)로 바꾼 체결은 다른 기기가 와도 그대로', async () => { await paste(JSON.stringify([T(900, 'B', 5, 2000)])); await p.evaluate(() => { syncMsg('…'); document.getElementById('my-imp').click(); }); if (!await synced(p)) return await msg(p); await pull(q); await pull(p); eq([ids(), await here(p), await here(q)], [[900], [900], [900]], '[서버, 이 기기, 다른 기기]'); });
  await step('내 일지: 합치기는 없는 것만 더하고, 지웠던 글을 다시 불러오면 돌아옴', async () => { await paste(JSON.stringify([T(900, 'B', 5, 2000), T(901, 'B', 7, 2100)])); await p.evaluate(() => { syncMsg('…'); document.getElementById('my-imp2').click(); }); if (!await synced(p)) return await msg(p); eq(ids(), [900, 901], '합친 뒤 서버');
    await paste(JSON.stringify([T(900, 'B', 5, 2000)])); await p.evaluate(() => { syncMsg('…'); document.getElementById('my-imp').click(); }); if (!await synced(p)) return await msg(p); await pull(q); eq([ids(), await here(q)], [[900], [900]], '덮어쓴 뒤 [서버, 다른 기기]'); });
  await step('내 일지: 이상한 글은 불러오지 않음', async () => { for (const t of ['', '{', '{"a":1}', '안녕', 'null', '3', '[null]', '[1,2]', '[{"a":1}]']) { await paste(t); await p.evaluate(() => { document.getElementById('my-imp').click(); document.getElementById('my-imp2').click(); }); } eq(await here(p), [900], '이 기기'); });
  await step('내 일지: 시트의 글이 깨졌거나 비었으면 멈추고 알림(시트도 이 기기도 그대로), 되돌리면 이어짐', async () => { const S = srv.st.__sheets, good = S.내일지, bad = [];
    for (const rows of [[good[0], ['{깨짐']], [good[0], [good[1][0].slice(0, 40)]], [good[0], [5]], [good[0]], [good[0], ['메모'], good[1]]]) { S.내일지 = rows; const was = JSON.stringify(rows), stop = async t => { const m = await alarm(); if (!/동기화 멈춤/.test(await msg(p)) || !/멈췄어요.*덮어쓰지 않았고/.test(m) || JSON.stringify(S.내일지) !== was) bad.push([t, was.slice(0, 60), m]); };
      await pull(p); await stop('열 때'); if (rows.length > 1) continue;   // 넣고 지우기는 빈 시트일 때 한 번만(0.7초씩 기다림)
      await add(p, '멈춘 때'); await wait(p, () => /멈춤/.test(document.getElementById('my-sync-t').textContent)); await stop('넣을 때'); if ((await here(p)).length !== 2) bad.push('이 기기 체결 수'); await del(p, '멈춘 때'); await wait(p, () => /멈춤/.test(document.getElementById('my-sync-t').textContent)); }
    eq(bad, [], '안 멈춘 때'); S.내일지 = good; await pull(p); if (!await synced(p)) return await msg(p); eq([ids(), await here(p), await alarm()], [[900], [900], ''], '되돌린 뒤 [서버, 이 기기, 맨 위 알림]'); });
  await step('내 일지: 시트를 옛 판으로 되돌려도 그 체결과 이 기기 것이 다 남음', async () => { const S = srv.st.__sheets, old = T(902, 'B', 2, 1500); S.내일지 = [[S.내일지[0][0], 7], [JSON.stringify({ v: 1, trades: [old], del: [], init: null, dep: null, cash: 0, start: null, sts: 0 })]]; await add(p, '되돌린 뒤'); if (!await synced(p)) return await msg(p); eq(names(), ['가짜 900', '가짜 902', '되돌린 뒤'].sort(), '서버');
    await del(p, '되돌린 뒤'); await synced(p); await del(p, '가짜 902'); await synced(p); await A.idle(); eq([ids(), await here(p)], [[900], [900]], '지운 뒤 [서버, 이 기기]'); });
  await step('내 일지: 키가 다르면 알리고 이 기기 것은 그대로', async () => { await p.evaluate(() => { SYNC.key = '틀림'; }); await pull(p); const m = await msg(p); await p.evaluate(() => { SYNC.key = 'x'; }); eq([/키가 달라요/.test(m), await here(p)], [true, [900]], '[알림, 체결]'); });
  await step('내 일지: 시세·후보를 못 받아도 보유가 보임', async () => { for (const k of ['?live', '?px', '?hold', '?', '?pre', '?flow']) cut[k] = 'html'; await p.evaluate(() => localStorage.setItem('jpre', '1')); await p.reload(); if (!await ready(p)) return await msg(p); await A.idle(); if (!/가짜 900/.test(await p.$eval('#my-hold', e => e.innerText))) return '보유가 안 보임'; for (const k in cut) delete cut[k]; await p.evaluate(() => localStorage.removeItem('jpre')); });
  if (B.errs.length) log('✖ 다른 기기의 화면 오류 — ' + B.errs.join(' | '));
  w.close(); await A.close(); await B.close();
}
async function worn(log) {   // 내 일지: 기기에 남은 자료가 깨짐(하나씩 따로 연 기기와 서버에서 동시에)
  const w = await web(ROOT);
  await Promise.all([['jmy', '{깨짐'], ['jmy', '{"a":1}'], ['jmydel', '{깨짐'], ['jmycash', '글자'], ['jmybars', '['], ['jrev', 'x'], ['jsts', 'x']].map(async ([k, v]) => {
    const P = await open(stock({ 내일지: BOOK() }), w, 'journal.html', { query: '?x=1', store: { jkey: 'x', [k]: v } }), { p } = P;
    await stepOf(log, P)('내 일지: 기기에 남은 ' + k + '=' + v + '이 깨져 있어도 서버 것으로 열림', async () => { if (!await wait(p, () => typeof MY !== 'undefined' && /동기화됨/.test(document.getElementById('my-sync-t').textContent) && document.querySelector('.tk'), null, 12000)) return await p.$eval('#my-sync-t', e => e.textContent); eq(await p.evaluate(() => MY.map(t => t.id)), [1], '체결'); });
    await P.close();
  })); w.close();
}
async function test(log) {   // now: 0 = 가짜 시계 안 씀(가짜 시계에서는 '새로 연 것인지'를 못 물어봄)
  const w = await web(ROOT), srv = stock(), P = await open(srv, w, 'backtest.html', { now: 0 }), { p } = P, step = stepOf(log, P);
  await step('백테스트: 장부 숫자 파일이 없거나 깨져도 적힌 값 그대로', async () => { const get = () => p.$$eval('[data-st]', a => a.map(e => e.textContent)), a = await get(); if (!a.length || a.some(t => !t.trim())) return '빈 값이 있음'; for (const x of [404, 0, '<html>', '{}', '{"text":{},"num":{},"oy":[1]}']) { w.bad = { 'tools/learn/result/site_stats.json': x }; await p.reload(); await P.idle(); const b = await get(); eq([b.length, b.some(t => !t.trim())], [a.length, false], x + ' 때 [칸 수, 빈 값]'); } });
  await step('백테스트: 첫 그림 뒤로 미룬 자리 잡기는 바로 풀리고 높이도 그대로', async () => { const url = p.url(); w.bad = {}; await p.addInitScript(() => { new MutationObserver(() => { if (document.documentElement.classList.contains('cv')) window.__cv = 1; }).observe(document, { attributes: true, subtree: true }); }); await p.goto('about:blank'); await p.goto(url);
    if (!await wait(p, () => !document.documentElement.classList.contains('cv'), null, 4000)) return '표시가 안 풀림'; const h = () => p.evaluate(() => [window.__cv || 0, document.documentElement.scrollHeight]), a = await h(); await p.addStyleTag({ content: '*{content-visibility:visible!important}' }); eq(a, [1, (await h())[1]], '[미뤘나, 높이]');
    await p.reload(); eq((await h())[0], 0, '새로고침 때 미룸(보던 자리를 맞춰야 해서 안 함)'); });
  w.close(); await P.close();
}
runAll([index, book, plan, mine, worn, test]);
