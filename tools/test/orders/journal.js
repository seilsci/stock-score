// 매매일지(journal.html)를 고치기 전·후로 견줄 때의 순서(household-ledger의 same_page.js가 읽음, 혼자 돌리지 않음):
// 화면 안에서 장부·거래·예정 주문·내 체결을 마구 섞어 다시 그리고, 셈하는 함수에 마구 만든 값을 넣고, 누를 수 있는 것을 하나씩 눌러 봄
// 언제: 모양과 값이 전과 같아야 하는 정리(함수 나누기·묶기)를 한 뒤.
// 만든 까닭: 2026-12-26 함수 나누기(household-ledger notes/리팩토링/ 3번) — 진짜 장부 한 벌로는 갈라지는 곳의 절반도 안 지나감(못 산 종목·첫날 구매·금융소득세 등이 없음)
// 쓰는 법: 고치기 전 화면을 폴더에 베껴 두고(html·js·css와 tools/learn/costs.json·tools/learn/result/*.json·tools/symbols.json), 옆에 있는 household-ledger에서
//   W=412 node tools/test/same_page.js <옛 폴더> <stock-score 폴더> <stock-score>/tools/test/orders/journal.js [달|차트|수익률|셈|시작|예정|예정누르기|누르기|내일지|마감|묻기|입력칸|내누르기 …]   (폭 1280도. 묶음마다 10~60초, 넷까지 동시에)
// 통과 기준: 묶음마다 '모두 같음'. 함수 이름이 바뀌면 아래에서 부르는 것(planCore·simulateFrom·myPreEval·myCalc·render…·drawChart)도 고침
const M = require('../mock'), K = require('../cases/stock'), { servers } = require('../page');
/* global AMT, API, BARS, BARS_U, BENCH, CASHSIGN, COSTS, DATA, EXIT_C, FEAT_IX, FIRST_YM, G, HOLD_OVER, LED, LED0, MT_KEY, MT_PICKED, MY, MYBARS_TRY, MYCASH, MYDEL, MYH_OPEN, MYINFO, MYJ_Y, MYLIVE */
/* global MYLIVE_BUSY, MYLIVE_CODES, MYLIVE_HOLD, MYLIVE_N, MYLIVE_TIMER, MYPRE, MYPX, MYPX_BUSY, MYPX_T, MYPX_TRY, MYREC, MYRM, MYSHOWN, MYS_SORT, MY_SIDE, MY_VIEW, NEXTFD, PLAN, PLAN_YM, REASON */
/* global RET, RETY, RETY_SEL, SC_CACHE, SEL_HOLD, SEL_YM, SNAP0, SOLD_LIMIT, SOLD_SORT, START_Y, START_YM, SUBV, SYM, W, XMODE, barsFor, calcRets, chartTip, decPlanOf, drawChart, eqAlloc, exitFor */
/* global fdNextOf, finOfYear, holdLive, isUSy, loadBars, loadCosts, loadSym, mergeLiveBars, myAcInput, myAutoFee, myBarKey, myCalc, myEventsOf, myFetchPx, myHoldBars, myLivePoll, myMonthlyRet */
/* global myPreCands, myPreEval, myPreFlowNeed, myPreKey, myPreLoad, myPreRender, myPxInfo, myRecCompute, myRecLoad, myRecRender, myRetRender, mySave, mySellNet, mySellPick, myThisYm, nextYmOf */
/* global pgChart, planCore, planHoldings, prevYmOf, renderAll, renderCumChart, renderHoldings, renderLedger, renderMonthTable, renderMy, renderMySold, renderNav, renderPlanView, renderRetChart */
/* global renderSoldList, renderStartCard, renderSummary, renderYearChart, showPane, simulateFrom, syncMsg, tradesOf, usGainOfYear, C$, CV$, H$, HALT$, HAVE$, KEYS$, MIXLED$, MIXMY$, PG$, PICK$ */
/* global PUSH$, R$, STILL$, VIEW, viewFree */

