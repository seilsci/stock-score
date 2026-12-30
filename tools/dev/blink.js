// 새로고침할 때 깜박이나: 화면(종목·매매일지 탭마다·내 일지 탭마다·백테스트)마다 새로고침하며 칠해진 화면을 모두 받아, 빈 바탕만 보인 프레임과 처음 보인 뒤 글자가 움직인 수를 셈
// 언제 썼나: 2026-12-30 사용자 "새로고침하면 깜박하고 다시 화면이 돌아옴", "주식점수 사이트 다 봐서 깜박임 없게 해줘"
// 쓰는 법: node tools/dev/blink.js [화면 이름 일부] (CPU 4배 느리게, 웹 글꼴을 진짜로 받으므로 인터넷이 있어야 함 — 그래서 push 때 훅에는 안 넣음). 서버·체결은 가짜
// 통과 기준: 마지막 줄 '깜박임 0', 종료 코드 0. ROOT=<다른 폴더>면 그 판을 잼
const path = require('path'), ROOT = path.resolve(process.env.ROOT || path.join(__dirname, '..', '..')), T = path.join(__dirname, '..', 'test'), M = require(T + '/mock'), K = require(T + '/cases/stock'), { openPage, servers, web, wait, end } = require(T + '/page');
// 지어낸 체결(미국 종목은 이름이 길어 글자 자리가 잘 보임)
const US = [['패스널', 'FAST', 50], ['버크셔 해서웨이 Class B', 'BRK-B', 500], ['에드워즈 라이프사이언시스', 'EW', 100], ['푸르덴셜 파이낸셜', 'PRU', 120]];
const BOOK = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, side: i % 7 === 6 ? 'S' : 'B', d: '2026-0' + (1 + i % 9) + '-1' + (i % 9), name: US[i % 4][0], code: US[i % 4][1], qty: 3 + i % 9, px: US[i % 4][2], cur: 'USD', fx: 1300, fee: 100, tax: 0 }));
// 화면: [이름, 쪽, 붙일 주소, 열어 둘 상태]
const VIEWS = [['종목', 'index.html', '', ''], ['매매방법', 'journal.html', '', "SUBV='how'"], ['거래내역', 'journal.html', '', "SUBV='hist'"], ['매도 내역', 'journal.html', '', "SUBV='sold'"], ['수익률', 'journal.html', '', "showPane('ret')"], ['내 구매추천', 'journal.html', '?x=1', "showPane('rec')"], ['내 매매일지', 'journal.html', '?x=1', "showPane('log')"], ['내 수익률', 'journal.html', '?x=1', "showPane('ret')"], ['백테스트', 'backtest.html', '', '']];
// 화면 안에서: 처음 보인 뒤 글자 자리가 바뀐 수(값이 바뀐 것은 빼고 같은 글이 옮겨 간 것만, 1px은 반올림이라 안 셈)
const EYE = () => {
  let first = null; window.__move = 0; const at = () => { const o = {}; document.querySelectorAll('main *,#my-dock *').forEach(e => { const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data.trim()).join(' ').trim(); if (!t) return; const r = e.getBoundingClientRect(); if (r.width && r.bottom > 0 && r.top < innerHeight) o[t] = (o[t] || '') + Math.round(r.left) + ',' + Math.round(r.top) + ' '; }); return o; };
  const look = () => { const m = document.querySelector('main'); if (m && getComputedStyle(m).visibility === 'visible') { const o = at(); if (!first) first = o; else { const g = Object.keys(first).filter(k => o[k] && (o[k].match(/-?\d+/g).length !== first[k].match(/-?\d+/g).length ? false : o[k].match(/-?\d+/g).some((v, i) => Math.abs(v - first[k].match(/-?\d+/g)[i]) > 1))); if (g.length > window.__move) { window.__move = g.length; window.__what = Math.round(performance.now()) + 'ms ' + g.slice(0, 4).map(k => k.slice(0, 14) + ' ' + first[k] + '→ ' + o[k]).join(' | '); } } } requestAnimationFrame(look); }; requestAnimationFrame(look);
};
// 화면 하나를 재기 → 어긋난 수
async function one([name, page, query, state]) {
  const o = { now: () => K.now, net: { up: 1, log: [], rate: 'wave' } }, srv = servers({ st: Object.assign(K.sheets(M), { 내일지: [['내일지', 5], [JSON.stringify({ v: 1, trades: BOOK, del: [], init: null, dep: null, cash: 3000000, start: null, sts: 5 })]] }) }, { now: o.now, spare: 990, fetch: K.fake(o) }); srv.st.updateAll();
  const w = await web(ROOT, null, { cache: 600 }), P = await openPage({ st: srv.st }, { url: w.url + page, query, now: K.now, flow: true, fonts: true, store: { jkey: 'x' }, width: 412, height: 780, ctx: { isMobile: true, hasTouch: true } }), { p } = P; await P.idle(); await p.waitForTimeout(1200);
  if (state) await p.evaluate(s => { (0, eval)(s); if (typeof SUBV !== 'undefined') lsPut({ jsub: SUBV }); if (typeof applySub === 'function') applySub(); }, state);
  await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.addInitScript(EYE); await p.reload(); await p.waitForTimeout(3500); await p.reload(); await p.waitForTimeout(2500);   // 길(route)을 풀어야 브라우저 캐시가 켜짐. 글꼴 표·조각을 적어 두게 두 번
  const c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); let blank = 0, move = 0, what = '', seen = [];
  for (let i = 0; i < 3; i++) { const F = [], on = f => { F.push([f.metadata.timestamp * 1000, f.data.length]); c.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => { }); }; c.on('Page.screencastFrame', on); await c.send('Page.startScreencast', { format: 'jpeg', quality: 40 }); await p.waitForTimeout(300); const t0 = Date.now(); await p.reload(); await p.waitForTimeout(2600); await c.send('Page.stopScreencast'); c.off('Page.screencastFrame', on); const big = Math.max(...F.map(f => f[1])), late = F.filter(f => f[0] > t0); blank += late.filter(f => f[1] < big * .35).length; seen.push(Math.round((late.find(f => f[1] >= big * .35 && f[0] > t0 + 60) || [t0])[0] - t0)); const g = await p.evaluate(() => [window.__move, window.__what]); if (g[0] > move) [move, what] = g; }
  console.log((blank || move ? '✖ ' : '✔ ') + name + ' · 빈 프레임 ' + blank + ' · 움직인 글 ' + move + ' · 새 화면 ' + seen.join('·') + 'ms' + (what ? ' · ' + what : '')); await P.close(); w.close(); return blank + move;
}
// 셋씩 동시에(더 많으면 서로 느려져 시간이 흔들림)
(async () => { const L = VIEWS.filter(v => !process.argv[2] || v[0].includes(process.argv[2])); let bad = 0; await Promise.all([0, 1, 2].map(async () => { while (L.length) bad += await one(L.shift()); })); console.log('깜박임 ' + bad); await end(bad ? 1 : 0); })();
