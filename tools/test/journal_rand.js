// 내 일지(journal.html?x=1) 무작위 시험(진짜 브라우저): 두 기기에서 체결 넣기·지우기·내 현금·새로고침을 아무 순서로 겹쳐 하면서 답 끊김·못 보냄·거절·늦은 답을 섞고, 한 묶음마다 두 기기와 시트가 따로 셈한 답과 같은지 봄
// 언제 썼나: 2026-12-29 가계부·할 일 화면의 무작위 시험에 이어(사용자 "다해"). 내 일지의 동기화(syncPull·syncPush·mergeState)나 서버 journal.gs를 고친 뒤
// 쓰는 법: node tools/test/journal_rand.js [시드 수] [첫 시드] · V=1·EACH=1·ROUNDS는 rand_run.js 머리(원본 household-ledger)
// 보는 것: 넣은 체결은 모두 한 번씩 남고 지운 것은 되살아나지 않음, 내 현금은 나중에 바꾼 쪽, 화면 오류 0
// 통과 기준: 마지막 줄 '모두 통과'(종료 코드 0). 돌린 시드는 household-ledger notes/23에 적음
/* global MY, SYNC, MYCASH, syncPull */
const path = require('path'), M = require('./mock'), K = require('./cases/stock'), { openPage, servers, web, wait, nap } = require('./page'), { rng, faults, slow, main, ROUNDS, V } = require('./rand_run');
const ROOT = path.join(__dirname, '..', '..'), READS = /^(load|\?.*)$/;
// 가짜 시세로 하루 갱신까지 마친 서버. 내 일지에는 체결 둘
function stock() {
  const T = (id, name) => ({ id, d: '2026-11-0' + id, side: 'B', name, code: '000020', qty: 10, px: 1000, cur: 'KRW', fx: 1, fee: 0, tax: 0 }), my = { v: 1, trades: [T(1, '처음 1'), T(2, '처음 2')], del: [], init: null, dep: null, cash: 0, start: null, sts: 0 };
  const o = { now: () => K.now, net: { up: 1, log: [], rate: 'wave' } }, srv = servers({ st: Object.assign(K.sheets(M), { 내일지: [['내일지', 5], [JSON.stringify(my)]] }) }, { now: o.now, spare: 990, fetch: K.fake(o) }); srv.net = o.net; srv.st.updateAll(); return srv;
}
// 화면에서 하는 일(쪽 안에서 돎): 넣기 · 지우기 · 내 현금. 한 일의 이름을 돌려줌(지운 것이면 그 체결 이름)
const ACT = ([w, name, x]) => {
  const $ = i => document.getElementById(i), put = (i, v) => { $(i).value = v; };
  if (w === '넣기') { put('my-d', '2026-11-20'); put('my-n', name); put('my-k', '000020'); put('my-q', '3'); put('my-p', '1000'); $('my-add').click(); return $('my-msg').textContent ? '' : name; }
  if (w === '지우기') { const t = MY[Math.floor(x * MY.length)], b = t && document.querySelector('[data-del="' + t.id + '"]'); if (!b) return ''; b.click(); return MY.some(z => z.id === t.id) ? '' : t.name; }
  put('my-cash', Math.floor(x * 900) + 1); $('my-cash').dispatchEvent(new Event('change', { bubbles: true })); return String(MYCASH);
};
async function run(seed, did, bad) {
  const r = rng(seed * 104729), pick = L => L[Math.floor(r() * L.length)], fault = faults(READS), srv = stock(), w = await web(ROOT), say = s => { did.push(s); if (V) console.log('  ' + s); };
  const init = "window.confirm=function(){return true;};if(localStorage.getItem('jkey')===null)localStorage.setItem('jkey','x');", open = i => openPage({ st: srv.st }, { url: w.url + 'journal.html', query: '?x=1', now: K.now, flow: true, quick: { 1500: 20, 700: 40 }, init, cut: fault.cut, delay: slow(rng(seed * 7919 + i)) });
  const D = await Promise.all([open(1), open(2)]), want = new Set(['처음 1', '처음 2']); let cash = 0;
  const still = P => P.idle(10000).then(ok => { if (!ok) bad.push('10초가 지나도 멎지 않음'); }), sheet = () => JSON.parse(srv.st.doPost({ postData: { contents: JSON.stringify({ k: 'x', op: 'load' }) } }).getContent()).data;
  const same = (what, L, c) => { const a = L.slice().sort(), b = [...want].sort(); if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what + ' 체결: ' + a.filter(x => !b.includes(x)).join(',') + ' 더 있음 / ' + b.filter(x => !a.includes(x)).join(',') + ' 없음 / 두 번 ' + a.filter((x, i) => a.indexOf(x) !== i).join(',')); if (c !== cash) bad.push(what + ' 현금 ' + c + ' ≠ ' + cash); };
  try {
    for (const P of D) if (!await wait(P.p, () => typeof MY !== 'undefined' && /동기화됨/.test(document.getElementById('my-sync-t').textContent) && document.querySelector('.tk'), null, 15000)) throw new Error('처음 동기화가 안 끝남');
    for (let i = 0; i < ROUNDS && !bad.length; i++) {
      let cutAny = false; for (let k = 0, n = 2 + Math.floor(r() * 5); k < n; k++) {
        const j = r() < .5 ? 0 : 1, P = D[j], what = pick(['넣기', '넣기', '넣기', '지우기', '지우기', '내 현금', '새로고침', '받기']); fault.how = pick(['lost', 'lost', 'cut', 'err']); fault.n = i % 2 && r() < .6 ? 1 : 0; cutAny = cutAny || !!fault.n; let s = '';
        if (what === '새로고침') { await still(P); await P.p.reload(); await P.p.waitForFunction(() => typeof MY !== 'undefined' && document.querySelector('.tk')); } else if (what === '받기') await P.p.evaluate(() => { syncPull(); });
        else { s = await P.p.evaluate(ACT, [what, '체결 ' + i + '-' + k, r()]); if (s && what === '넣기') want.add(s); if (s && what === '지우기') want.delete(s); if (s && what === '내 현금') cash = +s; }
        say('기기 ' + (j + 1) + ' ' + what + ' ' + s + (fault.n ? ' [' + fault.how + ']' : '')); if (r() < .4) await still(P); else await nap(r() * 150);
      }
      fault.n = 0; if (!cutAny) { for (const P of D) await still(P); const S0 = sheet(); same((i + 1) + '번째 묶음 다시 받기 전 시트', S0.trades.map(t => t.name), S0.cash); }   // 어긋난 저장이 없었으면 다시 받기 전에도 시트에 다 있어야 함(다른 기기 것을 덮지 않음)
      for (let t = 0; t < 2; t++) for (const P of D) { await still(P); await P.p.evaluate(() => syncPull()); await still(P); }
      const S = sheet(), G = await Promise.all(D.map(P => P.p.evaluate(() => [MY.map(t => t.name), MYCASH, JSON.parse(localStorage.getItem('jmy')).map(t => t.name)])));
      same((i + 1) + '번째 묶음 시트', S.trades.map(t => t.name), S.cash); G.forEach((g, j) => { same((i + 1) + '번째 묶음 기기 ' + (j + 1), g[0], g[1]); same((i + 1) + '번째 묶음 기기 ' + (j + 1) + ' 저장본', g[2], g[1]); }); D.forEach(P => { if (P.errs.length) bad.push('화면 오류 ' + P.errs[0].slice(0, 300)); });
    }
  } catch (e) { bad.push('멈춤 ' + String(e && e.message || e).split('\n')[0]); }
  await Promise.all(D.map(P => P.close().catch(() => { }))); w.close();
}
main(run);