const LIB = () => {
  if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.resolve();   // 시험 창엔 클립보드 권한이 없음
  window.HALT$ = () => { MYPX_BUSY = MYLIVE_BUSY = true; MYREC.busy = MYPRE.busy = MYPRE.flowBusy = true; clearTimeout(MYLIVE_TIMER);
    ['ZZ9', '999999', 'BRK B'].forEach(c => { MYBARS_TRY[c] = 1; }); };   // 뒤에서 저절로 받는 것을 멈춤(받는 때가 매번 달라 견줄 수 없음)
  window.PICK$ = r => a => a[Math.floor(r() * a.length)];
  window.CV$ = c => c.width + 'x' + c.height + H$(c.toDataURL());
  window.PG$ = () => H$(document.querySelector('main').innerHTML) + H$(document.getElementById('my-dock').innerHTML) + H$(document.getElementById('sc-modal').outerHTML) + [...document.querySelectorAll('canvas')].filter(c => c.offsetParent).map(CV$).join('·');
  window.TIMES$ = (g, k) => g.ev ? Object.keys(g.ev[k]).map(m => [m, g.ev[k][m].length]) : Object.entries(g['ev' + k]);   // 그래프의 달마다 거래 횟수(2026-12-26 전엔 evB·evS에 횟수만)
  // 거래 내역과 보유 목록에서 점수 칩 하나씩·줄 하나씩을 눌러 봄 → 나무의 글과 열린 그래프의 지문, 목록을 다시 그린 뒤에도 그 종목이 골라져 있나
  window.PUSH$ = pick => {
    const all = s => [...document.querySelectorAll(s)], out = [];
    ['#led .lr-sc', '#hold-list .h-sc', '#led .lr-h[data-r], #led .lr-h[data-g]', '#hold-list .h-tg'].forEach(s => {
      const a = all(s); if (!a.length) return;
      pick(a).click(); out.push(H$(document.getElementById('sc-content').innerHTML) + all('.lr-c.open canvas, .h-cv.open canvas').map(CV$).join());
    });
    renderHoldings(HOLD_OVER); return '누름' + out + H$(document.getElementById('hold-list').innerHTML);
  };
  // 월봉이 넉넉한 종목들(한국·미국 섞어 늘 같은 차례)
  window.KEYS$ = () => { const a = Object.keys(BARS).filter(k => k !== '_s'), kr = a.filter(k => /\.K[SQ]$/.test(k)), us = a.filter(k => !/\.K[SQ]$/.test(k)), out = [];
    for (let i = 0; i < 60; i++) out.push(kr[i * 11 % kr.length], us[i * 7 % us.length]); return out.filter(k => barsFor(k) && barsFor(k).yms.length > 30); };
  // 장부 한 벌을 베껴 몇 달을 마구 바꿈: 못 산 종목·점수 없는 종목·세금·배당·나눠 판 것·첫날 구매(다음 달 첫날) 꼴
  window.MIXLED$ = (L, r, yms) => {
    const pick = PICK$(r), M2 = Object.assign({}, L.months), all = KEYS$();
    yms.forEach(ym => {
      const m = M2[ym] = C$(M2[ym]); if (!m) return;
      const some = () => { const y = pick(all), us = isUSy(y), px = us ? 12.345 + r() * 300 : Math.round(1000 + r() * 90000);
        return { y, name: pick(['가 <b>&"나"', '다라 ' + y, 'ETF 미국 S&P500']), us, px }; };
      if (r() < .1) { m.buys = []; m.skipped = []; return; }
      m.buys.forEach(x => { if (r() < .3) x.brk = +prevYmOf(ym); });
      if (r() < .5) m.skipped = [some(), some()].map(x => Object.assign(x, { one: x.px * (x.us ? 1300 : 1), per: 1000 * r() }));
      if (r() < .5) m.buys = m.buys.concat([some(), some()].map(x => Object.assign(x, { sh: 1 + Math.floor(r() * 90) / (r() < .5 ? 1 : 3), fxUsed: x.us ? 1301.5 : null, gross: 123456.7,
        fee: 34.5, feeRate: x.us ? .003 : .00015, amt: 123491.2, score: r() < .3 ? null : r() / 3 - .05, brk: r() < .6 ? +prevYmOf(prevYmOf(ym)) : undefined })));
      if (r() < .5) m.sells = m.sells.concat([some(), some()].map(x => Object.assign(x, { sh: 1 + Math.floor(r() * 90) / 4, fxUsed: x.us ? 1301.5 : null, gross: 223456.7, fee: 34.5,
        feeRate: x.us ? .003 : .00015, tax: r() < .5 ? 0 : 400, taxRate: .0023, etfTax: r() < .5 ? 0 : 777, amt: 222491.2, basis: r() < .2 ? 0 : 200000, ret: r() - .5,
        reason: pick(Object.keys(REASON).concat(['모르는 까닭', '', undefined])), buyYm: +prevYmOf(prevYmOf(ym)) })));
      if (r() < .3) m.finTax = Math.round(r() * 1e6); if (r() < .3) m.tax = Math.round(r() * 1e7); if (r() < .4) m.finYtd = pick([0, 5e6, 1.2e7, 3e7]); if (r() < .2) m.divs = undefined;
      if (r() < .1) m.fx = 0;
    });
    return Object.assign({}, L, { months: M2 });
  };
  // 보유 종목 몇 개: 그달에 월봉이 있는 종목을 산 달·수량·원가를 섞어
  window.HAVE$ = (r, ym, n) => {
    const all = KEYS$(), out = []; for (let i = 0; i < n * 4 && out.length < n; i++) { const y = all[Math.floor(r() * all.length)], u = barsFor(y), at = u.pos[ym];
      if (at == null || at < 14 || out.some(h => h.y === y)) continue;
      const back = 1 + Math.floor(r() * 13), px = u.c[at - back], us = isUSy(y), sh = r() < .1 ? .4567 : 1 + Math.floor(r() * 40) / (r() < .2 ? 3 : 1);
      out.push({ y, name: r() < .2 ? 'TIGER 미국 ' + y : '이름 ' + y, buyYm: u.yms[at - back], buyPx: px, curPx: u.c[at], sh, basis: sh * px * (us ? 1250 : 1) * (.5 + r()),
        score: r() < .2 ? null : r() / 3 - .05 }); }
    return out;
  };
  // 내 체결: 종목 여러 개를 사고팔고 분배금도, 코드가 없거나 월봉이 없는 것도
  window.MIXMY$ = (r, n) => {
    const pick = PICK$(r), all = KEYS$().slice(0, 40), L = [], own = {}; for (let i = 0; i < n; i++) {
      const y = pick(all.slice(0, 3 + Math.floor(n / 3))), us = isUSy(y), code = r() < .04 ? '' : r() < .05 ? pick(['ZZ9', '999999', 'BRK B']) : y.replace(/\.K[SQ]$/, ''),
        name = (r() < .3 ? 'KODEX ' : '') + '내 ' + y + (r() < .1 ? ' <b>' : ''),
        d = '20' + pick(['24', '25', '26', '26', '26']) + '-' + ('0' + (1 + Math.floor(r() * 12))).slice(-2) + '-' + ('0' + (1 + Math.floor(r() * 28))).slice(-2);
      const px = us ? Math.round(1000 + r() * 30000) / 100 : Math.round(1000 + r() * 90000), q = r() < .2 ? Math.round(r() * 1e4) / 1e4 + .1 : 1 + Math.floor(r() * 50),
        side = r() < .08 ? 'D' : r() < .04 || own[y] > 3 && r() < .45 ? 'S' : 'B'; own[y] = (own[y] || 0) + (side === 'B' ? q : side === 'S' ? -q : 0);
      L.push({ id: 1000 + i, d: d > '2026-12-22' ? '2026-12-0' + (1 + i % 9) : d, side, name, code, qty: side === 'D' ? 0 : side === 'S' && r() < .3 ? own[y] + q : q, px,
        amt: side === 'D' ? Math.round(r() * 1e5) : undefined, cur: us ? 'USD' : 'KRW', fx: us ? 1250 + Math.round(r() * 200) : 1, fee: r() < .3 ? 0 : Math.round(r() * 900),
        tax: side === 'S' && !us ? Math.round(r() * 900) : 0 });
    } return L;
  };
};
// 달마다 요약·거래 내역·보유 목록: 진짜 장부로 한 번, 섞은 장부로 한 번(첫날 구매 방식도)
const months = ([seed, from, step, mix]) => {
  const r = R$(seed), pick = PICK$(r), out = [], L0 = LED, L00 = LED0, N0 = NEXTFD, s0 = SEL_YM, D0 = DATA, yms = Object.keys(LED.months).sort(), want = yms.filter((y, i) => i % step === from);
  if (mix) DATA = Object.assign({}, DATA, { trades: DATA.trades.map(t => r() < .2 ? Object.assign({}, t, { feats: [] }) : t) }), SC_CACHE = {};       // 산 때의 지표가 없는 거래도
  if (mix) { LED = LED0 = MIXLED$(L0, r, yms); LED0.meta = Object.assign({}, L0.meta, { firstDay: mix === 2, taxMay: r() < .5 }); EXIT_C = null; NEXTFD = null;
    if (mix === 2) want.push(yms[yms.length - 1]); }
  for (const ym of want) { SEL_YM = ym; SEL_HOLD = r() < .3 ? (DATA.snapshots[ym] || [])[0] : null; renderSummary(); renderLedger(); renderHoldings(); renderNav();
    out.push(ym + ['sum-card', 'led-label', 'led', 'hold-panel', 'mo-row'].map(k => H$(document.getElementById(k).innerHTML)).join());
    if (want.indexOf(ym) % 3 === 0 || ym > '202600') out.push(PUSH$(pick), PUSH$(pick)); }
  document.getElementById('sc-modal').classList.remove('open'); DATA = D0; SC_CACHE = {}; LED = L0; LED0 = L00; EXIT_C = null; NEXTFD = N0; SEL_YM = s0; SEL_HOLD = null; renderAll(); return out;
};
// 그래프: 거래 하나씩(산 달·판 달·끝 달·옆으로 끈 만큼·숨긴 번호·가리킨 달·폭)을 섞어 그림. 내 체결 그래프·시트 월봉·장부 없는 때·장부에 없는 예정 구매(가격 모름)·같은 달에 두 번 판 것도
const charts = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], L0 = LED, MY0 = MY, all = KEYS$(), yms = Object.keys(LED.months).sort(), many = {}, box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:0;top:0;width:412px'; document.body.appendChild(box);
  yms.forEach(m => LED.months[m].buys.forEach(b => { many[b.y] = (many[b.y] || 0) + 1; }));
  const often = Object.keys(many).filter(y => many[y] > 1 && barsFor(y)), once = DATA.trades.filter(t => many[t.y] === 1 && t.sellYm && barsFor(t.y)), never = all.filter(y => !many[y]);
  MY = MIXMY$(r, 60);
  const raw = u => ({ s: 6, a: u.yms.slice(-40).flatMap((ym, i) => { const k = u.yms.length - 40 + i; return k < 0 ? [] : [ym, u.o[k], u.h[k], u.l[k], u.c[k], r() < .1 ? 0 : u.v[k]]; }),
    ...(r() < .5 ? { bpx: 1 + r() * 100 } : {}) });
  // 같은 달에 두 번 나눠 판 장부
  const twice = t => { const M = L0.months[t.sellYm]; return Object.assign({}, L0,
    { months: Object.assign({}, L0.months, { [t.sellYm]: Object.assign({}, M, { sells: M.sells.concat(M.sells.filter(b => b.y === t.y)) }) }) }); };
  // 이번 그림의 조건: drawChart에 넣을 값(판은 빼고)
  const mix = cv => {
    const mine = r() < .25, t = pick(DATA.trades), y = mine ? pick(MY).code : r() < .4 ? pick(often) : r() < .1 ? pick(all) : t.y;
    const key = mine ? [y + '.KS', y + '.KQ', y].find(k => barsFor(k)) || y : r() < .03 ? 'NOPE' : y, u = barsFor(key); if (r() < .1) LED = null;
    const tr = y === t.y || !LED ? t : null, by = tr ? tr.buyYm : LED && !mine ? +yms.find(m => LED.months[m].buys.some(b => b.y === y)) || null : null, sy = tr && r() < .7 ? tr.sellYm : null;
    if (mine) { cv._my = String(y || '').toUpperCase(); cv._myCur = r() < .7 ? pick(MY).id : null; }
    return [key, r() < .3 ? 202612 : sy || pick(yms.slice(-60)), r() < .1 ? 202612 : by, sy, r() < .12 && u ? raw(u) : undefined, r() < .2 ? 10 + r() * 100 : undefined];
  };
  // 다시 그리기: 옆으로 끌고 번호를 숨기고 달을 가리킨 채
  const drag = cv => { cv._pan = Math.floor(r() * 60) - 40; cv._hide = {}; for (let k = 0; k < 5; k++) if (r() < .3) cv._hide[k] = true; if (cv._dbg) cv._hi = cv._dbg.s0 + Math.floor(r() * 30); };
  for (let j = 0; j < n; j++) {
    box.style.width = pick([300, 360, 420, 900]) + 'px'; box.innerHTML = (r() < .5 ? '<div class="fold-bar"><button class="fold-b">그래프 접기</button></div>' : '') + '<canvas style="width:100%"></canvas>';
    const cv = box.querySelector('canvas'), t = pick(once); let a = mix(cv), bad = '';
    if (j % 20 === 0) { cv._my = null; LED = L0; a = [pick(never), 202612, 202612, null]; }
    if (j % 20 === 10) { cv._my = null; LED = twice(t); a = [t.y, t.sellYm, t.buyYm, t.sellYm]; }
    try {
      drawChart(cv, ...a); out.push(j + CV$(cv)); if (r() < .5) { drag(cv); drawChart(cv, ...a); out.push('끎' + CV$(cv)); }
      if (cv._g && r() < .6) { chartTip(cv, {}, cv._g.s0 + Math.floor(r() * (cv._g.e - cv._g.s0 + 1))); out.push('값' + H$(box.innerHTML)); }
      const chip = box.querySelectorAll('.tgb button'); if (chip.length) { chip[Math.floor(r() * chip.length)].click(); out.push('번호' + CV$(cv) + H$(box.innerHTML)); }
    } catch (e) { bad = String(e).slice(0, 80); }
    const G = cv._g; out.push(H$(JSON.stringify([cv._dbg, cv._pan, cv._key, G && [G.s0, G.e, G.L, G.pw, G.step, TIMES$(G, 'B'), TIMES$(G, 'S'), G.ma6]])) + bad); LED = L0;
  }
  MY = MY0; box.remove(); return out;
};
// 수익률 탭: 시작 시점·고른 달·고른 연도·지수 없음이나 늦게 시작한 지수·내 수익률·0%인 달을 섞어 그래프 셋과 월별 표, 칸마다 뜨는 값과 눌렀을 때 옮겨 가는 달
const rets = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], K0 = [LED, SEL_YM, BENCH, MYRM, XMODE, RETY, RETY_SEL, MT_KEY, MT_PICKED], S0 = DATA.snapshots, yms = Object.keys(LED0.months).sort(),
    draw = window.renderAll, el = id => document.getElementById(id);
  const late = Object.assign({}, BENCH, { nq: Object.fromEntries(Object.entries(BENCH.nq).filter(([k]) => k > '201405')) });
  showPane('ret'); window.renderAll = () => { };
  for (let j = 0; j < n; j++) {
    const from = Math.floor(r() * (yms.length - 2)), keep = yms.slice(from, r() < .3 ? from + 2 + Math.floor(r() * 30) : undefined);
    LED = { meta: Object.assign({}, LED0.meta, { dep: r() < .5 ? 1e6 : 0 }), months: Object.fromEntries(keep.map(k => [k, LED0.months[k]])) };
    if (r() < .06) LED.months = { [yms[9]]: LED0.months[yms[9]] };
    BENCH = pick([null, late, K0[2], K0[2], K0[2]]); XMODE = r() < .4; MYRM = {};
    if (XMODE) for (let i = 0; i < 30; i++) MYRM[+yms[Math.min(yms.length - 1, from + Math.floor(r() * 60))]] = r() / 2 - .2;
    calcRets(); if (r() < .3) Object.keys(RET).forEach(k => { if (r() < .2) RET[k] = 0; });
    SEL_YM = r() < .05 ? null : pick(keep); RETY = r() < .4 ? pick(keep).slice(0, 4) : null; RETY_SEL = r() < .8 ? String(SEL_YM) : '201201'; MT_KEY = pick(['st', 'my', 'nq', 'sp', 'ks']);
    MT_PICKED = r() < .5;
    renderCumChart(); renderYearChart(); renderRetChart(); renderMonthTable();
    out.push([SEL_YM, MT_KEY, RETY].join() + ['cum-card', 'yr-card', 'ret-card',
      'mt-card'].map(k => H$(el(k).innerHTML + el(k).style.display)).join() + [...document.querySelectorAll('#pane-ret canvas')].map(CV$).join());
    for (const id of ['cc', 'yc', 'rc']) {
      const c = el(id); if (!c || !c._pgc) continue;
      for (let i = j % 2; i < c._pgc.o.n; i += 2) { c._pgc.set(i); out.push(H$(c._pgc.box.innerHTML)); if (r() < .3) { const s0 = SEL_YM; c._pgc.o.open(i); out.push('옮김' + SEL_YM); SEL_YM = s0; } }
      c._pgc.set(-1);
    }
    document.querySelectorAll('#ret-yrs button, .mt-tabs button').forEach((b, i) => { if (i % 5 === j % 5) { b.click(); out.push(H$(el('ret-card').innerHTML + el('mt-card').innerHTML)); } });
  }
  window.renderAll = draw; [LED, SEL_YM, BENCH, MYRM, XMODE, RETY, RETY_SEL, MT_KEY, MT_PICKED] = K0; DATA.snapshots = S0; calcRets(); showPane('log'); renderAll(); return out;
};
// 예정 주문 셈(planCore)에 마구 만든 보유·현금·후보·금리·세금을 넣음 → 답 전체의 지문. 4월(세금 미리 확보)·5월(세금 내기)·첫날 구매 방식을 많이
const plans = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], L0 = LED, yms = Object.keys(LED0.months).sort().slice(24), cnt = {};
  for (let j = 0; j < n; j++) {
    const at = pick(yms), now = r() < .3 ? at.slice(0, 4) + '04' : r() < .3 ? at.slice(0, 4) + '05' : at, last = prevYmOf(now), M0 = LED0.months[last] || LED0.months[at];
    LED = Object.assign({}, LED0, { meta: Object.assign({}, LED0.meta, { finTax: r() < .7 }) });
    const real = (DATA.snapshots[last] || []).slice(0, Math.floor(r() * 12)).map(h => Object.assign({}, h, { sh: r() < .3 ? h.sh * (1 + r()) : h.sh })),
      holds = real.concat(HAVE$(r, now, Math.floor(r() * 5))); if (r() < .1) holds.push({ y: 'NOPE', name: '없는 종목', buyYm: +last, sh: 1, basis: 1, buyPx: 1 });
    const cand = x => ({ y: x.y, name: x.name, us: x.us, px: x.px, score: Math.round(r() * 100), brk: x.brk, row: r() < .5 ? { 코드: x.y } : undefined }),
      cands = (M0.cands || []).slice(0, Math.floor(r() * 13)).map(cand), fd = r() < .4;
    const o = { nowYm: r() < .5 ? now : String(now), lastYm: last, holds, cash: pick([0, 1e4, 1e6, 3e6, 5e7, -5e5]) * r(), dep: pick([0, 1e6, 7e6]), fx: 1000 + r() * 500, rateUp: r() < .3,
      picks: fd ? [] : cands, N: r() < .8 ? 4 : pick([undefined, 1, 2, 6]), usGainPrev: r() < .3 ? undefined : pick([0, 2e6, 2e7, 3e8]) * r(),
      finPrev: r() < .5 ? undefined : { F: pick([0, 1e7, 4e7, 3e8]) * r(), wh: 1e6 * r() }, fd, cands: r() < .1 ? null : cands, taxPresell: r() < .2 ? false : undefined };
    const v = planCore(o), s = JSON.stringify(v); if (v.sells.some(x => x.reason === 'taxPresell')) cnt.세금몫 = (cnt.세금몫 || 0) + 1; if (v.tax > 0) cnt.세금 = (cnt.세금 || 0) + 1;
    if (v.watch.length) cnt.유예 = (cnt.유예 || 0) + 1; if (v.skipped.length) cnt.못삼 = (cnt.못삼 || 0) + 1; if (v.fdRsv > 0) cnt.첫날떼어둠 = (cnt.첫날떼어둠 || 0) + 1; out.push(H$(s));
  }
  LED = L0; return [JSON.stringify(cnt), H$(out.join()), ...out.filter((x, i) => i % 40 === 0)];
};
// 시작 시점 바꾸기 셈(simulateFrom): 시작한 달·금액·장부의 방식(첫날 구매·세금 내는 달·배당·미리 팔기…)과 옛 장부 꼴(후보 없음)을 섞음
const sims = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], K0 = [LED, LED0, AMT.dep, AMT.init, EXIT_C], yms = Object.keys(LED0.months).sort(), cnt = {};
  for (let j = 0; j < n; j++) {
    const meta = Object.assign({}, K0[1].meta); ['excludeHeld', 'firstDay', 'taxPresell', 'taxMay', 'finTax', 'etfTax', 'dividends'].forEach(k => { if (r() < .4) meta[k] = !meta[k]; });
    const S = r() < .3 ? yms[0] : pick(yms), M2 = Object.assign({}, K0[1].months), old = r() < .3;
    if (old || r() < .3) yms.forEach(ym => { const m = M2[ym] = Object.assign({}, M2[ym]); if (old || r() < .2) m.cands = r() < .5 ? [] : undefined; if (r() < .3) m.order = undefined;
      if (r() < .2) m.skipped = (K0[1].months[ym].cands || []).slice(4, 7).map(c => Object.assign({}, c)); if (r() < .1) m.order = (m.order || []).concat(['없는 종목']);
      if (r() < .1) m.fx = 900 + Math.round(r() * 600); });
    if (r() < .3) yms.forEach((ym, i) => { const m = M2[ym] = Object.assign({}, M2[ym]);
      m.cands = (m.cands || []).filter(c => i % 24 < 12 || !c.us).map(c => c.us ? c : Object.assign({}, c, { name: 'TIGER 미국 ' + c.y, etf: true }));
      if (i % 9 === 0) m.cands.unshift({ y: 'NOPE', name: '월봉 없음', us: false, px: 900, score: .1 }); });
    LED = LED0 = { meta, months: M2 }; AMT.dep = pick([null, 0, 1e6, 3e7]); AMT.init = pick([null, 1e6, 5e7]); EXIT_C = r() < .1 ? {} : null;
    const v = simulateFrom(S), ks = Object.keys(v.months); ks.forEach(k => { const m = v.months[k]; if (m.sells.some(x => x.reason === 'taxPresell')) cnt.세금몫 = (cnt.세금몫 || 0) + 1;
      if (m.tax > 0) cnt.세금 = (cnt.세금 || 0) + 1; if (m.finTax > 0) cnt.금융세 = (cnt.금융세 || 0) + 1; if (m.skipped.length) cnt.못삼 = (cnt.못삼 || 0) + 1; });
    out.push(S + H$(JSON.stringify(v)));
  }
  [LED, LED0, AMT.dep, AMT.init, EXIT_C] = K0; return [JSON.stringify(cnt), ...out];
};
// 예정 화면: 받아 온 예정 주문을 바탕으로 보유·판매·구매·못 산 것·유예·다음 달 후보를 섞어 그림(전체 그리기에서 다른 칸은 쉬게 하고 예정 화면과 보유 목록만)
const planViews = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], K0 = [PLAN, LED0, LED], last = PLAN.base, lastYm = Object.keys(LED0.months).sort().pop(), rows = PLAN.next, api0 = PLAN.api;
  const rest = ['wireMy', 'renderMy', 'wireAmtInputs', 'syncAmtInputs', 'renderStartCard', 'renderSoldList', 'renderCumChart', 'renderYearChart', 'renderRetChart', 'renderMonthTable', 'renderNav'],
    real = rest.map(k => window[k]);
  const see = () => out.push(['sum-card', 'led-label', 'led', 'hold-panel'].map(k => H$(document.getElementById(k).innerHTML)).join());
  // 예정 주문 한 벌: 첫날 구매 방식도, 후보가 없거나 돌파한 달·차트가 빈 것도
  const plan = fd => {
    const holds = HAVE$(r, PLAN_YM, 2 + Math.floor(r() * 8)).concat(last.slice(0, Math.floor(r() * 4)));
    const next = r() < .15 ? [] : rows.filter(() => r() < .7).map(x => r() < .2 ? Object.assign({}, x, { 돌파월: '', 차트: r() < .5 ? [] : x.차트 }) : x);
    const some = LED0.months[lastYm].cands.map(c => ({ y: c.y, name: c.name, us: c.us, px: c.px, score: pick(['-', 30, 71]), brk: c.brk, row: pick(rows) }));
    const P = planCore({ nowYm: PLAN_YM, lastYm, holds, cash: pick([1e5, 5e6, 9e7]) * r(), dep: 1e6, fx: 1400, rateUp: r() < .4, picks: some, N: 4, usGainPrev: 3e7 * r(), fd, cands: some });
    return Object.assign(P, { fd, next, api: { updated: r() < .1 ? {} : api0.updated, rateUp: pick([true, false, undefined]), candidates: 3 }, fx: 1400, base: holds });
  };
  // 판매 예정을 바꿈: 까닭·세금 섞기, 일부만 파는 것, 이달에 산 것을 도로 파는 것
  const mixSells = P => {
    if (r() < .3) P.sells.slice(0, 2).forEach(x => { x.reason = pick(['taxPresell', '모름', '']); x.etfTax = 555; x.tax = 0; });
    if (r() < .3) P.sells.slice(0, 1).forEach(x => { x.sh /= 2; x.basis /= 2; });
    if (r() < .1) P.buys = [];
    if (r() < .4) P.buys.slice(0, 1).forEach(b => P.sells.push(Object.assign({ tax: 3, taxRate: .002, etfTax: 0, basis: b.amt, buyPx: b.px, buyYm: +PLAN_YM, ret: .1, reason: 'ma10' }, b)));
  };
  SEL_YM = PLAN_YM; rest.forEach(k => { window[k] = () => { }; });
  for (let j = 0; j < n; j++) {
    const fd = r() < .5; PLAN = plan(fd); mixSells(PLAN); LED0 = Object.assign({}, K0[1], { meta: Object.assign({}, K0[1].meta, { firstDay: fd }) }); renderAll(); see();
    if (j % 3 === 0) out.push(PUSH$(pick));
    if (j % 4 === 0) {                                                       // 시트 행이나 돌파한 달만 아는 보유 종목
      const D = decPlanOf(PLAN), more = D ? D.p2.buys.map(x => ({ y: x.y, name: x.name, buyYm: +D.dnx, buyPx: x.px, curPx: x.px, sh: x.sh, basis: x.amt, ret: 0, score: null,
        sc100: typeof x.score === 'number' ? x.score : null, row: r() < .5 ? D.rowOf[x.y] : undefined, brk: x.brk, apiScore: x.score })) : [];
      renderHoldings({ holds: planHoldings(PLAN).concat(more), fx: 1400, nx: D ? D.dnx : null }); see(); out.push(PUSH$(pick));
    }
  }
  rest.forEach((k, i) => { window[k] = real[i]; }); [PLAN, LED0, LED] = K0; document.getElementById('sc-modal').classList.remove('open'); renderAll(); return out;
};
// 판매 목록: 차례 단추·더 보기·열기를 눌러 봄. 판 거래가 없는 장부와 섞은 장부(my면 내 체결을 섞어 내 판매 목록)
const solds = ([seed, n, my]) => {
  const r = R$(seed), pick = PICK$(r), out = [], K0 = [LED, MY, SOLD_LIMIT, SOLD_SORT, MYS_SORT, START_YM], yms = Object.keys(LED0.months).sort(), all = s => [...document.querySelectorAll(s)];
  const see = what => out.push(what + H$(document.getElementById('view-sold').innerHTML) + all('.sd-c.open canvas').map(CV$).join());
  for (let j = 0; j < n; j++) {
    const from = pick([0, 0, yms.length - 3, yms.length - 40]);
    if (my) MY = MIXMY$(r, pick([0, 3, 30, 60])); else { LED = Object.assign({}, LED0, { months: Object.fromEntries(yms.slice(from).map(k => [k, LED0.months[k]])) });
      if (j % 2) LED = MIXLED$(LED, r, yms.slice(from)); if (!from && !j) LED = { meta: LED0.meta, months: { [yms[0]]: LED0.months[yms[0]] } }; START_YM = yms[from]; }
    renderSoldList(); see('처음 ');
    all('#sold-ctl .sd-btn').forEach((b, i) => { const m = document.getElementById('sold-more'); if (!m.hidden && i % 2) { m.click(); see('더 '); } all('#sold-ctl .sd-btn')[i].click();
      see('차례 ' + i); const g = all('#sold-list .sd-tg'); if (g.length) { pick(g).click(); see('열기 '); } });
  }
  [LED, MY, SOLD_LIMIT, SOLD_SORT, MYS_SORT, START_YM] = K0; myCalc(); renderSoldList(); return out;
};
// 누를 수 있는 것(onclick)을 꼴마다 몇 개씩: 다시 그리고 → i번째를 누르고 → 화면 전체의 글·그림 지문
const taps = async ([sel, set, max]) => {
  const run = new Function(set), root = () => [...document.querySelectorAll(sel)],
    L = () => root().flatMap(x => [x, ...x.querySelectorAll('*')]).filter(e => typeof e.onclick === 'function' && e.offsetParent), out = [], few = {}; run();
  const kind = L().map(e => e.id ? '#' + e.id : e.tagName + e.className + Object.keys(e.dataset)),
    want = kind.map(k => (few[k] = (few[k] || 0) + 1) <= max).map((v, i) => v ? i : -1).filter(i => i >= 0); out.push('개수 ' + kind.length + '/' + want.length);
  for (const i of want) { document.getElementById('sc-modal').classList.remove('open'); run(); const e = L()[i]; if (!e) { out.push(i + ' 없음'); continue; } let bad = '';
    try { e.click(); } catch (x) { bad = String(x); } await STILL$(); out.push(kind[i] + ' ' + PG$() + bad);
    if (/h-tg|lr-h|rc-r|sd-tg|clk/.test(kind[i])) { const f = document.querySelector('.lr-c.open .fold-b, .h-cv.open .fold-b'); if (f) { f.click(); await STILL$(); out.push(' 접기 ' + PG$()); } } }
  run(); return out;
};
// 내 일지(?x=1): 체결·현금·시세·후보·마감 직전 모드를 섞어 다시 그리고, 보유 줄·추천 줄·점수·체결 카드를 몇 개씩 눌러 봄(바깥 받기는 막아 둠). 비용 자료를 아직 못 받은 때·'지울까요?'에 아니요도
const mine = async ([seed, n, big]) => {
  const r = R$(seed), pick = PICK$(r), out = [], A0 = MYREC.api, P0 = MYPRE.rows, C0 = COSTS, card = document.getElementById('my-card'), cnt = {}, count = k => { cnt[k] = (cnt[k] || 0) + 1; };
  HALT$(); window.confirm = () => r() < .8;
  // 시세: 실시간이나 직전 종가를 종목마다 있기도 없기도
  const quote = now => {
    MYLIVE = {}; MYPX = {}; if (r() < .4) MYLIVE['KRW=X'] = { px: 1300 + r() * 200, t: now, src: 'yahoo' };
    myCalc().pos.forEach(p => {
      const c = (p.code || '').toUpperCase(), us = p.cur === 'USD', px = p.qty > 0 ? p.cost / p.qty / (us ? 1300 : 1) * (.5 + r()) : 100; if (!c) return;
      const q = { px: us ? Math.round(px * 100) / 100 : Math.round(px), chg: r() - .5, pct: r() < .1 ? null : r() * 9 - 4, cur: r() < .05 ? pick(['KRW', 'USD']) : us ? 'USD' : 'KRW',
        src: us ? 'yahoo' : 'naver', t: now - Math.floor(r() * 9e4) };
      if (r() < .55) MYLIVE[c] = q; else if (r() < .5) MYPX[c] = { px: q.px, cur: q.cur, date: pick(['2026-12-21', '2026-12-18']) };
    });
  };
  // 추천 자료: 후보 일부·돌파월 없는 것·이미 가진 회사, 마감 직전 모드의 금리·수급
  const advice = () => {
    const held = myCalc().pos.filter(p => p.qty > 0 && p.code),
      rows = A0.rows.filter(() => r() < .6).map(x => r() < .1 && held.length ? Object.assign({}, x, { 이름: pick(held).name }) : r() < .1 ? Object.assign({}, x, { 돌파월: '', 차트: [] }) : x);
    if (r() < .2 && rows.length) rows.push(Object.assign({}, rows[0], { 최근종가: rows[0].최근종가 * 1.2, 차트: rows[0].차트.slice(1) }));      // 같은 종목이 두 번 온 것(뒤의 것을 씀)
    MYREC.api = r() < .05 ? null : { rows: r() < .1 ? [] : rows, rateUp: r() < .5 }; MYREC.open = {}; document.getElementById('my-rec-b')._h = null; document.getElementById('my-pre-b')._h = null;
    MYPRE.on = r() < .5; myCalc().pos.forEach(p => { const u = r() < .5 && p.code && barsFor(myBarKey(p.code)), L = u ? u.c.slice(-10) : [];
      if (u) MYLIVE[p.code.toUpperCase()] = { px: L.reduce((a, b) => a + b, 0) / L.length * pick([.8, .95, 1.05, 2.2]), chg: 1, cur: p.cur, t: Date.now() }; });
    MYPRE.rows = r() < .1 ? null : P0.filter(() => r() < .7).map(x => r() < .15 ? Object.assign({}, x, { 차트: x.차트.slice(0, -1) }) : x); MYPRE.rateBack = [r() < .5, r() < .5]; MYPRE.flow = {};
    P0.forEach(x => { if (r() < .5) MYPRE.flow[x.코드] = { fv: (r() - .5) * 1e10, iv: (r() - .5) * 1e10 }; });
  };
  // 무엇이 나왔나 세기(섞은 것이 정말 여러 경우를 지나는지 보려고)
  const tally = () => { const R = MYREC.api && COSTS && myRecCompute(myCalc().pos.filter(p => p.qty > 0)); if (!R) return; ['sells', 'watch'].forEach(k => { if (R.P[k].length) count(k); });
    if (R.P2.buys.length) count('산것'); if (R.P2.skipped.length) count('못삼'); if (R.nobars.length) count('월봉없음'); };
  let bad = ''; const html = id => H$(document.getElementById(id).outerHTML), safe = f => { try { f(); } catch (e) { bad = String(e).slice(0, 90); } };
  const look = t => { out.push(t + [H$(card.innerHTML), html('my-dock'), html('my-ret'), H$([...card.querySelectorAll('input')].map(i => i.value).join('|')),
    H$(JSON.stringify([MY.map(x => x.id), MYDEL]))].join(' ') + [...card.querySelectorAll('canvas')].filter(c => c.offsetParent).map(CV$).join('·') + bad); };
  const taps = [['#my-hold tr.clk', 2], ['#my-hold .lr-sc[data-hs]', 1], ['#my-hold [data-delk]', 1], ['#my-rec-b .rc-r.clk', 2], ['#my-rec-b .lr-sc[data-rs]', 1], ['#my-list .my-cn', 1],
    ['#my-list .lr-sc', 1], ['#my-list [data-del]', 1], ['#my-sp tr.pk', 1], ['#my-list .my-jy button', 1]].flatMap(([sel, k]) => Array(k).fill(sel));
  for (let j = 0; j < n; j++) {
    MY = MIXMY$(r, pick(big ? [40, 90, 160] : [0, 1, 4, 12, 30])); if (r() < .08) MY = MY.filter(t => t.side === 'D'); MYDEL = [];
    MY.forEach(t => { if (r() < .04) t.d = '2003-04-1' + t.id % 10; });      // 상장한 지 얼마 안 돼 산 때의 점수가 없는 것
    COSTS = r() < .08 ? null : C0; quote(Date.now()); advice();
    MYCASH = pick([0, 0, 5e6, 9e7, -3e6]); CASHSIGN = MYCASH < 0 || r() < .1 ? -1 : 1; MY_VIEW = pick(['card', 'list']); MYJ_Y = pick([null, '2024']); MY_SIDE = pick(['B', 'S']); MYSHOWN = {};
    MYH_OPEN = {};
    bad = ''; safe(renderMy); look(j + ''); tally(); const kept = ['my-rec-b', 'my-pre-b'].map(i => document.getElementById(i).querySelector('.rc-g, .pre-b')); safe(renderMy);
    out.push('그대로 둠 ' + kept.map(e => !e || e.isConnected));
    for (const sel of taps) {
      const L = [...document.querySelectorAll(sel)]; if (!L.length || r() < .5) continue; safe(() => L[Math.floor(r() * L.length)].click()); look(' ' + sel); out.push(html('sc-content'));
      if (/hold tr|rc-r/.test(sel) && r() < .5) { document.getElementById('my-rec-b')._h = null; MYSHOWN = {}; safe(renderMy); look(' 다시'); }
    }
  }
  COSTS = C0; MYREC.api = A0; MYPRE.rows = P0; document.getElementById('sc-modal').classList.remove('open'); return [JSON.stringify(cnt), ...out];
};
// 마감 직전 셈(myPreEval): 돌파·따라가기·익절·유예가 고루 나오게 만든 가짜 월봉에 지금 값을 넣어 → 답의 지문
const closing = ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], cnt = {}, ym = myThisYm(), L0 = MYLIVE; MYPRE.rateBack = [];
  for (let j = 0; j < n; j++) {
    const len = 12 + Math.floor(r() * 45), back = r() < .05 ? 1 : 0, end = Math.floor(ym / 100) * 12 + ym % 100 - 1 - back, turn = len - 1 - Math.floor(r() * 12); let p = 100;
    const ch = Array.from({ length: len }, (_, i) => { const o = p, up = i < turn ? -.02 : i === turn ? .14 + r() * .2 : pick([.03, .08, -.05, .3]); p = Math.max(1, p * (1 + up + (r() - .5) * .08));
      const m = end - len + 1 + i; return [Math.floor(m / 12) * 100 + m % 12 + 1, r() < .02 ? 0 : o, Math.max(o, p) * 1.02, Math.min(o, p) * .98, p, 1e5 * r()]; });
    const us = r() < .5, row = { 시장: us ? 'US' : pick(['KOSPI', 'KOSDAQ']), 코드: us ? pick(['FC', 'aapl']) : pick(['000020', '005930']), 이름: 'n', 점수: pick([33, '', 71]), 차트: r() < .02 ? [] : ch,
      신호: '확인' }; MYLIVE = r() < .5 ? { [String(row.코드).toUpperCase()]: { px: r() < .1 ? 0 : p * (.8 + r() * .5) } } : {}; MYPRE.rateBack = Array.from({ length: 6 }, () => r() < .3);
    const v = myPreEval(row); cnt[!v ? '없음' : v.stale ? '옛달' : v.trig ? '확인' : v.near ? '근접' : '아님'] = (cnt[!v ? '없음' : v.stale ? '옛달' : v.trig ? '확인' : v.near ? '근접' : '아님'] || 0) + 1;
    out.push(JSON.stringify(v));
  }
  MYLIVE = L0; return [JSON.stringify(cnt), H$(out.join()), ...out.filter((x, i) => i % 97 === 0)];
};
// 시트에 묻는 것(시세·월봉·후보·수급·종목 찾기): 답을 지어냄(빈 답·실패·야후 코드 이름으로 온 답·빈 칸이 있는 월봉) → 무엇을 물었나와 받은 뒤의 값
const asks = async ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], K0 = [window.fetch, window.renderMy, MYPX, MYLIVE, C$(MYREC), C$(MYPRE), MYLIVE_CODES, MYLIVE_HOLD, MYPX_TRY, MYCASH], has = KEYS$().slice(0, 12),
    wait = ms => new Promise(z => setTimeout(z, ms)); let log = []; HALT$(); await wait(50);
  const bars = () => Array.from({ length: Math.floor(r() * 5) }, (_, i) => [r() < .1 ? '199001' : String(202608 + i), r() < .2 ? '' : 10 + r(), r() < .2 ? 0 : 12 + r(), r() < .2 ? '' : 8 + r(),
    9 + 2 * r(), r() < .3 ? null : 1e4 * r()]);
  const price = v => Object.fromEntries(v.split(',').filter(() => r() < .8).map(c => [c, { px: Math.round(r() * 1e4), cur: pick(['USD', 'KRW']) }]));
  const row = () => ({ 코드: pick(['aapl', '005930']), 시장: pick(['US', 'KOSPI', 'KOSDAQ']), 이름: 'n', 차트: bars(), 신호: '확인' });
  const make = { live: price, px: price, hold: v => ({ rows: v.split(',').map(k => ({ 키: k, 차트: r() < .1 ? undefined : bars() })) }),
    pre: () => ({ rows: r() < .2 ? undefined : [row(), row()], rateBack: r() < .5 ? [true] : undefined, updated: { 한국: '2026-12-22 15:31' } }),
    flow: v => Object.fromEntries(v.split(',').map(c => [c, { fv: r(), iv: -r() }])),
    q: v => r() < .3 ? { err: 1 } : [{ code: 'Q1', name: v + ' 하나', mk: 'US' }, { code: 'Q1', name: '겹침', mk: 'US' }, { code: '005930', name: '삼성전자', mk: 'KOSPI' }],
    '': () => ({ rows: [row()], rateUp: true }) };
  window.renderMy = () => { log.push('그림'); };
  window.fetch = (u, o) => { if (!String(u).startsWith(API)) return K0[0](u, o); const [k, v] = decodeURIComponent(String(u).replace(API, '').replace(/^[?&]/, '')).split('=');
    log.push(k + '=' + (v || '') + (o ? ' 보냄' : '')); if (r() < .12) return Promise.reject(new Error('끊김')); const a = r() < .06 ? null : (make[k] || (() => null))(v);
    return Promise.resolve({ json: () => Promise.resolve(a) }); };
  for (let j = 0; j < n; j++) {
    const codes = [...new Set(Array.from({ length: pick([0, 1, 3, 150]) }, () => pick(['BRK B', 'brk.b', '005930', '000660', 'AAPL', 'X' + Math.floor(r() * 90), 'Y' + Math.floor(r() * 90)])))];
    log = [];
    MYPX = {}; MYLIVE = {}; MYPX_TRY = {}; MYPX_T = r() < .5 ? 0 : Date.now() - pick([0, 17e5]); MYPX_BUSY = MYLIVE_BUSY = MYREC.busy = MYPRE.busy = MYPRE.flowBusy = false;
    MYREC.t = MYPRE.t = MYPRE.flowT = 0; MYPRE.on = r() < .8; MYPRE.err = false; MYPRE.flowKey = ''; MYPRE.flow = {}; MYREC.api = MYPRE.rows = MYPRE.rateBack = MYPRE.codes = null;
    MYLIVE_N = pick([0, 0, 1, 2]); MYLIVE_CODES = codes.join(); MYLIVE_HOLD = Object.fromEntries(codes.filter(() => r() < .5).map(c => [c, 1]));
    myFetchPx(codes); await wait(2); myFetchPx(codes); await wait(2); myLivePoll(); await wait(2); clearTimeout(MYLIVE_TIMER); myPreLoad(); await wait(2); myPreFlowNeed(codes); await wait(2);
    myPreFlowNeed(codes); await wait(2);
    const keys = has.filter(() => r() < .3), keep = has.map(k => C$(barsFor(k))); myRecLoad(keys); await wait(2); mergeLiveBars(await holdLive());
    const seen = has.map(k => H$(JSON.stringify(barsFor(k)))).join(); has.forEach((k, i) => Object.assign(barsFor(k), keep[i]));
    MYREC.busy = false; MYREC.t = 0; MYCASH = pick([0, 1e6]);
    myRecRender(r() < .5 ? [] : has.slice(0, 2).map(k => ({ key: k, code: k.replace(/\.K[SQ]$/, ''), name: k, qty: 1, cost: 1e4, open: '2026-03-02', cur: isUSy(k) ? 'USD' : 'KRW' }))); await wait(2);
    await new Promise(z => myHoldBars(pick(has), a => { log.push('월봉 ' + JSON.stringify(a)); z(); }));
    if (j % 4 === 0) { document.getElementById('my-n').value = pick(['없는종목' + j, '삼성전자', ' zz' + j + ' ']); myAcInput(); await wait(420); log.push(document.getElementById('my-ac').innerHTML); }
    out.push(JSON.stringify([log, MYPX, MYLIVE, MYPRE, MYREC, seen], (k, v) => ['t', 'flowT', 'ev'].includes(k) || k === 'up' && !v ? undefined : v));
  }
  [window.fetch, window.renderMy, MYPX, MYLIVE, MYREC, MYPRE, MYLIVE_CODES, MYLIVE_HOLD, MYPX_TRY, MYCASH] = K0; HALT$(); return out;
};
// 체결 넣는 칸(wireMy): 칸을 하나씩 치고 고르고 → 고르기 목록·수수료·세금·알림 글, 넣기·백업·합치기·바꾸기까지
const typing = async () => {
  HALT$(); MYSHOWN = {}; showPane('log');
  const $ = i => document.getElementById(i), out = [], said = [], card = $('my-card'), rec = $('my-rec-b'), nap = ms => new Promise(z => setTimeout(z, ms));
  const put = (i, v, kind) => { $(i).value = v; $(i).dispatchEvent(new Event(kind || 'input', { bubbles: true })); }, on = i => { $(i).click(); },
    tell = (i, kind) => { $(i).dispatchEvent(new Event(kind)); };
  const side = v => { card.querySelector('.my-seg [data-side="' + v + '"]').click(); }, first = s => { const e = card.querySelector(s); if (e) e.click(); },
    picks = () => $('my-sp').querySelectorAll('tr.pk');
  window.alert = t => { said.push('알림 ' + t); }; window.confirm = t => { said.push('묻기 ' + t); return true; }; window.prompt = (t, v) => { said.push('적기 ' + t + v); return null; };
  // 칸마다의 글, 어느 칸에 있나, 알림·자동 수수료 글, 체결 수, 현금, 카드와 자료의 지문
  const see = w => {
    const v = ['my-d', 'my-n', 'my-k', 'my-c2', 'my-q', 'my-p', 'my-fx', 'my-f', 'my-t2', 'my-cash', 'my-bk-t'].map(i => $(i).value).join('|').slice(0, 300),
      t = ['my-msg', 'my-fa', 'my-ta', 'my-cash-k', 'my-pre-t'].map(i => $(i).textContent).join('|');
    out.push([w, v, document.activeElement.id, t, $('my-fxl').style.display, $('my-ac').hidden, MY.length + '/' + MYDEL.length, MYCASH, CASHSIGN, H$(card.innerHTML),
      H$(JSON.stringify([MY, MYDEL]))].join(' '));
  };
  const quotes = () => myCalc().pos.forEach((p, i) => {
    const c = (p.code || '').toUpperCase(), q = { px: p.cur === 'USD' ? 12.345 + i : 1234.6 + i, chg: 1, cur: p.cur, t: Date.now() }; if (i % 3 === 0) MYLIVE[c] = q; else if (i % 3 === 1) MYPX[c] = q;
  });
  const cash = v => [['현금 치기 ' + v, () => { $('my-cash').focus(); put('my-cash', v); }], ['현금 ' + v, () => { tell('my-cash', 'change'); rec._h = null; }], ['부호', () => on('my-cash-s')]];
  const paste = v => [['바꾸기 ' + v, () => { $('my-bk-t').value = v; on('my-imp'); }], ['합치기 ' + v, () => on('my-imp2')]];
  const steps = [
    ['처음', () => { MY = MIXMY$(R$(5), 12); MYDEL = []; renderMy(); }], ['빈 채로', () => on('my-add')],
    ['이름 치기', () => { put('my-n', '삼성'); return STILL$(); }], ['엔터', () => { $('my-n').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }],
      ['수량·가격', () => { put('my-q', '7'); put('my-p', '1000'); }],
    ['넣기', () => { on('my-add'); return STILL$(); }], ['날짜 빼고', () => { put('my-d', ''); on('my-add'); }],
      ['목록에서 고름', async () => { put('my-d', '2026-12-03'); put('my-n', '애플'); await STILL$(); first('#my-ac div'); }],
    ['이름 칸으로 돌아옴', () => { $('my-ac').hidden = true; tell('my-n', 'focus'); }], ['이름 칸을 떠남', () => { tell('my-n', 'blur'); return nap(320); }],
      ['빈 이름 칸으로', () => { put('my-n', ''); $('my-ac').hidden = true; tell('my-n', 'focus'); }],
    ['가격 0', () => { put('my-n', '가'); put('my-q', '3'); put('my-p', '0'); on('my-add'); }], ['코드만', () => { put('my-n', ''); put('my-k', 'aapl'); put('my-p', '5'); on('my-add'); }],
    ['달러', () => put('my-c2', 'USD', 'change')], ['달러 수량', () => { put('my-q', '2'); put('my-p', '10.5'); }], ['수수료 직접', () => put('my-f', '9')], ['수수료 지움', () => put('my-f', '')],
      ['세금 직접', () => put('my-t2', '3')],
    ['달러 넣기', () => on('my-add')], ['원', () => put('my-c2', 'KRW', 'change')], ['매도', () => side('S')],
      ['시세 있는 보유', () => { MY = MIXMY$(R$(9), 40).filter(t => t.side === 'B'); quotes(); renderMy(); }],
    ...Array.from({ length: 9 }, (_, i) => ['팔 종목 ' + i, () => { if (!picks()[i]) return; if (i % 4 === 1) put('my-fx', i > 4 ? '' : '1111'); put('my-d', ['2026-12-03', '2021-05-04', ''][i % 3]);
      picks()[i].click(); }]),
    ['이름만 ETF로', () => { put('my-n', 'KODEX 200'); put('my-d', '2021-05-04'); put('my-p', '5000'); }], ['이름만 바꿈', () => put('my-n', '그냥')],
    ['팔기', () => { MY = MIXMY$(R$(5), 12); renderMy(); put('my-d', '2026-12-03'); if (picks()[0]) picks()[0].click(); put('my-n', '내 것'); on('my-add'); }],
    ['없는 것 팔기', () => { put('my-n', '없는 것'); put('my-k', 'NOPE'); put('my-q', '5'); put('my-p', '5'); on('my-add'); }], ['매수', () => side('B')], ['구매추천 탭', () => showPane('rec')],
      ...['100', '7', '-50', '', '0', 'x'].flatMap(cash),
    ['치는 중에 시세가 옴', () => { $('my-cash').focus(); put('my-cash', '123'); rec._h = null; renderMy(); }], ['치다가 부호', () => on('my-cash-s')],
      ['다른 기기에서 온 현금', () => { $('my-cash').blur(); MYCASH = -5e6; CASHSIGN = 1; renderMy(); }],
    ['동기화 키', () => on('my-sync-k')], ['마감 직전 켬', () => on('my-pre-t')], ['마감 직전 끔', () => on('my-pre-t')], ['매매일지 탭', () => showPane('log')], ['내보내기', () => on('my-exp')],
      ['그대로 합치기', () => on('my-imp2')],
    ['하나 더하기', () => { const L = JSON.parse($('my-bk-t').value); $('my-bk-t').value = JSON.stringify([...L.slice(0, 3), Object.assign({}, L[0], { id: 77, qty: 1 })]); on('my-imp2'); }],
      ['바꾸기', () => on('my-imp')],
    ...['', '{', '{}', '[{}]', '[null]', '[{"id":1,"d":"2026-01-01"}]', '[{"id":1,"side":"B"}]'].flatMap(paste), ['체결 지우기', () => first('[data-del]')], ['종목 지우기', () => first('[data-delk]')],
    ['보기 1', () => first('.my-vt button:first-child')], ['보기 2', () => first('.my-vt button:last-child')], ['달로', () => first('.my-jm button')]
  ];
  for (const [w, f] of steps) { await f(); see(w); }
  return out.concat(said);
};
const base = { url: 'journal.html', now: K.now, first: 6000, init: LIB },
  srv = sheets => () => { const o = { now: () => K.now, net: { up: 1, log: [], rate: 'wave' } }, s = servers({ st: Object.assign(K.sheets(M), sheets) }, { now: o.now, spare: 990, fetch: K.fake(o) });
  s.st.updateAll(); return s; };
const run = (f, ...a) => p => p.evaluate(f, a), ready = ['월봉까지 받기', p => p.evaluate(async () => { await new Promise(z => loadBars(z)); await new Promise(z => loadCosts(z)); await STILL$(); }), 300];
// 내 일지의 수익률 탭과 보유 창은 다 받은 뒤에, 체결이 바뀔 때만 그림(2026-12-29) → 견줄 때는 부를 때마다 그리게(옛 화면처럼)
const readyX = ['내 일지 자료까지 받기', p => p.evaluate(async () => { if (typeof VIEW !== 'undefined') { const draw = window.renderMy; window.renderMy = () => { viewFree(); VIEW.key = null; draw(); }; }
  await new Promise(z => loadBars(z)); await new Promise(z => loadCosts(z)); await new Promise(z => loadSym(z)); MYREC.t = 0;
  myRecLoad([]); await STILL$(); MYPRE.on = true; MYPRE.t = 0; myPreLoad(); await STILL$(); MYPRE.on = false; return [MYREC.api.rows.length, MYPRE.rows.length]; }), 300];
const page = (steps, o) => Object.assign({}, base, { srv: srv() }, o, { steps: [ready, ...steps] });
const own = steps => Object.assign({}, base, { url: 'journal.html?x=1', srv: srv(), steps: [readyX, ...steps] });
module.exports = {
  달: page([['진짜 장부', run(months, 1, 0, 7, 0), 300], ['섞은 장부', run(months, 2, 1, 5, 1), 300], ['첫날 구매 장부', run(months, 3, 2, 5, 2), 300]]),
  차트: page([['그래프 1', run(charts, 11, 150), 300], ['그래프 2', run(charts, 12, 150), 300]]),
  수익률: page([['섞기', run(rets, 21, 30), 500]]),
  셈: page([['예정 셈', run(plans, 31, 1500), 300], ['예정 셈 2', run(plans, 32, 1500), 300]]),
  내일지: own([['섞기', run(mine, 61, 45), 300], ['체결 많이', run(mine, 62, 12, 1), 300], ['내 판매 목록', run(solds, 63, 12, 1), 300]]),
  마감: own([['섞은 월봉', run(closing, 71, 4000), 300]]),
  입력칸: own([['치고 누르기', run(typing), 900]]),
  묻기: own([['지어낸 답', run(asks, 91, 60), 300]]),
  내누르기: own([['체결', p => p.evaluate(() => { HALT$(); MY = MIXMY$(R$(8), 30); MYCASH = 2e7; showPane('log'); renderMy(); }), 900],
    ['매매일지', run(taps, '#my-card, #my-dock', 'MYSHOWN={};MYH_OPEN={};MYREC.open={};document.getElementById("my-rec-b")._h="";MY=MIXMY$(R$(8),30);MYDEL=[];MY_VIEW="card";MY_SIDE="B";renderMy()', 3),
    900], ['구매추천', run(taps, '#my-card', 'showPane("rec");MYSHOWN={};MYREC.open={};document.getElementById("my-rec-b")._h="";MY=MIXMY$(R$(8),30);renderMy()', 3), 900]]),
  시작: page([['다시 셈', run(sims, 41, 40), 300], ['시작 카드', p => p.evaluate(async () => { const out = [];
    for (const s of ['201105', '202004', '202612', '200502']) { START_Y = s.slice(0, 4); const b = () => document.querySelector('#start-card [data-sm="' + s + '"]'); renderStartCard();
    if (!b()) { out.push('없음'); continue; } b().click(); await STILL$(); out.push(s + H$(document.querySelector('main').innerHTML)); } return out; }), 1500]]),
  예정: page([['예정 달', p => p.evaluate(async () => { SEL_YM = PLAN_YM; renderAll(); await STILL$(); return H$(document.querySelector('main').innerHTML); }), 1500], ['섞기', run(planViews, 51, 90), 300]]),
  예정누르기: page([['예정 달', p => p.evaluate(async () => { SEL_YM = PLAN_YM; renderAll(); await STILL$(); }), 1500], ['누르기', run(taps, '#pane-log', 'SEL_YM=PLAN_YM;SEL_HOLD=null;renderAll()', 5), 300]]),
  누르기: page([['거래 내역', run(taps, '#pane-log', 'SEL_YM="202005";SEL_HOLD=null;renderAll()', 5), 300],
    ['매도 목록', run(taps, '#view-sold', 'SUBV="sold";SOLD_SORT="score";SOLD_LIMIT=100;document.querySelector("#subtabs [data-v=sold]").click();renderSoldList()', 4), 300],
    ['매도 목록 섞기', run(solds, 81, 12, 0), 300], ['수익률', run(taps, '#pane-ret', 'SEL_YM="202005";showPane("ret")', 4), 300],
    ['시작 카드', run(taps, '#start-card', 'showPane("log");START_Y=START_YM.slice(0,4);renderAll()', 2), 300]]),
};
